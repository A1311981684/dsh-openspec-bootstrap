import assert from 'node:assert/strict'
import test from 'node:test'
import { buildInitCommand, buildUndoCommand, buildVersionCommand, shellQuote } from '../lib/openspec.js'

test('shellQuote wraps plain, empty, spaced, and single-quoted values', () => {
  assert.equal(shellQuote(''), "''")
  assert.equal(shellQuote('openspec'), "'openspec'")
  assert.equal(shellQuote('/opt/Open Spec/bin/openspec'), "'/opt/Open Spec/bin/openspec'")
  assert.equal(shellQuote("a'b"), "'a'\"'\"'b'")
  assert.equal(shellQuote('$HOME`cmd`'), "'$HOME`cmd`'")
  assert.equal(shellQuote('line1\nline2'), "'line1\nline2'")
})

test('command builders keep fixed flags and quote every path', () => {
  assert.equal(
    buildInitCommand("/tmp/it's here/openspec"),
    "'/tmp/it'\"'\"'s here/openspec' init --tools dsh --scope project --no-animation",
  )
  assert.equal(buildVersionCommand('/tmp/openspec'), "'/tmp/openspec' --version")
  assert.equal(
    buildUndoCommand(['/tmp/a b', "/tmp/it's"]),
    "rm -rf -- '/tmp/a b' '/tmp/it'\"'\"'s'",
  )
})
