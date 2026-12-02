import assert from 'node:assert/strict'
import test from 'node:test'
import { performInit } from '../index.js'
import { FAKE, createExecutionContext, scratch } from './helpers.js'

test('performInit reports a successful sandboxed fake init', async t => {
  const cwd = scratch(t)
  const previous = process.env.OPENSPEC_FAKE_MODE
  process.env.OPENSPEC_FAKE_MODE = 'success'
  t.after(() => {
    if (previous === undefined) delete process.env.OPENSPEC_FAKE_MODE
    else process.env.OPENSPEC_FAKE_MODE = previous
  })
  const { ctx } = createExecutionContext({ workspaceRoot: cwd })

  const result = await performInit(
    ctx,
    cwd,
    FAKE,
    { openspecPath: FAKE, timeoutMs: 5000 },
    { workspaceId: 'workspace-1', workspacePath: cwd },
    undefined,
  )

  assert.equal(result.ok, true)
  assert.equal(result.exitCode, 0)
  assert.equal(result.timedOut, false)
  assert.match(result.stdout, /initialized/)
  assert.equal(result.sandbox.mode, 'workspace-write')
})
