import { api } from '@/lib/request'
import type { DocItem, DocSection } from './types'

export type DocCollection = 'help' | 'kb'

export const docCollectionLabels: Record<DocCollection, string> = {
  help: '帮助中心',
  kb: '知识库',
}

export interface DocFolder {
  id: string
  parentId: string | null
  title: string
}

export interface DocSummary {
  id: string
  folderId: string
  title: string
  version: number
  readonly superAdminOnly: boolean
}

export interface DocDetail extends DocSummary {
  markdown: string
}

export interface DocCatalog {
  folders: DocFolder[]
  documents: DocSummary[]
}

export async function fetchDocCatalog(collection: DocCollection, signal?: AbortSignal) {
  const { data } = await api.get<{ data: DocCatalog }>(`/api/docs/${collection}`, {
    signal,
    auth: collection === 'kb',
  })
  return data
}

export async function fetchDoc(collection: DocCollection, id: string, signal?: AbortSignal) {
  const { data } = await api.get<{ data: DocDetail }>(
    `/api/docs/${collection}/${encodeURIComponent(id)}`,
    { signal, auth: collection === 'kb' },
  )
  return data
}

export function docLocation(collection: DocCollection, id?: string, heading?: string) {
  return {
    path: '/docs',
    query: { tab: collection === 'kb' ? 'kb' : undefined, doc: id },
    hash: heading ? '#' + heading : '',
  }
}

export function docEditLocation(collection: DocCollection, id: string) {
  return { name: 'admin-doc-edit', params: { collection, id } }
}

export function docSections(collection: DocCollection, catalog: DocCatalog): DocSection[] {
  function children(parentId: string): DocItem[] {
    const documents = catalog.documents
      .filter((doc) => doc.folderId === parentId)
      .map(({ id, title, version, superAdminOnly }) => ({
        id,
        title,
        version,
        superAdminOnly,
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
