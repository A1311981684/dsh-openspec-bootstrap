import assert from 'node:assert/strict'
import test from 'node:test'
import { runInit } from '../lib/openspec.js'
import { FAKE, scratch } from './helpers.js'

test('runInit kills a hung fake init after the timeout', async t => {
  const cwd = scratch(t)
  const started = Date.now()
  const result = await runInit({
    binary: FAKE,
    cwd,
    timeoutMs: 200,
    env: { ...process.env, OPENSPEC_FAKE_MODE: 'hang' },
  })

  assert.equal(result.ok, false)
  assert.equal(result.timedOut, true)
  assert.ok(Date.now() - started < 5000, 'timeout should settle promptly')
})
