/** Pure OpenSpec discovery, inspection, version, and initialization helpers. */

import { spawn } from 'node:child_process'
import { accessSync, constants, lstatSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path'

const MAX_OUTPUT_BYTES = 64 * 1024
const VERSION_CACHE_TTL_MS = 5 * 60 * 1000
const versionCache = new Map()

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
 * Inspect the two independently generated OpenSpec surfaces.
 *
 * @param {string} targetPath - repository root or standalone workspace.
 * @returns {{initialized: boolean, partial: boolean, files: {config: boolean, skills: boolean}}}
 */
export function inspect(targetPath) {
  const root = realpathSync(resolve(targetPath))
  const config = isFile(join(root, 'openspec', 'config.yaml'))
  const skills = hasOpenspecSkill(join(root, '.agents', 'skills'))
  return {
    initialized: config && skills,
    partial: config !== skills,
    files: { config, skills },
  }
}

/**
 * Find the OpenSpec executable.
 *
 * A non-empty configured path is authoritative and is not silently replaced
 * by another binary, so a bad configuration produces a visible error. Only
 * the default (empty) configuration walks PATH and then ~/.local/bin.
 *
 * @param {string} configuredPath - plugin configuration, empty by default.
 * @returns {string | null} absolute real path, or null when unavailable.
 */
export function findBinary(configuredPath) {
  if (typeof configuredPath === 'string' && configuredPath.length > 0) {
    const candidate = absolute(configuredPath)
    return isExecutable(candidate) ? realpathOr(candidate) : null
  }
  const pathValue = process.env.PATH ?? ''
  for (const segment of pathValue.split(delimiter)) {
    if (segment.length === 0) continue
    const candidate = join(segment, 'openspec')
    if (isExecutable(candidate)) return realpathOr(candidate)
  }
  const local = join(homedir(), '.local', 'bin', 'openspec')
  return isExecutable(local) ? realpathOr(local) : null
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
