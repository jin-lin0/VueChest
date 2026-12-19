import { marked } from 'marked'

const documentId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function validMetadata({ id, title, sortOrder }) {
  return (
    typeof id === 'string' &&
    id.length <= 120 &&
    documentId.test(id) &&
    typeof title === 'string' &&
    Boolean(title.trim()) &&
    title.length <= 200 &&
    Number.isInteger(sortOrder) &&
    sortOrder >= 0
  )
}

export function validateDocsStructure({ collections, folders, documents }) {
  const entryIds = new Set(collections.map(({ id }) => id))
  const errors = []
  const foldersById = new Map(folders.map((folder) => [folder.id, folder]))
  const documentsById = new Map(documents.map((document) => [document.id, document]))
  if (foldersById.size !== folders.length) errors.push('目录标识重复')
  if (documentsById.size !== documents.length) errors.push('文档标识重复')

  for (const folder of folders) {
    const parent = foldersById.get(folder.parentId)
    if (!validMetadata(folder) || !entryIds.has(folder.collection)) {
      errors.push(`目录字段无效：${folder.id}`)
    }
    if (
      folder.parentId !== null &&
      (!parent || parent.parentId !== null || parent.collection !== folder.collection)
    ) {
      errors.push(`目录层级无效：${folder.id}`)
    }
  }

  for (const document of documents) {
    const { id, folderId, markdown } = document
    const folder = foldersById.get(folderId)
    if (!folder || (folder.collection === 'kb' && !folder.parentId))
      errors.push(`文档目录无效：${id}`)
    if (
      !validMetadata(document) ||
      typeof markdown !== 'string' ||
      !markdown.trim() ||
      Buffer.byteLength(markdown) > 1024 * 1024
    ) {
      errors.push(`文档字段无效：${id}`)
      continue
    }

    marked.walkTokens(marked.lexer(markdown, { gfm: true }), (token) => {
      if (token.type !== 'link') return
      if (/^\.\/[^/]+\.md(?:#|$)/.test(token.href)) {
        errors.push(`${id} 使用了文件路径链接：${token.href}`)
        return
      }
      if (!token.href.startsWith('/docs?')) return
      const { searchParams } = new URL(token.href, 'https://vuechest.invalid')
      const targetId = searchParams.get('doc')
      if (!targetId) return
      const target = documentsById.get(targetId)
      const targetCollection = target && foldersById.get(target.folderId)?.collection
      const linkedCollection = searchParams.get('tab') ?? 'help'
      if (targetCollection !== linkedCollection) errors.push(`${id} 的站内链接无效：${token.href}`)
    })
  }

  return errors
}
