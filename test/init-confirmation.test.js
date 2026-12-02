import assert from 'node:assert/strict'
import test from 'node:test'
import { apply } from '../index.js'

test('init returns 412 under ask approval and confirmed:false without invoking the shell', async () => {
  let shellCalls = 0
  const routes = new Map()
  const ctx = {
    effect: callback => callback(),
    connection: {
      requestRejection: () => undefined,
      fetch: {
        register(route) {
          routes.set(route.path, route.fetch)
          return () => {}
        },
      },
    },
    workspaceRegistry: { get: () => ({ workspaceId: 'workspace-1', path: '/tmp/workspace' }) },
    sessions: { get: () => ({ id: 'session-1' }) },
    approval: { overrideOf: () => 'ask', config: { policy: 'never' } },
    sandboxPolicy: {
      resolve: () => ({ mode: 'workspace-write', workspaceRoot: '/tmp/workspace' }),
    },
    shell: {
      resolve: () => { shellCalls += 1 },
      execute: async () => { shellCalls += 1 },
    },
    logger: { error() {} },
  }
  apply(ctx, { openspecPath: '', timeoutMs: 5000 })
  const request = new Request('http://localhost/api/openspec-bootstrap/init', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ workspaceId: 'workspace-1', sessionId: 'session-1', confirmed: false }),
  })

  const response = await routes.get('/api/openspec-bootstrap/init')(request)
  const body = await response.json()

  assert.equal(response.status, 412)
  assert.deepEqual(body, {
    ok: false,
    error: { code: 'confirmation_required', message: '需要用户确认' },
  })
  assert.equal(shellCalls, 0)
})
