import assert from 'node:assert/strict'
import test from 'node:test'
import { runInit } from '../lib/openspec.js'
import { FAKE, scratch } from './helpers.js'

test('runInit reports a non-zero fake init', async t => {
  const cwd = scratch(t)
  const result = await runInit({
    binary: FAKE,
    cwd,
    timeoutMs: 5000,
    env: { ...process.env, OPENSPEC_FAKE_MODE: 'fail' },
  })

  assert.equal(result.ok, false)
  assert.equal(result.exitCode, 3)
  assert.equal(result.timedOut, false)
  assert.match(result.stderr, /simulated openspec failure/)
})
