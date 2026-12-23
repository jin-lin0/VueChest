<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  Archive,
  ChartNoAxesCombined,
  ChevronDown,
  Download,
  ExternalLink,
  Layers,
  MessageSquare,
  Plus,
  Search,
  Star,
} from '@lucide/vue'
import PlatformPage from '@/components/business/PlatformPage.vue'
import AppIcon from '@/components/business/AppIcon.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import { api } from '@/lib/request'
import { formatFileSize } from '@/utils/common'
import { formatAbsoluteTime } from '@/lib/notification-format'

const DeveloperAnalytics = defineAsyncComponent(() => import('./developer/DeveloperAnalytics.vue'))
interface VersionReview {
  id: number
  action: 'submitted' | 'approved' | 'rejected' | 'withdrawn' | 'resubmitted'
  category?: string | null
  message?: string | null
  createdAt: string
}

interface DeveloperVersion {
  id: number
  version: string
  size?: number
  releaseNotes?: string
  status: 'active' | 'yanked'
  reviewStatus: 'pending' | 'approved' | 'rejected' | 'withdrawn'
  reviewCategory?: string | null
  reviewNote?: string | null
  reviewedAt?: string | null
  submissionCount: number
  reviews: VersionReview[]
  createdAt: string
}

interface DeveloperApp {
  id: number
  name: string
  icon: string
  description: string
  version: string
  category: string
  downloads: number
  status: 'pending' | 'approved' | 'rejected'
  isListed: boolean
  createdAt: string
  updatedAt: string
  versions: DeveloperVersion[]
  rating: { commentCount: number; averageRating: number | null }
}

const apps = ref<DeveloperApp[]>([])
const loading = ref(true)
const error = ref('')
const expandedId = ref<number | null>(null)
const stats = computed(() => ({
  apps: apps.value.length,
  downloads: apps.value.reduce((sum, app) => sum + app.downloads, 0),
  pending: apps.value.reduce(
    (sum, app) => sum + app.versions.filter((version) => version.reviewStatus === 'pending').length,
    0,
  ),
  comments: apps.value.reduce((sum, app) => sum + app.rating.commentCount, 0),
  listed: apps.value.filter((app) => app.status === 'approved' && app.isListed).length,
  averageRating: (() => {
    const rated = apps.value.filter(
      (app) => app.rating.averageRating != null && app.rating.commentCount > 0,
    )
    const count = rated.reduce((sum, app) => sum + app.rating.commentCount, 0)
    if (!count) return null
    const score = rated.reduce(
      (sum, app) => sum + Number(app.rating.averageRating) * app.rating.commentCount,
      0,
    )
    return score / count
  })(),
}))

const reviewLabel: Record<DeveloperVersion['reviewStatus'], string> = {
  pending: '审核中',
  approved: '已通过',
  rejected: '已拒绝',
  withdrawn: '已撤回',
}

const categoryLabel: Record<string, string> = {
  functionality: '功能问题',
  security: '安全或权限问题',
  metadata: '描述或素材问题',
  compatibility: '兼容性问题',
  other: '其他问题',
}

const actionLabel: Record<VersionReview['action'], string> = {
  submitted: '首次提交',
  approved: '审核通过',
  rejected: '审核拒绝',
  withdrawn: '开发者撤回',
  resubmitted: '重新提交',
}

async function loadApps() {
  loading.value = true
  error.value = ''
  try {
    const { data } = await api.get<{ data: DeveloperApp[] }>('/api/developer/apps')
    apps.value = data
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '开发者数据加载失败'
  } finally {
    loading.value = false
  }
}

const route = useRoute()
const { confirm } = useConfirm()
const { addToast } = useToast()
const keyword = ref('')
const filter = ref('all')
const analytics = ref(false)
const busy = ref(false)
const filters = [
  { value: 'all', label: '全部状态' },
  { value: 'pending', label: '审核中' },
  { value: 'rejected', label: '未通过' },
  { value: 'listed', label: '已上架' },
  { value: 'unlisted', label: '已下架' },
  { value: 'withdrawn', label: '已撤回' },
]
function clearFilters() {
  keyword.value = ''
  filter.value = 'all'
}
function matches(app: DeveloperApp) {
  switch (filter.value) {
    case 'all':
      return true
    case 'listed':
      return app.status === 'approved' && app.isListed
    case 'unlisted':
      return app.status === 'approved' && !app.isListed
    default:
      return app.versions.some((v) => v.reviewStatus === filter.value)
  }
}

const filteredApps = computed(() =>
  apps.value.filter(
    (app) =>
      matches(app) &&
      [app.name, app.category, ...app.versions.map((v) => v.version)].some((s) =>
        s?.toLowerCase().includes(keyword.value.trim().toLowerCase()),
      ),
  ),
)
function currentState(app: DeveloperApp) {
  if (app.status === 'approved') return app.isListed ? '已上架' : '已下架'
  if (app.status === 'pending') return '审核中'
  return app.versions[0]?.reviewStatus === 'withdrawn' ? '已撤回' : '未通过'
}
const publishPath = (appId?: number) => ({
  path: '/market/upload',
  query: { from: 'developer', appId },
})
const date = (value: string) => formatAbsoluteTime(Date.parse(value))

async function changeStatus(app: DeveloperApp, version?: DeveloperVersion) {
  if (busy.value) return
  const withdraw = version?.reviewStatus === 'pending'
  const versionAction = withdraw ? '撤回审核' : '重新提交审核'
  const action = version ? versionAction : app.isListed ? '下架' : '重新上架'
  const target = `「${app.name}」` + (version ? ` v${version.version}` : '')
  if (!(await confirm(`确定${action}${target}吗？`))) return
  busy.value = true
  try {
    const path = '/api/developer/apps/' + app.id
    if (version)
      await api.post(path + '/versions/' + version.id + '/' + (withdraw ? 'withdraw' : 'resubmit'))
    else await api.put(path + '/listing', { isListed: !app.isListed })
    addToast('success', '已' + action)
    await loadApps()
  } catch (reason) {
    addToast('error', reason instanceof Error ? reason.message : '操作失败')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  await loadApps()
  const id = Number(route.query.appId)
  if (!apps.value.some((app) => app.id === id)) return
  expandedId.value = id
  await nextTick()
  const version = apps.value
    .find((a) => a.id === id)
    ?.versions.find((v) => v.version === route.query.version)
  document
    .getElementById(version ? 'version-' + version.id : 'app-' + id)
    ?.scrollIntoView({ block: 'center' })
})
</script>

<template>
  <PlatformPage title="开发者中心">
    <nav class="pf-tabs" aria-label="开发者中心">
      <button :aria-pressed="!analytics" @click="analytics = false">
        <Layers :size="17" />我的应用<span v-if="!loading" class="pf-tag">{{ stats.apps }}</span>
      </button>
      <button :aria-pressed="analytics" @click="analytics = true">
        <ChartNoAxesCombined :size="17" />数据看板
      </button>
      <RouterLink class="pf-btn primary publish" :to="publishPath()"
        ><Plus :size="17" />发布应用</RouterLink
      >
    </nav>
    <div v-if="error" role="alert" class="pf-card pf-pad pf-bar pf-error">
      {{ error }}<button class="pf-link" @click="loadApps">重试</button>
    </div>
    <div v-else-if="loading && !apps.length" class="pf-stack">
      <Skeleton v-for="i in 3" :key="i" height="108" />
    </div>
    <DeveloperAnalytics v-else-if="analytics" :comments="stats.comments" />
    <EmptyState v-else-if="!apps.length" class="pf-card" :icon="Archive" title="还没有发布应用">
      <RouterLink class="pf-link" to="/market">浏览应用市场</RouterLink>
    </EmptyState>
    <div v-else class="pf-stack">
      <div class="pf-card stats">
        <div
          v-for="metric in [
            { label: '已上架', value: stats.listed },
            { label: '待审版本', value: stats.pending },
            { label: '累计下载', value: stats.downloads.toLocaleString() },
            { label: '评论', value: stats.comments },
            { label: '综合评分', value: stats.averageRating?.toFixed(1) ?? '—' },
          ]"
          :key="metric.label"
        >
          <span class="pf-meta">{{ metric.label }}</span
          ><strong>{{ metric.value }}</strong>
        </div>
      </div>
      <div class="pf-bar filters">
        <label class="search"
          ><Search :size="17" /><input
            v-model="keyword"
            type="search"
            class="pf-input"
            aria-label="搜索应用或版本"
            placeholder="搜索应用或版本"
        /></label>
        <CustomSelect aria-label="应用状态" v-model="filter" :options="filters" width="126px" />
      </div>
      <EmptyState v-if="!filteredApps.length" :icon="Search" title="没有匹配的应用">
        <button class="pf-link" @click="clearFilters">清除筛选</button>
      </EmptyState>
      <article v-for="app in filteredApps" :key="app.id" :id="'app-' + app.id" class="pf-card">
        <div class="pf-pad pf-inline app-row">
          <div class="pf-inline app-info">
            <AppIcon :app-key="'market:' + app.id" :icon="app.icon" :size="50" />
            <div class="pf-copy">
              <div class="pf-inline wrap">
                <RouterLink
                  class="pf-title app-name"
                  :to="{ path: '/market/' + app.id, query: { from: 'developer' } }"
                  >{{ app.name }}<ExternalLink :size="13"
                /></RouterLink>
                <span
                  class="pf-tag"
                  :class="
                    app.status === 'approved'
                      ? app.isListed
                        ? 'good'
                        : 'quiet'
                      : app.status === 'pending'
                        ? 'warn'
                        : 'bad'
                  "
                  >{{ currentState(app) }}</span
                >
                <span
                  v-if="
                    app.status === 'approved' &&
                    app.versions.some((v) => v.reviewStatus === 'pending')
                  "
                  class="pf-tag warn"
                  >新版本审核中</span
                >
              </div>
              <div class="pf-inline pf-meta wrap metrics">
                {{ app.category || '未分类' }} · v{{ app.version }}
                <span><Download :size="13" />{{ app.downloads }}</span>
                <span><MessageSquare :size="13" />{{ app.rating.commentCount }}</span>
                <span v-if="app.rating.averageRating"
                  ><Star :size="13" />{{ app.rating.averageRating.toFixed(1) }}</span
                >
              </div>
            </div>
          </div>
          <div class="pf-inline controls">
            <button
              v-if="app.status === 'approved'"
              class="pf-link pf-muted"
              :disabled="busy"
              @click="changeStatus(app)"
            >
              {{ app.isListed ? '下架' : '上架' }}
            </button>
            <button
              class="pf-btn"
              :aria-expanded="expandedId === app.id"
              @click="expandedId = expandedId === app.id ? null : app.id"
            >
              版本历史 {{ app.versions.length }}<ChevronDown :size="14" />
            </button>
            <RouterLink class="pf-btn new-version" :to="publishPath(app.id)">发布新版本</RouterLink>
          </div>
        </div>
        <div v-if="expandedId === app.id" class="history">
          <p v-if="!app.versions.length" class="pf-pad pf-muted">暂无版本记录</p>
          <section
            v-for="version in app.versions"
            :id="'version-' + version.id"
            :key="version.id"
            class="pf-pad version"
          >
            <div class="pf-bar">
              <div class="pf-inline wrap">
                <strong>v{{ version.version }}</strong>
                <span
                  class="pf-tag"
                  :class="{
                    good: version.reviewStatus === 'approved',
                    warn: version.reviewStatus === 'pending',
                    bad: version.reviewStatus === 'rejected',
                    quiet: version.reviewStatus === 'withdrawn',
                  }"
                  >{{ reviewLabel[version.reviewStatus] }}</span
                >
                <span v-if="version.status === 'yanked'" class="pf-tag quiet">已禁用</span>
                <span class="pf-meta"
                  >{{ date(version.createdAt) }} · {{ formatFileSize(version.size || 0) }}</span
                >
              </div>
              <button
                v-if="version.reviewStatus === 'pending'"
                class="pf-link danger"
                :disabled="busy"
                @click="changeStatus(app, version)"
              >
                撤回审核
              </button>
              <div
                v-if="['rejected', 'withdrawn'].includes(version.reviewStatus)"
                class="pf-inline"
              >
                <button class="pf-link" :disabled="busy" @click="changeStatus(app, version)">
                  重新提交
                </button>
                <RouterLink class="pf-btn" :to="publishPath(app.id)">修改后提交</RouterLink>
              </div>
            </div>
            <p v-if="version.releaseNotes">{{ version.releaseNotes }}</p>
            <div v-if="version.reviewStatus === 'rejected' && version.reviewNote" class="feedback">
              <strong>{{ categoryLabel[version.reviewCategory || 'other'] || '审核意见' }}</strong>
              <p>{{ version.reviewNote }}</p>
              <small v-if="version.reviewedAt">{{ date(version.reviewedAt) }}</small>
            </div>
            <details v-if="version.reviews.length">
              <summary>
                审核记录 {{ version.reviews.length }} 条 · 已提交 {{ version.submissionCount }} 次
              </summary>
              <div v-for="review in version.reviews" :key="review.id" class="review">
                <div class="pf-bar">
                  <b
                    >{{ actionLabel[review.action] }}
                    {{ review.category ? categoryLabel[review.category] : '' }}</b
                  ><time>{{ date(review.createdAt) }}</time>
                </div>
                <p v-if="review.message">{{ review.message }}</p>
              </div>
            </details>
          </section>
        </div>
      </article>
    </div>
  </PlatformPage>
</template>

<style scoped>
.pf-tabs .publish {
  margin-left: auto;
  align-self: center;
  padding: 7px 14px;
  font-size: var(--font-size-body);
  color: white;
  background: #5365d5;
}
.stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding: 21px 0;
}
.stats div {
  padding: 0 22px;
  display: grid;
  gap: 4px;
}
.stats div + div {
  border-left: 1px solid var(--border-light);
}
.stats strong {
  font-size: var(--font-size-4xl);
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.filters {
  flex-wrap: nowrap;
}
.search {
  flex: 1;
  max-width: 360px;
  min-width: 0;
  position: relative;
}
.search svg {
  position: absolute;
  left: 13px;
  top: 12px;
  color: var(--text-muted);
}
.search input {
  padding-left: 38px;
}
.app-row,
.app-info {
  gap: 16px;
}
.app-info {
  min-width: 0;
  flex: 1;
}
.app-name {
  color: inherit;
  text-decoration: none;
  gap: 5px;
}
.app-name:hover,
.new-version {
  color: var(--accent-text);
}
.app-name svg {
  color: var(--text-muted);
  flex: none;
}
.wrap {
  flex-wrap: wrap;
  gap: 5px 9px;
}
.metrics {
  margin-top: 5px;
  gap: 4px 14px;
}
.metrics span {
  display: flex;
  align-items: center;
  gap: 5px;
}
.controls {
  gap: 10px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.controls .pf-link {
  margin-right: 6px;
}
.controls [aria-expanded='true'] svg {
  transform: rotate(180deg);
}
.new-version {
  background: var(--accent-bg);
  border-color: transparent;
}
.version {
  display: grid;
  gap: 10px;
  border-top: 1px solid var(--border-light);
  overflow-wrap: anywhere;
}
.version p {
  white-space: pre-wrap;
}
.feedback,
.review {
  padding: 10px 14px;
  background: var(--bg-page);
  border-radius: 9px;
}
.feedback strong {
  color: var(--danger-text);
}
details {
  font-size: var(--font-size-small);
  color: var(--text-secondary);
}
summary {
  cursor: pointer;
}
.review {
  margin-top: 7px;
}
@media (max-width: 810px) {
  .app-row {
    align-items: stretch;
    flex-direction: column;
  }
  .stats div {
    padding: 0 12px;
  }
}
@media (max-width: 560px) {
  .stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding: 14px 0;
  }
  .stats div:nth-child(n + 4) {
    display: none;
  }
  .stats strong {
    font-size: var(--font-size-heading);
  }
  .controls {
    gap: 6px;
  }
  .controls .pf-btn {
    font-size: var(--font-size-small);
    padding: 6px 9px;
  }
  .controls .pf-link {
    margin-right: auto;
  }
  .pf-tabs {
    gap: 12px;
  }
  .pf-tabs .publish {
    padding: 6px 9px;
    font-size: var(--font-size-small);
    gap: 3px;
  }
}
@media (max-width: 365px) {
  .pf-tabs .pf-tag {
    display: none;
  }
}
</style>
