<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check, LayoutGrid, Plus, Search } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { useWorkspaceStore } from '@/stores/workspace'
import AppIcon from '@/components/business/AppIcon.vue'
import { filterApps, type WorkspaceApp } from '@/lib/app-search'

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ apps: WorkspaceApp[] }>()
const workspace = useWorkspaceStore()
const query = ref('')
const results = computed(() => filterApps(props.apps, query.value))
const selectedCount = computed(
  () => props.apps.filter((app) => workspace.hasApp(app.appKey)).length,
)

watch(open, (value) => {
  if (value) query.value = ''
})
</script>

<template>
  <Modal v-model:open="open" title="管理应用" :icon="LayoutGrid" width="min(720px, 94vw)">
    <div class="manager-toolbar">
      <strong>{{ workspace.activeWorkspace.name }}</strong>
      <label>
        <Search :size="16" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          placeholder="搜索已安装应用"
          aria-label="搜索已安装应用"
        />
      </label>
    </div>
    <div v-if="results.length" class="manager-list">
      <button
        v-for="app in results"
        :key="app.appKey"
        class="manager-item"
        :aria-pressed="workspace.hasApp(app.appKey)"
        @click="workspace.toggleApp(app.appKey)"
      >
        <AppIcon :app-key="app.appKey" :icon="app.icon" />
        <span class="manager-copy">
          <strong>{{ app.name }}</strong>
          <small>{{ app.summary || app.description }}</small>
        </span>
        <span class="checkmark">
          <component
            :is="workspace.hasApp(app.appKey) ? Check : Plus"
            :size="15"
            aria-hidden="true"
          />
        </span>
      </button>
    </div>
    <EmptyState v-else :icon="Search" title="没有匹配的应用" />
    <template #footer>
      <span class="count" aria-live="polite">已选 {{ selectedCount }} 个应用</span>
      <button type="button" class="vc-modal-action primary" @click="open = false">完成</button>
    </template>
  </Modal>
</template>

<style scoped>
.manager-toolbar,
.manager-toolbar label,
.manager-item {
  display: flex;
  align-items: center;
  gap: 10px;
}

.manager-toolbar {
  justify-content: space-between;
  margin-bottom: 16px;
  color: var(--text-primary);
}
.manager-toolbar strong {
  overflow-wrap: anywhere;
}
.manager-toolbar label {
  flex: none;
  width: min(240px, 50%);
  padding: 9px 12px;
  border: 1px solid var(--border-light);
  border-radius: 10px;
  background: var(--bg-page);
  color: var(--text-muted);
}
.manager-toolbar label:focus-within {
  border-color: var(--accent);
}
.manager-toolbar input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text-primary);
  font-size: var(--font-size-control);
}
.manager-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.manager-item {
  --icon-size: 36px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--border-light);
  border-radius: 12px;
  background: var(--bg-card);
  color: var(--text-primary);
  cursor: pointer;
  text-align: left;
  font-size: var(--font-size-control);
}
.manager-item[aria-pressed='true'] {
  border-color: color-mix(in srgb, var(--accent) 38%, var(--border-light));
  background: color-mix(in srgb, var(--accent) 6%, var(--bg-card));
}
.manager-item:hover {
  border-color: var(--accent);
}
.manager-copy {
  min-width: 0;
  flex: 1;
  display: grid;
  gap: 3px;
}
.manager-copy strong,
.manager-copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.manager-copy small,
.count {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}
.checkmark {
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;
  border-radius: 50%;
  background: var(--bg-hover);
  color: var(--text-secondary);
}
.manager-item[aria-pressed='true'] .checkmark {
  background: var(--accent);
  color: var(--accent-contrast);
}
.count {
  align-self: center;
  margin-right: auto;
}
@media (max-width: 620px) {
  .manager-list {
    grid-template-columns: minmax(0, 1fr);
  }
  .manager-toolbar {
    flex-direction: column;
    align-items: stretch;
  }
  .manager-toolbar label {
    width: 100%;
  }
}
</style>
