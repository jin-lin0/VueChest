<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  BadgeCheck,
  Download,
  SearchX,
  SlidersHorizontal,
  Star,
  Store,
  TriangleAlert,
} from '@lucide/vue'
import { useMarketStore, type CatalogParams } from '@/stores/market'
import { api } from '@/lib/request'
import Skeleton from '@/components/common/Skeleton.vue'
import AppIcon from '@/components/business/AppIcon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Popover from '@/components/common/Popover.vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import MarketActions from './MarketActions.vue'
import { useMarket } from './market'

const store = useMarketStore()
const route = useRoute()
const { keyword, pending, applyFilters, search, detailLink, restoreScroll } = useMarket()
const sorts = [
  { value: 'createdAt', label: '最新上架' },
  { value: 'updatedAt', label: '最近更新' },
  { value: 'downloads', label: '下载最多' },
  { value: 'rating', label: '评分最高' },
] as const
const filterOpen = ref(false)
const category = computed(() =>
  typeof route.query.category === 'string' ? route.query.category : '',
)
const categoryNames = ref<string[]>([])
const categories = computed(() => Array.from(new Set(['', ...categoryNames.value, category.value])))
const page = computed(() =>
  Math.max(1, Math.min(100000, Number.parseInt(String(route.query.page), 10) || 1)),
)
const sort = computed(
  () => sorts.find((option) => option.value === route.query.sort)?.value || 'createdAt',
)
const official = computed(() => route.query.official === '1')
const hideInstalled = computed(() => route.query.hide === '1')
const filterCount = computed(() => Number(official.value) + Number(hideInstalled.value))
const filtering = computed(() => !!(keyword.value || category.value || filterCount.value))
const params = computed<CatalogParams>(() => ({
  page: page.value,
  limit: 18,
  sort: sort.value,
  keyword: keyword.value || undefined,
  category: category.value || undefined,
  official: official.value,
  exclude: hideInstalled.value ? store.installedApps.map((app) => app.id) : undefined,
}))
async function loadApps() {
  if (route.name !== 'market') return
  const current = params.value
  const result = await store.fetchApps(current)
  if (!result || route.name !== 'market' || params.value !== current) return
  if (page.value > Math.max(1, result.totalPages)) {
    void applyFilters({ page: result.totalPages > 1 ? result.totalPages : undefined })
    return
  }
  restoreScroll()
}
watch(params, loadApps, { immediate: true })
function resetFilters() {
  search.value = ''
  void applyFilters({ category: undefined, official: undefined, hide: undefined })
}
onMounted(async () => {
  try {
    const { data } = await api.get<{ data: { name: string }[] }>('/api/market/categories', {
      auth: false,
    })
    categoryNames.value = data.map((item) => item.name).filter(Boolean)
  } catch {
    categoryNames.value = ['工具', '效率', '娱乐', '开发', '游戏', '生活', '教育']
  }
})
</script>
<template>
  <section class="mk-discover" aria-label="发现应用">
    <div class="mk-toolbar">
      <div class="mk-categories" aria-label="应用分类">
        <button
          v-for="cat in categories"
          :key="cat"
          class="category-tab"
          :aria-pressed="category === cat"
          @click="applyFilters({ category: cat || undefined })"
        >
          {{ cat || '全部' }}
        </button>
      </div>
      <span class="mk-total" aria-live="polite">{{
        pending || store.isLoading || store.fetchError ? '' : store.totalApps + ' 个应用'
      }}</span>
      <div class="mk-inline mk-tools">
        <Popover v-model:open="filterOpen">
          <template #trigger="{ toggle }">
            <button
              class="mk-btn"
              :class="{ 'mk-soft': filterCount }"
              :aria-expanded="filterOpen"
              @click="toggle"
            >
              <SlidersHorizontal :size="15" />筛选{{ filterCount ? ' · ' + filterCount : '' }}
            </button>
          </template>
          <div class="mk-pop mk-filters">
            <SettingRow
              label="仅看官方"
              :model-value="official"
              @update:model-value="applyFilters({ official: $event ? '1' : undefined })"
            />
            <SettingRow
              label="隐藏已安装"
              :model-value="hideInstalled"
              @update:model-value="applyFilters({ hide: $event ? '1' : undefined })"
            />
          </div>
        </Popover>
        <CustomSelect
          aria-label="排序方式"
          :options="[...sorts]"
          :model-value="sort"
          width="120px"
          size="sm"
          @update:model-value="
            applyFilters({ sort: $event === 'createdAt' ? undefined : String($event) })
          "
        />
      </div>
    </div>
    <div
      v-if="pending || store.isLoading"
      class="mk-grid market-skel"
      aria-label="正在加载应用"
      aria-busy="true"
    >
      <div v-for="n in 6" :key="n" class="mk-card mk-skeleton">
        <Skeleton :width="52" :height="52" :radius="15" />
        <div>
          <Skeleton :width="88" :height="18" text /><Skeleton :width="164" :height="14" text />
        </div>
      </div>
    </div>
    <EmptyState v-else-if="store.fetchError" :icon="TriangleAlert" title="应用市场加载失败">
      <button class="mk-btn" @click="loadApps">重新加载</button>
    </EmptyState>
    <EmptyState
      v-else-if="!store.availableApps.length"
      :icon="filtering ? SearchX : Store"
      :title="filtering ? '没有匹配的应用' : '暂无应用'"
    >
      <button v-if="filtering" class="mk-btn" @click="resetFilters">清除筛选</button>
    </EmptyState>
    <template v-else>
      <div class="mk-grid">
        <article class="mk-card mk-product" v-for="app in store.availableApps" :key="app.id">
          <AppIcon :app-key="`market:${app.id}`" :icon="app.icon" :size="54" />
          <div class="mk-copy">
            <h2 class="mk-title">
              <RouterLink class="mk-hit" :to="detailLink(app.id)" :title="app.name">{{
                app.name
              }}</RouterLink>
              <BadgeCheck v-if="app.isOfficial" class="mk-official" :size="17" aria-label="官方应用"
                ><title>官方应用</title></BadgeCheck
              >
            </h2>
            <div class="mk-meta">
              <span>{{ app.category }}</span>
              <span v-if="app.downloads"
                ><Download :size="13" aria-label="下载量" />{{ app.downloads }}</span
              >
              <span v-if="app.rating?.count"
                ><Star :size="13" fill="currentColor" aria-label="评分" />{{
                  app.rating.average
                }}</span
              >
            </div>
          </div>
          <MarketActions :app="app" />
          <p v-if="app.description">{{ app.description }}</p>
        </article>
      </div>
      <CustomPagination
        v-if="store.catalogPages > 1"
        :total="store.totalApps"
        :page-count="store.catalogPages"
        :current-page="page"
        compact
        item-label="个应用"
        @update:current-page="applyFilters({ page: $event > 1 ? $event : undefined })"
      />
    </template>
  </section>
</template>
<style scoped>
.mk-categories {
  display: flex;
  gap: 5px;
  overflow: auto;
  scrollbar-width: none;
}
.category-tab {
  flex: none;
  padding: 7px 15px;
  border: 0;
  border-radius: 10px;
  color: var(--text-secondary);
  background: none;
  font-size: var(--font-size-body);
  cursor: pointer;
  font-weight: 500;
}
.category-tab:hover {
  background: var(--bg-card);
}
.category-tab[aria-pressed='true'] {
  background: var(--mk-primary);
  color: var(--text-inverse);
  box-shadow: inset 0 1px 0 #ffffff20;
}
.mk-total {
  display: none;
}
.mk-filters {
  width: 206px;
  padding: 4px 14px;
}
.mk-tools {
  gap: 10px;
}
.mk-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
  margin-bottom: 24px;
}
.mk-product {
  display: grid;
  position: relative;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 15px 13px;
  align-items: center;
  align-content: start;
  padding: 21px 20px;
  transition:
    box-shadow var(--transition),
    border-color var(--transition);
}
.mk-product:hover,
.mk-product:focus-within {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--border-light));
  box-shadow: 0 7px 22px rgba(var(--accent-rgb), 0.09);
}
.mk-product p {
  grid-column: 1/-1;
  display: -webkit-box;
  overflow: hidden;
  text-wrap: balance;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
  color: var(--text-secondary);
  font-size: var(--font-size-body);
  line-height: 1.65;
}
.mk-hit::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--radius-lg);
}
.mk-product :deep(.mk-actions) {
  position: relative;
}
.mk-skeleton {
  min-height: 149px;
  display: flex;
  gap: 14px;
  padding: 20px;
}
.mk-skeleton > div {
  display: grid;
  align-content: start;
  gap: 12px;
  padding-top: 3px;
}
@media (max-width: 1070px) {
  .mk-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 740px) {
  .mk-toolbar {
    flex-wrap: wrap;
    gap: 10px;
  }
  .mk-categories {
    width: 100%;
  }
  .mk-total {
    display: block;
    font-size: var(--font-size-control);
    color: var(--text-muted);
  }
  .mk-filters {
    max-width: calc(100vw - 158px);
  }
  .mk-tools {
    margin-left: auto;
  }
  .mk-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .mk-product {
    padding: 16px;
    gap: 12px;
  }
}
@media (max-width: 370px) {
  .mk-total {
    display: none;
  }
  .mk-tools {
    margin-left: 0;
    justify-content: space-between;
    width: 100%;
  }
  .mk-tools :deep(.vc-popover__panel) {
    left: 0;
    right: auto;
  }
  .mk-filters {
    max-width: 206px;
  }
}
</style>
