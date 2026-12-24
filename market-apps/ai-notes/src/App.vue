<script setup lang="ts">
import { computed, onMounted, ref, watch, onBeforeUnmount } from 'vue'

import { getStorage, setStorage } from '@vuechest/market/bridge'
import { canApply, type Suggestion } from './suggestion'
import { ArrowLeft, Plus, Sparkles, PanelLeft, Undo2, Copy, Trash2 } from '@lucide/vue'
import '@vuechest/market/notebook.css'
import { newId, mergeNotes, type Note } from './sync'

interface VueChestRuntime {
  storage?: {
    getStorage<T>(key: string, defaultValue?: T): T | null
    setStorage(key: string, value: unknown): void
  }
  cloud?: {
    get(key: string): Promise<unknown>
    set(key: string, value: unknown): Promise<boolean>
    remove(key: string): Promise<boolean>
    list(): Promise<{ key: string; updatedAt: string }[]>
  }
  ai?: {
    chat(messages: { role: string; content: string }[]): Promise<{ content: string; model: string }>
  }
  notify?: (payload: { body?: string; level?: string }) => Promise<boolean>
  clipboard?: { write(text: string): Promise<boolean> }
  permissions?: string[]
}

const runtime = (window as unknown as { __VueChest__?: VueChestRuntime }).__VueChest__ || {}
const granted = Array.isArray(runtime.permissions) ? runtime.permissions : []
const hasCloud = granted.includes('cloud')
const hasAi = granted.includes('ai')
const hasNotify = granted.includes('notify')
const hasClipboard = granted.includes('clipboard')

const CLOUD_KEY = 'notes'
const LOCAL_KEY = 'ai-notes:notes'

const notes = ref<Note[]>([])
const activeId = ref('')
const draft = ref({ title: '', body: '' })
const loading = ref(true)
const busy = ref('')
const error = ref('')

const active = computed(() => notes.value.find((item) => item.id === activeId.value) || null)

function toast(body: string, level = 'info') {
  if (hasNotify && runtime.notify) void runtime.notify({ body, level }).catch(() => {})
}

function normalize(raw: unknown): Note[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const row = item as Partial<Note>
      return {
        id: String(row.id || newId()),
        title: String(row.title || ''),
        body: String(row.body || ''),
        updatedAt: Number(row.updatedAt) || Date.now(),
      }
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

const query = ref('')
const visible = computed(() =>
  notes.value.filter((n) =>
    (n.title + ' ' + n.body).toLowerCase().includes(query.value.toLowerCase().trim()),
  ),
)
const preview = ref<Suggestion | null>(null)
const undo = ref<Suggestion | null>(null)
const deleting = ref(false)
const status = ref('')
const pendingKey = 'ai-notes:changes'
const changes = new Map(getStorage<[string, number][]>(pendingKey, []) ?? [])
let remoteReady = false
let revision = 0
let sending = false
let saveTimer: ReturnType<typeof setTimeout> | undefined
let generation = 0
function persist(id?: string) {
  if (id) changes.set(id, Date.now())
  setStorage(pendingKey, [...changes])
  const snapshot = notes.value.map((n) => ({ ...n }))
  setStorage(LOCAL_KEY, snapshot)
  revision++
  if (!hasCloud) {
    status.value = '已保存'
    return
  }
  status.value = '待同步'
  if (!remoteReady) {
    status.value = '同步失败'
    return
  }
  clearTimeout(saveTimer)
  saveTimer = setTimeout(sync, 550)
}
async function sync() {
  if (!remoteReady || sending || !runtime.cloud) return
  sending = true
  try {
    while (true) {
      const target = revision
      status.value = '同步中'
      if (
        !(await runtime.cloud.set(
          CLOUD_KEY,
          notes.value.map((n) => ({ ...n })),
        ))
      )
        throw Error('同步失败')
      if (target === revision) {
        changes.clear()
        setStorage(pendingKey, [])
        status.value = '已同步'
        error.value = ''
        break
      }
    }
  } catch (e) {
    status.value = '同步失败'
    error.value = e instanceof Error ? e.message : '同步失败'
  } finally {
    sending = false
  }
}
async function load() {
  loading.value = true
  error.value = ''
  const previousId = activeId.value
  selectNote('')
  const local = normalize(getStorage(LOCAL_KEY, []))
  notes.value = local
  if (hasCloud && runtime.cloud) {
    try {
      const value = await runtime.cloud.get(CLOUD_KEY)
      if (value != null && !Array.isArray(value)) throw Error('云端数据格式异常')
      const remote = normalize(value)
      if (value == null) for (const n of local) changes.set(n.id, n.updatedAt)
      if (changes.size) {
        notes.value = mergeNotes(remote, local, changes)
        for (const note of notes.value) {
          if (!remote.some((item) => item.id === note.id)) changes.set(note.id, note.updatedAt)
        }
        remoteReady = true
        persist()
      } else {
        remoteReady = true
        notes.value = remote
        setStorage(LOCAL_KEY, remote)
        status.value = '已同步'
      }
    } catch {
      error.value = '云端读取失败，已保留本机草稿'
      status.value = '同步失败'
    }
  }
  loading.value = false
  if (notes.value.length && !window.matchMedia('(max-width:720px)').matches)
    selectNote(notes.value.find((n) => n.id === previousId)?.id || notes.value[0].id)
}
function selectNote(id: string) {
  generation++
  busy.value = ''
  deleting.value = false
  preview.value = undo.value = null
  activeId.value = id
  const note = active.value
  draft.value = { title: note?.title || '', body: note?.body || '' }
}
function createNote() {
  const note = { id: newId(), title: '', body: '', updatedAt: Date.now() }
  query.value = ''
  notes.value.unshift(note)
  selectNote(note.id)
  persist(note.id)
}
watch(
  draft,
  () => {
    const n = active.value
    if (!n || (n.title === draft.value.title && n.body === draft.value.body)) return
    Object.assign(n, draft.value, { updatedAt: Date.now() })
    notes.value.sort((a, b) => b.updatedAt - a.updatedAt)
    if (preview.value && !canApply(preview.value, n.id, n)) preview.value = null
    if (undo.value && !canApply(undo.value, n.id, n)) undo.value = null
    persist(n.id)
  },
  { deep: true, flush: 'sync' },
)
function removeNote() {
  const id = activeId.value
  notes.value = notes.value.filter((n) => n.id !== activeId.value)
  selectNote('')
  persist(id)
}
function apply(item: Suggestion, isUndo = false) {
  if (!canApply(item, activeId.value, draft.value)) return
  const before = draft.value[item.field]
  draft.value[item.field] = item.text
  undo.value = isUndo ? null : { ...item, text: before, original: { ...draft.value } }
  preview.value = null
}
async function copyBody() {
  if (!draft.value.body) return
  if (!hasClipboard || !runtime.clipboard) {
    toast('未获得剪贴板权限', 'warning')
    return
  }
  try {
    await runtime.clipboard.write(draft.value.body)
    toast('正文已复制', 'success')
  } catch (e) {
    toast(e instanceof Error ? e.message : '复制失败', 'error')
  }
}

const AI_ACTIONS = [
  {
    key: 'summary',
    label: '摘要',
    instruction: '用不超过 3 条要点总结下面这段笔记，直接输出要点。',
  },
  {
    key: 'polish',
    label: '润色',
    instruction: '润色下面的笔记，保持原意、语言更通顺，直接输出润色后的正文。',
  },
  {
    key: 'title',
    label: '起标题',
    instruction: '为下面的笔记拟一个不超过 15 个字的标题，只输出标题本身。',
  },
] as const

async function runAi(action: (typeof AI_ACTIONS)[number]) {
  if (!hasAi || !runtime.ai) {
    toast('未获得 AI 能力权限', 'warning')
    return
  }
  if (!draft.value.body.trim()) {
    toast('正文为空', 'warning')
    return
  }
  const token = ++generation
  const original = { ...draft.value }
  const noteId = activeId.value
  preview.value = null
  busy.value = action.key
  error.value = ''
  try {
    const answer = await runtime.ai.chat([
      { role: 'system', content: '你是简洁的中文写作助手。' },
      { role: 'user', content: `${action.instruction}\n\n---\n${draft.value.body}` },
    ])
    const content = String(answer?.content || '').trim()
    if (!content) throw new Error('模型没有返回内容')

    if (token !== generation) return
    const field = action.key === 'title' ? 'title' : 'body'
    const result: Suggestion = {
      noteId,
      original,
      field,
      text: field === 'title' ? content.replace(/^["「]|["」]$/g, '') : content,
    }
    if (canApply(result, activeId.value, draft.value)) preview.value = result
    else error.value = '内容已修改，请重新生成'
  } catch (e) {
    if (token === generation) error.value = e instanceof Error ? e.message : '处理失败'
  } finally {
    if (token === generation) busy.value = ''
  }
}
function goBack() {
  history.back()
}
onMounted(load)
onBeforeUnmount(() => {
  generation++
  clearTimeout(saveTimer)
  if (hasCloud && changes.size) void sync()
})
</script>
<template>
  <div class="notebook" :class="{ 'has-note': active }">
    <aside>
      <header>
        <button aria-label="返回工作台" @click="goBack"><ArrowLeft :size="17" /></button>
        <h1>AI 速记</h1>
        <button class="primary" :disabled="loading" @click="createNote">
          <Plus :size="16" />新建
        </button>
      </header>
      <input v-model="query" type="search" placeholder="搜索速记" aria-label="搜索速记" />
      <div class="list">
        <small v-if="loading">加载中…</small>
        <small v-else-if="!visible.length">{{ query ? '未找到速记' : '暂无速记' }}</small>
        <button
          v-for="n in visible"
          :disabled="loading"
          :key="n.id"
          :class="{ current: n.id === activeId }"
          @click="selectNote(n.id)"
        >
          <strong>{{ n.title || '未命名' }}</strong
          ><small>{{ n.body || '空白速记' }}</small
          ><small>{{ new Date(n.updatedAt).toLocaleString('zh-CN') }}</small>
        </button>
      </div>
      <small v-if="error" class="error" role="alert">{{ error }}</small>
      <header>
        <small>{{ hasCloud ? '云端' : '本机' }} · {{ notes.length }} 篇</small
        ><button
          v-if="hasCloud && status === '同步失败'"
          :disabled="loading"
          @click="remoteReady ? sync() : load()"
        >
          重试
        </button>
      </header>
    </aside>
    <main v-if="active">
      <div class="tools">
        <button class="mobile-only" aria-label="速记列表" @click="selectNote('')">
          <PanelLeft :size="17" />
        </button>
        <template v-if="hasAi">
          <button
            v-for="a in AI_ACTIONS"
            :key="a.key"
            :disabled="!!busy || !draft.body.trim()"
            @click="runAi(a)"
          >
            <Sparkles v-if="a.key === 'summary'" :size="15" />{{
              busy === a.key ? '生成中…' : a.label
            }}
          </button>
        </template>
        <button v-if="undo" @click="apply(undo, true)"><Undo2 :size="14" />撤销</button>
        <span class="push" />
        <button v-if="hasClipboard" aria-label="复制正文" title="复制正文" @click="copyBody">
          <Copy :size="16" />
        </button>
        <button v-if="!deleting" title="删除" aria-label="删除" @click="deleting = true">
          <Trash2 :size="16" />
        </button>
        <template v-else
          ><button @click="deleting = false">取消</button
          ><button class="danger" @click="removeNote">确认删除</button></template
        >
      </div>
      <div class="page">
        <input class="title" v-model="draft.title" aria-label="标题" placeholder="未命名" />
        <textarea v-model="draft.body" aria-label="速记正文" placeholder="随手记点什么…" />
        <section v-if="preview" class="review">
          <strong>AI 建议</strong>
          <pre>{{ preview.text }}</pre>
          <button @click="preview = null">放弃</button
          ><button
            v-if="preview.field === 'body'"
            @click="apply({ ...preview, text: draft.body + '\n\n' + preview.text })"
          >
            追加
          </button>
          <button class="primary" @click="apply(preview)">
            替换{{ preview.field === 'title' ? '标题' : '正文' }}
          </button>
        </section>
      </div>
      <footer>
        <span v-if="error" class="error" role="alert">{{ error }}</span
        ><span class="push">{{ draft.body.length }} 字 · {{ status || '已保存' }}</span>
      </footer>
    </main>
    <main v-else>
      <div class="page"><button v-if="!loading" @click="createNote">新建速记</button></div>
    </main>
  </div>
</template>
