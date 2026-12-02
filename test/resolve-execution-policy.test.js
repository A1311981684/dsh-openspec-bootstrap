import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveExecutionPolicy } from '../index.js'

test('resolveExecutionPolicy uses the session policy and grants an outside target', () => {
  const session = { id: 'session-1' }
  const registrations = []
  const events = []
  let disposed = 0
  const ctx = {
    sandboxPolicy: {
      resolve(request = {}) {
        events.push('resolve')
        if (request.session !== undefined) assert.equal(request.session, session)
        const additionalWritableRoots = registrations.map(registration => registration.directory)
        return {
          mode: 'workspace-write',
          workspaceRoot: '/repo',
          ...(additionalWritableRoots.length === 0 ? {} : { additionalWritableRoots }),
        }
      },
      registerWritableRoot(targetSession, directory) {
        events.push('register')
        registrations.push({ targetSession, directory })
        return () => { disposed += 1 }
      },
    },
  }

  const inside = resolveExecutionPolicy(ctx, session, '/repo/packages/app')
  assert.equal(inside.source, 'session')
  assert.equal(inside.mode, 'workspace-write')
  assert.equal(inside.workspaceRoot, '/repo')
  assert.deepEqual(inside.grants, [])
  assert.deepEqual(events, ['resolve'])

  const outside = resolveExecutionPolicy(ctx, session, '/tmp/external')
  assert.equal(outside.source, 'session')
  assert.equal(outside.grants.length, 1)
  assert.deepEqual(events, ['resolve', 'resolve', 'register', 'resolve'])
  assert.deepEqual(registrations, [{ targetSession: session, directory: '/tmp/external' }])
  assert.deepEqual(outside.policy.additionalWritableRoots, ['/tmp/external'])
  outside.grants[0]()
  assert.equal(disposed, 1)
})

test('resolveExecutionPolicy scopes the deployment default to the target without a session', () => {
  let args = null
  const ctx = {
    sandboxPolicy: {
      resolve(...received) {
        args = received
        return { mode: 'danger-full-access', workspaceRoot: '/deployment-root' }
      },
    },
  }

  const result = resolveExecutionPolicy(ctx, undefined, '/tmp/target')

  assert.deepEqual(args, [])
  assert.equal(result.source, 'deployment')
  assert.deepEqual(result.policy, { mode: 'danger-full-access', workspaceRoot: '/tmp/target' })
  assert.equal(result.workspaceRoot, '/tmp/target')
  assert.deepEqual(result.grants, [])
})

test('resolveExecutionPolicy fails closed when the sandbox policy service is unavailable', () => {
  assert.throws(
    () => resolveExecutionPolicy({}, undefined, '/tmp/target'),
    error => error.code === 'sandbox_unavailable' && error.status === 503,
  )
})
