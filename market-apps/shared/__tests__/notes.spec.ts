// @vitest-environment happy-dom
import { it, expect } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useNotesStore } from '../../notes/src/store'
import { mergeNotes } from '../../ai-notes/src/sync'
import { canApply, type Suggestion } from '../../ai-notes/src/suggestion'
it('AI 结果仅允许应用到未修改的源笔记', () => {
  const original = { title: '测试', body: '原文' }
  const proposal: Suggestion = { noteId: 'a', original, field: 'body', text: '新内容' }
  expect(canApply(proposal, 'b', original)).toBe(false)
  expect(canApply(proposal, 'a', { ...original, body: '改动' })).toBe(false)
  expect(canApply(proposal, 'a', original)).toBe(true)
})
it('切换笔记保留草稿，恢复历史版本可再次撤销', () => {
  setActivePinia(createPinia())
  const store = useNotesStore()
  store.create()
  store.change({ content: '初稿' })
  const id = store.selected!.id
  store.select(null)
  store.select(id)
  store.change({ content: '修订' })
  store.change(store.selected!.versions![0], true)
  expect(store.selected!.content).toBe('初稿')
  expect(store.selected!.versions![0].content).toBe('修订')
})

it('重连时保留云端新笔记，离线删除不复活，冲突时保留本机副本', () => {
  const local = { id: 'a', title: '本机', body: '离线编辑', updatedAt: 2 }
  const newer = { ...local, title: '云端', updatedAt: 4 }
  const extra = { ...local, id: 'other' }
  const removed = { ...local, id: 'delete' }
  const merged = mergeNotes(
    [newer, extra, removed],
    [local],
    new Map([
      ['a', 2],
      ['delete', 3],
    ]),
  )
  expect(merged.map((n) => n.title)).toEqual(['云端', '本机', '本机 · 本机副本'])
  expect(merged.map((n) => n.id)).not.toContain('delete')
  expect(merged[2]?.id).not.toBe('a')
})
