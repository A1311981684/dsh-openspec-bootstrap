import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inspect } from '../lib/openspec.js'
import { isolateHome, scratch } from './helpers.js'

test('inspect reports globally installed OpenSpec skills separately', t => {
  const home = isolateHome(t)
  const workspace = join(scratch(t), 'workspace')
  mkdirSync(workspace)
  mkdirSync(join(home, '.agents', 'skills', 'openspec-global'), { recursive: true })
  writeFileSync(join(home, '.agents', 'skills', 'openspec-global', 'SKILL.md'), '# global\n')

  assert.deepEqual(inspect(workspace), {
    initialized: false,
    skills: { project: false, global: true },
    files: { config: false, skillsProject: false },
  })
})
