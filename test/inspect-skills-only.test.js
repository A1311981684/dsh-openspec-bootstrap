import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inspect } from '../lib/openspec.js'
import { isolateHome, scratch } from './helpers.js'

test('inspect reports skills-only as uninitialized with project skills', t => {
  isolateHome(t)
  const root = scratch(t)
  const workspace = join(root, 'skills-only')
  mkdirSync(join(workspace, '.agents', 'skills', 'openspec-demo'), { recursive: true })
  writeFileSync(join(workspace, '.agents', 'skills', 'openspec-demo', 'SKILL.md'), '# demo\n')

  assert.deepEqual(inspect(workspace), {
    initialized: false,
    skills: { project: true, global: false },
    files: { config: false, skillsProject: true },
  })
})
