import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import { getStorage, setStorage } from './utils'

const STORAGE_KEY = 'notes'

const DEFAULT_NOTES = [
  {
    id: 1,
    title: '欢迎使用笔记本',
    content:
      '这是一个简单的笔记应用，您可以在这里记录您的想法和灵感。\n\n支持 **Markdown** 语法，可以轻松创建格式丰富的笔记！',
    isMarkdown: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 2,
    title: 'Markdown 示例',
    content:
      '# Markdown 功能演示\n\n## 基础语法\n\n- **粗体文本**\n- *斜体文本*\n- ~~删除线~~\n- `行内代码`\n\n## 代码块\n\n```javascript\nfunction hello() {\n  console.log("Hello, Markdown!")\n}\n```\n\n## 列表\n\n1. 第一项\n2. 第二项\n3. 第三项\n\n> 这是一段引用文本\n\n---\n\n[链接示例](https://vuejs.org)',
    isMarkdown: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
]

export interface Version {
  title: string
  content: string
  isMarkdown: boolean
  updatedAt: string
  tags?: string[]
}
export interface Note extends Version {
  id: number
  createdAt: string
  versions?: Version[]
}
export const useNotesStore = defineStore('notes', () => {
  const notes = ref<Note[]>(getStorage<Note[]>(STORAGE_KEY, DEFAULT_NOTES) ?? [])
  const id = ref<number | null>(null)
  const selected = computed(() => notes.value.find((n) => n.id === id.value))
  let checkpoint = 0
  function persist() {
    setStorage(STORAGE_KEY, JSON.parse(JSON.stringify(notes.value)))
  }
  function select(next: number | null) {
    if (id.value !== next) checkpoint = 0
    id.value = next
  }
  function create() {
    const now = new Date().toISOString()
    const key = Date.now()
    notes.value.unshift({
      id: key,
      title: '',
      content: '',
      isMarkdown: true,
      createdAt: now,
      updatedAt: now,
    })
    select(key)
    persist()
  }
  function change(patch: Partial<Version>, force = false) {
    const n = selected.value
    if (!n) return
    if ((force || Date.now() - checkpoint > 60000) && (n.title || n.content)) {
      const { title, content, isMarkdown, tags, updatedAt } = n
      n.versions = [{ title, content, isMarkdown, tags, updatedAt }, ...(n.versions ?? [])].slice(
        0,
        12,
      )
      checkpoint = Date.now()
    }
    Object.assign(n, patch, { updatedAt: new Date().toISOString() })
    persist()
  }
  function remove() {
    notes.value = notes.value.filter((n) => n.id !== id.value)
    select(null)
    persist()
  }
  return { notes, selected, select, create, change, remove }
})
