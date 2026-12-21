// @vitest-environment happy-dom
import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import DocumentReferencePicker from '@/views/admin/docs/DocumentReferencePicker.vue'
import type { DocCatalog } from '../api'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/lib/request', () => ({ api: { get } }))

const catalog: DocCatalog = {
  entry: { id: 'help', name: '帮助中心', visibility: 'public', version: 1 },
  choices: ['public'],
  canDeleteEntry: false,
  folders: [{ id: 'root', title: '入门', parentId: null, sortOrder: 1, version: 1 }],
  documents: [
    { id: 'self', title: '当前文档', folderId: 'root', version: 1, visibility: 'public' },
    { id: 'guide', title: '配置指南', folderId: 'root', version: 1, visibility: 'public' },
  ],
}
const other = {
  ...catalog,
  entry: { ...catalog.entry, id: 'kb', name: '知识库' },
  documents: [{ ...catalog.documents[1], id: 'manual', visibility: 'admin' }],
}

it('只请求其他可读入口的目录，按路径筛选同名文档，中文组词确认不会插入', async () => {
  get.mockResolvedValueOnce({ data: other })
  const select = vi.fn()
  const app = createApp(DocumentReferencePicker, {
    currentId: 'self',
    catalog,
    entries: [catalog.entry, other.entry],
    onSelect: select,
  })
  app.mount(document.createElement('div'))
  try {
    const options = () => document.querySelectorAll('[role=option]')
    await vi.waitFor(() => expect(options()).toHaveLength(2))
    expect(get.mock.calls.map(([path]) => path)).toEqual(['/api/docs/kb'])
    const input = document.querySelector<HTMLInputElement>('[role=combobox]')!
    const key = (key: string, isComposing = false) =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key, isComposing, bubbles: true }))
    expect(document.querySelector('[aria-selected=true]')?.textContent).toContain('帮助中心')
    key('ArrowDown')
    await nextTick()
    expect(document.querySelector('[aria-selected=true]')?.textContent).toContain('知识库')
    input.value = '知识库 配置'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(options()).toHaveLength(1)
    expect(options()[0].textContent).toContain('管理员')
    key('Enter', true)
    expect(select).not.toHaveBeenCalled()
    key('Enter')
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'manual', title: '配置指南' }),
    )
  } finally {
    app.unmount()
  }
})
