import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inspect, undoPlan } from '../lib/openspec.js'
import { isolateHome, makeConfigSkeleton } from './helpers.js'

test('config with user content is initialized but cannot be undone', t => {
  isolateHome(t)
  const root = makeConfigSkeleton(t)
  mkdirSync(join(root, 'openspec', 'specs', 'billing'), { recursive: true })
  writeFileSync(join(root, 'openspec', 'specs', 'billing', 'spec.md'), '# Billing\n')

  const state = inspect(root)
  assert.equal(state.initialized, true)
  assert.equal(state.skills.project, false)

  const plan = undoPlan(root)
  assert.equal(plan.allowed, false)
  assert.equal(plan.reason, 'user_content')
})
