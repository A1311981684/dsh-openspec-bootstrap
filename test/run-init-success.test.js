import assert from 'node:assert/strict'
import test from 'node:test'
import { runInit } from '../lib/openspec.js'
import { FAKE, scratch } from './helpers.js'

test('runInit reports a successful fake init', async t => {
  const cwd = scratch(t)
  const result = await runInit({
    binary: FAKE,
    cwd,
    timeoutMs: 5000,
    env: { ...process.env, OPENSPEC_FAKE_MODE: 'success' },
  })

  assert.equal(result.ok, true)
  assert.equal(result.exitCode, 0)
  assert.equal(result.timedOut, false)
  assert.match(result.stdout, /initialized/)
})
