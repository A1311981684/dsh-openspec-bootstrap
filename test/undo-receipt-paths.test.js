import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { RECEIPT_RELATIVE_PATH, undo, undoPlan } from '../lib/openspec.js'
import { STANDARD_CONFIG, scratch, writeReceipt } from './helpers.js'

test('undo removes receipt paths and preserves user-created files', t => {
  const root = scratch(t)
  mkdirSync(join(root, 'openspec', 'specs'), { recursive: true })
  mkdirSync(join(root, 'openspec', 'changes', 'archive'), { recursive: true })
  mkdirSync(join(root, '.agents', 'skills', 'openspec-demo'), { recursive: true })
  mkdirSync(join(root, '.agents', 'skills', 'user-skill'), { recursive: true })
  writeFileSync(join(root, 'openspec', 'config.yaml'), STANDARD_CONFIG)
  writeFileSync(join(root, 'openspec', 'specs', '.gitkeep'), '')
  writeFileSync(join(root, 'openspec', 'changes', 'archive', '.gitkeep'), '')
  writeFileSync(join(root, '.agents', 'skills', 'openspec-demo', 'SKILL.md'), '# demo\n')
  writeFileSync(join(root, '.agents', 'skills', '.openspec-target'), 'dsh\n')
  writeFileSync(join(root, '.agents', 'skills', 'user-skill', 'SKILL.md'), '# user\n')
  writeFileSync(join(root, 'app.js'), 'console.log("keep")\n')
  writeReceipt(root)

  const plan = undoPlan(root)
  assert.equal(plan.allowed, true)
  assert.equal(plan.recorded, true)

  const result = undo(root)

  assert.deepEqual(result.failed, [])
  assert.equal(existsSync(join(root, 'openspec')), false)
  assert.equal(existsSync(join(root, '.agents', 'skills', 'openspec-demo')), false)
  assert.equal(existsSync(join(root, '.agents', 'skills', '.openspec-target')), false)
  assert.equal(existsSync(join(root, ...RECEIPT_RELATIVE_PATH.split('/'))), false)
  assert.equal(existsSync(join(root, '.agents', 'skills', 'user-skill', 'SKILL.md')), true)
  assert.equal(existsSync(join(root, 'app.js')), true)
})
