<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '@/components/business/AppIcon.vue'
import { api } from '@/lib/request'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import TrendChart from '@/components/common/TrendChart.vue'

defineProps<{ comments: number }>()
interface AnalyticsApp {
  id: number
  name: string
  icon: string
  category: string | null
  status: string
  isListed: boolean
  downloads: number
  windowDownloads: number
  comments: number
  averageRating: number | null
  pendingVersions: number
  downloadTrend: number[]
  commentTrend: number[]
}

interface DeveloperAnalytics {
  range: { days: number; from: string; to: string; dates: string[] }
  totals: {
    apps: number
    listed: number
    pendingVersions: number
    downloads: number
    windowDownloads: number
    comments: number
    averageRating: number | null
  }
  series: { downloads: number[]; comments: number[] }
  apps: AnalyticsApp[]
  ratings: { rating: number; count: number }[]
  review: { averageHours: number | null; approvedCount: number; pendingCount: number }
}

const analytics = ref<DeveloperAnalytics | null>(null)
const analyticsLoading = ref(false)
const analyticsError = ref('')
const rangeDays = ref(90)
const rangeOptions = [
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
  { label: '近 180 天', value: 180 },
  { label: '近 365 天', value: 365 },
]

const ratingTotal = computed(() =>
  (analytics.value?.ratings ?? []).reduce((sum, item) => sum + item.count, 0),
)

const ratingMax = computed(() =>
  Math.max(1, ...(analytics.value?.ratings ?? []).map((item) => item.count)),
)

const reviewDurationLabel = computed(() => {
  const hours = analytics.value?.review.averageHours
  if (hours == null) return '—'
  if (hours < 1) return '不到 1 小时'
  if (hours < 24) return `${hours} 小时`
  return `${(hours / 24).toFixed(1)} 天`
})

// 表格按「区间内实际下载」排序，比累计数更能反映最近的表现
const rankedApps = computed(() =>
  [...(analytics.value?.apps ?? [])].sort(
    (left, right) => right.windowDownloads - left.windowDownloads,
  ),
)

const retry = ref(0)
watch(
  [rangeDays, retry],
  async ([days], _, onCleanup) => {
    const controller = new AbortController()
    const { signal } = controller
    onCleanup(() => controller.abort())
    analyticsLoading.value = true
    analyticsError.value = ''
    try {
      const { data } = await api.get<{ data: DeveloperAnalytics }>(
        `/api/developer/analytics?days=${days}`,
        { signal },
      )
      if (!signal.aborted) analytics.value = data
    } catch (reason) {
      if (!signal.aborted)
        analyticsError.value = reason instanceof Error ? reason.message : '数据看板加载失败'
    } finally {
      if (!signal.aborted) analyticsLoading.value = false
    }
  },
  { immediate: true },
)
</script>
<template>
  <section class="pf-stack">
    <header class="pf-bar">
      <h2 class="pf-title">应用表现</h2>
      <div class="pf-inline">
        <small v-if="analytics && !analyticsLoading" class="pf-meta"
          >{{ analytics.range.from }} – {{ analytics.range.to }}</small
        >
        <CustomSelect
          v-model="rangeDays"
          :options="rangeOptions"
          size="sm"
          width="125px"
          aria-label="统计周期"
        />
      </div>
    </header>
    <div v-if="analyticsError" class="pf-bar pf-error" role="alert">
      {{ analyticsError }}<button class="pf-link" @click="retry++">重试</button>
    </div>
    <Skeleton v-else-if="analyticsLoading" height="240" />
    <template v-else-if="analytics">
      <div class="analytics-metrics">
        <div>
          <strong>{{ analytics.totals.windowDownloads }}</strong>
          <span>区间下载</span>
        </div>
        <div>
          <strong>{{ analytics.totals.comments }}</strong>
          <span>区间新增评论</span>
        </div>
        <div>
          <strong>{{ reviewDurationLabel }}</strong>
          <span>平均审核时长</span>
        </div>
        <div>
          <strong>{{ analytics.totals.pendingVersions }}</strong>
          <span>待审版本</span>
        </div>
      </div>

      <div class="analytics-charts">
        <div class="chart-card">
          <div class="chart-head">
            <h3>下载趋势</h3>
            <small>累计 {{ analytics.totals.downloads }} 次</small>
          </div>
          <TrendChart
            :values="analytics.series.downloads"
            :labels="analytics.range.dates"
            unit="次"
            aria-label="下载趋势"
          />
        </div>
        <div class="chart-card">
          <div class="chart-head">
            <h3>评论趋势</h3>
            <small>累计 {{ comments }} 条</small>
          </div>
          <TrendChart
            :values="analytics.series.comments"
            :labels="analytics.range.dates"
            variant="bars"
            unit="条"
            aria-label="评论趋势"
          />
        </div>
      </div>

      <div class="analytics-grid">
        <div class="chart-card">
          <div class="chart-head">
            <h3>应用排名</h3>
          </div>
          <table class="app-table">
            <thead>
              <tr>
                <th>应用</th>
                <th>区间下载</th>
                <th>累计</th>
                <th>趋势</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in rankedApps" :key="item.id">
                <td>
                  <AppIcon :app-key="`market:${item.id}`" :icon="item.icon" :size="28" />
                  <span class="table-name">{{ item.name }}</span>
                </td>
                <td>{{ item.windowDownloads }}</td>
                <td class="muted">{{ item.downloads }}</td>
                <td class="spark-cell">
                  <TrendChart
                    :values="item.downloadTrend"
                    :height="32"
                    :aria-label="`${item.name} 下载趋势`"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="chart-card">
          <div class="chart-head">
            <h3>评分分布</h3>
            <small>{{ ratingTotal ? `${ratingTotal} 条评分` : '暂无评分' }}</small>
          </div>
          <ul class="rating-bars">
            <li v-for="item in [...analytics.ratings].reverse()" :key="item.rating">
              <span class="rating-label">{{ item.rating }} 星</span>
              <span class="rating-track">
                <span
                  class="rating-fill"
                  :style="{ width: `${(item.count / ratingMax) * 100}%` }"
                />
              </span>
              <span class="rating-count">{{ item.count }}</span>
            </li>
          </ul>
          <p class="rating-summary">
            平均评分
            <strong>{{
              analytics.totals.averageRating == null
                ? '—'
                : analytics.totals.averageRating.toFixed(1)
            }}</strong>
            · 已通过 {{ analytics.review.approvedCount }} 个版本
          </p>
        </div>
      </div>
    </template>
  </section>
</template>
<style scoped>
.analytics-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.7rem;
}

.analytics-metrics > div {
  display: flex;
  flex-direction: column;
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--border-light);
  border-radius: 12px;
  background: var(--bg-card);
}

.analytics-metrics strong {
  color: var(--text-primary);
  font-size: var(--font-size-4xl);
}

.analytics-metrics span {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.analytics-charts,
.analytics-grid {
  display: grid;
  gap: 0.8rem;
}

.analytics-charts {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.analytics-grid {
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
}

.chart-card {
  padding: 0.9rem 1rem 1rem;
  border: 1px solid var(--border-light);
  border-radius: 14px;
  background: var(--bg-card);
}

.chart-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6rem;
  margin-bottom: 0.6rem;
}

.chart-head h3 {
  margin: 0;
  color: var(--text-primary);
  font-size: var(--font-size-title);
}

.chart-head small {
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
}

.app-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--font-size-control);
}

.app-table th {
  padding: 0.3rem 0.4rem;
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
  font-weight: 500;
  text-align: right;
}

.app-table th:first-child {
  text-align: left;
}

.app-table td {
  padding: 0.4rem;
  border-top: 1px solid var(--border-light);
  color: var(--text-primary);
  text-align: right;
  vertical-align: middle;
}

.app-table td:first-child {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
  text-align: left;
}

.table-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.muted {
  color: var(--text-secondary);
}

.spark-cell {
  width: 92px;
}

.rating-bars {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rating-bars li {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 28px;
  align-items: center;
  gap: 0.5rem;
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
}

.rating-track {
  overflow: hidden;
  height: 8px;
  border-radius: 999px;
  background: var(--bg-subtle);
}

.rating-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--gradient-primary);
  transition: width var(--transition);
}

.rating-count {
  text-align: right;
}

.rating-summary {
  margin: 0.8rem 0 0;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-light);
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.rating-summary strong {
  color: var(--text-primary);
  font-size: var(--font-size-title);
}

.chart-card {
  min-width: 0;
}
.table-name {
  max-width: min(200px, 20vw);
}
@media (max-width: 800px) {
  .analytics-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .analytics-charts,
  .analytics-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 500px) {
  .app-table :is(th, td):last-child {
    display: none;
  }
  .app-table :is(th, td) {
    padding: 7px 2px;
  }
  .pf-bar .pf-meta {
    display: none;
  }
}
</style>
