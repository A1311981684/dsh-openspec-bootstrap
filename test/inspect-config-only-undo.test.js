import assert from 'node:assert/strict'
import test from 'node:test'
import { inspect, undoPlan } from '../lib/openspec.js'
import { isolateHome, makeConfigSkeleton } from './helpers.js'

test('config-only empty skeleton is initialized and undoable', t => {
  isolateHome(t)
  const root = makeConfigSkeleton(t)

  const state = inspect(root)
  assert.equal(state.initialized, true)
  assert.equal(state.skills.project, false)
  assert.equal(state.skills.global, false)
  assert.equal(state.files.config, true)
  assert.equal(state.files.skillsProject, false)

  const plan = undoPlan(root)
  assert.equal(plan.allowed, true)
  assert.equal(plan.recorded, false)
  assert.equal(plan.reason, null)
})
