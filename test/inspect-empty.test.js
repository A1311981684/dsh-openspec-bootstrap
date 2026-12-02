import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inspect } from '../lib/openspec.js'
import { scratch } from './helpers.js'

test('inspect reports an empty directory as neither initialized nor partial', t => {
  const root = scratch(t)
  const workspace = join(root, 'empty')
  mkdirSync(workspace)

  assert.deepEqual(inspect(workspace), {
    initialized: false,
    partial: false,
    files: { config: false, skills: false },
  })
})
