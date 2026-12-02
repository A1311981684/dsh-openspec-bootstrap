import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  RECEIPT_RELATIVE_PATH,
  captureInitState,
  runInit,
  undo,
  undoPlan,
  writeInitReceipt,
} from '../lib/openspec.js'
import { FAKE, scratch } from './helpers.js'

test('a successful init writes a receipt that can undo its generated paths', async t => {
  const root = scratch(t)
  const before = captureInitState(root)
  const result = await runInit({
    binary: FAKE,
    cwd: root,
    timeoutMs: 5000,
    env: { ...process.env, OPENSPEC_FAKE_MODE: 'success' },
  })
  assert.equal(result.ok, true)

  writeInitReceipt(root, {
    workspaceId: 'workspace-1',
    workspacePath: root,
    before,
  })
  const receiptPath = join(root, ...RECEIPT_RELATIVE_PATH.split('/'))
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'))
  assert.equal(receipt.version, 1)
  assert.equal(receipt.workspaceId, 'workspace-1')
  assert.equal(receipt.createdOpenspecDir, true)
  assert.deepEqual(receipt.createdSkillEntries, ['openspec-demo'])
  assert.equal(receipt.createdTargetMarker, false)
  assert.match(receipt.configSha256, /^[a-f0-9]{64}$/)

  const plan = undoPlan(root)
  assert.equal(plan.allowed, true)
  assert.equal(plan.recorded, true)

  const undone = undo(root)
  assert.deepEqual(undone.failed, [])
  assert.equal(existsSync(join(root, 'openspec')), false)
  assert.equal(existsSync(join(root, '.agents', 'skills', 'openspec-demo')), false)
  assert.equal(existsSync(receiptPath), false)
})
