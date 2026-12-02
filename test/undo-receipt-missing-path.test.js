import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { RECEIPT_RELATIVE_PATH, undo, undoPlan } from '../lib/openspec.js'
import { scratch, writeReceipt } from './helpers.js'

test('undo skips receipt paths that no longer exist', t => {
  const root = scratch(t)
  mkdirSync(join(root, '.agents', 'skills'), { recursive: true })
  writeReceipt(root, {
    createdOpenspecDir: true,
    createdAgentsDir: false,
    createdAgentsSkillsDir: false,
    createdSkillEntries: ['openspec-gone'],
    createdTargetMarker: false,
    configSha256: '',
  })

  const plan = undoPlan(root)
  assert.equal(plan.allowed, true)
  assert.equal(plan.recorded, true)

  const result = undo(root)

  assert.deepEqual(result.failed, [])
  assert.equal(existsSync(join(root, 'openspec')), false)
  assert.equal(existsSync(join(root, ...RECEIPT_RELATIVE_PATH.split('/'))), false)
})
