import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { performInit, performUndo } from '../index.js'
import { RECEIPT_RELATIVE_PATH, undoPlan } from '../lib/openspec.js'
import { FAKE, createExecutionContext, scratch } from './helpers.js'

test('a successful init writes a receipt that can undo its generated paths', async t => {
  const root = scratch(t)
  const previous = process.env.OPENSPEC_FAKE_MODE
  process.env.OPENSPEC_FAKE_MODE = 'success'
  t.after(() => {
    if (previous === undefined) delete process.env.OPENSPEC_FAKE_MODE
    else process.env.OPENSPEC_FAKE_MODE = previous
  })
  const { ctx } = createExecutionContext({ workspaceRoot: root })
  const settings = { openspecPath: FAKE, timeoutMs: 5000 }
  const result = await performInit(
    ctx,
    root,
    FAKE,
    settings,
    { workspaceId: 'workspace-1', workspacePath: root },
    undefined,
  )
  assert.equal(result.ok, true)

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

  const undone = await performUndo(ctx, root, settings, undefined)
  assert.deepEqual(undone.failed, [])
  assert.equal(existsSync(join(root, 'openspec')), false)
  assert.equal(existsSync(join(root, '.agents', 'skills', 'openspec-demo')), false)
  assert.equal(existsSync(receiptPath), false)
})
