export interface Note {
  id: string
  title: string
  body: string
  updatedAt: number
}

export function newId() {
  return 'n_' + crypto.randomUUID()
}

// 只合并本机尚未同步的条目。已从本机删除的条目用删除时间判断云端是否有更新。
export function mergeNotes(remote: Note[], local: Note[], pending: Map<string, number>) {
  const merged = new Map(remote.map((n) => [n.id, n]))
  const drafts = new Map(local.map((n) => [n.id, n]))
  for (const [id, changedAt] of pending) {
    const existing = merged.get(id)
    const note = drafts.get(id)
    if (!note) {
      if (existing && existing.updatedAt <= changedAt) merged.delete(id)
    } else if (existing && existing.updatedAt > note.updatedAt) {
      if (existing.title !== note.title || existing.body !== note.body) {
        const copyId = newId()
        merged.set(copyId, { ...note, id: copyId, title: (note.title || '未命名') + ' · 本机副本' })
      }
    } else {
      merged.set(id, note)
    }
  }
  return [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt)
}
