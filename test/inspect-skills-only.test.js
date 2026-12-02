import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inspect } from '../lib/openspec.js'
import { scratch } from './helpers.js'

test('inspect reports skills-only as partial', t => {
  const root = scratch(t)
  const workspace = join(root, 'skills-only')
  mkdirSync(join(workspace, '.agents', 'skills', 'openspec-demo'), { recursive: true })
  writeFileSync(join(workspace, '.agents', 'skills', 'openspec-demo', 'SKILL.md'), '# demo\n')

  assert.deepEqual(inspect(workspace), {
    initialized: false,
    partial: true,
    files: { config: false, skills: true },
  })
})
