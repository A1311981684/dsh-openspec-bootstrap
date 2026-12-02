import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { undoPlan } from '../lib/openspec.js'
import { makeSkeleton } from './helpers.js'

test('undoPlan refuses a skeleton containing real spec files', t => {
  const root = makeSkeleton(t)
  mkdirSync(join(root, 'openspec', 'specs', 'billing'), { recursive: true })
  writeFileSync(join(root, 'openspec', 'specs', 'billing', 'spec.md'), '# Billing\n')

  assert.deepEqual(undoPlan(root), {
    allowed: false,
    recorded: false,
    reason: 'user_content',
    paths: [],
    fileCount: 0,
  })
})
