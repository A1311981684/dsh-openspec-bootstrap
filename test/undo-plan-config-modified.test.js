import assert from 'node:assert/strict'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { undoPlan } from '../lib/openspec.js'
import { makeSkeleton } from './helpers.js'

test('undoPlan refuses a modified config.yaml', t => {
  const root = makeSkeleton(t)
  appendFileSync(join(root, 'openspec', 'config.yaml'), '\n# user edit\n')

  assert.deepEqual(undoPlan(root), {
    allowed: false,
    recorded: false,
    reason: 'config_modified',
    paths: [],
    fileCount: 0,
  })
})
