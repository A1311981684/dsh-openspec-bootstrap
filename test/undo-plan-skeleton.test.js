import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { undoPlan } from '../lib/openspec.js'
import { makeSkeleton } from './helpers.js'

test('undoPlan accepts a receipt-less empty skeleton', t => {
  const root = makeSkeleton(t)
  const plan = undoPlan(root)

  assert.equal(plan.allowed, true)
  assert.equal(plan.recorded, false)
  assert.equal(plan.reason, null)
  assert.ok(plan.paths.includes(realpathSync(join(root, 'openspec'))))
  assert.ok(plan.paths.includes(realpathSync(join(root, '.agents', 'skills', 'openspec-demo'))))
  assert.ok(plan.paths.includes(realpathSync(join(root, '.agents', 'skills', '.openspec-target'))))
})
