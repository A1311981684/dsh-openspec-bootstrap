import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inspect } from '../lib/openspec.js'
import { isolateHome, scratch } from './helpers.js'

test('inspect reports config-only as initialized without project skills', t => {
  isolateHome(t)
  const root = scratch(t)
  const workspace = join(root, 'config-only')
  mkdirSync(join(workspace, 'openspec'), { recursive: true })
  writeFileSync(join(workspace, 'openspec', 'config.yaml'), 'schema: 1\n')

  assert.deepEqual(inspect(workspace), {
    initialized: true,
    skills: { project: false, global: false },
    files: { config: true, skillsProject: false },
  })
})
