import assert from 'node:assert/strict'
import { existsSync, realpathSync } from 'node:fs'
import test from 'node:test'
import { resolveTarget } from '../lib/openspec.js'

test('resolveTarget uses the workspace directory when no .git exists', () => {
  // The sandbox places a synthetic .git at writable roots such as /tmp, so use
  // a real directory with no Git marker anywhere above it.
  const workspace = existsSync('/dev/shm') ? '/dev/shm' : '/'

  const result = resolveTarget(workspace)

  assert.equal(result.workspacePath, realpathSync(workspace))
  assert.equal(result.targetPath, realpathSync(workspace))
  assert.equal(result.viaGit, false)
  assert.equal(result.isRepoRoot, false)
})
