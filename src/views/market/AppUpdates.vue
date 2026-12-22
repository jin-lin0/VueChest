<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { CircleCheck, RefreshCw, ShieldAlert } from '@lucide/vue'
import { useMarketStore, needsUpdateConsent } from '@/stores/market'
import EmptyState from '@/components/common/EmptyState.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import MarketRow from './MarketRow.vue'
const store = useMarketStore()
const eligible = computed(() => store.availableUpdates.filter((item) => !needsUpdateConsent(item)))
const recent = computed(() =>
  store.installedApps
    .filter((item) => item.updatedAt && !store.hasUpdate(item.id))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, 8),
)
function check() {
  void store.checkForUpdates({ force: true })
}
onMounted(check)
</script>
<template>
  <section aria-label="更新">
    <div class="mk-card mk-row mk-check">
      <div>
        <SettingRow
          label="自动更新"
          :model-value="store.autoUpdateEnabled"
          @update:model-value="store.setAutoUpdate(!!$event)"
        />
      </div>
      <button
        class="mk-btn"
        :disabled="store.isCheckingUpdates || store.isUpdatingAll"
        @click="check"
      >
        <RefreshCw :size="15" :class="{ 'mk-spin': store.isCheckingUpdates }" />{{
          store.isCheckingUpdates ? '正在检查' : store.updateCheckError ? '重新检查' : '检查更新'
        }}
      </button>
    </div>
    <p v-if="store.updateCheckError" class="mk-note mk-danger" role="alert">
      {{ store.updateCheckError }}
    </p>
    <template v-if="store.availableUpdates.length">
      <div class="mk-section-head">
        <h2 class="mk-heading">可用更新 · {{ store.availableUpdates.length }}</h2>
        <button
          class="mk-btn mk-primary"
          v-if="eligible.length || store.isUpdatingAll"
          :disabled="store.isUpdatingAll || store.isCheckingUpdates"
          @click="store.updateAll()"
        >
          {{
            store.isUpdatingAll
              ? '正在更新'
              : (eligible.length === store.availableUpdates.length ? '全部更新' : '批量更新') +
                ' (' +
                eligible.length +
                ')'
          }}
        </button>
      </div>
      <div class="mk-card">
        <MarketRow
          v-for="item in store.availableUpdates"
          :key="item.installed.id"
          :app="item.installed"
        >
          <template #meta>
            <span>v{{ item.installed.version }} → v{{ item.latest.version }}</span>
            <time>{{ new Date(item.latest.updatedAt).toLocaleDateString() }}</time>
            <span v-if="needsUpdateConsent(item)" class="mk-approval"
              ><ShieldAlert :size="14" />需确认新权限</span
            >
          </template>
          <p v-if="item.latest.releaseNotes" class="mk-muted">{{ item.latest.releaseNotes }}</p>
          <p v-if="store.updateErrors[item.installed.id]" class="mk-danger" role="alert">
            {{ store.updateErrors[item.installed.id] }}
          </p>
        </MarketRow>
      </div>
    </template>
    <EmptyState
      v-else-if="!store.updateCheckError"
      :icon="store.isCheckingUpdates ? RefreshCw : CircleCheck"
      :title="
        store.isCheckingUpdates
          ? '正在检查更新'
          : store.installedApps.length
            ? '应用均为最新版本'
            : '暂无可用更新'
      "
    >
      <RouterLink v-if="!store.installedApps.length" to="/market" class="mk-btn"
        >发现应用</RouterLink
      >
    </EmptyState>
    <template v-if="recent.length">
      <div class="mk-section-head"><h2 class="mk-heading">最近更新</h2></div>
      <div class="mk-card">
        <MarketRow v-for="app in recent" :key="app.id" :app="app">
          <template #meta
            ><span
              >{{ app.previousVersion ? 'v' + app.previousVersion + ' → ' : '' }}v{{
                app.version
              }}</span
            ><time>{{ new Date(app.updatedAt!).toLocaleString() }}</time></template
          >
        </MarketRow>
      </div>
    </template>
  </section>
</template>
<style scoped>
.mk-check {
  justify-content: space-between;
  padding-block: 10px;
}
.mk-check > div {
  min-width: 132px;
}
.mk-approval {
  color: var(--warning-text);
}
.mk-check + .mk-danger {
  color: var(--danger-text);
}
</style>
