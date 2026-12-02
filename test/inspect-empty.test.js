import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inspect } from '../lib/openspec.js'
import { isolateHome, scratch } from './helpers.js'

test('inspect reports an empty directory as uninitialized', t => {
  isolateHome(t)
  const root = scratch(t)
  const workspace = join(root, 'empty')
  mkdirSync(workspace)

  assert.deepEqual(inspect(workspace), {
    initialized: false,
    skills: { project: false, global: false },
    files: { config: false, skillsProject: false },
  })
})
