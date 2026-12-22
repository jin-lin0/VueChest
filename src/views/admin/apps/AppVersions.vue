<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { ArrowLeft, History, ListChecks, Upload } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { formatDate } from '@/utils/common'
import { api } from '@/lib/request'
import { useConfirm } from '@/composables/useConfirm'
import {
  permissionChanges,
  statusLabels,
  useAppActions,
  useListRequest,
  type Version,
} from './management'
import ListState from './ListState.vue'
import MarketIcon from './MarketIcon.vue'
import VersionDetail from './VersionDetail.vue'

const emit = defineEmits<{ changed: [] }>()
const route = useRoute()
const appId = computed(() => (route.query.appId ? Number(route.query.appId) : null))
const tab = ref('pending')
const choices = [
  { value: 'pending', label: '待审核' },
  { value: 'first', label: '首次发布' },
  { value: 'update', label: '版本更新' },
  { value: 'history', label: '审核历史' },
]
const history = computed(() => !appId.value && tab.value === 'history')
const rows = ref<Version[]>([])
const selected = ref<Version | null>(null)
const { load, loading, error } = useListRequest()
const { busy, run } = useAppActions()
const { confirm } = useConfirm()
const visible = computed(() =>
  rows.value
    .filter((row) => {
      if (appId.value || history.value || tab.value === 'pending') return true
      return (row.app.status === 'approved') === (tab.value === 'update')
    })
    .map((row) => ({ ...row, changes: row.reviewStatus === 'pending' ? additions(row) : '' })),
)
const currentApp = computed(() => (appId.value ? rows.value[0]?.app : null))
const onlyActiveId = computed(() => {
  if (!appId.value) return
  const active = rows.value.filter(
    (item) => item.reviewStatus === 'approved' && item.status === 'active',
  )
  return active.length === 1 ? active[0].id : undefined
})
function refresh() {
  const query = appId.value ? '?appId=' + appId.value : history.value ? '?view=history' : ''
  void load<Version[]>('/api/market/admin/versions' + query, (items) => {
    rows.value = items
  })
}
watch(
  [appId, history],
  () => {
    selected.value = null
    rows.value = []
    refresh()
  },
  { immediate: true },
)

function completed() {
  selected.value = null
  refresh()
  emit('changed')
}
async function toggleVersion(row: Version) {
  const yank = row.status === 'active'
  const action = yank ? '下架' : '恢复'
  const fallback =
    yank && row.app.version === row.version ? '市场当前版本将回退至其他可用版本。' : ''
  if (!(await confirm(`确定${action}「${row.app.name}」v${row.version} 吗？${fallback}`))) return
  if (
    await run(
      () =>
        api.put(`/api/market/apps/${row.appId}/versions/${row.id}/status`, {
          status: yank ? 'yanked' : 'active',
        }),
      `版本已${action}`,
    )
  )
    completed()
}
function additions(row: Version) {
  const diff = permissionChanges(row)
  const permissions = diff.permissions.added.length
  const domains = diff.network.added.length
  return [permissions && permissions + ' 项权限', domains && domains + ' 个域名']
    .filter(Boolean)
    .join('、')
}
defineExpose({ refresh, loading })
</script>

<template>
  <section aria-label="版本审核">
    <div class="admin-toolbar">
      <template v-if="appId">
        <RouterLink class="admin-button quiet small" :to="{ name: 'admin-apps' }"
          ><ArrowLeft :size="14" />应用列表</RouterLink
        >
        <strong class="title">{{ currentApp?.name || '应用 #' + appId }} · 版本管理</strong>
        <RouterLink
          class="admin-button primary small publish"
          :to="{ path: '/market/upload', query: { appId: String(appId), from: 'admin' } }"
          ><Upload :size="14" />发布新版本</RouterLink
        >
      </template>
      <SettingChoices v-else v-model="tab" label="审核范围" class="options" :options="choices" />
    </div>
    <ListState
      :loading="loading"
      :error="error"
      :empty="!rows.length"
      :title="appId ? '暂无版本' : history ? '暂无审核历史' : '暂无待审核版本'"
      :icon="history ? History : ListChecks"
      @retry="refresh"
    >
      <EmptyState v-if="!visible.length" :icon="ListChecks" title="暂无待审核版本" />
      <ul v-else class="admin-rows">
        <li v-for="version in visible" :key="version.id" class="admin-row version-row">
          <MarketIcon :app-id="version.appId" :icon="version.app.icon" />
          <div class="body">
            <div class="heading">
              <strong>{{ version.app.name }}</strong>
              <span class="number">
                <template v-if="!appId && !history && version.app.status === 'approved'"
                  >v{{ version.app.version }} → </template
                >v{{ version.version }}
              </span>
              <span v-if="version.reviewStatus === 'pending'" class="admin-pill accent">{{
                version.app.status === 'approved' ? '版本更新' : '首次发布'
              }}</span>
              <span
                v-else
                class="admin-pill"
                :class="{
                  success: version.reviewStatus === 'approved',
                  danger: version.reviewStatus === 'rejected',
                }"
                >{{ statusLabels[version.reviewStatus] }}</span
              >
              <span v-if="version.status === 'yanked'" class="admin-pill">已下架</span>
              <span
                v-else-if="
                  version.app.status === 'approved' && version.app.version === version.version
                "
                class="admin-pill accent"
                >当前版本</span
              >
              <span v-if="version.changes" class="admin-pill warning"
                >新增 {{ version.changes }}</span
              >
            </div>
            <p>{{ version.releaseNotes || '未填写更新说明' }}</p>
            <div class="meta">
              {{ version.app.author || '—' }} ·
              {{ formatDate(version.reviewedAt || version.updatedAt, 'YYYY-MM-DD HH:mm')
              }}<template v-if="version.submissionCount > 1">
                · 第 {{ version.submissionCount }} 次提交</template
              >
            </div>
          </div>
          <div class="admin-actions">
            <button
              v-if="appId && version.reviewStatus === 'approved'"
              class="admin-button small quiet"
              :class="{ danger: version.status === 'active' }"
              type="button"
              :disabled="busy || version.id === onlyActiveId"
              :title="version.id === onlyActiveId ? '唯一可用版本，无法下架' : undefined"
              @click="toggleVersion(version)"
            >
              {{ version.status === 'active' ? '下架版本' : '恢复版本' }}
            </button>
            <button
              type="button"
              class="admin-button small"
              :class="{ primary: version.reviewStatus === 'pending' }"
              aria-haspopup="dialog"
              :disabled="busy"
              @click="selected = version"
            >
              {{ version.reviewStatus === 'pending' ? '去审核' : '查看详情' }}
            </button>
          </div>
        </li>
      </ul>
    </ListState>
    <VersionDetail :version="selected" @close="selected = null" @completed="completed" />
  </section>
</template>

<style scoped>
.title {
  font-size: var(--font-size-body);
  overflow-wrap: anywhere;
}
.publish {
  margin-left: auto;
}
.options :deep(button) {
  font-size: var(--font-size-control);
  min-height: 32px;
  padding-inline: 15px;
}
.version-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 12px;
  padding: 18px;
  border-top: 1px solid var(--border-light);
  align-items: start;
}
.body {
  display: grid;
  gap: 6px;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: var(--font-size-body);
}
.heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 9px;
}
.number,
.meta {
  font-size: var(--font-size-small);
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
p {
  white-space: pre-wrap;
  color: var(--text-secondary);
  line-height: 1.65;
}
.admin-actions {
  align-self: center;
  gap: 4px;
  justify-content: flex-end;
}
@container admin-page (max-width:600px) {
  .version-row {
    grid-template-columns: auto minmax(0, 1fr);
    gap: 10px;
    padding: 14px 12px;
  }
  .admin-actions {
    grid-column: 1/-1;
  }
  .options {
    width: 100%;
  }
  .options :deep(button) {
    min-width: 0;
    padding: 0 1px;
    font-size: var(--font-size-small);
  }
}
</style>
