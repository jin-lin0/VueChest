import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export function readDocsSnapshot() {
  const input = process.argv.slice(2).find((arg) => !arg.startsWith('--'))
  const server = resolve(import.meta.dirname, '../../../VueChestServer')
  const json = input
    ? readFileSync(input === '-' ? 0 : input, 'utf8')
    : execFileSync(process.execPath, [resolve(server, 'scripts/export-docs.js')], {
        cwd: server,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      })
  const snapshot = JSON.parse(json)
  if (
    !Array.isArray(snapshot.collections) ||
    !Array.isArray(snapshot.folders) ||
    !Array.isArray(snapshot.documents)
  ) {
    throw new Error('文档快照必须包含 collections、folders 和 documents')
  }
  return snapshot
}

export function docsByCategory(snapshot, category) {
  const roots = new Set(
    snapshot.folders
      .filter(({ id, parentId }) => !parentId && id === 'kb-' + category)
      .map(({ id }) => id),
  )
  const folderIds = new Set(
    snapshot.folders.filter(({ parentId }) => roots.has(parentId)).map(({ id }) => id),
  )
  return snapshot.documents.filter(({ folderId }) => folderIds.has(folderId))
}
