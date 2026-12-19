import { canStoreDocuments, type DocCatalog, type DocFolder, type DocSummary } from '@/docs/api'

export type TreeRow =
  | { kind: 'folder'; item: DocFolder; depth: number; open: boolean; expandable: boolean }
  | { kind: 'document'; item: DocSummary; depth: number }

export type TreeMove = {
  id: string
  version: number
  targetId: string
  targetVersion: number
} & (
  | { kind: 'folder'; position: 'before' | 'after' }
  | { kind: 'document'; position: 'before' | 'after' | 'inside' }
)

export type DropHint = { move: TreeMove; line: number; depth: number }

// 松手后只预览树的展示位置，编辑器和版本仍以服务端读回的目录为准。
export function previewOrder(catalog: DocCatalog, move: TreeMove): DocCatalog {
  const insert = <T extends { id: string }>(rows: T[], source: T) => {
    const remaining = rows.filter((row) => row.id !== source.id)
    const target =
      move.position === 'inside'
        ? remaining.length
        : remaining.findIndex((row) => row.id === move.targetId)
    if (target < 0) return rows
    remaining.splice(target + (move.position === 'after' ? 1 : 0), 0, source)
    return remaining
  }
  if (move.kind === 'folder') {
    const source = catalog.folders.find((folder) => folder.id === move.id)
    return source ? { ...catalog, folders: insert(catalog.folders, source) } : catalog
  }
  const source = catalog.documents.find((doc) => doc.id === move.id)
  const folderId =
    move.position === 'inside'
      ? move.targetId
      : catalog.documents.find((doc) => doc.id === move.targetId)?.folderId
  return source && folderId
    ? { ...catalog, documents: insert(catalog.documents, { ...source, folderId }) }
    : catalog
}

function parent(row: TreeRow) {
  return row.kind === 'folder' ? row.item.parentId : row.item.folderId
}

export function adjacentIndex(rows: TreeRow[], index: number, direction: 1 | -1) {
  const source = rows[index]
  for (let i = index + direction; rows[i]; i += direction) {
    const row = rows[i]
    if (row.depth < source.depth) break
    if (row.kind === source.kind && parent(row) === parent(source)) return i
  }
  return -1
}

// 目录整棵子树一起移动。插入线应落在其最后一行下方，不能画进子目录里。
export function dropHint(
  collection: string,
  rows: TreeRow[],
  from: number,
  to: number,
  after: boolean,
): DropHint | undefined {
  const source = rows[from]
  if (!source || !rows[to]) return
  if (source.kind === 'folder') {
    while (to > 0 && rows[to].depth > source.depth) {
      to--
      after = true
    }
  }
  const target = rows[to]
  if (from === to) return
  const ids = {
    id: source.item.id,
    version: source.item.version,
    targetId: target.item.id,
    targetVersion: target.item.version,
  }
  if (source.kind === 'document' && target.kind === 'folder') {
    if (!canStoreDocuments(collection, target.item)) return
    if (target.item.id === source.item.folderId && adjacentIndex(rows, from, 1) < 0) return
    return { move: { ...ids, kind: 'document', position: 'inside' }, line: to, depth: target.depth }
  }
  if (
    source.kind !== target.kind ||
    (source.kind === 'folder' && parent(source) !== parent(target))
  )
    return
  if (adjacentIndex(rows, from, after ? -1 : 1) === to) return
  let line = to
  if (after) {
    while (rows[line + 1]?.depth > target.depth) line++
  }
  return {
    move: { ...ids, kind: source.kind, position: after ? 'after' : 'before' },
    line,
    depth: target.depth,
  }
}
