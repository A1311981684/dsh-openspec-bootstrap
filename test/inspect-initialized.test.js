import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inspect } from '../lib/openspec.js'
import { isolateHome, scratch } from './helpers.js'

test('inspect reports config and project skills as initialized', t => {
  isolateHome(t)
  const root = scratch(t)
  const workspace = join(root, 'complete')
  mkdirSync(join(workspace, 'openspec'), { recursive: true })
  mkdirSync(join(workspace, '.agents', 'skills', 'openspec-demo'), { recursive: true })
  writeFileSync(join(workspace, 'openspec', 'config.yaml'), 'schema: 1\n')
  writeFileSync(join(workspace, '.agents', 'skills', 'openspec-demo', 'SKILL.md'), '# demo\n')

  assert.deepEqual(inspect(workspace), {
    initialized: true,
    skills: { project: true, global: false },
    files: { config: true, skillsProject: true },
  })
})
