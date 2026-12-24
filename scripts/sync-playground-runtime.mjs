#!/usr/bin/env node
// No runtime downloads occur during build. Vendored bytes are checked first;
// explicit sync downloads only the exact digests recorded in the manifest.
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, mkdtemp, rm, copyFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../frontend/public/playground-runtime/', import.meta.url))
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'))
const checkOnly = process.argv.includes('--check')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const temporary = checkOnly ? null : await mkdtemp(path.join(tmpdir(), 'yy-esp-runtime-'))

try {
  for (const entry of manifest.files) {
    if (!/^[\w./-]+$/.test(entry.path) || entry.path.split('/').includes('..')) throw new Error(`Unsafe asset path: ${entry.path}`)
    let bytes
    if (checkOnly) bytes = await readFile(path.join(root, entry.path))
    else {
      const response = await fetch(entry.url, { signal: AbortSignal.timeout(60000) })
      if (!response.ok) throw new Error(`${entry.path}: HTTP ${response.status}`)
      bytes = Buffer.from(await response.arrayBuffer())
    }
    if (bytes.length !== entry.bytes || sha256(bytes) !== entry.sha256) {
      throw new Error(`${entry.path}: checksum mismatch; no files were replaced. Review the upstream release before changing the manifest.`)
    }
    if (temporary) {
      await mkdir(path.dirname(path.join(temporary, entry.path)), { recursive: true })
      await writeFile(path.join(temporary, entry.path), bytes)
    }
    console.log(`Verified ${entry.path} (${bytes.length} bytes)`)
  }
  // Verify the entire release before replacing any runtime file.
  if (temporary) {
    for (const entry of manifest.files) {
      await mkdir(path.dirname(path.join(root, entry.path)), { recursive: true })
      await copyFile(path.join(temporary, entry.path), path.join(root, entry.path))
    }
  }
} finally {
  if (temporary) await rm(temporary, { recursive: true, force: true })
}
