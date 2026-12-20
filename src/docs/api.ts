import { api } from '@/lib/request'
import type { DocEntry, Visibility } from './access'
import type { DocItem, DocSection } from './types'

export type DocCollection = string

export function isDocCollection(value: unknown): value is DocCollection {
  return typeof value === 'string' && /^(?:help|kb|s-[a-f0-9]{14})$/.test(value)
}

export function isDocItemId(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length <= 120 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
  )
}

export function docManagementLocation(collection: DocCollection) {
  return { name: 'admin-docs', query: { tab: collection } }
}

export interface DocFolder {
  id: string
  parentId: string | null
  title: string
  sortOrder: number
  version: number
  canDelete?: boolean
}

export function canStoreDocuments(collection: DocCollection, folder: Pick<DocFolder, 'parentId'>) {
  return collection !== 'kb' || folder.parentId !== null
}

export interface DocSummary {
  id: string
  folderId: string
  title: string
  version: number
  readonly visibility: Visibility
}

export interface DocDetail extends DocSummary {
  markdown: string
}

export interface DocCatalog {
  canDeleteEntry: boolean
  entry: DocEntry
  choices: Visibility[]
  folders: DocFolder[]
  documents: DocSummary[]
}

export async function fetchDocCatalog(collection: DocCollection, signal?: AbortSignal) {
  const { data } = await api.get<{ data: DocCatalog }>(`/api/docs/${collection}`, { signal })
  return data
}

async function locateCollection(path: string, signal: AbortSignal) {
  try {
    const { data } = await api.get<{ data: { collection: string } }>(path, { signal })
    return isDocCollection(data.collection) ? data.collection : undefined
  } catch (cause) {
    if (cause instanceof Error && 'status' in cause && cause.status === 404) return undefined
    throw cause
  }
}

export async function locateDoc(id: string, signal: AbortSignal) {
  if (!isDocItemId(id)) return
  return locateCollection(`/api/docs/location/${id}`, signal)
}

export async function locateFolder(id: string, signal: AbortSignal) {
  if (!isDocItemId(id)) return
  return locateCollection(`/api/docs/admin/folders/${id}/location`, signal)
}

export async function fetchDoc(collection: DocCollection, id: string, signal?: AbortSignal) {
  const { data } = await api.get<{ data: DocDetail }>(
    `/api/docs/${collection}/${encodeURIComponent(id)}`,
    { signal },
  )
  return data
}

export function docEntryLocation(collection: DocCollection) {
  return { path: '/docs', query: { tab: collection } }
}

export function docLocation(id: string, heading?: string) {
  return {
    path: '/docs',
    query: { doc: id },
    hash: heading ? '#' + heading : '',
  }
}

export function docEditLocation(id: string) {
  return { name: 'admin-doc-edit', params: { id } }
}

export function docSections(collection: DocCollection, catalog: DocCatalog): DocSection[] {
  function children(parentId: string): DocItem[] {
    const documents = catalog.documents
      .filter((doc) => doc.folderId === parentId)
      .map(({ id, title, version, visibility }) => ({
        id,
        title,
        version,
        visibility,
        loadContent: async (signal?: AbortSignal) =>
          (await fetchDoc(collection, id, signal)).markdown,
      }))
    const folders = catalog.folders
      .filter((folder) => folder.parentId === parentId)
      .map(({ id, title }) => ({ id, title, children: children(id) }))
      .filter((folder) => folder.children.length > 0)
    return [...folders, ...documents]
  }

  return catalog.folders
    .filter((folder) => folder.parentId === null)
    .map(({ id, title }) => ({ id, title, items: children(id) }))
    .filter((section) => section.items.length > 0)
}
