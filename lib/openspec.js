/** Pure OpenSpec discovery, inspection, version, initialization, and undo helpers. */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  accessSync,
  constants,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

const MAX_OUTPUT_BYTES = 64 * 1024
const VERSION_CACHE_TTL_MS = 5 * 60 * 1000
const versionCache = new Map()

export const RECEIPT_RELATIVE_PATH = '.agents/skills/.openspec-bootstrap.json'
export const OPENSPEC_CONFIG_SHA256 = 'f0082e9c22e8ce1d611c0f3b4d4915ce445e7ff2553cda6b713b6c25f390984c'
export const OPENSPEC_CONFIG_FEATURE = [
  'schema: spec-driven',
  '# Project context (optional)',
  '# Per-artifact rules (optional)',
  '# Per-operation guidance (optional)',
].join('\n')

/**
 * Resolve the nearest repository root at or above a workspace directory.
 *
 * A `.git` entry counts whether it is a directory or a worktree/submodule
 * file. When no marker exists, the workspace directory itself is the target.
 * Every returned path is realpath-normalized.
 *
 * @param {string} dir - workspace directory.
 * @returns {{workspacePath: string, targetPath: string, isRepoRoot: boolean, viaGit: boolean}}
 */
export function resolveTarget(dir) {
  if (typeof dir !== 'string' || dir.length === 0) {
    const error = new Error('workspace path is required')
    error.code = 'ENOENT'
    throw error
  }
  const workspacePath = realpathSync(resolve(dir))
  let current = workspacePath
  while (true) {
    let marker
    try {
      marker = lstatSync(join(current, '.git'))
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error
    }
    if (marker !== undefined) {
      const targetPath = realpathSync(current)
      return { workspacePath, targetPath, isRepoRoot: true, viaGit: true }
    }
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  return { workspacePath, targetPath: workspacePath, isRepoRoot: false, viaGit: false }
}

/**
 * Inspect the OpenSpec root marker and the optional skill surfaces.
 *
 * @param {string} targetPath - repository root or standalone workspace.
 * @returns {{initialized: boolean, skills: {project: boolean, global: boolean}, files: {config: boolean, skillsProject: boolean}}}
 */
export function inspect(targetPath) {
  const root = realpathSync(resolve(targetPath))
  const config = isFile(join(root, 'openspec', 'config.yaml'))
  const skillsProject = hasOpenspecSkill(join(root, '.agents', 'skills'))
  const skillsGlobal = hasOpenspecSkill(join(homedir(), '.agents', 'skills'))
  return {
    initialized: config,
    skills: { project: skillsProject, global: skillsGlobal },
    files: { config, skillsProject },
  }
}

/**
 * Capture the relevant surfaces immediately before running `openspec init`.
 * The returned snapshot is consumed by writeInitReceipt after a successful run.
 *
 * @param {string} targetPath - repository root or standalone workspace.
 * @returns {{root: string, openspecExists: boolean, agentsExists: boolean, agentsSkillsExists: boolean, skillEntries: string[], targetMarkerExists: boolean}}
 */
export function captureInitState(targetPath) {
  const root = realpathSync(resolve(targetPath))
  const openspecDir = join(root, 'openspec')
  const agentsDir = join(root, '.agents')
  const skillsDir = join(agentsDir, 'skills')
  return {
    root,
    openspecExists: existsEntry(openspecDir),
    agentsExists: existsEntry(agentsDir),
    agentsSkillsExists: existsEntry(skillsDir),
    skillEntries: listOpenSpecSkillDirs(skillsDir),
    targetMarkerExists: existsEntry(join(skillsDir, '.openspec-target')),
  }
}

/**
 * Write the undo receipt after `openspec init` succeeds. The receipt describes
 * only paths created by this invocation; a previous receipt is overwritten.
 *
 * @param {string} targetPath - repository root or standalone workspace.
 * @param {{workspaceId: string, workspacePath: string, before: ReturnType<typeof captureInitState>}} options
 * @returns {string} absolute receipt path.
 */
export function writeInitReceipt(targetPath, { workspaceId, workspacePath, before }) {
  const root = realpathSync(resolve(targetPath))
  const snapshot = before ?? captureInitState(root)
  const agentsDir = join(root, '.agents')
  const skillsDir = join(agentsDir, 'skills')
  const priorSkills = new Set(snapshot.skillEntries ?? [])
  const createdSkillEntries = listOpenSpecSkillDirs(skillsDir).filter(name => !priorSkills.has(name))
  const configPath = join(root, 'openspec', 'config.yaml')
  const receiptPath = join(root, ...RECEIPT_RELATIVE_PATH.split('/'))
  const receiptDir = dirname(receiptPath)

  mkdirSync(receiptDir, { recursive: true })
  if (safeExistingPath(root, receiptDir) === null) {
    throw new Error(`receipt directory escapes target: ${receiptDir}`)
  }
  if (isSymbolicLink(receiptPath)) {
    throw new Error(`receipt path is a symbolic link: ${receiptPath}`)
  }

  const receipt = {
    version: 1,
    createdAt: new Date().toISOString(),
    workspaceId,
    workspacePath,
    targetPath: root,
    createdOpenspecDir: !snapshot.openspecExists && existsEntry(join(root, 'openspec')),
    createdAgentsDir: !snapshot.agentsExists && existsEntry(agentsDir),
    createdAgentsSkillsDir: !snapshot.agentsSkillsExists && existsEntry(skillsDir),
    createdSkillEntries,
    createdTargetMarker: !snapshot.targetMarkerExists && existsEntry(join(skillsDir, '.openspec-target')),
    configSha256: sha256File(configPath) ?? '',
  }
  writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8')
  return receiptPath
}

/**
 * Decide whether OpenSpec initialization can be safely undone. A receipt is
 * preferred; older receipt-less directories are accepted only when the exact
 * generated skeleton and standard config template are still present.
 *
 * @param {string} targetPath - repository root or standalone workspace.
 * @returns {{allowed: boolean, recorded: boolean, reason: string | null, paths: string[], fileCount: number}}
 */
export function undoPlan(targetPath) {
  const root = realpathSync(resolve(targetPath))
  const receipt = readReceipt(root)
  if (receipt !== null) return recordedUndoPlan(root, receipt)
  return unrecordedUndoPlan(root)
}

/**
 * Remove only the paths approved by undoPlan. Each path is realpath-checked to
 * stay inside the target before deletion. Failures are collected, not thrown.
 *
 * @param {string} targetPath - repository root or standalone workspace.
 * @returns {{removed: string[], failed: Array<{path: string, error: string}>}}
 */
export function undo(targetPath) {
  const root = realpathSync(resolve(targetPath))
  const plan = undoPlan(root)
  if (!plan.allowed) {
    const error = new Error(`undo is not allowed: ${plan.reason ?? 'unknown'}`)
    error.code = plan.reason === 'not_initialized' ? 'nothing_to_undo' : 'undo_not_allowed'
    error.reason = plan.reason
    throw error
  }

  const receipt = readReceipt(root)
  const skillsDir = join(root, '.agents', 'skills')
  const agentsDir = join(root, '.agents')
  const removed = []
  const failed = []

  for (const path of plan.paths) {
    const safePath = safeExistingPath(root, path)
    if (safePath === null) {
      failed.push({ path, error: 'path is missing, is a symbolic link, or escapes the target directory' })
      continue
    }
    try {
      rmSync(safePath, { recursive: true, force: false })
      removed.push(safePath)
    } catch (error) {
      failed.push({ path: safePath, error: messageOf(error) })
    }
  }

  if (receipt?.createdAgentsSkillsDir === true) {
    removeEmptyDirectory(root, skillsDir, removed, failed)
  }
  if (receipt?.createdAgentsDir === true) {
    removeEmptyDirectory(root, agentsDir, removed, failed)
  }

  return { removed, failed }
}

/**
 * Find the OpenSpec executable.
 *
 * @param {string} configuredPath - plugin configuration, empty by default.
 * @returns {string | null} absolute real path, or null when unavailable.
 */
export function findBinary(configuredPath) {
  return describeBinary(configuredPath).path
}

/**
 * Describe the OpenSpec executable and the locations considered while
 * looking for it.
 *
 * A non-empty configured path is authoritative and is not silently replaced
 * by another binary, so a bad configuration produces a visible error. Only
 * the default (empty) configuration walks PATH and then ~/.local/bin.
 *
 * @param {string} configuredPath - plugin configuration, empty by default.
 * @returns {{path: string | null, ok: boolean, searched: string[]}}
 */
export function describeBinary(configuredPath) {
  const searched = binarySearchLocations(configuredPath)
  const candidates = typeof configuredPath === 'string' && configuredPath.length > 0
    ? searched.slice(0, 1)
    : searched
  for (const candidate of candidates) {
    if (isExecutable(candidate)) return { path: realpathOr(candidate), ok: true, searched }
  }
  return { path: null, ok: false, searched }
}

function binarySearchLocations(configuredPath) {
  const locations = []
  const seen = new Set()
  if (typeof configuredPath === 'string' && configuredPath.length > 0) {
    const configured = absolute(configuredPath)
    locations.push(configured)
    seen.add(configured)
  }
  const pathValue = process.env.PATH ?? ''
  for (const segment of pathValue.split(delimiter)) {
    if (segment.length === 0) continue
    const candidate = join(segment, 'openspec')
    if (seen.has(candidate)) continue
    seen.add(candidate)
    locations.push(candidate)
  }
  const local = join(homedir(), '.local', 'bin', 'openspec')
  if (!seen.has(local)) locations.push(local)
  return locations
}

/**
 * Read the OpenSpec version and require 2.x or newer for `--tools dsh`.
 * Results, including failures, are cached for five minutes per binary.
 *
 * @param {string} binary - executable path.
 * @param {number} [timeoutMs] - version probe timeout.
 * @returns {{ok: boolean, version: string | null, error?: string}}
 */
export async function checkVersion(binary, timeoutMs = 5_000) {
  const cached = versionCache.get(binary)
  const now = Date.now()
  if (cached !== undefined && now - cached.at < VERSION_CACHE_TTL_MS) {
    return { ...cached.result }
  }
  const result = await readVersion(binary, timeoutMs)
  versionCache.set(binary, { at: now, result })
  return { ...result }
}

/**
 * Run `openspec init --tools dsh --scope project --no-animation` in a target directory.
 *
 * Spawn and execution failures resolve with `ok: false`; this function does
 * not reject. A timeout kills the whole child process group and is reported as
 * `timedOut: true`. Each output stream is capped at 64 KiB.
 *
 * @param {{binary: string, cwd: string, timeoutMs?: number, env?: NodeJS.ProcessEnv}} options
 * @returns {Promise<{ok: boolean, exitCode: number | null, timedOut: boolean, stdout: string, stderr: string, error?: string}>}
 */
export function runInit({ binary, cwd, timeoutMs = 120_000, env = process.env }) {
  return runCaptured(binary, ['init', '--tools', 'dsh', '--scope', 'project', '--no-animation'], { cwd, env, timeoutMs })
}

async function readVersion(binary, timeoutMs) {
  const result = await runCaptured(binary, ['--version'], { timeoutMs, env: process.env })
  const output = `${result.stdout}\n${result.stderr}`
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(output)
  const version = match === null ? null : match[0]
  if (version !== null && result.exitCode === 0) {
    return { ok: Number(version.split('.')[0]) >= 2, version }
  }
  if (result.timedOut) {
    return { ok: false, version, error: 'openspec --version timed out' }
  }
  if (result.error !== undefined) {
    return { ok: false, version, error: result.error }
  }
  if (result.exitCode !== 0) {
    return { ok: false, version, error: `openspec --version exited with code ${String(result.exitCode)}` }
  }
  return { ok: false, version: null, error: 'openspec --version did not report a semantic version' }
}

function runCaptured(binary, args, { cwd, timeoutMs = 120_000, env = process.env }) {
  return new Promise((resolvePromise) => {
    if (typeof binary !== 'string' || binary.length === 0) {
      resolvePromise({ ok: false, exitCode: null, timedOut: false, stdout: '', stderr: '', error: 'OpenSpec binary is required' })
      return
    }
    let child
    try {
      child = spawn(binary, args, {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: process.platform !== 'win32',
      })
    } catch (error) {
      resolvePromise({ ok: false, exitCode: null, timedOut: false, stdout: '', stderr: '', error: messageOf(error) })
      return
    }

    let stdout = ''
    let stderr = ''
    let stdoutBytes = 0
    let stderrBytes = 0
    let settled = false
    let timedOut = false
    let timer

    const finish = (exitCode, error) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      const result = { ok: !timedOut && exitCode === 0 && error === undefined, exitCode, timedOut, stdout, stderr }
      if (error !== undefined) result.error = error
      resolvePromise(result)
    }

    const append = (stream, chunk) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
      if (stream === 'stdout') {
        const room = MAX_OUTPUT_BYTES - stdoutBytes
        if (room <= 0) return
        const part = buffer.length > room ? buffer.subarray(0, room) : buffer
        stdout += part.toString('utf8')
        stdoutBytes += part.length
      } else {
        const room = MAX_OUTPUT_BYTES - stderrBytes
        if (room <= 0) return
        const part = buffer.length > room ? buffer.subarray(0, room) : buffer
        stderr += part.toString('utf8')
        stderrBytes += part.length
      }
    }

    child.stdout.on('data', chunk => append('stdout', chunk))
    child.stderr.on('data', chunk => append('stderr', chunk))
    child.on('error', error => finish(null, messageOf(error)))
    child.on('close', code => finish(typeof code === 'number' ? code : null))

    timer = setTimeout(() => {
      timedOut = true
      try {
        if (process.platform !== 'win32' && child.pid !== undefined) process.kill(-child.pid, 'SIGKILL')
        else child.kill('SIGKILL')
      } catch {
        try { child.kill('SIGKILL') } catch { /* already gone */ }
      }
    }, Math.max(1, timeoutMs))

    if (typeof timer.unref === 'function') timer.unref()
  })
}

function recordedUndoPlan(root, receipt) {
  if (hasGeneratedUserContent(root)) return deniedPlan(true, 'user_content')

  const configPath = join(root, 'openspec', 'config.yaml')
  if (existsEntry(configPath)) {
    const expected = typeof receipt.configSha256 === 'string' ? receipt.configSha256 : ''
    if (!isRegularFile(configPath) || expected.length === 0 || sha256File(configPath) !== expected) {
      return deniedPlan(true, 'config_modified')
    }
  }

  const paths = []
  const openspecDir = join(root, 'openspec')
  const skillsDir = join(root, '.agents', 'skills')
  if (existsEntry(openspecDir) && (receipt.createdOpenspecDir === true || isStandardSkeleton(root))) {
    paths.push(openspecDir)
  }

  const entries = Array.isArray(receipt.createdSkillEntries) ? receipt.createdSkillEntries : []
  for (const name of entries) {
    if (!isSafeEntryName(name)) continue
    paths.push(join(skillsDir, name))
  }
  if (receipt.createdTargetMarker === true) paths.push(join(skillsDir, '.openspec-target'))
  paths.push(join(root, ...RECEIPT_RELATIVE_PATH.split('/')))

  const existing = uniqueSafeExistingPaths(root, paths)
  return {
    allowed: true,
    recorded: true,
    reason: null,
    paths: existing,
    fileCount: countFiles(existing),
  }
}

function unrecordedUndoPlan(root) {
  const openspecDir = join(root, 'openspec')
  const skillsDir = join(root, '.agents', 'skills')
  const skillEntries = listOpenSpecSkillDirs(skillsDir).map(name => join(skillsDir, name))
  const marker = join(skillsDir, '.openspec-target')
  const hasMarker = existsEntry(marker)

  if (!existsEntry(openspecDir)) {
    return deniedPlan(false, 'not_initialized')
  }
  if (!isRealDirectory(openspecDir)) return deniedPlan(false, 'not_recorded_with_content')
  if (hasGeneratedUserContent(root)) return deniedPlan(false, 'user_content')

  const configPath = join(openspecDir, 'config.yaml')
  if (!existsEntry(configPath)) return deniedPlan(false, 'not_initialized')
  if (!isStandardConfig(configPath)) return deniedPlan(false, 'config_modified')
  if (!isStandardSkeleton(root)) return deniedPlan(false, 'not_recorded_with_content')

  const paths = [openspecDir, ...skillEntries]
  if (hasMarker) paths.push(marker)
  const existing = uniqueSafeExistingPaths(root, paths)
  return {
    allowed: true,
    recorded: false,
    reason: null,
    paths: existing,
    fileCount: countFiles(existing),
  }
}

function deniedPlan(recorded, reason) {
  return { allowed: false, recorded, reason, paths: [], fileCount: 0 }
}

function readReceipt(root) {
  const receiptPath = join(root, ...RECEIPT_RELATIVE_PATH.split('/'))
  let value
  try {
    value = JSON.parse(readFileSync(receiptPath, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR' || error instanceof SyntaxError) return null
    return null
  }
  if (value === null || typeof value !== 'object' || value.version !== 1) return null
  return value
}

function listOpenSpecSkillDirs(skillsDir) {
  let entries
  try {
    entries = readdirSync(skillsDir, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return []
    throw error
  }
  return entries
    .filter(entry => entry.name.startsWith('openspec') && entry.isDirectory())
    .map(entry => entry.name)
    .sort()
}

function hasGeneratedUserContent(root) {
  const openspecDir = join(root, 'openspec')
  if (!existsEntry(openspecDir)) return false
  if (!isRealDirectory(openspecDir)) return true
  return scanSpecs(join(openspecDir, 'specs')) || scanChanges(join(openspecDir, 'changes'))
}

function scanSpecs(dir) {
  if (!existsEntry(dir)) return false
  if (!isRealDirectory(dir)) return true
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return true
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (scanSpecs(join(dir, entry.name))) return true
      continue
    }
    if (entry.isFile() && entry.name === '.gitkeep') continue
    return true
  }
  return false
}

function scanChanges(dir) {
  if (!existsEntry(dir)) return false
  if (!isRealDirectory(dir)) return true
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return true
  }
  for (const entry of entries) {
    if (entry.isFile() && entry.name === '.gitkeep') continue
    if (!entry.isDirectory() || entry.name !== 'archive') return true
    if (scanArchive(join(dir, 'archive'))) return true
  }
  return false
}

function scanArchive(dir) {
  if (!isRealDirectory(dir)) return true
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return true
  }
  for (const entry of entries) {
    if (entry.isFile() && entry.name === '.gitkeep') continue
    return true
  }
  return false
}

function isStandardSkeleton(root) {
  if (!isRealDirectory(join(root, 'openspec'))) return false
  if (!sameEntries(join(root, 'openspec'), ['changes', 'config.yaml', 'specs'])) return false
  if (!isRegularFile(join(root, 'openspec', 'config.yaml'))) return false
  if (!isRealDirectory(join(root, 'openspec', 'specs'))) return false
  if (!sameEntries(join(root, 'openspec', 'specs'), ['.gitkeep'])) return false
  if (!isRegularFile(join(root, 'openspec', 'specs', '.gitkeep'))) return false
  if (!isRealDirectory(join(root, 'openspec', 'changes'))) return false
  if (!sameEntries(join(root, 'openspec', 'changes'), ['archive'])) return false
  if (!isRealDirectory(join(root, 'openspec', 'changes', 'archive'))) return false
  if (!sameEntries(join(root, 'openspec', 'changes', 'archive'), ['.gitkeep'])) return false
  return isRegularFile(join(root, 'openspec', 'changes', 'archive', '.gitkeep'))
}

function sameEntries(dir, expected) {
  let actual
  try {
    actual = readdirSync(dir).sort()
  } catch {
    return false
  }
  return actual.length === expected.length && actual.every((name, index) => name === expected[index])
}

function isStandardConfig(path) {
  if (!isRegularFile(path)) return false
  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return false
  }
  return sha256Text(text) === OPENSPEC_CONFIG_SHA256
    && OPENSPEC_CONFIG_FEATURE.split('\n').every(marker => text.includes(marker))
}

function sha256File(path) {
  try {
    return createHash('sha256').update(readFileSync(path)).digest('hex')
  } catch {
    return null
  }
}

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function existsEntry(path) {
  try {
    lstatSync(path)
    return true
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return false
    throw error
  }
}

function isSymbolicLink(path) {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

function isRegularFile(path) {
  try {
    return lstatSync(path).isFile()
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return false
    throw error
  }
}

function isRealDirectory(path) {
  try {
    return lstatSync(path).isDirectory()
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return false
    throw error
  }
}

function isSafeEntryName(name) {
  return typeof name === 'string' && name.length > 0 && name !== '.' && name !== '..'
    && !name.includes('/') && !name.includes('\\')
}

function uniqueSafeExistingPaths(root, paths) {
  const result = []
  const seen = new Set()
  for (const path of paths) {
    const safePath = safeExistingPath(root, path)
    if (safePath === null || seen.has(safePath)) continue
    seen.add(safePath)
    result.push(safePath)
  }
  return result
}

function safeExistingPath(root, candidate) {
  const absolutePath = isAbsolute(candidate) ? candidate : resolve(root, candidate)
  let stat
  try {
    stat = lstatSync(absolutePath)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return null
    return null
  }
  if (stat.isSymbolicLink()) return null
  let realPath
  try {
    realPath = realpathSync(absolutePath)
  } catch {
    return null
  }
  const rel = relative(root, realPath)
  if (rel.length === 0 || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null
  return realPath
}

function countFiles(paths) {
  let total = 0
  for (const path of paths) total += countPath(path)
  return total
}

function countPath(path) {
  let stat
  try {
    stat = lstatSync(path)
  } catch {
    return 0
  }
  if (stat.isFile() || stat.isSymbolicLink()) return 1
  if (!stat.isDirectory()) return 0
  let entries
  try {
    entries = readdirSync(path)
  } catch {
    return 0
  }
  let total = 0
  for (const name of entries) total += countPath(join(path, name))
  return total
}

function removeEmptyDirectory(root, dir, removed, failed) {
  let safePath
  try {
    safePath = safeExistingPath(root, dir)
  } catch (error) {
    failed.push({ path: dir, error: messageOf(error) })
    return
  }
  if (safePath === null) {
    if (!existsEntry(dir)) return
    failed.push({ path: dir, error: 'path is a symbolic link or escapes the target directory' })
    return
  }
  try {
    if (readdirSync(safePath).length !== 0) return
    rmdirSync(safePath)
    removed.push(safePath)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return
    failed.push({ path: safePath, error: messageOf(error) })
  }
}

function hasOpenspecSkill(skillsDir) {
  let entries
  try {
    entries = readdirSync(skillsDir, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    throw error
  }
  return entries.some(entry => entry.name.startsWith('openspec') && isFile(join(skillsDir, entry.name, 'SKILL.md')))
}

function isFile(path) {
  try {
    return statSync(path).isFile()
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    throw error
  }
}

function isExecutable(path) {
  try {
    if (!statSync(path).isFile()) return false
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

function absolute(path) {
  return isAbsolute(path) ? path : resolve(path)
}

function realpathOr(path) {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}
