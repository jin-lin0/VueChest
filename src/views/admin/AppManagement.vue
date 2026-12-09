<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  Check,
  Download,
  Flag,
  LayoutGrid,
  ListChecks,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from '@lucide/vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import CustomSelect, { type SelectOption } from '@/components/common/CustomSelect.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Toast from '@/components/common/Toast.vue'
import { api } from '@/lib/request'
import { fetchVerifiedBundle } from '@/lib/bundle-integrity'
import { useConfirm } from '@/composables/useConfirm'
import { downloadFile } from '@/utils/common'
import AdminIconButton from './AdminIconButton.vue'

type View = 'catalog' | 'reviews' | 'reports'
type AppStatus = 'pending' | 'approved' | 'rejected'

interface MarketAppItem {
  id: number
  name: string
  icon: string
  description?: string
  version: string
  author?: string
  category?: string
  downloads: number
  isOfficial?: boolean
  isListed?: boolean
  status?: AppStatus
  allowNetwork?: string[]
  createdAt: string
}

interface PendingVersion {
  id: number
  appId: number
  version: string
  releaseNotes?: string
  createdAt: string
  app?: Pick<MarketAppItem, 'name' | 'icon' | 'version'>
}

interface AppReport {
  id: number
  appId: number
  reason: 'malware' | 'privacy' | 'fraud' | 'offensive' | 'copyright' | 'other'
  details: string
  createdAt: string
  app?: Pick<MarketAppItem, 'name' | 'icon'> | null
  reporter?: { username: string } | null
}

const views: { key: View; label: string }[] = [
  { key: 'catalog', label: '应用列表' },
  { key: 'reviews', label: '版本审核' },
  { key: 'reports', label: '举报处理' },
]
const statusLabels: Record<AppStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝',
}
const statusOptions: SelectOption[] = [
  { value: '', label: '全部状态' },
  ...Object.entries(statusLabels).map(([value, label]) => ({ value, label })),
]
const rejectOptions: SelectOption[] = [
  { value: 'functionality', label: '功能问题' },
  { value: 'security', label: '安全或权限问题' },
  { value: 'metadata', label: '描述或素材问题' },
  { value: 'compatibility', label: '兼容性问题' },
  { value: 'other', label: '其他问题' },
]
const reportReasons: Record<AppReport['reason'], string> = {
  malware: '恶意行为或病毒',
  privacy: '隐私或越权访问',
  fraud: '欺诈或误导',
  offensive: '不当内容',
  copyright: '版权问题',
  other: '其他',
}

const route = useRoute()
const { confirm } = useConfirm()
const toastRef = ref<InstanceType<typeof Toast> | null>(null)
const activeView = computed<View>(() => {
  const view = route.query.view
  return view === 'reviews' || view === 'reports' ? view : 'catalog'
})

const apps = ref<MarketAppItem[]>([])
const pendingVersions = ref<PendingVersion[]>([])
const reports = ref<AppReport[]>([])
const counts = reactive({ catalog: 0, reviews: 0, reports: 0 })
const loaded = reactive({ catalog: false, reviews: false, reports: false })
const loading = reactive({ catalog: true, reviews: true, reports: true })
const errors = reactive({ catalog: '', reviews: '', reports: '' })
const requests: Partial<Record<View, AbortController>> = {}
const categories = ref<{ name: string }[]>([])
const searchKeyword = ref('')
const filterCategory = ref('')
const filterStatus = ref('')
const hasFilters = computed(() =>
  Boolean(searchKeyword.value.trim() || filterCategory.value || filterStatus.value),
)
const categoryOptions = computed<SelectOption[]>(() => [
  { value: '', label: '全部分类' },
  ...categories.value.map(({ name }) => ({ value: name, label: name })),
])
const currentPage = ref(1)
const pageSize = ref(20)
const totalPages = ref(0)
let searchTimer: ReturnType<typeof setTimeout> | undefined

const reviewingApp = ref<number | null>(null)
const reviewingVersion = ref<number | null>(null)
const deletingApp = ref<number | null>(null)
const editingApp = ref<MarketAppItem | null>(null)
const editForm = reactive({
  name: '',
  icon: '',
  description: '',
  version: '',
  category: '',
  readme: '',
  releaseNotes: '',
  allowNetwork: '',
  isOfficial: false,
})
const editDetailsLoading = ref(false)
const editDetailsError = ref('')
const saving = ref(false)
const editDownloading = ref(false)
let detailsRequest: AbortController | undefined

const rejectTarget = ref<{ appId: number; versionId?: number; label: string } | null>(null)
const rejectCategory = ref('functionality')
const rejectMessage = ref('')
const rejecting = ref(false)
const reportTarget = ref<AppReport | null>(null)
const reportResolution = ref<'resolved' | 'dismissed'>('resolved')
const reportNote = ref('')
const savingReport = ref(false)

const date = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
const time = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  hour12: false,
})
const formatCount = new Intl.NumberFormat('zh-CN').format

function formatDate(value: string, includeTime = false) {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? '—' : (includeTime ? time : date).format(parsed)
}

function isIconUrl(icon?: string) {
  return /^https?:\/\//i.test(icon ?? '')
}

function statusOf(app: MarketAppItem) {
  return app.status ?? 'approved'
}

function statusTone(app: MarketAppItem) {
  return { pending: 'warning', approved: 'success', rejected: 'danger' }[statusOf(app)]
}

function notice(type: 'success' | 'error' | 'warning', message: string) {
  toastRef.value?.addToast(type, message)
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

async function loadView(view: View, load: (signal: AbortSignal) => Promise<void>) {
  requests[view]?.abort()
  const request = new AbortController()
  requests[view] = request
  loading[view] = true
  errors[view] = ''
  try {
    await load(request.signal)
    if (!request.signal.aborted) loaded[view] = true
  } catch (error) {
    if (!request.signal.aborted) errors[view] = errorText(error, '加载失败，请重试')
  } finally {
    if (!request.signal.aborted) loading[view] = false
  }
}

function fetchApps(page = currentPage.value, limit = pageSize.value): Promise<void> {
  return loadView('catalog', async (signal) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (searchKeyword.value.trim()) params.set('keyword', searchKeyword.value.trim())
    if (filterCategory.value) params.set('category', filterCategory.value)
    if (filterStatus.value) params.set('status', filterStatus.value)

    const { data } = await api.get<{
      data: { items: MarketAppItem[]; total: number; page: number; totalPages: number }
    }>(`/api/market/apps?${params}`, { signal })
    if (signal.aborted) return
    const lastPage = Math.max(1, data.totalPages)
    if (page > lastPage) return fetchApps(lastPage, limit)
    apps.value = data.items
    counts.catalog = data.total
    totalPages.value = data.totalPages
    currentPage.value = data.page
    pageSize.value = limit
  })
}

function fetchPendingVersions() {
  return loadView('reviews', async (signal) => {
    const { data } = await api.get<{ data: PendingVersion[] }>(
      '/api/market/admin/pending-versions',
      { signal },
    )
    if (signal.aborted) return
    pendingVersions.value = data
    counts.reviews = data.length
  })
}

function fetchReports() {
  return loadView('reports', async (signal) => {
    const { data } = await api.get<{ data: AppReport[] }>('/api/market/admin/reports?status=open', {
      signal,
    })
    if (signal.aborted) return
    reports.value = data
    counts.reports = data.length
  })
}

async function fetchCategories() {
  try {
    const { data } = await api.get<{ data: { name: string }[] }>('/api/market/categories', {
      auth: false,
    })
    categories.value = data
  } catch {
    // 分类接口不可用时仍可按名称和状态筛选。
  }
}

function changePage(page: number, limit = pageSize.value) {
  if (searchTimer !== undefined) {
    clearTimeout(searchTimer)
    searchTimer = undefined
    page = 1
  }
  void fetchApps(page, limit)
}

function onSearchInput() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    searchTimer = undefined
    void fetchApps(1)
  }, 350)
}

function clearFilters() {
  searchKeyword.value = ''
  filterCategory.value = ''
  filterStatus.value = ''
  changePage(1)
}

function refreshView() {
  if (activeView.value === 'reviews') void fetchPendingVersions()
  else if (activeView.value === 'reports') void fetchReports()
  else changePage(currentPage.value)
}

async function approveApp(app: MarketAppItem) {
  if (reviewingApp.value !== null) return
  reviewingApp.value = app.id
  try {
    await api.post(`/api/market/apps/${app.id}/approve`)
    notice('success', `应用「${app.name}」已通过审核`)
    await Promise.all([fetchApps(), fetchPendingVersions()])
  } catch (error) {
    notice('error', errorText(error, '审核失败'))
  } finally {
    reviewingApp.value = null
  }
}

async function approveVersion(version: PendingVersion) {
  if (reviewingVersion.value !== null) return
  reviewingVersion.value = version.id
  try {
    await api.post(`/api/market/apps/${version.appId}/versions/${version.id}/approve`)
    notice('success', `版本 v${version.version} 已通过审核`)
    await Promise.all([fetchPendingVersions(), fetchApps()])
  } catch (error) {
    notice('error', errorText(error, '审核失败'))
  } finally {
    reviewingVersion.value = null
  }
}

function openReject(target: NonNullable<typeof rejectTarget.value>) {
  rejectTarget.value = target
  rejectCategory.value = 'functionality'
  rejectMessage.value = ''
}

function closeReject() {
  if (!rejecting.value) rejectTarget.value = null
}

async function submitReject() {
  const target = rejectTarget.value
  if (rejecting.value || !target || rejectMessage.value.trim().length < 2) return
  rejecting.value = true
  try {
    const base = `/api/market/apps/${target.appId}`
    const path = target.versionId ? `${base}/versions/${target.versionId}/reject` : `${base}/reject`
    await api.post(path, { category: rejectCategory.value, message: rejectMessage.value.trim() })
    rejectTarget.value = null
    notice('success', '已拒绝并发送审核意见')
    await Promise.all([fetchPendingVersions(), fetchApps()])
  } catch (error) {
    notice('error', errorText(error, '拒绝失败'))
  } finally {
    rejecting.value = false
  }
}

function openReportReview(report: AppReport, resolution: 'resolved' | 'dismissed') {
  reportTarget.value = report
  reportResolution.value = resolution
  reportNote.value = ''
}

function closeReport() {
  if (!savingReport.value) reportTarget.value = null
}

async function submitReportReview() {
  const report = reportTarget.value
  if (savingReport.value || !report || reportNote.value.trim().length < 2) return
  savingReport.value = true
  try {
    await api.put(`/api/market/admin/reports/${report.id}`, {
      status: reportResolution.value,
      resolutionNote: reportNote.value.trim(),
    })
    notice('success', reportResolution.value === 'resolved' ? '举报已处理' : '举报已驳回')
    reportTarget.value = null
    await fetchReports()
  } catch (error) {
    notice('error', errorText(error, '举报处理失败'))
  } finally {
    savingReport.value = false
  }
}

async function fetchEditDetails(app: MarketAppItem) {
  detailsRequest?.abort()
  const request = new AbortController()
  detailsRequest = request
  editDetailsLoading.value = true
  editDetailsError.value = ''
  try {
    const { data } = await api.get<{ data: { readme?: string; releaseNotes?: string } }>(
      `/api/market/apps/${app.id}`,
      { signal: request.signal },
    )
    if (request.signal.aborted) return
    editForm.readme = data.readme ?? ''
    editForm.releaseNotes = data.releaseNotes ?? ''
  } catch (error) {
    if (!request.signal.aborted) editDetailsError.value = errorText(error, '加载应用详情失败')
  } finally {
    if (!request.signal.aborted) editDetailsLoading.value = false
  }
}

function openEditModal(app: MarketAppItem) {
  editingApp.value = app
  Object.assign(editForm, {
    name: app.name,
    icon: app.icon,
    description: app.description ?? '',
    version: app.version,
    category: app.category ?? '',
    readme: '',
    releaseNotes: '',
    allowNetwork: (app.allowNetwork ?? []).join(', '),
    isOfficial: Boolean(app.isOfficial),
  })
  void fetchEditDetails(app)
}

function closeEdit() {
  if (saving.value) return
  detailsRequest?.abort()
  editingApp.value = null
}

async function saveEdit() {
  const app = editingApp.value
  if (!app || saving.value || editDetailsLoading.value || editDetailsError.value) return
  const name = editForm.name.trim()
  const icon = editForm.icon.trim()
  if (!name || !icon) {
    notice('warning', '名称和图标不能为空')
    return
  }
  saving.value = true
  try {
    await api.put(`/api/market/apps/${app.id}`, {
      ...editForm,
      name,
      icon,
      version: editForm.version.trim() || '1.0.0',
      allowNetwork: editForm.allowNetwork.split(/[,\s]+/).filter(Boolean),
    })
    notice('success', '应用已更新')
    editingApp.value = null
    await fetchApps()
  } catch (error) {
    notice('error', errorText(error, '更新失败'))
  } finally {
    saving.value = false
  }
}

async function deleteApp(app: MarketAppItem) {
  if (deletingApp.value !== null) return
  if (!(await confirm(`确定删除应用「${app.name}」吗？此操作无法撤销。`))) return
  deletingApp.value = app.id
  try {
    await api.delete(`/api/market/apps/${app.id}`)
    notice('success', `应用「${app.name}」已删除`)
    await Promise.all([fetchApps(), fetchPendingVersions(), fetchReports()])
  } catch (error) {
    notice('error', errorText(error, '删除失败'))
  } finally {
    deletingApp.value = null
  }
}

async function downloadJs() {
  const app = editingApp.value
  if (!app || editDownloading.value) return
  editDownloading.value = true
  try {
    const { data } = await api.get<{ data: { fileUrl: string | null; sha256?: string | null } }>(
      `/api/market/apps/${app.id}/download`,
      { auth: false },
    )
    if (!data.fileUrl) throw new Error('当前版本没有可下载的应用包')
    const { code } = await fetchVerifiedBundle(data.fileUrl, data.sha256)
    downloadFile(`${app.name}-v${app.version}.js`, code, 'application/javascript')
    notice('success', 'JS 文件已下载')
  } catch (error) {
    notice('error', errorText(error, '下载失败'))
  } finally {
    editDownloading.value = false
  }
}

onMounted(() => {
  void fetchCategories()
  void fetchApps()
  void fetchPendingVersions()
  void fetchReports()
})
onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  Object.values(requests).forEach((request) => request.abort())
  detailsRequest?.abort()
})
</script>

<template>
  <div class="admin-page">
    <header class="admin-page-header">
      <h1>应用管理</h1>
      <div class="admin-actions">
        <button
          type="button"
          class="admin-button"
          :disabled="loading[activeView]"
          @click="refreshView"
        >
          <RefreshCw :size="15" aria-hidden="true" />
          {{ loading[activeView] ? '刷新中' : '刷新' }}
        </button>
        <RouterLink
          :to="{ path: '/market/upload', query: { from: 'admin' } }"
          class="admin-button primary"
        >
          <Upload :size="16" aria-hidden="true" /> 上传应用
        </RouterLink>
      </div>
    </header>

    <nav class="admin-tabs" aria-label="应用管理视图">
      <RouterLink
        v-for="view in views"
        :key="view.key"
        custom
        :to="{
          name: 'admin-apps',
          query: { ...route.query, view: view.key === 'catalog' ? undefined : view.key },
        }"
        v-slot="{ href, navigate }"
      >
        <a
          :href="href"
          class="admin-tab"
          :aria-current="activeView === view.key ? 'page' : undefined"
          @click="navigate"
        >
          {{ view.label }}
          <span v-if="loaded[view.key]" class="admin-tab-count">{{
            formatCount(counts[view.key])
          }}</span>
        </a>
      </RouterLink>
    </nav>

    <section v-if="activeView === 'catalog'" class="admin-panel" aria-label="应用列表">
      <form class="admin-toolbar catalog-toolbar" @submit.prevent="changePage(1)">
        <label class="admin-search">
          <Search :size="16" aria-hidden="true" />
          <input
            v-model="searchKeyword"
            type="search"
            class="admin-input"
            aria-label="搜索应用"
            placeholder="搜索应用名称或描述"
            @input="onSearchInput"
          />
        </label>
        <CustomSelect
          v-model="filterCategory"
          :options="categoryOptions"
          aria-label="应用分类"
          @change="changePage(1)"
        />
        <CustomSelect
          v-model="filterStatus"
          :options="statusOptions"
          aria-label="审核状态"
          @change="changePage(1)"
        />
        <button v-if="hasFilters" type="button" class="admin-button quiet" @click="clearFilters">
          清除筛选
        </button>
      </form>

      <div v-if="errors.catalog" class="admin-inline-state error" role="alert">
        {{ errors.catalog }}
        <button type="button" class="admin-button" @click="refreshView">重试</button>
      </div>
      <div v-else-if="loading.catalog && !loaded.catalog" class="admin-inline-state" role="status">
        正在加载应用…
      </div>
      <EmptyState
        v-else-if="!apps.length"
        :icon="LayoutGrid"
        :title="hasFilters ? '没有符合条件的应用' : '暂无应用'"
      />
      <ul v-else class="admin-rows" :aria-busy="loading.catalog" :inert="loading.catalog">
        <li v-for="app in apps" :key="app.id" class="admin-row catalog-row">
          <div class="admin-identity">
            <span class="admin-entity-icon">
              <img v-if="isIconUrl(app.icon)" :src="app.icon" alt="" loading="lazy" />
              <template v-else>{{ app.icon || app.name.charAt(0) }}</template>
            </span>
            <div class="admin-identity-copy">
              <strong>{{ app.name }}</strong>
              <small
                >v{{ app.version }} · {{ app.category || '未分类'
                }}<template v-if="app.author"> · {{ app.author }}</template></small
              >
              <small v-if="app.description" class="app-description">{{ app.description }}</small>
            </div>
          </div>
          <div class="app-status">
            <span class="admin-pill" :class="statusTone(app)">{{
              statusLabels[statusOf(app)]
            }}</span>
            <span v-if="app.isListed === false && statusOf(app) === 'approved'" class="admin-pill"
              >已下架</span
            >
            <span v-if="app.isOfficial" class="admin-pill accent">官方</span>
          </div>
          <div class="row-facts">
            <span>{{ formatCount(app.downloads) }} 次下载</span>
            <time :datetime="app.createdAt">{{ formatDate(app.createdAt) }}</time>
          </div>
          <div class="admin-actions app-actions">
            <template v-if="statusOf(app) === 'pending'">
              <button
                type="button"
                class="admin-button small primary"
                :disabled="reviewingApp !== null"
                @click="approveApp(app)"
              >
                通过
              </button>
              <button
                type="button"
                class="admin-button small danger"
                :disabled="reviewingApp !== null"
                @click="openReject({ appId: app.id, label: app.name })"
              >
                拒绝
              </button>
            </template>
            <button type="button" class="admin-button small" @click="openEditModal(app)">
              编辑
            </button>
            <AdminIconButton
              class="app-delete"
              variant="danger"
              :label="`删除应用 ${app.name}`"
              hint="删除应用"
              :disabled="deletingApp !== null"
              @click="deleteApp(app)"
            >
              <Trash2 :size="16" aria-hidden="true" />
            </AdminIconButton>
          </div>
        </li>
      </ul>
    </section>

    <CustomPagination
      v-if="activeView === 'catalog' && loaded.catalog && counts.catalog > 0 && !errors.catalog"
      class="admin-pagination"
      aria-label="应用管理分页"
      item-label="个"
      :current-page="currentPage"
      :page-count="totalPages"
      :page-size="pageSize"
      :page-sizes="[10, 20, 50]"
      :total="counts.catalog"
      :disabled="loading.catalog"
      @update:current-page="changePage"
      @update:page-size="changePage(1, $event)"
    />

    <section
      v-if="activeView === 'reviews' || activeView === 'reports'"
      class="admin-panel"
      :aria-label="activeView === 'reviews' ? '待审核版本' : '待处理举报'"
    >
      <div v-if="errors[activeView]" class="admin-inline-state error" role="alert">
        {{ errors[activeView] }}
        <button type="button" class="admin-button" @click="refreshView">重试</button>
      </div>
      <div
        v-else-if="loading[activeView] && !loaded[activeView]"
        class="admin-inline-state"
        role="status"
      >
        正在加载…
      </div>
      <EmptyState
        v-else-if="!counts[activeView]"
        :icon="activeView === 'reviews' ? ListChecks : Flag"
        :title="activeView === 'reviews' ? '暂无待审核版本' : '暂无待处理举报'"
      />

      <ul
        v-else-if="activeView === 'reviews'"
        class="admin-rows"
        :aria-busy="loading.reviews"
        :inert="loading.reviews"
      >
        <li v-for="version in pendingVersions" :key="version.id" class="admin-row queue-row">
          <header>
            <div class="admin-identity">
              <span class="admin-entity-icon">
                <img
                  v-if="isIconUrl(version.app?.icon)"
                  :src="version.app?.icon"
                  alt=""
                  loading="lazy"
                />
                <template v-else>{{
                  version.app?.icon || version.app?.name.charAt(0) || '#'
                }}</template>
              </span>
              <div class="admin-identity-copy">
                <strong>{{ version.app?.name || `应用 #${version.appId}` }}</strong>
                <small
                  ><template v-if="version.app?.version && version.app.version !== version.version"
                    >v{{ version.app.version }} → </template
                  >v{{ version.version }}</small
                >
              </div>
            </div>
            <time :datetime="version.createdAt">{{ formatDate(version.createdAt, true) }}</time>
          </header>
          <p>{{ version.releaseNotes || '未填写更新说明' }}</p>
          <div class="admin-actions">
            <button
              type="button"
              class="admin-button small primary"
              :disabled="reviewingVersion !== null"
              @click="approveVersion(version)"
            >
              {{ reviewingVersion === version.id ? '审核中' : '通过审核' }}
            </button>
            <button
              type="button"
              class="admin-button small danger"
              :disabled="reviewingVersion !== null"
              @click="
                openReject({
                  appId: version.appId,
                  versionId: version.id,
                  label: `${version.app?.name || `应用 #${version.appId}`} v${version.version}`,
                })
              "
            >
              拒绝
            </button>
          </div>
        </li>
      </ul>

      <ul v-else class="admin-rows" :aria-busy="loading.reports" :inert="loading.reports">
        <li v-for="report in reports" :key="report.id" class="admin-row queue-row">
          <header>
            <div class="admin-identity">
              <span class="admin-entity-icon">
                <Flag :size="16" aria-hidden="true" />
              </span>
              <div class="admin-identity-copy">
                <strong>{{ report.app?.name || `应用 #${report.appId}` }}</strong>
                <small
                  >{{ reportReasons[report.reason] }} ·
                  {{ report.reporter?.username || '用户' }}</small
                >
              </div>
            </div>
            <time :datetime="report.createdAt">{{ formatDate(report.createdAt, true) }}</time>
          </header>
          <p>{{ report.details }}</p>
          <div class="admin-actions">
            <button
              type="button"
              class="admin-button small primary"
              @click="openReportReview(report, 'resolved')"
            >
              标记已处理
            </button>
            <button
              type="button"
              class="admin-button small"
              @click="openReportReview(report, 'dismissed')"
            >
              驳回举报
            </button>
          </div>
        </li>
      </ul>
    </section>

    <Modal
      class="admin-modal"
      :open="!!editingApp"
      :width="620"
      title="编辑应用"
      :close-on-overlay="!saving"
      :show-close="!saving"
      @close="closeEdit"
    >
      <form id="admin-app-edit" class="admin-form" novalidate @submit.prevent="saveEdit">
        <div class="admin-form-grid">
          <label class="admin-field">
            <span>应用名称</span>
            <input v-model="editForm.name" class="admin-input" required />
          </label>
          <label class="admin-field">
            <span>图标</span>
            <input
              v-model="editForm.icon"
              class="admin-input"
              placeholder="Emoji 或图标 URL"
              required
            />
          </label>
          <label class="admin-field">
            <span>版本</span>
            <input v-model="editForm.version" class="admin-input" placeholder="1.0.0" />
          </label>
          <label class="admin-field">
            <span>分类</span>
            <input v-model="editForm.category" class="admin-input" />
          </label>
        </div>
        <label class="admin-field">
          <span>描述</span>
          <textarea v-model="editForm.description" class="admin-input" rows="2"></textarea>
        </label>
        <p v-if="editDetailsLoading" class="admin-field-help" role="status">正在加载应用说明…</p>
        <div v-else-if="editDetailsError" class="admin-field-error" role="alert">
          {{ editDetailsError }}
          <button
            v-if="editingApp"
            type="button"
            class="admin-button small"
            @click="fetchEditDetails(editingApp)"
          >
            重试
          </button>
        </div>
        <template v-else>
          <label class="admin-field">
            <span>应用说明（Markdown）</span>
            <textarea v-model="editForm.readme" class="admin-input" rows="4"></textarea>
          </label>
          <label class="admin-field">
            <span>更新说明</span>
            <textarea v-model="editForm.releaseNotes" class="admin-input" rows="3"></textarea>
          </label>
        </template>
        <label class="admin-field">
          <span>联网域名白名单</span>
          <textarea
            v-model="editForm.allowNetwork"
            class="admin-input"
            rows="2"
            placeholder="api.example.com, *.example.com"
          ></textarea>
          <small>沙箱仅允许访问这里列出的域名，支持 *. 通配子域。</small>
        </label>
        <label class="app-checkbox">
          <input v-model="editForm.isOfficial" type="checkbox" />
          标记为官方应用
        </label>
      </form>
      <template #footer>
        <AdminIconButton
          v-if="editingApp && statusOf(editingApp) === 'approved'"
          label="下载 JS"
          :disabled="editDownloading"
          :busy="editDownloading"
          @click="downloadJs"
        >
          <Download :size="17" aria-hidden="true" />
        </AdminIconButton>
        <AdminIconButton label="取消编辑" :disabled="saving" @click="closeEdit"
          ><X :size="18" aria-hidden="true"
        /></AdminIconButton>
        <AdminIconButton
          label="保存应用"
          variant="primary"
          type="submit"
          form="admin-app-edit"
          :disabled="saving || editDetailsLoading || !!editDetailsError"
          :busy="saving"
        >
          <Check :size="19" aria-hidden="true" />
        </AdminIconButton>
      </template>
    </Modal>

    <Modal
      class="admin-modal"
      :open="!!rejectTarget"
      title="填写拒绝原因"
      :width="490"
      :close-on-overlay="!rejecting"
      :show-close="!rejecting"
      @close="closeReject"
    >
      <form
        v-if="rejectTarget"
        id="admin-app-reject"
        class="admin-form"
        @submit.prevent="submitReject"
      >
        <p class="modal-context">{{ rejectTarget.label }}</p>
        <div class="admin-field">
          <span>问题类型</span>
          <CustomSelect
            v-model="rejectCategory"
            :options="rejectOptions"
            aria-label="问题类型"
            block
          />
        </div>
        <label class="admin-field">
          <span>审核意见</span>
          <textarea
            v-model="rejectMessage"
            class="admin-input"
            rows="4"
            maxlength="1000"
            placeholder="说明拒绝原因和修改建议，开发者可以看到"
          ></textarea>
          <small>{{ rejectMessage.length }} / 1000</small>
        </label>
      </form>
      <template #footer>
        <AdminIconButton label="取消拒绝" :disabled="rejecting" @click="closeReject"
          ><X :size="18" aria-hidden="true"
        /></AdminIconButton>
        <AdminIconButton
          label="确认拒绝"
          variant="danger"
          type="submit"
          form="admin-app-reject"
          :disabled="rejecting || rejectMessage.trim().length < 2"
          :busy="rejecting"
        >
          <Check :size="19" aria-hidden="true" />
        </AdminIconButton>
      </template>
    </Modal>

    <Modal
      class="admin-modal"
      :open="!!reportTarget"
      :title="reportResolution === 'resolved' ? '处理举报' : '驳回举报'"
      :width="490"
      :close-on-overlay="!savingReport"
      :show-close="!savingReport"
      @close="closeReport"
    >
      <form
        v-if="reportTarget"
        id="admin-app-report"
        class="admin-form"
        @submit.prevent="submitReportReview"
      >
        <p class="modal-context">
          {{ reportTarget.app?.name || `应用 #${reportTarget.appId}` }} ·
          {{ reportReasons[reportTarget.reason] }}
        </p>
        <blockquote class="report-context">{{ reportTarget.details }}</blockquote>
        <label class="admin-field">
          <span>处理说明</span>
          <textarea
            v-model="reportNote"
            class="admin-input"
            rows="4"
            maxlength="1000"
            placeholder="记录核查结果和处理动作"
          ></textarea>
          <small>{{ reportNote.length }} / 1000</small>
        </label>
      </form>
      <template #footer>
        <AdminIconButton label="取消处理" :disabled="savingReport" @click="closeReport"
          ><X :size="18" aria-hidden="true"
        /></AdminIconButton>
        <AdminIconButton
          label="确认处理结果"
          variant="primary"
          type="submit"
          form="admin-app-report"
          :disabled="savingReport || reportNote.trim().length < 2"
          :busy="savingReport"
        >
          <Check :size="19" aria-hidden="true" />
        </AdminIconButton>
      </template>
    </Modal>

    <Toast ref="toastRef" />
  </div>
</template>

<style scoped>
.catalog-toolbar :deep(.custom-select) {
  min-width: 120px;
}

.catalog-row {
  display: grid;
  grid-template-columns: minmax(170px, 1fr) 156px 102px 184px;
  gap: 12px;
  align-items: center;
  padding: 13px 16px;
}

.app-description {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.app-status,
.row-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.row-facts {
  flex-direction: column;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-variant-numeric: tabular-nums;
}

.app-actions {
  justify-content: flex-end;
  gap: 4px;
}

.app-delete {
  --admin-icon-size: 32px;
}

@media (hover: hover) and (pointer: fine) {
  .catalog-row:not(:hover):not(:focus-within) .app-delete {
    opacity: 0;
    pointer-events: none;
  }
}

.queue-row {
  display: grid;
  gap: 12px;
  padding: 16px;
}

.queue-row header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px 14px;
  flex-wrap: wrap;
}

.queue-row time {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.queue-row p,
.modal-context,
.report-context {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-body);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.report-context {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
}

.app-checkbox {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-control);
}

@container admin-page (max-width: 750px) {
  .catalog-row {
    grid-template-columns: minmax(134px, 1fr) auto;
  }

  .app-status {
    justify-self: end;
  }

  .row-facts {
    flex-direction: row;
    gap: 4px 9px;
  }
}

@container admin-page (max-width: 450px) {
  .catalog-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding-inline: 12px;
  }

  .app-status,
  .app-actions {
    justify-self: start;
  }

  .catalog-toolbar :deep(.custom-select) {
    flex: 1 1 102px;
    min-width: 0;
  }
}
</style>
