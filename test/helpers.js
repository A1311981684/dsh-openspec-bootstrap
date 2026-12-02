import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const FAKE = fileURLToPath(new URL('./fixtures/fake-openspec.sh', import.meta.url))
chmodSync(FAKE, 0o755)

export function createFakeShell({ sandboxMode = 'workspace-write' } = {}) {
  const calls = []
  return {
    calls,
    resolve(request) {
      return {
        command: request.command,
        workdir: request.workdir,
        timeoutMs: request.timeoutMs ?? 5_000,
        onExpiry: 'kill',
        stdoutMaxBytes: 64 * 1024,
        sandboxPolicy: request.sandboxPolicy,
      }
    },
    async execute(spec) {
      calls.push(spec)
      const result = await runFakeCommand(spec, sandboxMode)
      return {
        status: 'completed',
        exitCode: result.exitCode,
        signal: result.signal,
        done: Promise.resolve(),
        readOutput: () => ({ delta: '', lossy: false }),
        observed: {},
        kill: () => false,
        result: async () => result,
      }
    },
  }
}

export function createExecutionContext({
  shell,
  session,
  mode = 'workspace-write',
  workspaceRoot,
  approvalPolicy = 'never',
  approvalOverride,
} = {}) {
  const calls = { resolved: [], registered: [], disposed: 0 }
  const ctx = {
    shell: shell ?? createFakeShell({ sandboxMode: mode }),
    sessions: {
      get(id) {
        return session !== undefined && session.id === id ? session : undefined
      },
    },
    sandboxPolicy: {
      resolve(request = {}) {
        calls.resolved.push(request)
        return {
          mode,
          workspaceRoot: workspaceRoot ?? request.session?.header?.cwd ?? process.cwd(),
          ...(request.session === undefined ? {} : { sessionId: request.session.id }),
        }
      },
      registerWritableRoot(targetSession, directory) {
        calls.registered.push({ session: targetSession, directory })
        return () => { calls.disposed += 1 }
      },
    },
    approval: {
      overrideOf() {
        return approvalOverride
      },
      config: { policy: approvalPolicy },
    },
    logger: { error() {} },
  }
  return { ctx, calls }
}

export function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-openspec-bootstrap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

export function isolateHome(t) {
  const home = scratch(t)
  const previous = process.env.HOME
  process.env.HOME = home
  t.after(() => {
    if (previous === undefined) delete process.env.HOME
    else process.env.HOME = previous
  })
  return home
}

export const STANDARD_CONFIG = `schema: spec-driven

# Project context (optional)
# Add only constraints that should guide OpenSpec artifacts and workflows.
# Include constraints an agent cannot infer by reading the code.
# Keep general project documentation and discoverable codebase facts out.
# Example:
#   context: |
#     Designs and tasks must cover Windows, macOS, and Linux
#     Write all artifacts in Spanish

# Per-artifact rules (optional)
# Add custom rules for specific artifacts.
# Example:
#   rules:
#     proposal:
#       - Keep proposals under 500 words
#       - Always state what is out of scope
#     tasks:
#       - Break tasks into chunks of max 2 hours

# Per-operation guidance (optional)
# Add advisory guidance for how apply and archive work should be conducted.
# This is separate from artifact rules above.
# Example:
#   operations:
#     apply:
#       guidance:
#         - Keep test summaries concise
#     archive:
#       guidance:
#         - Summarize the archive outcome before finishing
`

export function makeConfigSkeleton(t) {
  const root = scratch(t)
  mkdirSync(join(root, 'openspec', 'specs'), { recursive: true })
  mkdirSync(join(root, 'openspec', 'changes', 'archive'), { recursive: true })
  writeFileSync(join(root, 'openspec', 'config.yaml'), STANDARD_CONFIG)
  writeFileSync(join(root, 'openspec', 'specs', '.gitkeep'), '')
  writeFileSync(join(root, 'openspec', 'changes', 'archive', '.gitkeep'), '')
  return root
}

export function makeSkeleton(t) {
  const root = makeConfigSkeleton(t)
  mkdirSync(join(root, '.agents', 'skills', 'openspec-demo'), { recursive: true })
  writeFileSync(join(root, '.agents', 'skills', 'openspec-demo', 'SKILL.md'), '# demo\n')
  writeFileSync(join(root, '.agents', 'skills', '.openspec-target'), 'dsh\n')
  return root
}

export function writeReceipt(root, overrides = {}) {
  const receipt = {
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    workspaceId: 'workspace-1',
    workspacePath: root,
    targetPath: root,
    createdOpenspecDir: true,
    createdAgentsDir: true,
    createdAgentsSkillsDir: true,
    createdSkillEntries: ['openspec-demo'],
    createdTargetMarker: true,
    configSha256: createHash('sha256').update(STANDARD_CONFIG, 'utf8').digest('hex'),
    ...overrides,
  }
  mkdirSync(join(root, '.agents', 'skills'), { recursive: true })
  writeFileSync(join(root, '.agents', 'skills', '.openspec-bootstrap.json'), `${JSON.stringify(receipt, null, 2)}\n`)
  return receipt
}

function runFakeCommand(spec, sandboxMode) {
  return new Promise((resolvePromise, reject) => {
    let child
    try {
      child = spawn('/bin/sh', ['-c', spec.command], {
        cwd: spec.workdir,
        env: { ...process.env, ...(spec.env ?? {}) },
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
      })
    } catch (error) {
      reject(error)
      return
    }

    let stdout = ''
    let stderr = ''
    let settled = false
    let timedOut = false
    let timer

    const finish = (exitCode, signal) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({
        exitCode,
        signal,
        timedOut,
        aborted: false,
        timeoutMs: spec.timeoutMs,
        stdout: { text: stdout, truncated: false },
        stderr: { text: stderr, truncated: false },
        sandbox: { mode: spec.sandboxPolicy?.mode ?? sandboxMode, denied: false },
      })
    }

    child.stdout.on('data', chunk => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', chunk => { stderr += chunk.toString('utf8') })
    child.on('error', error => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code, signal) => finish(typeof code === 'number' ? code : null, signal ?? null))

    timer = setTimeout(() => {
      timedOut = true
      try {
        if (process.platform !== 'win32' && child.pid !== undefined) process.kill(-child.pid, 'SIGKILL')
        else child.kill('SIGKILL')
      } catch {
        try { child.kill('SIGKILL') } catch { /* already gone */ }
      }
    }, Math.max(1, spec.timeoutMs))
    if (typeof timer.unref === 'function') timer.unref()
  })
}
