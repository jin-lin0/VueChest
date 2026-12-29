<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import {
  BookOpen,
  CloudDownload,
  CloudUpload,
  ChartLine,
  Gamepad2,
  History,
  PanelsTopLeft,
  Music,
  RefreshCw,
  Send,
  Trash2,
  Wrench,
} from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import {
  CLOUD_SYNC_CATEGORIES,
  useCloudSyncStore,
  type CloudSyncCategoryId,
  type CloudSyncDownloadPreview,
} from '@/stores/cloudSync'
import { useWorkspaceStore, type WorkspaceCloudConfig } from '@/stores/workspace'
import { useConfirm } from '@/composables/useConfirm'
import { formatAbsoluteTime } from '@/lib/notification-format'

const workspace = useWorkspaceStore()
const cloudSync = useCloudSyncStore()
const { confirm } = useConfirm()
const icons = {
  workspace: PanelsTopLeft,
  toolbox: Wrench,
  interview: BookOpen,
  'api-manager': Send,
  music: Music,
  stock: ChartLine,
  games: Gamepad2,
}
const action = ref<'upload' | 'preview' | 'download' | 'delete' | 'restore'>()
const loadError = ref('')
const cloudWorkspace = ref<WorkspaceCloudConfig | null>(null)
const message = ref('')
const loading = ref(true)
let initial = true
const reloadNeeded = ref(false)
const downloadButton = ref<HTMLButtonElement | null>(null)
const downloadPreview = shallowRef<CloudSyncDownloadPreview | null>(null)
const categoryTitle = (id: CloudSyncCategoryId) =>
  CLOUD_SYNC_CATEGORIES.find((category) => category.id === id)?.title || id
const backupTitles = computed(
  () => cloudSync.localBackup?.selection.map(categoryTitle).join('、') || '',
)
const selectedTitles = computed(() =>
  CLOUD_SYNC_CATEGORIES.filter((category) => cloudSync.selectedSet.has(category.id)).map(
    (category) => category.title,
  ),
)

function hasRemoteData(id: CloudSyncCategoryId) {
  return id === 'workspace' ? Boolean(cloudWorkspace.value) : cloudSync.hasRemoteData(id)
}

function toggleCategory(id: CloudSyncCategoryId, event: Event) {
  cloudSync.setCategoryEnabled(id, (event.target as HTMLInputElement).checked)
}

const locked = computed(
  () =>
    loading.value ||
    cloudSync.isSyncing ||
    cloudSync.isLoading ||
    !!action.value ||
    workspace.syncState === 'syncing',
)
const disabled = computed(() => locked.value || !cloudSync.selection.length || !!loadError.value)
function updatedAt(id: CloudSyncCategoryId) {
  const time =
    id === 'workspace'
      ? cloudWorkspace.value?.updatedAt
      : cloudSync.remote?.categories[id]?.updatedAt
  return time ? formatAbsoluteTime(time) : ''
}

async function refresh() {
  loading.value = true
  loadError.value = ''
  try {
    const [remote] = await Promise.all([
      workspace.fetchCloudWorkspace(),
      cloudSync.fetchRemote({ adoptSelection: false }),
    ])
    cloudWorkspace.value = remote
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '加载云端数据失败'
  } finally {
    loading.value = false
  }
}

// 登录时根组件会先对账，避免并行刷新覆盖账号保存的同步范围。
watch(
  () => !cloudSync.isLoading && !cloudSync.isSyncing && workspace.syncState !== 'syncing',
  (idle, _, onCleanup) => {
    if (!idle || !initial) return
    const timer = setTimeout(() => {
      initial = false
      void refresh()
    }, 0)
    onCleanup(() => clearTimeout(timer))
  },
  { immediate: true },
)
async function uploadCloud() {
  if (disabled.value) return
  const sensitive = CLOUD_SYNC_CATEGORIES.filter(
    (c) => c.sensitive && cloudSync.selectedSet.has(c.id),
  ).map((c) => (c.id === 'stock' ? '真实持仓' : 'API 环境变量'))
  const warning = sensitive.length ? '所选数据可能包含' + sensitive.join('和') + '。' : ''
  if (
    (sensitive.length || cloudSync.selection.some(hasRemoteData)) &&
    !(await confirm(
      warning + '确定上传“' + selectedTitles.value.join('、') + '”并覆盖对应的云端副本吗？',
    ))
  )
    return
  action.value = 'upload'
  try {
    const count = await cloudSync.uploadSelected(cloudWorkspace.value?.updatedAt ?? null)
    if (cloudSync.selectedSet.has('workspace')) await refresh()
    message.value = `已上传 ${count} 类数据：${selectedTitles.value.join('、')}`
  } catch (error) {
    message.value = error instanceof Error ? error.message : '上传失败'
  } finally {
    action.value = undefined
  }
}

async function downloadCloud() {
  if (disabled.value) return
  action.value = 'preview'
  try {
    downloadPreview.value = await cloudSync.prepareDownload()
    if (downloadPreview.value.selection.includes('workspace'))
      cloudWorkspace.value = downloadPreview.value.workspace ?? null
  } catch (error) {
    message.value = error instanceof Error ? error.message : '读取云端数据失败'
  } finally {
    action.value = undefined
  }
}

async function applyDownload() {
  if (!downloadPreview.value) return
  action.value = 'download'
  const preview = downloadPreview.value
  downloadPreview.value = null
  try {
    const { applied, missing, failed } = await cloudSync.downloadSelected(preview)
    reloadNeeded.value ||= applied.some((id) => id !== 'workspace')
    message.value = [
      applied.length ? `已下载：${applied.map(categoryTitle).join('、')}` : '本次没有数据下载成功',
      missing.length ? `云端暂无副本：${missing.map(categoryTitle).join('、')}` : '',
      ...failed.map((item) => `${categoryTitle(item.id)}失败：${item.message}`),
    ]
      .filter(Boolean)
      .join('；')
  } catch (error) {
    message.value = error instanceof Error ? error.message : '下载失败'
  } finally {
    action.value = undefined
  }
}

async function restoreLocalBackup() {
  if (
    !(await confirm(
      `将用备份恢复本机的“${backupTitles.value}”。当前数据会先保存为新的备份，云端数据不受影响。确定恢复吗？`,
    ))
  )
    return
  try {
    action.value = 'restore'
    const { applied, failed } = await cloudSync.restoreBackup()
    reloadNeeded.value ||= applied.some((id) => id !== 'workspace')
    message.value = [
      applied.length ? `已恢复：${applied.map(categoryTitle).join('、')}` : '本次没有数据恢复成功',
      ...failed.map((item) => `${categoryTitle(item.id)}恢复失败：${item.message}，原备份仍保留`),
    ].join('；')
  } catch (error) {
    message.value = error instanceof Error ? error.message : '恢复失败'
  } finally {
    action.value = undefined
  }
}

async function deleteCloud() {
  const ok = await confirm(
    `确定删除云端的“${selectedTitles.value.join('、')}”吗？本机数据不会删除。`,
  )
  if (!ok) return
  try {
    action.value = 'delete'
    await cloudSync.deleteSelectedCloudData(cloudWorkspace.value?.updatedAt ?? null)
    if (cloudSync.selectedSet.has('workspace')) cloudWorkspace.value = null
    message.value = '所选云端数据已删除，本机数据未改变'
  } catch (error) {
    message.value = error instanceof Error ? error.message : '删除失败'
  } finally {
    action.value = undefined
  }
}

function reloadApp() {
  window.location.reload()
}
</script>
<template>
  <div class="pf-stack">
    <div v-if="message" role="status" class="pf-card pf-bar result">
      <span>{{ message }}</span>
      <button v-if="reloadNeeded" class="pf-link" @click="reloadApp">重新加载以应用</button>
    </div>
    <section class="pf-card">
      <div class="pf-bar heading">
        <div class="pf-inline">
          <h2 class="pf-title">同步范围</h2>
          <span class="pf-tag"
            >已选 {{ cloudSync.selection.length }} / {{ CLOUD_SYNC_CATEGORIES.length }}</span
          >
        </div>
        <button
          class="pf-icon"
          :disabled="locked"
          aria-label="刷新云端数据"
          title="刷新云端数据"
          @click="refresh"
        >
          <RefreshCw :size="17" />
        </button>
      </div>
      <div v-if="loading" class="pf-stack pf-pad">
        <Skeleton v-for="i in 4" :key="i" height="56" />
      </div>
      <div v-else-if="loadError" role="alert" class="pf-error pf-bar pf-pad">
        {{ loadError }}<button class="pf-link" @click="refresh">重试</button>
      </div>
      <template v-else>
        <label v-for="item in CLOUD_SYNC_CATEGORIES" :key="item.id" class="category">
          <input
            type="checkbox"
            :checked="cloudSync.selectedSet.has(item.id)"
            :disabled="locked"
            @change="toggleCategory(item.id, $event)"
          />
          <span class="symbol"><component :is="icons[item.id]" :size="18" /></span>
          <span class="pf-copy">
            <span class="pf-inline"
              ><b>{{ item.title }}</b
              ><span v-if="item.sensitive" class="pf-tag warn">敏感数据</span></span
            >
            <small class="pf-meta">{{ item.description }}</small>
          </span>
          <span class="status pf-meta" :class="{ available: hasRemoteData(item.id) }">
            {{ hasRemoteData(item.id) ? '云端已有' : '暂无副本'
            }}<time v-if="hasRemoteData(item.id)">{{ updatedAt(item.id) }}</time>
          </span>
        </label>
        <div class="pf-bar footer">
          <button
            class="pf-link danger"
            :disabled="disabled || !cloudSync.selection.some(hasRemoteData)"
            @click="deleteCloud"
          >
            <Trash2 :size="15" />{{ action === 'delete' ? '删除中…' : '删除云端副本' }}
          </button>
          <div class="pf-inline">
            <button ref="downloadButton" class="pf-btn" :disabled="disabled" @click="downloadCloud">
              <CloudDownload :size="17" />{{
                action === 'preview' ? '读取中…' : action === 'download' ? '下载中…' : '下载所选'
              }}
            </button>
            <button class="pf-btn primary" :disabled="disabled" @click="uploadCloud">
              <CloudUpload :size="17" />{{ action === 'upload' ? '上传中…' : '上传所选' }}
            </button>
          </div>
        </div>
      </template>
    </section>
    <section v-if="cloudSync.localBackup" class="pf-bar pf-pad pf-card">
      <div>
        <h2 class="pf-title"><History :size="18" />本机恢复点</h2>
        <p>{{ backupTitles }}</p>
        <small class="pf-meta">{{ formatAbsoluteTime(cloudSync.localBackup.createdAt) }}</small>
      </div>
      <button class="pf-btn" :disabled="locked" @click="restoreLocalBackup">
        {{ action === 'restore' ? '恢复中…' : '恢复备份' }}
      </button>
    </section>
    <Modal
      :open="!!downloadPreview"
      title="下载前确认"
      :return-focus="downloadButton"
      :width="540"
      @close="downloadPreview = null"
    >
      <template v-if="downloadPreview">
        <p>下载将覆盖对应的本机数据，覆盖前会保存一份本机备份。</p>
        <div v-for="entry in downloadPreview.entries" :key="entry.id" class="pf-bar preview-row">
          <strong>{{ entry.title }}</strong>
          <span v-if="entry.available"
            >本机 {{ entry.localCount }} → 云端 {{ entry.remoteCount }}
            {{
              entry.id === 'workspace' ? '个工作区' : entry.id === 'interview' ? '道题' : '项设置'
            }}</span
          >
          <span v-else class="pf-muted">暂无副本，跳过</span>
        </div>
      </template>
      <template #footer>
        <button class="pf-btn" @click="downloadPreview = null">取消</button>
        <button
          class="pf-btn primary"
          :disabled="!downloadPreview?.entries.some((entry) => entry.available) || locked"
          @click="applyDownload"
        >
          备份并下载
        </button>
      </template>
    </Modal>
  </div>
</template>
<style scoped>
.heading,
.footer,
.result {
  padding: 14px 24px;
}
.category {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 24px;
}
.category,
.footer {
  border-top: 1px solid var(--border-light);
}
.category:hover {
  background: rgba(var(--accent-rgb), 0.03);
}
.category input {
  width: 16px;
  height: 16px;
  accent-color: var(--accent-text);
  cursor: pointer;
}
.symbol {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--bg-subtle);
  color: var(--text-muted);
}
.category input:checked + .symbol {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.category small {
  display: block;
  margin-top: 3px;
}
.status {
  text-align: right;
}
.status time {
  display: block;
  color: var(--text-muted);
}
.available {
  color: var(--success-text);
}
.pf-link.danger {
  font-size: var(--font-size-small);
}
.preview-row {
  margin-top: 12px;
  background: var(--bg-subtle);
  border-radius: 9px;
  padding: 12px;
  font-size: var(--font-size-body);
}
.result {
  overflow-wrap: anywhere;
}
@media (max-width: 640px) {
  .heading,
  .footer,
  .category,
  .result {
    padding: 12px 14px;
  }
  .category {
    gap: 8px 12px;
    display: grid;
    grid-template-columns: auto 1fr;
  }
  .symbol {
    display: none;
  }
  .status {
    grid-column: 2;
    text-align: left;
    display: flex;
    gap: 8px;
  }
  .footer .pf-inline {
    width: 100%;
  }
  .footer {
    flex-direction: column-reverse;
    align-items: flex-start;
    gap: 4px;
  }
  .footer .pf-btn {
    flex: 1;
  }
}
</style>
