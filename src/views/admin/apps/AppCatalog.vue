<script setup lang="ts">
import { computed, onBeforeUnmount, onActivated, onDeactivated, ref } from 'vue'
import {
  Download,
  Ellipsis,
  ExternalLink,
  History,
  LayoutGrid,
  Pencil,
  RotateCcw,
  Search,
  SearchX,
  Store,
  Trash2,
  Upload,
  X,
} from '@lucide/vue'
import { RouterLink } from 'vue-router'
import CustomSelect from '@/components/common/CustomSelect.vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import Popover from '@/components/common/Popover.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { api } from '@/lib/request'
import { formatDate } from '@/utils/common'
import { useConfirm } from '@/composables/useConfirm'
import AdminIconButton from '../AdminIconButton.vue'
import AppProfileDialog from './AppProfileDialog.vue'
import MarketIcon from './MarketIcon.vue'
import ListState from './ListState.vue'
import {
  type AppItem,
  type Page,
  formatCount,
  statusLabels,
  useListRequest,
  useAppActions,
} from './management'

const emit = defineEmits<{ changed: [] }>()
const { confirm } = useConfirm()
const { load, loading, error } = useListRequest()
const { load: loadCategories } = useListRequest()
const { busy, run, download, toggleListing } = useAppActions()
const kindOptions = [
  { value: '', label: '全部' },
  { value: 'true', label: '官方' },
  { value: 'false', label: '第三方' },
]
const statusOptions = [
  { value: '', label: '全部状态' },
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'listed', label: '已上架' },
  { value: 'hidden', label: '已下架' },
  { value: 'rejected', label: '已拒绝' },
]
const sorts = [
  { value: 'createdAt', label: '最新创建' },
  { value: 'updatedAt', label: '最近更新' },
  { value: 'downloads', label: '下载量最高' },
]
const categories = ref<string[]>([])
const categoryOptions = computed(() => [
  { value: '', label: '全部分类' },
  ...categories.value.map((label) => ({ label, value: label })),
])
const searchInput = ref<HTMLInputElement>()
const keyword = ref('')
const category = ref('')
const status = ref('')
const official = ref('')
const sort = ref('createdAt')
const filtered = computed(
  () => !!(keyword.value.trim() || category.value || status.value || official.value),
)
const result = ref<Page<AppItem>>({ items: [], total: 0, page: 1, totalPages: 0 })
const pageSize = ref(20)
const editing = ref<AppItem | null>(null)
const menu = ref<number | null>(null)
const openAbove = ref(false)
function toggleMenu(event: MouseEvent, toggle: () => void) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  openAbove.value =
    window.innerHeight - rect.bottom < 235 && rect.top > window.innerHeight - rect.bottom
  toggle()
}
let timer: ReturnType<typeof setTimeout> | undefined
function changePage(page = 1, limit = pageSize.value) {
  if (timer !== undefined) {
    clearTimeout(timer)
    timer = undefined
    page = 1
  }
  menu.value = null
  const params = new URLSearchParams({ page: String(page), limit: String(limit), sort: sort.value })
  if (keyword.value.trim()) params.set('keyword', keyword.value.trim())
  if (category.value) params.set('category', category.value)
  if (official.value) params.set('official', official.value)
  if (['listed', 'hidden'].includes(status.value))
    params.set('listed', String(status.value === 'listed'))
  else if (status.value) params.set('status', status.value)
  void load<Page<AppItem>>(`/api/market/apps?${params}`, (data) => {
    const last = Math.max(1, data.totalPages)
    if (page > last) return changePage(last, limit)
    result.value = data
    pageSize.value = limit
  })
}
function search(e: Event) {
  clearTimeout(timer)
  if (!(e as InputEvent).isComposing) timer = setTimeout(() => changePage(), 350)
}
function clear(reset = false) {
  keyword.value = ''
  if (reset) {
    category.value = status.value = official.value = ''
    sort.value = 'createdAt'
  }
  changePage()
  searchInput.value?.focus()
}
function refresh() {
  changePage(result.value.page)
  void loadCategories<string[]>('/api/market/admin/categories', (data) => {
    categories.value = data
    if (category.value && !data.includes(category.value)) {
      category.value = ''
      changePage()
    }
  })
}
function changed() {
  editing.value = null
  refresh()
  emit('changed')
}
async function remove(app: AppItem) {
  menu.value = null
  if (
    !(await confirm(`确定永久删除「${app.name}」及其所有版本、审核记录和举报吗？此操作无法撤销。`))
  )
    return
  if (await run(() => api.delete(`/api/market/apps/${app.id}`), '应用已删除')) changed()
}
async function listing(app: AppItem) {
  menu.value = null
  if (await toggleListing(app)) changed()
}
onActivated(refresh)
onDeactivated(() => {
  clearTimeout(timer)
  menu.value = null
  editing.value = null
})
onBeforeUnmount(() => clearTimeout(timer))
defineExpose({ refresh, loading })
function downloadApp(id: number) {
  menu.value = null
  void download(id)
}
</script>
<template>
  <section aria-label="应用列表">
    <form class="admin-toolbar filters" @submit.prevent="changePage()">
      <div class="admin-search">
        <Search :size="16" aria-hidden="true" />
        <input
          ref="searchInput"
          v-model="keyword"
          class="admin-input"
          type="search"
          placeholder="搜索应用"
          aria-label="搜索应用名称或描述"
          @input="search"
        />
        <AdminIconButton
          v-if="keyword"
          class="clear"
          variant="quiet"
          label="清除搜索"
          @click="clear()"
          ><X :size="16"
        /></AdminIconButton>
      </div>
      <CustomSelect
        v-model="category"
        class="category"
        aria-label="应用分类"
        :options="categoryOptions"
        @change="changePage()"
      />
      <CustomSelect
        v-model="status"
        class="status"
        aria-label="应用状态"
        :options="statusOptions"
        @change="changePage()"
      />
      <SettingChoices
        v-model="official"
        class="kind"
        label="应用来源"
        :options="kindOptions"
        @update:model-value="changePage()"
      />
      <CustomSelect
        v-model="sort"
        class="sort"
        aria-label="排序方式"
        :options="sorts"
        @change="changePage()"
      />
      <AdminIconButton
        v-if="filtered || sort !== 'createdAt'"
        class="reset"
        label="重置筛选"
        variant="quiet"
        @click="clear(true)"
        ><RotateCcw :size="16"
      /></AdminIconButton>
    </form>
    <ListState
      :loading="loading"
      :error="error"
      :empty="!result.items.length"
      :icon="filtered ? SearchX : LayoutGrid"
      :title="filtered ? '没有符合条件的应用' : '暂无应用'"
      @retry="refresh"
    >
      <template #empty
        ><button v-if="filtered" class="admin-button" type="button" @click="clear(true)">
          清除筛选
        </button></template
      >
      <table class="catalog" aria-label="应用列表">
        <thead>
          <tr>
            <th scope="col">应用</th>
            <th scope="col" class="cat">分类</th>
            <th scope="col" class="author">作者</th>
            <th scope="col" class="state">状态</th>
            <th scope="col" class="downloads">下载量</th>
            <th scope="col" class="date">{{ sort === 'updatedAt' ? '更新日期' : '创建日期' }}</th>
            <th scope="col" class="actions">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="app in result.items" :key="app.id">
            <th scope="row" class="identity">
              <div class="admin-identity">
                <MarketIcon :app-id="app.id" :icon="app.icon" />
                <div class="admin-identity-copy">
                  <div class="name">
                    <strong>{{ app.name }}</strong
                    ><span v-if="app.isOfficial" class="admin-pill accent">官方</span
                    ><span>v{{ app.version }}</span>
                  </div>
                  <small v-if="app.description" :title="app.description">{{
                    app.description
                  }}</small>
                </div>
              </div>
            </th>
            <td class="cat">{{ app.category || '未分类' }}</td>
            <td class="author">{{ app.author || '—' }}</td>
            <td class="state">
              <span :class="app.status === 'approved' && !app.isListed ? 'hidden' : app.status">
                {{
                  app.status === 'approved'
                    ? app.isListed
                      ? '已上架'
                      : '已下架'
                    : statusLabels[app.status]
                }}</span
              >
            </td>
            <td class="downloads">
              <Download :size="13" aria-hidden="true" />{{ formatCount(app.downloads) }}
            </td>
            <td class="date">
              {{ formatDate(sort === 'updatedAt' ? app.updatedAt : app.createdAt, 'YYYY-MM-DD') }}
            </td>
            <td class="actions">
              <div class="admin-actions">
                <AdminIconButton
                  variant="quiet"
                  :label="`编辑应用 ${app.name}`"
                  hint="编辑应用"
                  aria-haspopup="dialog"
                  @click="editing = app"
                  ><Pencil :size="16"
                /></AdminIconButton>
                <RouterLink
                  class="versions"
                  :to="{ name: 'admin-apps', query: { view: 'reviews', appId: String(app.id) } }"
                  :aria-label="`版本管理 ${app.name}`"
                  title="版本管理"
                  ><History :size="16"
                /></RouterLink>
                <Popover
                  :class="{ above: openAbove }"
                  :open="menu === app.id"
                  @update:open="menu = $event ? app.id : null"
                >
                  <template #trigger="{ toggle, open }">
                    <AdminIconButton
                      :label="`更多操作 ${app.name}`"
                      hint="更多操作"
                      variant="quiet"
                      :aria-expanded="open"
                      :disabled="busy"
                      @click="toggleMenu($event, toggle)"
                      ><Ellipsis :size="18"
                    /></AdminIconButton>
                  </template>
                  <div class="menu">
                    <RouterLink
                      :to="{
                        path: '/market/upload',
                        query: { from: 'admin', appId: String(app.id) },
                      }"
                      ><Upload :size="15" />发布新版本</RouterLink
                    >
                    <RouterLink v-if="app.status === 'approved'" :to="`/market/${app.id}`"
                      ><ExternalLink :size="15" />市场详情</RouterLink
                    >
                    <button type="button" @click="downloadApp(app.id)">
                      <Download :size="15" />下载 JS
                    </button>
                    <button v-if="app.status === 'approved'" type="button" @click="listing(app)">
                      <Store :size="15" />{{ app.isListed ? '下架应用' : '重新上架' }}
                    </button>
                    <button type="button" class="danger" @click="remove(app)">
                      <Trash2 :size="15" />删除应用
                    </button>
                  </div>
                </Popover>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </ListState>
    <CustomPagination
      v-if="result.total && !error"
      class="admin-pagination"
      aria-label="应用管理分页"
      item-label="个"
      :current-page="result.page"
      :page-count="result.totalPages"
      :page-size="pageSize"
      :page-sizes="[10, 20, 50]"
      :total="result.total"
      :disabled="loading"
      @update:current-page="changePage"
      @update:page-size="changePage(1, $event)"
    />
    <AppProfileDialog :app="editing" @close="editing = null" @saved="changed" />
  </section>
</template>
<style scoped>
.filters .custom-select {
  min-width: 0;
  width: 122px;
}
.filters .sort {
  width: 136px;
}
.filters .admin-search {
  flex: 1 1 180px;
}
.admin-search input {
  padding-right: 35px;
  height: 38px;
}
.admin-search input::-webkit-search-cancel-button {
  display: none;
}
.clear {
  --admin-icon-size: 30px;
  position: absolute;
  right: 4px;
}
.clear :deep(svg) {
  position: static;
}
.kind {
  min-height: 38px;
}
.kind :deep(button) {
  font-size: var(--font-size-control);
}
.catalog {
  --admin-icon-size: 32px;
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  text-align: left;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 13px 8px;
  text-align: inherit;
  border-top: 1px solid var(--border-light);
  overflow-wrap: anywhere;
}
th:first-child {
  padding-left: 16px;
}
thead th {
  padding-block: 10px;
  background: var(--bg-subtle);
  font-size: var(--font-size-small);
  font-weight: 600;
}
.cat {
  width: 10%;
}
.author {
  width: 11%;
}
.state {
  width: 10%;
}
.downloads {
  width: 10%;
  text-align: center;
}
.downloads svg {
  display: none;
}
.date {
  width: 12%;
}
.actions {
  width: 128px;
  text-align: center;
}
tbody tr:is(:hover, :focus-within) {
  background: var(--bg-hover);
}
.name,
.state span {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--font-size-small);
}
.name {
  flex-wrap: wrap;
  row-gap: 2px;
  color: var(--text-muted);
  font-weight: 400;
}
.name .admin-pill {
  padding: 1px 5px;
  border-radius: var(--radius-xs);
}
.admin-identity-copy small {
  font-weight: 400;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.state span {
  font-weight: 500;
  white-space: nowrap;
}
.state span::before {
  content: '';
  width: 7px;
  height: 7px;
  background: currentColor;
  border-radius: 50%;
}
.approved {
  color: var(--success-text);
}
.pending {
  color: var(--warning-text);
}
.rejected,
.menu button.danger {
  color: var(--danger-text);
}
.admin-actions {
  justify-content: center;
  flex-wrap: nowrap;
  gap: 3px;
}
.versions {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  color: inherit;
  border-radius: var(--radius-sm);
}
.versions:hover,
.admin-actions :deep(.icon-button:hover) {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.above :deep(.vc-popover__panel) {
  top: auto;
  bottom: calc(100% + 6px);
}
.menu {
  max-height: min(240px, 48dvh);
  overflow-y: auto;
  display: grid;
  gap: 2px;
  width: 158px;
  padding: 6px;
  border: 1px solid var(--border-light);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
}
.menu button,
.menu a {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 10px;
  border-radius: var(--radius-sm);
  font: inherit;
  font-size: var(--font-size-control);
  text-decoration: none;
  color: var(--text-primary);
  background: transparent;
  cursor: pointer;
  border: none;
}
.menu :is(a, button):hover {
  background: var(--bg-hover);
}
.menu .danger:hover {
  background: var(--danger-bg);
}
@container admin-page (max-width: 880px) {
  .catalog,
  tbody {
    display: block;
  }
  thead {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  tbody tr {
    display: grid;
    align-items: center;
    grid-template-columns: minmax(0, 1fr) 90px 84px 100px;
    grid-template-areas: 'identity cat state actions' 'identity author downloads date';
    gap: 7px 12px;
    padding: 12px 16px;
    border-top: 1px solid var(--border-light);
    font-size: var(--font-size-small);
  }
  .catalog tbody tr > :is(th, td) {
    width: auto;
    min-width: 0;
    padding: 0;
    border: none;
    text-align: left;
  }
  .identity {
    grid-area: identity;
  }
  .cat {
    grid-area: cat;
  }
  .author {
    grid-area: author;
  }
  .state {
    grid-area: state;
  }
  .date {
    grid-area: date;
    justify-self: end;
  }
  .downloads {
    grid-area: downloads;
  }
  .downloads svg {
    display: inline;
    vertical-align: middle;
    margin-right: 4px;
  }
  .actions {
    grid-area: actions;
    justify-self: end;
  }
  .filters .admin-search {
    flex: 1 0 52%;
  }
  .filters .kind {
    flex: auto;
  }
  .filters .sort {
    width: 168px;
  }
}
@container admin-page (max-width:670px) {
  .filters .admin-search {
    flex-basis: 70%;
  }
  .filters .reset {
    order: 1;
  }
  .filters .category,
  .filters .status,
  .filters .kind,
  .filters .sort {
    flex: 1 0 42%;
    order: 2;
  }
  .kind :deep(button) {
    min-width: 0;
    padding-inline: 1px;
    font-size: var(--font-size-small);
  }
  tbody tr {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'identity identity state' 'cat author downloads' 'date actions actions';
    gap: 9px 12px;
    padding: 13px 12px 9px;
  }
  .state,
  .downloads {
    justify-self: end;
  }
  .date {
    justify-self: start;
  }
  .cat {
    max-width: 84px;
  }
  .admin-identity-copy small {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    white-space: normal;
  }
  .admin-actions {
    --admin-icon-size: 36px;
    gap: 6px;
  }
}
</style>
