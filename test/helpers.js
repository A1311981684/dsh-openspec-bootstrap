import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const FAKE = fileURLToPath(new URL('./fixtures/fake-openspec.sh', import.meta.url))
chmodSync(FAKE, 0o755)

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
