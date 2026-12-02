import assert from 'node:assert/strict'
import { mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { resolveTarget } from '../lib/openspec.js'
import { scratch } from './helpers.js'

test('resolveTarget walks up to the nearest .git directory', t => {
  const root = scratch(t)
  const repo = join(root, 'repo')
  const nested = join(repo, 'src', 'feature')
  mkdirSync(join(repo, '.git'), { recursive: true })
  mkdirSync(nested, { recursive: true })

  const result = resolveTarget(nested)

  assert.equal(result.workspacePath, realpathSync(nested))
  assert.equal(result.targetPath, realpathSync(repo))
  assert.equal(result.viaGit, true)
  assert.equal(result.isRepoRoot, true)
})
