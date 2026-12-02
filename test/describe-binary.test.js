import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import test from 'node:test'
import { describeBinary, findBinary } from '../lib/openspec.js'
import { isolateHome, scratch } from './helpers.js'

test('describeBinary reports a missing configured executable with searched locations', t => {
  const home = isolateHome(t)
  const configuredPath = '/nonexistent/openspec'

  assert.equal(findBinary(configuredPath), null)

  const description = describeBinary(configuredPath)
  assert.equal(description.ok, false)
  assert.equal(description.path, null)
  assert.ok(Array.isArray(description.searched))
  assert.ok(description.searched.length > 0)
  assert.ok(description.searched.includes(configuredPath))
  assert.ok(description.searched.includes(join(home, '.local', 'bin', 'openspec')))
})

test('describeBinary reports every PATH location and the local fallback', t => {
  const home = isolateHome(t)
  const first = join(scratch(t), 'bin-a')
  const second = join(scratch(t), 'bin-b')
  mkdirSync(first)
  mkdirSync(second)

  const previousPath = process.env.PATH
  process.env.PATH = [first, second].join(delimiter)
  t.after(() => {
    if (previousPath === undefined) delete process.env.PATH
    else process.env.PATH = previousPath
  })

  const description = describeBinary('')
  assert.equal(description.ok, false)
  assert.deepEqual(description.searched, [
    join(first, 'openspec'),
    join(second, 'openspec'),
    join(home, '.local', 'bin', 'openspec'),
  ])
})
