<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import EmptyState from '@/components/common/EmptyState.vue'
import type { ConversationSummary } from '../config'

import { Ellipsis } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
const props = defineProps<{
  showSidebar: boolean
  sessions: ConversationSummary[]
  currentId: string | null
  initialQuery?: string
  loading?: boolean
  hasMore?: boolean
}>()

const emit = defineEmits<{
  back: []
  new: []
  select: [id: string]
  delete: [id: string]
  rename: [id: string, title: string]
  search: [query: string]
  loadMore: []
}>()

type Label = { pin?: boolean; archived?: boolean; folder?: string }
const labels = defineModel<Record<string, Label>>('labels', { required: true })
const managing = ref<ConversationSummary | null>(null)
const folder = ref('')
const archived = ref(false)
function organize(session: ConversationSummary) {
  managing.value = session
  folder.value = labels.value[session.id]?.folder || ''
}
function change(patch: Label) {
  const id = managing.value?.id
  if (!id) return
  labels.value = { ...labels.value, [id]: { ...labels.value[id], ...patch } }
  managing.value = null
}
const groups = computed(() => {
  const midnight = new Date().setHours(0, 0, 0, 0)
  const buckets = new Map<string, ConversationSummary[]>([['置顶', []]])
  for (const session of props.sessions) {
    const item = labels.value[session.id] || {}
    if (!!item.archived !== archived.value && !query.value) continue
    const days = (midnight - session.updatedAt) / 86400000
    const key = item.archived
      ? '已归档'
      : item.pin
        ? '置顶'
        : item.folder
          ? '分组 · ' + item.folder
          : days <= 0
            ? '今天'
            : days <= 1
              ? '昨天'
              : days <= 6
                ? '近七天'
                : '更早'
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key)!.push(session)
  }
  return [...buckets].filter(([, list]) => list.length)
})
const query = ref(props.initialQuery || '')
const editingId = ref<string | null>(null)
const editingTitle = ref('')
let searchTimer: ReturnType<typeof setTimeout> | null = null

watch(query, (value) => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => emit('search', value.trim()), 250)
})

function deleteSelected() {
  if (!managing.value) return
  emit('delete', managing.value.id)
  managing.value = null
}

function startRename() {
  const session = managing.value
  if (!session) return
  managing.value = null
  editingId.value = session.id
  editingTitle.value = session.title
}

function saveRename() {
  const title = editingTitle.value.trim()
  if (editingId.value && title) emit('rename', editingId.value, title)
  editingId.value = null
}

onUnmounted(() => {
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<template>
  <div class="chat-sidebar">
    <div class="sidebar-header">
      <button class="btn-icon" @click="emit('back')" title="返回首页">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <path d="M19 12H5M12 19l-7-7 7-7" />
        </svg>
      </button>
      <h3 v-if="showSidebar">AI 对话</h3>
      <button class="btn-icon" @click="emit('new')" title="新对话">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
    <div v-if="showSidebar" class="session-list">
      <input
        v-model="query"
        class="session-search"
        type="search"
        placeholder="搜索标题或正文"
        aria-label="搜索会话"
      />
      <div class="session-filter">
        <button
          :class="{ on: !archived }"
          @click="
            () => {
              archived = false
              query = ''
            }
          "
        >
          会话</button
        ><button
          :class="{ on: archived }"
          @click="
            () => {
              archived = true
              query = ''
            }
          "
        >
          已归档
        </button>
      </div>
      <template v-for="[name, list] in groups" :key="name">
        <h4>{{ name }}</h4>
        <div
          v-for="session in list"
          :key="session.id"
          class="session-item"
          :class="{ active: session.id === currentId }"
          role="button"
          tabindex="0"
          @click="emit('select', session.id)"
          @keydown.enter.self="emit('select', session.id)"
          @keydown.space.self.prevent="emit('select', session.id)"
        >
          <input
            v-if="editingId === session.id"
            v-model="editingTitle"
            class="rename-input"
            maxlength="60"
            aria-label="修改会话标题"
            @click.stop
            @keydown.enter.stop.prevent="saveRename"
            @keydown.esc.stop="editingId = null"
            @blur="saveRename"
          />
          <div v-else class="session-title">{{ session.title }}</div>
          <div v-if="editingId !== session.id" class="session-actions">
            <button
              class="session-action"
              title="会话操作"
              :aria-label="'管理 ' + session.title"
              @click.stop="organize(session)"
            >
              <Ellipsis :size="16" />
            </button>
          </div>
        </div>
      </template>
      <Modal :open="!!managing" title="会话操作" :width="360" @close="managing = null">
        <div v-if="managing" class="session-options">
          <div>
            <input
              placeholder="分组名称"
              v-model="folder"
              aria-label="分组名称"
              maxlength="26"
              @keydown.enter="change({ folder: folder.trim() })"
            /><button @click="change({ folder: folder.trim() })">保存分组</button>
          </div>
          <button @click="startRename">重命名</button>
          <button @click="change({ pin: !labels[managing.id]?.pin, archived: false })">
            {{ labels[managing.id]?.pin ? '取消置顶' : '置顶' }}
          </button>
          <button @click="change({ archived: !labels[managing.id]?.archived })">
            {{ labels[managing.id]?.archived ? '移出归档' : '归档' }}
          </button>
          <button class="danger" @click="deleteSelected">删除会话</button>
        </div></Modal
      >
      <button v-if="hasMore" class="load-more" :disabled="loading" @click="emit('loadMore')">
        {{ loading ? '加载中…' : '加载更多' }}
      </button>
      <EmptyState v-if="!loading && groups.length === 0" title="没有匹配的会话" />
    </div>
  </div>
</template>

<style scoped>
.chat-sidebar {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px;
  border-bottom: 1px solid var(--border-light);
}

.sidebar-header h3 {
  font-size: var(--font-size-body-lg);
  font-weight: 600;
  white-space: nowrap;
}

.btn-icon {
  background: none;
  border: none;
  color: inherit;
  cursor: pointer;
  padding: 6px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s;
}

.btn-icon:hover {
  background: var(--bg-hover);
}

.session-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  min-height: 0;
}

.session-search,
.rename-input {
  box-sizing: border-box;
  width: 100%;
  border: 1px solid var(--border-light);
  border-radius: 7px;
  background: var(--bg-input);
  color: var(--text-primary);
  outline: none;
}

.session-search {
  margin-bottom: 8px;
  padding: 8px 10px;
  font-size: var(--font-size-small);
}

.session-search:focus,
.rename-input:focus {
  border-color: var(--accent);
}

.session-item {
  padding: 10px 12px;
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 2px;
  transition: background 0.2s;
}

.session-item:hover {
  background: var(--bg-hover);
}

.session-item.active {
  background: rgba(var(--accent-rgb), 0.3);
}

.session-title {
  font-size: var(--font-size-control);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  margin-right: 4px;
}

.rename-input {
  padding: 4px 6px;
  font-size: var(--font-size-small);
}

.session-actions {
  display: flex;
  opacity: 0;
  transition: opacity 0.2s;
}

.session-action {
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 4px;
  font-size: var(--font-size-body);
}

.session-item:hover .session-actions,
.session-item:focus-within .session-actions {
  opacity: 1;
}

.session-action:hover {
  color: var(--accent-text);
}

.session-action.danger:hover {
  color: var(--danger-text);
}

.load-more {
  width: 100%;
  margin-top: 6px;
  padding: 7px;
  border: 0;
  border-radius: 7px;
  background: var(--bg-hover);
  color: var(--text-secondary);
  cursor: pointer;
}

.session-list h4 {
  font-size: var(--font-size-small);
  color: var(--text-muted);
  font-weight: 500;
  margin: 16px 10px 6px;
}
.session-filter,
.session-options > div {
  display: flex;
  gap: 6px;
}
.session-filter button,
.session-options button,
.session-options input {
  border: 1px solid transparent;
  flex: 1;
  min-width: 0;
  padding: 8px;
  border-radius: 8px;
  cursor: pointer;
  background: none;
  color: var(--text-secondary);
  font-size: var(--font-size-body);
}
.session-filter .on,
.session-options button:hover {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.session-options {
  display: grid;
  gap: 6px;
}
.session-options button {
  text-align: left;
}
.session-options input {
  border-color: var(--border-light);
  flex: 2;
}
.session-options .danger {
  color: var(--danger-text);
}
.session-item .session-actions {
  opacity: 1;
  display: flex;
}
</style>
