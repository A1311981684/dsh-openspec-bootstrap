/** Host half: authenticated OpenSpec status, initialization, and undo routes. */

import {
  captureInitState,
  checkVersion,
  describeBinary,
  findBinary,
  inspect,
  resolveTarget,
  runInit,
  undo as undoInitialization,
  undoPlan,
  writeInitReceipt,
} from './lib/openspec.js'

export const inject = ['connection', 'workspaceRegistry']

const STATUS_PATH = '/api/openspec-bootstrap/status'
const INIT_PATH = '/api/openspec-bootstrap/init'
const UNDO_PATH = '/api/openspec-bootstrap/undo'
const NO_STORE = { 'cache-control': 'no-store' }
const VERSION_TIMEOUT_MS = 5_000

/**
 * Register the two exact Fetch routes. Every request is resolved through a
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
    fetch: request => guarded(ctx, () => handleUndo(ctx, inFlight, request)),
  }), 'openspec-bootstrap: undo route')
}

async function handleStatus(ctx, settings, request) {
  requireTrusted(ctx, request)
  requireSameOrigin(request)
  const workspaceId = new URL(request.url).searchParams.get('workspaceId')
  if (workspaceId === null || workspaceId.length === 0) {
    throw new RouteError('bad_request', '缺少 workspaceId。', 400)
  }
  const workspace = requireWorkspace(ctx, workspaceId)
  const description = await describeWorkspace(settings, workspace)
  return json({ ok: true, ...description })
}

async function handleInit(ctx, settings, inFlight, request) {
  requireTrusted(ctx, request)
  requireSameOrigin(request)
  const body = await readJson(request)
  const workspaceId = body !== null && typeof body === 'object' ? body.workspaceId : undefined
  if (typeof workspaceId !== 'string' || workspaceId.length === 0) {
    throw new RouteError('bad_request', '请求体必须包含 workspaceId。', 400)
  }
  const workspace = requireWorkspace(ctx, workspaceId)
  const target = resolveWorkspaceTarget(workspace)
  const binary = findBinary(settings.openspecPath)
  if (binary === null) {
    throw new RouteError('openspec_not_found', '找不到可用的 openspec 可执行文件，请检查 openspecPath 或 PATH。', 404)
  }

  const result = await sharedInit(inFlight, target.targetPath, binary, settings, {
    workspaceId,
    workspacePath: target.workspacePath,
  })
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

  const description = await describeWorkspace(settings, workspace)
  return json({
    ok: true,
    ...description,
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    timedOut: false,
  })
}

async function handleUndo(ctx, inFlight, request) {
  requireTrusted(ctx, request)
  requireSameOrigin(request)
  const body = await readJson(request)
  const workspaceId = body !== null && typeof body === 'object' ? body.workspaceId : undefined
  if (typeof workspaceId !== 'string' || workspaceId.length === 0) {
    throw new RouteError('bad_request', '请求体必须包含 workspaceId。', 400)
  }
  const workspace = requireWorkspace(ctx, workspaceId)
  const target = resolveWorkspaceTarget(workspace)

  let result
  try {
    result = await sharedUndo(inFlight, target.targetPath)
  } catch (error) {
    if (error?.code === 'nothing_to_undo') {
      throw new RouteError('nothing_to_undo', '目标目录没有可撤销的 OpenSpec 初始化。', 409, { reason: error.reason })
    }
    if (error?.code === 'undo_not_allowed') {
      throw new RouteError('undo_not_allowed', undoReasonMessage(error.reason), 409, { reason: error.reason })
    }
    throw error
  }

  return json({
    ok: true,
    targetPath: target.targetPath,
    removed: result.removed,
    failed: result.failed,
    workspacePath: target.workspacePath,
  })
}

function sharedInit(inFlight, targetPath, binary, settings, workspace) {
  return sharedOperation(inFlight, targetPath, 'init', () => performInit(targetPath, binary, settings, workspace))
}

function sharedUndo(inFlight, targetPath) {
  return sharedOperation(inFlight, targetPath, 'undo', () => undoInitialization(targetPath))
}

function sharedOperation(inFlight, targetPath, kind, operation) {
  const current = inFlight.get(targetPath)
  if (kind === 'init' && current?.kind === 'init') return current.promise

  const previous = current?.promise ?? Promise.resolve()
  const promise = previous.catch(() => {}).then(operation)
  const entry = { kind, promise }
  inFlight.set(targetPath, entry)
  const cleanup = () => {
    if (inFlight.get(targetPath) === entry) inFlight.delete(targetPath)
  }
  promise.then(cleanup, cleanup)
  return promise
}

async function performInit(targetPath, binary, settings, workspace) {
  const before = inspect(targetPath)
  if (before.initialized && before.skills.project) {
    return { ok: true, exitCode: 0, timedOut: false, stdout: '', stderr: '' }
  }
  const snapshot = captureInitState(targetPath)
  const version = await checkVersion(binary, VERSION_TIMEOUT_MS)
  if (!version.ok) {
    const suffix = version.version === null ? '' : `（当前 ${version.version}）`
    throw new RouteError('openspec_too_old', `OpenSpec 需要 2.0.0 或更高版本${suffix}。`, 409)
  }
  const result = await runInit({
    binary,
    cwd: targetPath,
    timeoutMs: settings.timeoutMs,
    env: { ...process.env, CI: '1' },
  })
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
  return result
}

async function describeWorkspace(settings, workspace) {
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
    const version = await checkVersion(binaryInfo.path, VERSION_TIMEOUT_MS)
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
