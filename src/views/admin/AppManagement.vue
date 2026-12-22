<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { Flag, LayoutGrid, ListChecks, RefreshCw, Upload } from '@lucide/vue'
import AdminIconButton from './AdminIconButton.vue'
import AppCatalog from './apps/AppCatalog.vue'
import AppVersions from './apps/AppVersions.vue'
import AppReports from './apps/AppReports.vue'
import { formatCount, useListRequest } from './apps/management'

const views = [
  { key: 'catalog', label: '应用列表', icon: LayoutGrid },
  { key: 'reviews', label: '审核中心', icon: ListChecks },
  { key: 'reports', label: '举报管理', icon: Flag },
] as const
type View = (typeof views)[number]['key']
const route = useRoute()
const view = computed<View>(() =>
  route.query.view === 'reviews' || route.query.view === 'reports' ? route.query.view : 'catalog',
)
const counts = ref<Record<View, number>>()
const { load } = useListRequest()
const active = ref<{ refresh: () => void; loading: boolean }>()
function refreshCounts() {
  void load<Record<View, number>>('/api/market/admin/counts', (data) => {
    counts.value = data
  })
}
function refresh() {
  active.value?.refresh()
  refreshCounts()
}
onMounted(refreshCounts)
</script>

<template>
  <div class="admin-page app-management">
    <header class="admin-page-header">
      <h1>应用管理</h1>
      <div class="admin-actions">
        <AdminIconButton
          label="刷新应用管理"
          :busy="active?.loading"
          :disabled="active?.loading"
          @click="refresh"
        >
          <RefreshCw :size="16" aria-hidden="true" />
        </AdminIconButton>
        <RouterLink
          class="admin-button upload"
          :to="{ path: '/market/upload', query: { from: 'admin' } }"
        >
          <Upload :size="16" aria-hidden="true" />上传应用
        </RouterLink>
      </div>
    </header>
    <div class="admin-panel">
      <nav class="views" aria-label="应用管理视图">
        <RouterLink
          v-for="tab in views"
          :key="tab.key"
          custom
          :to="{ name: 'admin-apps', query: tab.key === 'catalog' ? {} : { view: tab.key } }"
          v-slot="{ href, navigate }"
        >
          <a :href="href" :aria-current="view === tab.key ? 'page' : undefined" @click="navigate">
            <component :is="tab.icon" :size="16" aria-hidden="true" />{{ tab.label }}
            <span
              v-if="counts"
              :class="{ pending: tab.key !== 'catalog' && counts[tab.key] > 0 }"
              :title="
                tab.key === 'catalog' ? '应用总数' : tab.key === 'reviews' ? '待审核' : '待处理'
              "
              >{{ formatCount(counts[tab.key]) }}</span
            >
          </a>
        </RouterLink>
      </nav>
      <KeepAlive include="AppCatalog">
        <AppCatalog v-if="view === 'catalog'" ref="active" @changed="refreshCounts" />
        <AppVersions v-else-if="view === 'reviews'" ref="active" @changed="refreshCounts" />
        <AppReports v-else ref="active" @changed="refreshCounts" />
      </KeepAlive>
    </div>
  </div>
</template>
<style scoped>
.app-management {
  gap: 16px;
  --admin-icon-size: 36px;
}
.upload,
.upload:hover {
  background: var(--gradient-primary);
  color: var(--accent-contrast);
  border-color: transparent;
  padding-inline: 15px;
}
.upload:hover {
  filter: brightness(1.06);
}
.views {
  display: flex;
  align-items: stretch;
  gap: 26px;
  padding: 0 18px;
  border-bottom: 1px solid var(--border-light);
}
.views a {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  color: var(--text-secondary);
  font-size: var(--font-size-body);
  font-weight: 500;
  min-height: 54px;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  text-decoration: none;
  white-space: nowrap;
}
.views a:hover,
.views a[aria-current] {
  color: var(--accent-text);
}
.views a[aria-current] {
  border-color: var(--accent);
  font-weight: 650;
}
.views span {
  min-width: 21px;
  text-align: center;
  padding: 0 6px;
  line-height: 20px;
  font-size: var(--font-size-small);
  font-variant-numeric: tabular-nums;
  background: var(--bg-subtle);
  color: var(--text-muted);
  border-radius: var(--radius-pill);
}
.views a[aria-current] span,
.views span.pending {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.app-management :deep(.admin-pagination) {
  border-top: 1px solid var(--border-light);
  padding: 14px;
}
.app-management :deep(.admin-toolbar) {
  gap: 8px;
  padding: 16px;
}
@container admin-page (max-width: 580px) {
  .admin-page-header h1 {
    font-size: var(--font-size-heading);
  }
  .admin-actions {
    gap: 6px;
  }
  .upload,
  .upload:hover {
    padding-inline: 10px;
  }
  .views {
    gap: 6px;
    justify-content: space-between;
    padding: 0 10px;
  }
  .views a {
    min-height: 46px;
    font-size: var(--font-size-small);
    gap: 4px;
  }
  .views svg {
    display: none;
  }
  .views span {
    min-width: 16px;
    padding: 0 4px;
  }
  .app-management :deep(.admin-toolbar) {
    padding: 12px;
  }
}
@container admin-page (max-width: 325px) {
  .views {
    gap: 3px;
    padding: 0 8px;
  }
  .views a {
    gap: 2px;
  }
  .views span {
    max-width: 34px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
