/** Host half: authenticated OpenSpec status, initialization, and undo routes. */

import { existsSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import {
  buildInitCommand,
  buildUndoCommand,
  captureInitState,
  checkVersion,
  describeBinary,
  findBinary,
  inspect,
  resolveTarget,
  runShellCommand,
  undoPlan,
  writeInitReceipt,
} from './lib/openspec.js'

export const inject = ['connection', 'workspaceRegistry']

const STATUS_PATH = '/api/openspec-bootstrap/status'
const INIT_PATH = '/api/openspec-bootstrap/init'
const UNDO_PATH = '/api/openspec-bootstrap/undo'
const NO_STORE = { 'cache-control': 'no-store' }
const VERSION_TIMEOUT_MS = 5_000
const SANDBOX_MODES = new Set(['read-only', 'workspace-write', 'danger-full-access'])

/**
 * Read an optional Cordis service through `ctx.get` so undeclared services do
 * not trigger the context proxy's "without inject" runtime error. A missing or
 * throwing lookup is treated as an unavailable service. The direct-property
 * fallback only supports plain context mocks that have no `get` method.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - host context.
 * @param {string} name - service name.
 * @returns {unknown}
 */
function optionalService(ctx, name) {
  if (ctx === null || ctx === undefined) return undefined
  let get
  try {
    get = ctx.get
  } catch {
    return undefined
  }
  if (typeof get === 'function') {
    try {
      return get.call(ctx, name)
    } catch {
      return undefined
    }
  }
  try {
    return ctx[name]
  } catch {
    return undefined
  }
}

/**
 * Register the three exact Fetch routes. Every request is resolved through a
 * workspace id; the browser never supplies a path.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - host context.
 * @param {{openspecPath?: string, timeoutMs?: number}} [config] - plugin config.
 */
export function apply(ctx, config) {
  const settings = normalizeSettings(config)
  const inFlight = new Map()

  ctx.effect(() => ctx.connection.fetch.register({
    path: STATUS_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: request => guarded(ctx, () => handleStatus(ctx, settings, request)),
  }), 'openspec-bootstrap: status route')

  ctx.effect(() => ctx.connection.fetch.register({
    path: INIT_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: request => guarded(ctx, () => handleInit(ctx, settings, inFlight, request)),
  }), 'openspec-bootstrap: init route')

  ctx.effect(() => ctx.connection.fetch.register({
    path: UNDO_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: request => guarded(ctx, () => handleUndo(ctx, settings, inFlight, request)),
  }), 'openspec-bootstrap: undo route')
}

/**
 * Resolve the execution policy without changing the caller's permissions
 * beyond the target directory. With a live session the session policy wins; a
 * target outside its workspace root receives a temporary writable-root grant
 * that the caller must dispose. DSH snapshots grants on each resolve, so the
 * policy is resolved again after registration. Without a session the
 * deployment default mode is scoped to the target directory.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - host context.
 * @param {object | undefined} session - live DSH session, if any.
 * @param {string} targetPath - absolute execution directory.
 * @returns {{policy: object, grants: Array<() => void>, mode: string, workspaceRoot: string, source: 'session' | 'deployment'}}
 */
export function resolveExecutionPolicy(ctx, session, targetPath) {
  const service = optionalService(ctx, 'sandboxPolicy')
  if (service === null || service === undefined || typeof service.resolve !== 'function') {
    throw sandboxUnavailable('宿主未提供沙箱策略，已拒绝执行。')
  }

  let resolved
  try {
    resolved = session === undefined ? service.resolve() : service.resolve({ session })
  } catch (error) {
    throw sandboxUnavailable(`宿主沙箱策略不可用，已拒绝执行：${messageOf(error)}`)
  }
  if (!isValidPolicy(resolved)) {
    throw sandboxUnavailable('宿主返回了无效的沙箱策略，已拒绝执行。')
  }

  if (session === undefined) {
    const policy = { mode: resolved.mode, workspaceRoot: targetPath }
    return { policy, grants: [], mode: policy.mode, workspaceRoot: policy.workspaceRoot, source: 'deployment' }
  }

  const grants = []
  let policy = resolved
  if (!isPathInside(resolved.workspaceRoot, targetPath)) {
    if (typeof service.registerWritableRoot !== 'function') {
      throw sandboxUnavailable('宿主无法扩展会话可写目录，已拒绝执行。')
    }
    try {
      const dispose = service.registerWritableRoot(session, targetPath)
      if (typeof dispose === 'function') grants.push(dispose)
    } catch (error) {
      throw sandboxUnavailable(`无法扩展会话可写目录，已拒绝执行：${messageOf(error)}`)
    }

    try {
      policy = service.resolve({ session })
    } catch (error) {
      releaseGrants(grants)
      throw sandboxUnavailable(`宿主沙箱策略不可用，已拒绝执行：${messageOf(error)}`)
    }
    if (!isValidPolicy(policy)) {
      releaseGrants(grants)
      throw sandboxUnavailable('宿主返回了无效的沙箱策略，已拒绝执行。')
    }
  }

  return {
    policy,
    grants,
    mode: policy.mode,
    workspaceRoot: policy.workspaceRoot,
    source: 'session',
  }
}

/**
 * Resolve the session approval policy with the documented fallback chain:
 * session override, deployment config, then fail-safe `ask`.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - host context.
 * @param {object | undefined} session - live DSH session, if any.
 * @returns {'ask' | 'never'}
 */
export function resolveApprovalPolicy(ctx, session) {
  const approval = optionalService(ctx, 'approval')
  if (approval === null || approval === undefined || typeof approval !== 'object') return 'ask'
  if (session !== undefined && typeof approval.overrideOf === 'function') {
    try {
      const override = approval.overrideOf(session)
      if (override === 'ask' || override === 'never') return override
    } catch {
      return 'ask'
    }
  }
  const configured = approval.config?.policy
  return configured === 'ask' || configured === 'never' ? configured : 'ask'
}

async function handleStatus(ctx, settings, request) {
  requireTrusted(ctx, request)
  requireSameOrigin(request)
  const url = new URL(request.url)
  const workspaceId = url.searchParams.get('workspaceId')
  if (workspaceId === null || workspaceId.length === 0) {
    throw new RouteError('bad_request', '缺少 workspaceId。', 400)
  }
  const workspace = requireWorkspace(ctx, workspaceId)
  const session = liveSession(ctx, url.searchParams.get('sessionId') ?? undefined)
  const target = resolveWorkspaceTarget(workspace)

  return withExecutionPolicy(ctx, session, target.targetPath, async execution => {
    const description = await describeWorkspace(ctx, settings, workspace, execution.policy)
    return json({
      ok: true,
      ...description,
      session: { live: session !== undefined },
      sandbox: {
        mode: execution.mode,
        workspaceRoot: execution.workspaceRoot,
        source: execution.source,
      },
      approval: { policy: resolveApprovalPolicy(ctx, session) },
    })
  })
}

/**
 * Init route. Exported so unit tests can exercise the confirmation gate with a
 * mock context without starting the whole plugin.
 */
export async function handleInit(ctx, settings, inFlight, request) {
  requireTrusted(ctx, request)
  requireSameOrigin(request)
  const body = await readJson(request)
  const workspaceId = requireWorkspaceId(body)
  const confirmed = requireConfirmed(body)
  const sessionId = optionalSessionId(body)
  const workspace = requireWorkspace(ctx, workspaceId)
  const session = liveSession(ctx, sessionId)
  requireConfirmation(ctx, session, confirmed)

  const target = resolveWorkspaceTarget(workspace)
  const binary = findBinary(settings.openspecPath)
  if (binary === null) {
    throw new RouteError('openspec_not_found', '找不到可用的 openspec 可执行文件，请检查 openspecPath 或 PATH。', 404)
  }

  const result = await sharedInit(ctx, inFlight, target.targetPath, binary, settings, {
    workspaceId,
    workspacePath: target.workspacePath,
  }, session)
  if (result.timedOut) {
    throw new RouteError('timeout', `openspec init 超时（${settings.timeoutMs}ms）。`, 504, commandDetails(result))
  }
  if (result.error !== undefined) {
    throw new RouteError('init_failed', `openspec init 无法执行：${result.error}`, 500, commandDetails(result))
  }
  if (!result.ok) {
    const detail = tail(result.stderr) || tail(result.stdout)
    throw new RouteError('init_failed', detail.length > 0 ? `openspec init 失败：${detail}` : 'openspec init 失败。', 500, commandDetails(result))
  }

  const description = await withExecutionPolicy(ctx, session, target.targetPath, execution => (
    describeWorkspace(ctx, settings, workspace, execution.policy)
  ))
  return json({
    ok: true,
    ...description,
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    timedOut: false,
    sandbox: result.sandbox,
  })
}

async function handleUndo(ctx, settings, inFlight, request) {
  requireTrusted(ctx, request)
  requireSameOrigin(request)
  const body = await readJson(request)
  const workspaceId = requireWorkspaceId(body)
  const confirmed = requireConfirmed(body)
  const sessionId = optionalSessionId(body)
  const workspace = requireWorkspace(ctx, workspaceId)
  const session = liveSession(ctx, sessionId)
  requireConfirmation(ctx, session, confirmed)
  const target = resolveWorkspaceTarget(workspace)

  let result
  try {
    result = await sharedUndo(ctx, inFlight, target.targetPath, settings, session)
  } catch (error) {
    if (error?.code === 'nothing_to_undo') {
      throw new RouteError('nothing_to_undo', '目标目录没有可撤销的 OpenSpec 初始化。', 409, { reason: error.reason })
    }
    if (error?.code === 'undo_not_allowed') {
      throw new RouteError('undo_not_allowed', undoReasonMessage(error.reason), 409, { reason: error.reason })
    }
    throw error
  }

  if (result.ok !== true) {
    const detail = tail(result.stderr) || tail(result.stdout)
    throw new RouteError(
      'undo_failed',
      detail.length > 0 ? `撤销 OpenSpec 初始化失败：${detail}` : '撤销 OpenSpec 初始化失败，部分路径可能仍然存在。',
      result.timedOut ? 504 : 500,
      {
        removed: result.removed,
        failed: result.failed,
        exitCode: result.exitCode,
        timedOut: result.timedOut,
        stdout: result.stdout,
        stderr: result.stderr,
        sandbox: result.sandbox,
        reason: result.reason ?? null,
      },
    )
  }

  return json({
    ok: true,
    targetPath: target.targetPath,
    removed: result.removed,
    failed: result.failed,
    workspacePath: target.workspacePath,
    sandbox: result.sandbox,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    stdout: result.stdout,
    stderr: result.stderr,
  })
}

function sharedInit(ctx, inFlight, targetPath, binary, settings, workspace, session) {
  const key = operationKey(targetPath, session)
  return sharedOperation(inFlight, key, 'init', () => (
    performInit(ctx, targetPath, binary, settings, workspace, session)
  ))
}

function sharedUndo(ctx, inFlight, targetPath, settings, session) {
  const key = operationKey(targetPath, session)
  return sharedOperation(inFlight, key, 'undo', () => performUndo(ctx, targetPath, settings, session))
}

function operationKey(targetPath, session) {
  return `${session?.id ?? 'deployment'}\0${targetPath}`
}

function sharedOperation(inFlight, key, kind, operation) {
  const current = inFlight.get(key)
  if (kind === 'init' && current?.kind === 'init') return current.promise

  const previous = current?.promise ?? Promise.resolve()
  const promise = previous.catch(() => {}).then(operation)
  const entry = { kind, promise }
  inFlight.set(key, entry)
  const cleanup = () => {
    if (inFlight.get(key) === entry) inFlight.delete(key)
  }
  promise.then(cleanup, cleanup)
  return promise
}

/**
 * Initialize OpenSpec through the optional shell service, writing the undo
 * receipt only after the sandboxed command reports success. Exported for
 * focused tests.
 */
export async function performInit(ctx, targetPath, binary, settings, workspace, session) {
  const before = inspect(targetPath)
  if (before.initialized && before.skills.project) {
    return { ok: true, exitCode: 0, timedOut: false, stdout: '', stderr: '' }
  }
  const snapshot = captureInitState(targetPath)

  return withExecutionPolicy(ctx, session, targetPath, async execution => {
    const version = await checkVersion(ctx, binary, {
      timeoutMs: VERSION_TIMEOUT_MS,
      sandboxPolicy: execution.policy,
      workdir: targetPath,
    })
    if (!version.ok) {
      if (version.unavailable === true) {
        throw sandboxUnavailable(`宿主沙箱执行器不可用，已拒绝执行：${version.error}`)
      }
      const suffix = version.version === null ? '' : `（当前 ${version.version}）`
      throw new RouteError('openspec_too_old', `OpenSpec 需要 2.0.0 或更高版本${suffix}。`, 409)
    }

    const result = await runShellCommand(ctx, {
      command: buildInitCommand(binary),
      workdir: targetPath,
      timeoutMs: settings.timeoutMs,
      sandboxPolicy: execution.policy,
    })
    if (result.unavailable === true) {
      throw sandboxUnavailable(`宿主沙箱执行器不可用，已拒绝执行：${result.error}`)
    }
    if (result.ok) {
      try {
        writeInitReceipt(targetPath, {
          workspaceId: workspace.workspaceId,
          workspacePath: workspace.workspacePath,
          before: snapshot,
        })
      } catch (error) {
        throw new RouteError('receipt_failed', `OpenSpec 初始化成功，但写入撤销回执失败：${messageOf(error)}`, 500)
      }
    }
    return { ...result, sandbox: sandboxOf(result, execution) }
  })
}

/**
 * Undo OpenSpec initialization through the optional shell service. The
 * existing undoPlan validation still decides exactly which recorded paths may
 * be removed.
 */
export async function performUndo(ctx, targetPath, settings, session) {
  const plan = undoPlan(targetPath)
  if (!plan.allowed) {
    const error = new Error(`undo is not allowed: ${plan.reason ?? 'unknown'}`)
    error.code = plan.reason === 'not_initialized' ? 'nothing_to_undo' : 'undo_not_allowed'
    error.reason = plan.reason
    throw error
  }

  return withExecutionPolicy(ctx, session, targetPath, async execution => {
    if (plan.paths.length === 0) {
      return {
        ok: true,
        removed: [],
        failed: [],
        exitCode: 0,
        timedOut: false,
        stdout: '',
        stderr: '',
        sandbox: { mode: execution.mode, denied: false },
      }
    }
    const result = await runShellCommand(ctx, {
      command: buildUndoCommand(plan.paths),
      workdir: targetPath,
      timeoutMs: settings.timeoutMs,
      sandboxPolicy: execution.policy,
    })
    if (result.unavailable === true) {
      throw sandboxUnavailable(`宿主沙箱执行器不可用，已拒绝执行：${result.error}`)
    }

    const removed = []
    const failed = []
    for (const path of plan.paths) {
      if (existsSync(path)) failed.push({ path, error: 'path still exists after rm -rf' })
      else removed.push(path)
    }

    const sandbox = sandboxOf(result, execution)
    if (result.timedOut || result.exitCode !== 0 || failed.length > 0) {
      let after
      try {
        after = undoPlan(targetPath)
      } catch (error) {
        after = { reason: messageOf(error) }
      }
      return {
        ok: false,
        removed,
        failed,
        exitCode: result.exitCode,
        timedOut: result.timedOut,
        stdout: result.stdout,
        stderr: result.stderr,
        sandbox,
        reason: after.reason ?? null,
      }
    }

    return {
      ok: true,
      removed,
      failed,
      exitCode: result.exitCode,
      timedOut: result.timedOut,
      stdout: result.stdout,
      stderr: result.stderr,
      sandbox,
    }
  })
}

async function describeWorkspace(ctx, settings, workspace, sandboxPolicy) {
  const target = resolveWorkspaceTarget(workspace)
  let state
  try {
    state = inspect(target.targetPath)
  } catch (error) {
    throw new RouteError('path_missing', `无法读取目标目录：${target.targetPath}（${messageOf(error)}）`, 404)
  }

  const binaryInfo = describeBinary(settings.openspecPath)
  let binary = { path: binaryInfo.path, version: null, ok: false, searched: binaryInfo.searched }
  if (binaryInfo.path !== null) {
    const version = await checkVersion(ctx, binaryInfo.path, {
      timeoutMs: VERSION_TIMEOUT_MS,
      sandboxPolicy,
      workdir: target.targetPath,
    })
    binary = { path: binaryInfo.path, version: version.version, ok: version.ok, searched: binaryInfo.searched }
  }

  return {
    workspacePath: target.workspacePath,
    targetPath: target.targetPath,
    isRepoRoot: target.isRepoRoot,
    initialized: state.initialized,
    skills: state.skills,
    binary,
    undo: undoPlan(target.targetPath),
  }
}

async function withExecutionPolicy(ctx, session, targetPath, operation) {
  const execution = resolveExecutionPolicy(ctx, session, targetPath)
  try {
    return await operation(execution)
  } finally {
    releaseGrants(execution.grants)
  }
}

function releaseGrants(grants) {
  for (const dispose of [...grants].reverse()) {
    try {
      dispose()
    } catch {
      // Grant disposal is best-effort; the session registration remains scoped to this request.
    }
  }
}

function isValidPolicy(policy) {
  return policy !== null && typeof policy === 'object'
    && SANDBOX_MODES.has(policy.mode)
    && typeof policy.workspaceRoot === 'string'
    && isAbsolute(policy.workspaceRoot)
}

function isPathInside(parent, child) {
  const rel = relative(resolve(parent), resolve(child))
  return rel.length === 0 || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
}

function sandboxUnavailable(message) {
  return new RouteError('sandbox_unavailable', message, 503)
}

function sandboxOf(result, execution) {
  return result.sandbox ?? { mode: execution.mode, denied: false }
}

function undoReasonMessage(reason) {
  switch (reason) {
    case 'user_content':
      return '目录里已有你的规格或变更内容，不能撤销 OpenSpec 初始化。'
    case 'config_modified':
      return 'OpenSpec 配置被修改过，不能撤销初始化。'
    case 'not_recorded_with_content':
      return '没有初始化回执，且目录包含空骨架以外的内容，不能安全撤销。'
    case 'not_initialized':
      return '目标目录没有可撤销的 OpenSpec 初始化。'
    default:
      return '当前目录不满足撤销 OpenSpec 初始化的条件。'
  }
}

function resolveWorkspaceTarget(workspace) {
  try {
    return resolveTarget(workspace.path)
  } catch (error) {
    throw new RouteError('path_missing', `工作区目录不可用：${workspace.path}（${messageOf(error)}）`, 404)
  }
}

function requireWorkspace(ctx, workspaceId) {
  let workspace
  try {
    workspace = ctx.workspaceRegistry.get(workspaceId)
  } catch (error) {
    throw new RouteError('workspace_not_found', `工作区不存在：${workspaceId}`, 404)
  }
  if (workspace === undefined || workspace === null || typeof workspace.path !== 'string') {
    throw new RouteError('workspace_not_found', `工作区不存在：${workspaceId}`, 404)
  }
  return workspace
}

function liveSession(ctx, sessionId) {
  if (typeof sessionId !== 'string' || sessionId.length === 0) return undefined
  try {
    const sessions = optionalService(ctx, 'sessions')
    if (sessions === null || sessions === undefined || typeof sessions.get !== 'function') return undefined
    return sessions.get(sessionId) ?? undefined
  } catch {
    return undefined
  }
}

function requireConfirmation(ctx, session, confirmed) {
  if (resolveApprovalPolicy(ctx, session) === 'ask' && confirmed !== true) {
    throw new RouteError('confirmation_required', '需要用户确认', 412)
  }
}

function requireWorkspaceId(body) {
  const workspaceId = body !== null && typeof body === 'object' ? body.workspaceId : undefined
  if (typeof workspaceId !== 'string' || workspaceId.length === 0) {
    throw new RouteError('bad_request', '请求体必须包含 workspaceId。', 400)
  }
  return workspaceId
}

function optionalSessionId(body) {
  const sessionId = body !== null && typeof body === 'object' ? body.sessionId : undefined
  if (sessionId === undefined || sessionId === null) return undefined
  if (typeof sessionId !== 'string' || sessionId.length === 0) {
    throw new RouteError('bad_request', 'sessionId 必须是字符串。', 400)
  }
  return sessionId
}

function requireConfirmed(body) {
  const confirmed = body !== null && typeof body === 'object' ? body.confirmed : undefined
  if (typeof confirmed !== 'boolean') {
    throw new RouteError('bad_request', '请求体必须包含布尔 confirmed。', 400)
  }
  return confirmed
}

function requireTrusted(ctx, request) {
  let rejection
  try {
    const connection = ctx?.connection
    if (connection === null || connection === undefined || typeof connection.requestRejection !== 'function') {
      throw new RouteError('unauthorized', '宿主未提供连接认证，已拒绝请求。', 403)
    }
    rejection = connection.requestRejection({
      headers: request.headers,
      method: request.method,
      url: request.url,
    })
  } catch (error) {
    if (error instanceof RouteError) throw error
    throw new RouteError('unauthorized', '宿主连接认证失败，已拒绝请求。', 500)
  }
  if (rejection === 401 || rejection === 403) {
    throw new RouteError('unauthorized', '未通过宿主的连接认证。', rejection)
  }
  if (rejection !== undefined) {
    throw new RouteError('unauthorized', '宿主连接认证返回无效结果，已拒绝请求。', 403)
  }
}

function requireSameOrigin(request) {
  const origin = request.headers.get('origin')
  if (origin === null) return
  if (origin === 'null') {
    throw new RouteError('forbidden_origin', '拒绝跨源请求。', 403)
  }
  let parsed
  try {
    parsed = new URL(origin)
  } catch {
    throw new RouteError('forbidden_origin', 'Origin 头无效。', 403)
  }
  const host = request.headers.get('host') ?? new URL(request.url).host
  if (parsed.host !== host) {
    throw new RouteError('forbidden_origin', '拒绝跨源请求。', 403)
  }
}

async function readJson(request) {
  const text = await request.text()
  if (text.trim().length === 0) return null
  try {
    return JSON.parse(text)
  } catch {
    throw new RouteError('bad_request', '请求体不是有效 JSON。', 400)
  }
}

async function guarded(ctx, handler) {
  try {
    return await handler()
  } catch (error) {
    const routeError = error instanceof RouteError
      ? error
      : new RouteError('internal_error', messageOf(error), 500)
    if (routeError.status >= 500) {
      try { ctx.logger?.error?.('openspec-bootstrap: request failed', routeError) } catch { /* logger is optional */ }
    }
    return json({ ok: false, error: { code: routeError.code, message: routeError.message, ...routeError.details } }, routeError.status)
  }
}

function normalizeSettings(config) {
  const rawTimeout = config !== null && typeof config === 'object' ? config.timeoutMs : undefined
  const timeoutMs = typeof rawTimeout === 'number' && Number.isFinite(rawTimeout)
    ? Math.min(600_000, Math.max(5_000, Math.trunc(rawTimeout)))
    : 120_000
  const openspecPath = config !== null && typeof config === 'object' && typeof config.openspecPath === 'string'
    ? config.openspecPath
    : ''
  return { openspecPath, timeoutMs }
}

function commandDetails(result) {
  return {
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    stdout: result.stdout,
    stderr: result.stderr,
    sandbox: result.sandbox,
  }
}

function json(value, status = 200) {
  return Response.json(value, { status, headers: NO_STORE })
}

function tail(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text.length > 600 ? text.slice(-600) : text
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

class RouteError extends Error {
  constructor(code, message, status, details = {}) {
    super(message)
    this.name = 'RouteError'
    this.code = code
    this.status = status
    this.details = details
  }
}
