<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowUpCircle, LayoutGrid, SearchX } from '@lucide/vue'
import { useMarketStore } from '@/stores/market'
import EmptyState from '@/components/common/EmptyState.vue'
import { filterApps } from '@/lib/app-search'
import MarketRow from './MarketRow.vue'
import { useMarket } from './market'

const route = useRoute()
const router = useRouter()
const store = useMarketStore()
const { openDialog, search, typeSearch } = useMarket()
const items = computed(() => filterApps(store.installedApps, search.value))
watch(
  () => [route.query.action, route.query.app, store.installedApps] as const,
  ([action, id, apps]) => {
    if (action !== 'clear' || !apps.some((item) => item.id === Number(id))) return
    openDialog('clear', Number(id))
    void router.replace({
      path: route.path,
      query: { ...route.query, action: undefined, app: undefined },
    })
  },
  { immediate: true },
)
</script>
<template>
  <section aria-label="已安装应用">
    <div class="mk-toolbar">
      <h2 class="mk-heading">已安装 · {{ items.length }}</h2>
      <RouterLink class="mk-btn" to="/market/updates"
        ><ArrowUpCircle :size="16" />{{
          store.availableUpdates.length ? store.availableUpdates.length + ' 个可用更新' : '检查更新'
        }}</RouterLink
      >
    </div>
    <div v-if="items.length" class="mk-card">
      <MarketRow v-for="app in items" :key="app.id" :app="app">
        <template #meta>
          <span>v{{ app.version }}</span>
          <span
            >{{ app.updatedAt ? '更新于' : '安装于' }}
            {{ new Date(app.updatedAt || app.installedAt).toLocaleDateString() }}</span
          >
        </template>
      </MarketRow>
    </div>
    <EmptyState v-else-if="search" :icon="SearchX" title="没有匹配的应用">
      <button class="mk-btn" @click="typeSearch('')">清空搜索</button>
    </EmptyState>
    <EmptyState v-else :icon="LayoutGrid" title="还没有安装应用">
      <RouterLink to="/market" class="mk-btn mk-primary">发现应用</RouterLink>
    </EmptyState>
  </section>
</template>
