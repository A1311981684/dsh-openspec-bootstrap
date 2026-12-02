/** Host half: authenticated OpenSpec status and initialization routes. */

import { inspect, checkVersion, findBinary, resolveTarget, runInit } from './lib/openspec.js'

export const inject = ['connection', 'workspaceRegistry']

const STATUS_PATH = '/api/openspec-bootstrap/status'
const INIT_PATH = '/api/openspec-bootstrap/init'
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
}

async function handleStatus(ctx, settings, request) {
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

  const result = await sharedInit(inFlight, target.targetPath, binary, settings)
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

function sharedInit(inFlight, targetPath, binary, settings) {
  let task = inFlight.get(targetPath)
  if (task === undefined) {
    task = performInit(targetPath, binary, settings)
    inFlight.set(targetPath, task)
    const cleanup = () => {
      if (inFlight.get(targetPath) === task) inFlight.delete(targetPath)
    }
    task.then(cleanup, cleanup)
  }
  return task
}

async function performInit(targetPath, binary, settings) {
  const before = inspect(targetPath)
  if (before.initialized) {
    return { ok: true, exitCode: 0, timedOut: false, stdout: '', stderr: '' }
  }
  const version = await checkVersion(binary, VERSION_TIMEOUT_MS)
  if (!version.ok) {
    const suffix = version.version === null ? '' : `（当前 ${version.version}）`
    throw new RouteError('openspec_too_old', `OpenSpec 需要 2.0.0 或更高版本${suffix}。`, 409)
  }
  return await runInit({
    binary,
    cwd: targetPath,
    timeoutMs: settings.timeoutMs,
    env: { ...process.env, CI: '1' },
  })
}

async function describeWorkspace(settings, workspace) {
  const target = resolveWorkspaceTarget(workspace)
  let state
  try {
    state = inspect(target.targetPath)
  } catch (error) {
    throw new RouteError('path_missing', `无法读取目标目录：${target.targetPath}（${messageOf(error)}）`, 404)
  }

  const binaryPath = findBinary(settings.openspecPath)
  let binary = { path: null, version: null, ok: false }
  if (binaryPath !== null) {
    const version = await checkVersion(binaryPath, VERSION_TIMEOUT_MS)
    binary = { path: binaryPath, version: version.version, ok: version.ok }
  }

  return {
    workspacePath: target.workspacePath,
    targetPath: target.targetPath,
    isRepoRoot: target.isRepoRoot,
    initialized: state.initialized,
    partial: state.partial,
    binary,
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
