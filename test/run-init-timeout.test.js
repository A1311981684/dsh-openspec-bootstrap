import assert from 'node:assert/strict'
import test from 'node:test'
import { performInit } from '../index.js'
import { FAKE, createExecutionContext, scratch } from './helpers.js'

test('performInit kills a hung fake init after the timeout', async t => {
  const cwd = scratch(t)
  const previous = process.env.OPENSPEC_FAKE_MODE
  process.env.OPENSPEC_FAKE_MODE = 'hang'
  t.after(() => {
    if (previous === undefined) delete process.env.OPENSPEC_FAKE_MODE
    else process.env.OPENSPEC_FAKE_MODE = previous
  })
  const { ctx } = createExecutionContext({ workspaceRoot: cwd })
  const started = Date.now()

  const result = await performInit(
    ctx,
    cwd,
    FAKE,
    { openspecPath: FAKE, timeoutMs: 200 },
    { workspaceId: 'workspace-1', workspacePath: cwd },
    undefined,
  )

  assert.equal(result.ok, false)
  assert.equal(result.timedOut, true)
  assert.ok(Date.now() - started < 5000, 'timeout should settle promptly')
})
