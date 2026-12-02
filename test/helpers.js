import { chmodSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const FAKE = fileURLToPath(new URL('./fixtures/fake-openspec.sh', import.meta.url))
chmodSync(FAKE, 0o755)

export function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-openspec-bootstrap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
