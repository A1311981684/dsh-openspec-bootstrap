import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveApprovalPolicy } from '../index.js'

test('resolveApprovalPolicy prefers the session override, then config, then ask', () => {
  const session = { id: 'session-1' }

  assert.equal(resolveApprovalPolicy({
    approval: { overrideOf: () => 'never', config: { policy: 'ask' } },
  }, session), 'never')

  assert.equal(resolveApprovalPolicy({
    approval: { overrideOf: () => undefined, config: { policy: 'never' } },
  }, session), 'never')

  assert.equal(resolveApprovalPolicy({
    approval: { overrideOf: () => undefined, config: { policy: 'ask' } },
  }, session), 'ask')

  assert.equal(resolveApprovalPolicy({
    approval: { overrideOf: () => undefined, config: {} },
  }, session), 'ask')
})

test('resolveApprovalPolicy fails closed when approval is missing or override lookup throws', () => {
  const session = { id: 'session-1' }
  assert.equal(resolveApprovalPolicy({}, session), 'ask')
  assert.equal(resolveApprovalPolicy({
    approval: { overrideOf: () => { throw new Error('boom') }, config: { policy: 'never' } },
  }, session), 'ask')
})
