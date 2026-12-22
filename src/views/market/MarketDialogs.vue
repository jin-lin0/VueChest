<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Database, LayoutGrid, Settings, Trash2 } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import AppIcon from '@/components/business/AppIcon.vue'
import { useMarketStore, type InstalledApp } from '@/stores/market'
import { useWorkspaceStore } from '@/stores/workspace'
import { clearSandboxStorage, inspectSandboxStorage } from '@/lib/sandbox-bridge'
import { permissionLabels } from '@/lib/sandbox-permissions'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import { formatFileSize } from '@/utils/common'
import { useMarket } from './market'

const { dialog } = useMarket()
const store = useMarketStore()
const workspace = useWorkspaceStore()
const { addToast } = useToast()
const { confirm } = useConfirm()
const labels = {
  workspaces: '添加到工作区',
  manage: '管理应用',
  uninstall: '卸载应用',
  clear: '清除本地数据',
}
const icons = { workspaces: LayoutGrid, manage: Settings, uninstall: Trash2, clear: Database }
const { app: initial, kind } = dialog.value!
const app = computed(() => store.installedApps.find((item) => item.id === initial.id) ?? initial)
const appKey = 'market:' + initial.id
const usage = ref<{ entries: number; bytes: number }>()
const usageError = ref(false)
const busy = ref(false)
const removeData = ref(false)
function close() {
  if (!busy.value) dialog.value = null
}
async function refreshUsage() {
  try {
    const { entries, bytes } = await inspectSandboxStorage(initial.id)
    usage.value = { entries, bytes }
  } catch {
    usageError.value = true
  }
}
onMounted(() => {
  if (kind === 'manage') void refreshUsage()
})
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  try {
    await action()
  } catch (e) {
    addToast('error', e instanceof Error ? e.message : '操作失败，请重试')
  } finally {
    busy.value = false
  }
}
async function exportData(app: InstalledApp) {
  const info = await inspectSandboxStorage(app.id)
  const payload = {
    version: 1,
    appId: app.id,
    appName: app.name,
    exportedAt: new Date().toISOString(),
    data: info.data,
  }
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${app.name}-data-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}

async function check() {
  const available = await store.checkAppUpdate(initial.id)
  addToast('success', available ? '有可用更新' : '已是最新版本')
}
async function rollback() {
  if (!(await confirm('确定回退「' + initial.name + '」到上一个本地版本吗？'))) return
  const restored = await store.rollbackApp(initial.id)
  addToast('success', '已回退到 v' + restored.version)
}
async function clear() {
  if (
    kind === 'manage' &&
    !(await confirm('确定清除「' + initial.name + '」的全部本地数据吗？此操作无法撤销。'))
  )
    return
  await clearSandboxStorage(initial.id)
  addToast('success', '已清除本地数据')
  if (kind === 'manage') await refreshUsage()
  else dialog.value = null
}
async function uninstall() {
  await store.uninstallApp(initial.id)
  dialog.value = null
  if (removeData.value) {
    try {
      await clearSandboxStorage(initial.id)
    } catch {
      addToast('error', '已卸载，本地数据清除失败')
      return
    }
  }
  addToast('success', removeData.value ? '已卸载并清除本地数据' : '已卸载，已保留本地数据')
}
</script>
<template>
  <Modal
    open
    :title="labels[kind]"
    :icon="icons[kind]"
    :width="450"
    :close-on-overlay="!busy"
    @close="close"
  >
    <div class="mk-stack">
      <div class="mk-inline">
        <AppIcon :app-key="appKey" :icon="app.icon" :size="44" />
        <div class="mk-copy">
          <strong>{{ app.name }}</strong>
          <div class="mk-meta">v{{ app.version }}</div>
        </div>
      </div>
      <div v-if="kind === 'workspaces'">
        <SettingRow
          v-for="space in workspace.config.workspaces"
          :key="space.id"
          :label="space.name + (space.id === workspace.activeWorkspace.id ? ' · 当前' : '')"
          :model-value="space.items.some((item) => item.appKey === appKey)"
          @update:model-value="workspace.setWorkspaceApp(space.id, appKey, !!$event)"
        />
      </div>
      <template v-else-if="kind === 'manage'">
        <dl>
          <dt>安装时间</dt>
          <dd>{{ new Date(app.installedAt).toLocaleString() }}</dd>
          <template v-if="app.updatedAt"
            ><dt>最近更新</dt>
            <dd>{{ new Date(app.updatedAt).toLocaleString() }}</dd></template
          >
          <dt>已授权</dt>
          <dd>{{ permissionLabels(app.permissions).join('、') || '无额外权限' }}</dd>
          <dt>允许联网</dt>
          <dd>{{ app.allowNetwork?.join('、') || '不允许' }}</dd>
          <dt v-if="app.sha256">SHA-256</dt>
          <dd v-if="app.sha256">{{ app.sha256 }}</dd>
          <dt>本地数据</dt>
          <dd>
            {{
              usage
                ? formatFileSize(usage.bytes) + ' · ' + usage.entries + ' 项'
                : usageError
                  ? '读取失败'
                  : '正在读取'
            }}
          </dd>
        </dl>
        <div class="mk-inline">
          <button
            class="mk-btn"
            :disabled="busy || !usage?.entries"
            @click="run(() => exportData(app))"
          >
            导出数据
          </button>
          <button class="mk-btn mk-danger" :disabled="busy || !usage?.entries" @click="run(clear)">
            清除数据
          </button>
        </div>
      </template>
      <template v-else-if="kind === 'uninstall'">
        <SettingRow label="同时删除本地数据" v-model="removeData" />
        <p v-if="removeData" class="mk-danger">本地数据删除后无法恢复。</p>
      </template>
      <p v-else class="mk-danger">将清除应用的全部本地数据，此操作无法撤销。</p>
    </div>
    <template #footer>
      <div class="mk-footer">
        <template v-if="kind === 'manage'">
          <button
            class="mk-btn"
            :disabled="busy || store.isUpdating(app.id) || !store.hasRollback(app.id)"
            @click="run(rollback)"
          >
            回退版本
          </button>
          <button
            class="mk-btn mk-primary"
            :disabled="busy || store.isUpdating(app.id)"
            @click="run(check)"
          >
            检查更新
          </button>
        </template>
        <button v-else-if="kind === 'workspaces'" class="mk-btn mk-primary" @click="close">
          完成
        </button>
        <template v-else>
          <button class="mk-btn" :disabled="busy" @click="close">取消</button>
          <button
            class="mk-btn mk-danger"
            :disabled="busy || store.isUpdating(app.id)"
            @click="run(kind === 'uninstall' ? uninstall : clear)"
          >
            {{ kind === 'uninstall' ? '确认卸载' : '确认清除' }}
          </button>
        </template>
      </div>
    </template>
  </Modal>
</template>
<style scoped>
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px 20px;
  font-size: var(--font-size-body);
  line-height: 1.55;
}
dt {
  color: var(--text-muted);
}
dd {
  text-align: right;
  overflow-wrap: anywhere;
}
</style>
