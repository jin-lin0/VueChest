import { api } from '@/lib/request'
import { canStoreDocuments, type DocCatalog, type DocFolder, type DocSummary } from '@/docs/api'
import type { Visibility } from '@/docs/access'

export type TransferSource =
  | { kind: 'folder'; item: DocFolder }
  | { kind: 'document'; item: DocSummary }

function revision({ id, version }: DocFolder | DocSummary) {
  return { id, version }
}

export function transferScope(source: TransferSource, catalog: DocCatalog) {
  if (source.kind === 'document') return { children: [], documents: [source.item] }
  const children = catalog.folders.filter((folder) => folder.parentId === source.item.id)
  const ids = new Set([source.item.id, ...children.map((child) => child.id)])
  return { children, documents: catalog.documents.filter((doc) => ids.has(doc.folderId)) }
}

export function transferLocations(
  source: TransferSource,
  scope: ReturnType<typeof transferScope>,
  target: DocCatalog,
) {
  const { folders, entry } = target
  const roots = folders.filter((folder) => folder.parentId === null)
  if (source.kind === 'document') {
    return roots.flatMap((root) => {
      const children = folders
        .filter((folder) => folder.parentId === root.id)
        .map((folder) => ({ value: folder.id, label: root.title + ' / ' + folder.title }))
      if (canStoreDocuments(entry.id, root)) children.unshift({ value: root.id, label: root.title })
      return children
    })
  }
  const options = scope.children.length
    ? []
    : roots.map((folder) => ({ value: folder.id, label: folder.title }))
  const hasDirectDocs = scope.documents.some((doc) => doc.folderId === source.item.id)
  if (!hasDirectDocs || canStoreDocuments(entry.id, { parentId: null })) {
    options.unshift({ value: '', label: '一级目录' })
  }
  return options
}

export function transferCommand(
  source: TransferSource,
  catalog: DocCatalog,
  target: DocCatalog,
  folder: DocFolder | null,
) {
  const command = {
    ...revision(source.item),
    entryVersion: catalog.entry.version,
    destination: {
      collection: target.entry.id,
      entryVersion: target.entry.version,
      folder: folder ? revision(folder) : null,
    },
  }
  if (source.kind === 'document') return { ...command, kind: source.kind }
  const { children, documents } = transferScope(source, catalog)
  return {
    ...command,
    kind: source.kind,
    children: children.map(revision),
    documents: documents.map(revision),
  }
}

type TransferReply =
  | { status: 'confirm'; changes: { visibility: Visibility; count: number }[] }
  | { status: 'moved'; id: string; kind: string; collection: string; folderId: string | null }

export async function transfer(
  collection: string,
  command: ReturnType<typeof transferCommand>,
  confirmExpansion = false,
) {
  const { data } = await api.put<{ data: TransferReply }>(
    '/api/docs/admin/transfer/' + collection,
    {
      ...command,
      confirmExpansion,
    },
  )
  if (data.status === 'confirm' && !confirmExpansion && data.changes.length) return data
  if (
    data.status !== 'moved' ||
    data.id !== command.id ||
    data.kind !== command.kind ||
    data.collection !== command.destination.collection ||
    data.folderId !== (command.destination.folder?.id ?? null)
  )
    throw new Error('移动结果与目标位置不一致，请刷新核对')
  return data
}
