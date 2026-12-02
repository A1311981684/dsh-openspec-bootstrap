import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { performUndo } from '../index.js'
import { RECEIPT_RELATIVE_PATH, undoPlan } from '../lib/openspec.js'
import { STANDARD_CONFIG, createExecutionContext, makeSkeleton, scratch, writeReceipt } from './helpers.js'

test('undo removes receipt paths and preserves user-created files', async t => {
  const root = scratch(t)
  mkdirSync(join(root, 'openspec', 'specs'), { recursive: true })
  mkdirSync(join(root, 'openspec', 'changes', 'archive'), { recursive: true })
  mkdirSync(join(root, '.agents', 'skills', 'openspec-demo'), { recursive: true })
  mkdirSync(join(root, '.agents', 'skills', 'user-skill'), { recursive: true })
  writeFileSync(join(root, 'openspec', 'config.yaml'), STANDARD_CONFIG)
  writeFileSync(join(root, 'openspec', 'specs', '.gitkeep'), '')
  writeFileSync(join(root, 'openspec', 'changes', 'archive', '.gitkeep'), '')
  writeFileSync(join(root, '.agents', 'skills', 'openspec-demo', 'SKILL.md'), '# demo\n')
  writeFileSync(join(root, '.agents', 'skills', '.openspec-target'), 'dsh\n')
  writeFileSync(join(root, '.agents', 'skills', 'user-skill', 'SKILL.md'), '# user\n')
  writeFileSync(join(root, 'app.js'), 'console.log("keep")\n')
  writeReceipt(root)

  const plan = undoPlan(root)
  assert.equal(plan.allowed, true)
  assert.equal(plan.recorded, true)

  const { ctx } = createExecutionContext({ workspaceRoot: root })
  const result = await performUndo(ctx, root, { timeoutMs: 5000 }, undefined)

  assert.deepEqual(result.failed, [])
  assert.equal(existsSync(join(root, 'openspec')), false)
  assert.equal(existsSync(join(root, '.agents', 'skills', 'openspec-demo')), false)
  assert.equal(existsSync(join(root, '.agents', 'skills', '.openspec-target')), false)
  assert.equal(existsSync(join(root, ...RECEIPT_RELATIVE_PATH.split('/'))), false)
  assert.equal(existsSync(join(root, '.agents', 'skills', 'user-skill', 'SKILL.md')), true)
  assert.equal(existsSync(join(root, 'app.js')), true)
})

test('undo reports a sandbox denial without retrying the removal command', async t => {
  const root = makeSkeleton(t)
  writeReceipt(root)

  let executions = 0
  const shell = {
    resolve(request) {
      return request
    },
    async execute() {
      executions += 1
      return {
        result: async () => ({
          exitCode: 1,
          timedOut: false,
          stdout: { text: 'rm blocked' },
          stderr: { text: 'sandbox denied' },
          sandbox: { mode: 'workspace-write', denied: true },
        }),
      }
    },
  }
  const { ctx } = createExecutionContext({ shell, workspaceRoot: root })
  const result = await performUndo(ctx, root, { timeoutMs: 5000 }, undefined)

  assert.equal(executions, 1)
  assert.equal(result.ok, false)
  assert.equal(result.stdout, 'rm blocked')
  assert.equal(result.stderr, 'sandbox denied')
  assert.deepEqual(result.sandbox, { mode: 'workspace-write', denied: true })
  assert.ok(result.failed.length > 0)
  assert.equal(result.reason, null)
})
