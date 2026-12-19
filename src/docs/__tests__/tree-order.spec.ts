import { describe, expect, it } from 'vitest'
import { adjacentIndex, dropHint, previewOrder, type TreeRow } from '@/views/admin/docs/treeOrder'
import { docSections, type DocCatalog } from '../api'

const catalog: DocCatalog = {
  entry: { id: 'help', name: '帮助', visibility: 'public', version: 1 },
  choices: ['public', 'admin'],
  canDeleteEntry: false,
  folders: [
    { id: 'a', parentId: null, title: '甲', sortOrder: 1, version: 2 },
    { id: 'sub', parentId: 'a', title: '子目录', sortOrder: 0, version: 0 },
    { id: 'b', parentId: null, title: '乙', sortOrder: 2, version: 3 },
  ],
  documents: [
    { id: 'first', title: '一', folderId: 'sub', version: 5, visibility: 'admin' },
    { id: 'second', title: '二', folderId: 'sub', version: 1, visibility: 'admin' },
    { id: 'last', title: '三', folderId: 'b', version: 3, visibility: 'public' },
  ],
}
const folder = (index: number, depth: number): TreeRow => ({
  kind: 'folder',
  item: catalog.folders[index],
  depth,
  open: true,
  expandable: true,
})
const doc = (index: number, depth: number): TreeRow => ({
  kind: 'document',
  item: catalog.documents[index],
  depth,
})
const rows: TreeRow[] = [folder(0, 0), folder(1, 1), doc(0, 2), doc(1, 2), folder(2, 0), doc(2, 1)]

describe('目录拖拽', () => {
  it('跨过已展开的子树排序，插入线和键盘移动都以同级目录为准', () => {
    expect(adjacentIndex(rows, 0, 1)).toBe(4)
    expect(adjacentIndex(rows, 1, 1)).toBe(-1)
    expect(adjacentIndex(rows, 3, -1)).toBe(2)
    const hint = dropHint('help', rows, 0, 4, true)!
    expect(hint.line).toBe(5)
    expect(hint.move).toEqual({
      kind: 'folder',
      id: 'a',
      version: 2,
      targetId: 'b',
      targetVersion: 3,
      position: 'after',
    })
    expect(docSections('help', previewOrder(catalog, hint.move)).map((s) => s.id)).toEqual([
      'b',
      'a',
    ])
    expect(dropHint('help', rows, 1, 4, true)).toBeUndefined()
  })
  it('按目标文档前后跨目录插入，只预览顺序和归属，保留服务端原值', () => {
    const hint = dropHint('help', rows, 2, 5, false)!
    const preview = previewOrder(catalog, hint.move)
    expect(preview.documents.filter((d) => d.folderId === 'b').map((d) => d.id)).toEqual([
      'first',
      'last',
    ])
    expect(preview.documents.find((d) => d.id === 'first')).toEqual({
      ...catalog.documents[0],
      folderId: 'b',
    })
    expect(catalog.documents[0].folderId).toBe('sub')
    expect(dropHint('help', rows, 2, 3, false)).toBeUndefined()
    expect(dropHint('help', rows, 2, 2, true)).toBeUndefined()
  })
  it('拖到目录末尾，拦截知识库一级目录和无效区域', () => {
    expect(dropHint('kb', rows, 2, 4, false)).toBeUndefined()
    expect(dropHint('help', rows, 2, -1, false)).toBeUndefined()
    const hint = dropHint('kb', rows, 5, 1, false)!
    expect(hint.move.position).toBe('inside')
    expect(
      previewOrder(catalog, hint.move)
        .documents.filter((d) => d.folderId === 'sub')
        .map((d) => d.id),
    ).toEqual(['first', 'second', 'last'])
  })
})
