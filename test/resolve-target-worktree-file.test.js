import assert from 'node:assert/strict'
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { resolveTarget } from '../lib/openspec.js'
import { scratch } from './helpers.js'

test('resolveTarget treats a .git file as a worktree marker', t => {
  const root = scratch(t)
  const worktree = join(root, 'worktree')
  const nested = join(worktree, 'packages', 'app')
  mkdirSync(nested, { recursive: true })
  writeFileSync(join(worktree, '.git'), 'gitdir: /tmp/elsewhere/.git/worktrees/worktree\n')

  const result = resolveTarget(nested)

  assert.equal(result.targetPath, realpathSync(worktree))
  assert.equal(result.viaGit, true)
})
