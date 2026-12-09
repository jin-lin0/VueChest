<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import {
  Activity,
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Layers,
  LayoutGrid,
  RefreshCw,
} from '@lucide/vue'
import Skeleton from '@/components/common/Skeleton.vue'
import TrendChart from '@/components/common/TrendChart.vue'
import { api } from '@/lib/request'

interface VisitDay {
  date: string
  count: number
}

interface Region {
  name: string
  total: number
}

interface DashboardData {
  totalApps: number
  todayNewApps: number
  totalQuestions: number
  todayNewQuestions: number
  totalCategories: number
  pendingVersions: number
  openReports: number
  todayVisits: number
  totalVisits: number
  visitTrend: VisitDay[]
  geo: { countries: Region[]; cities: Region[] }
}

const ranges = [7, 30] as const
const regionTypes = [
  { key: 'countries', label: '国家 / 地区' },
  { key: 'cities', label: '城市' },
] as const

const dashboard = shallowRef<DashboardData | null>(null)
const loading = ref(true)
const error = ref('')
const refreshedAt = ref('')
const range = ref<(typeof ranges)[number]>(7)
const regionType = ref<(typeof regionTypes)[number]['key']>('countries')
let request: AbortController | undefined

const numberFormatter = new Intl.NumberFormat('zh-CN')
const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
const formatCount = (value: number) => numberFormatter.format(value)

const metrics = computed(() => {
  const data = dashboard.value
  return [
    {
      label: '今日访问',
      icon: Activity,
      value: data?.todayVisits,
      detail: data && `累计 ${formatCount(data.totalVisits)} 次`,
    },
    {
      label: '题库题目',
      icon: Layers,
      value: data?.totalQuestions,
      detail:
        data &&
        `今日新增 ${formatCount(data.todayNewQuestions)} 题 · ${formatCount(data.totalCategories)} 个分类`,
    },
    {
      label: '应用总数',
      icon: LayoutGrid,
      value: data?.totalApps,
      detail: data && `今日新增 ${formatCount(data.todayNewApps)} 个`,
    },
  ]
})

const tasks = computed(() => {
  if (!dashboard.value) return []
  const { pendingVersions, openReports } = dashboard.value
  return [
    { label: '待审核版本', count: pendingVersions, unit: '个' },
    { label: '待处理举报', count: openReports, unit: '条' },
  ].filter(({ count }) => count > 0)
})
const visibleVisits = computed(() => dashboard.value?.visitTrend.slice(-range.value) ?? [])
const visitValues = computed(() => visibleVisits.value.map(({ count }) => count))
const visitDates = computed(() => visibleVisits.value.map(({ date }) => date))
const visitTotal = computed(() => visitValues.value.reduce((sum, count) => sum + count, 0))
const dailyDetails = computed(() => [...visibleVisits.value].reverse())
const regions = computed(() => dashboard.value?.geo[regionType.value] ?? [])
const maxRegionVisits = computed(() => regions.value[0]?.total || 1)

async function refreshDashboard() {
  if (request) return
  const controller = new AbortController()
  request = controller
  loading.value = true
  error.value = ''

  try {
    const { data } = await api.get<{ data: DashboardData }>('/api/stats/dashboard', {
      signal: controller.signal,
    })
    if (controller.signal.aborted) return
    dashboard.value = data
    refreshedAt.value = timeFormatter.format(new Date())
  } catch (cause) {
    if (!controller.signal.aborted) {
      error.value = cause instanceof Error ? cause.message : '获取仪表盘数据失败'
    }
  } finally {
    request = undefined
    if (!controller.signal.aborted) loading.value = false
  }
}

onMounted(refreshDashboard)
onBeforeUnmount(() => request?.abort())
</script>

<template>
  <div class="dashboard">
    <header class="dashboard-header">
      <div>
        <h1>仪表盘</h1>
        <p class="day-note">今日数据按 UTC 日统计</p>
      </div>
      <div class="dashboard-tools">
        <span v-if="refreshedAt" class="updated-time" role="status">更新于 {{ refreshedAt }}</span>
        <button type="button" class="refresh-button" :disabled="loading" @click="refreshDashboard">
          <RefreshCw :size="15" :class="{ spinning: loading }" aria-hidden="true" />
          {{ loading ? '刷新中' : error ? '重试' : '刷新' }}
        </button>
      </div>
    </header>

    <div v-if="error" class="load-error" role="alert">
      <CircleAlert :size="18" aria-hidden="true" />
      <div>
        <strong>{{ dashboard ? '数据刷新失败' : '仪表盘加载失败' }}</strong>
        <p>{{ error }}</p>
      </div>
    </div>

    <template v-if="dashboard || loading">
      <dl class="metrics" aria-label="核心数据" :aria-busy="!dashboard">
        <div v-for="metric in metrics" :key="metric.label" class="metric">
          <dt>
            {{ metric.label }}
            <span class="metric-icon">
              <component :is="metric.icon" :size="19" aria-hidden="true" />
            </span>
          </dt>
          <dd class="metric-value">
            <Skeleton v-if="metric.value === undefined" :width="76" :height="33" />
            <template v-else>{{ formatCount(metric.value) }}</template>
          </dd>
          <dd class="metric-detail">
            <Skeleton v-if="metric.value === undefined" :width="94" :height="14" />
            <template v-else>{{ metric.detail }}</template>
          </dd>
        </div>
      </dl>

      <section class="panel pending-panel" aria-labelledby="dashboard-tasks">
        <h2 id="dashboard-tasks">待处理</h2>
        <Skeleton v-if="!dashboard" :width="144" :height="16" />
        <template v-else-if="tasks.length">
          <ul class="task-counts">
            <li v-for="task in tasks" :key="task.label">
              <span>{{ task.label }}</span>
              <strong>{{ formatCount(task.count) }} {{ task.unit }}</strong>
            </li>
          </ul>
          <RouterLink
            class="task-link"
            :to="{
              name: 'admin-apps',
              query: { view: dashboard.pendingVersions ? 'reviews' : 'reports' },
            }"
          >
            处理待办
            <ArrowRight :size="15" aria-hidden="true" />
          </RouterLink>
        </template>
        <p v-else class="task-empty">
          <CircleCheck :size="17" aria-hidden="true" />
          暂无待处理事项
        </p>
      </section>

      <div class="analytics">
        <section class="panel trend-panel" aria-labelledby="dashboard-trend">
          <header class="panel-heading">
            <div>
              <h2 id="dashboard-trend">访问趋势</h2>
              <p>按接口请求次数统计</p>
            </div>
            <div v-if="dashboard" class="segmented" role="group" aria-label="趋势时间范围">
              <button
                v-for="days in ranges"
                :key="days"
                type="button"
                :aria-pressed="range === days"
                @click="range = days"
              >
                近 {{ days }} 天
              </button>
            </div>
          </header>
          <Skeleton v-if="!dashboard" class="chart-placeholder" :height="236" />
          <template v-else>
            <p class="trend-total" aria-live="polite">
              <strong>{{ formatCount(visitTotal) }}</strong> 次
              <span>区间访问</span>
            </p>
            <TrendChart
              :key="range"
              :values="visitValues"
              :labels="visitDates"
              :height="188"
              :aria-label="`近 ${range} 天访问趋势，区间共 ${formatCount(visitTotal)} 次访问`"
            />
            <details class="daily-details">
              <summary>逐日明细</summary>
              <div class="daily-table-wrap">
                <table class="daily-table" aria-label="逐日访问次数">
                  <thead>
                    <tr>
                      <th scope="col">日期（UTC）</th>
                      <th scope="col">访问次数</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="day in dailyDetails" :key="day.date">
                      <td>
                        <time :datetime="day.date">{{ day.date }}</time>
                      </td>
                      <td>{{ formatCount(day.count) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </details>
          </template>
        </section>

        <section class="panel geo-panel" aria-labelledby="dashboard-geography">
          <header class="panel-heading">
            <div>
              <h2 id="dashboard-geography">访问地域</h2>
              <p>累计访问量排行</p>
            </div>
          </header>
          <Skeleton v-if="!dashboard" class="chart-placeholder" :height="236" />
          <template v-else>
            <div class="segmented geo-switch" role="group" aria-label="地域统计维度">
              <button
                v-for="type in regionTypes"
                :key="type.key"
                type="button"
                :aria-pressed="regionType === type.key"
                @click="regionType = type.key"
              >
                {{ type.label }}
              </button>
            </div>
            <ol v-if="regions.length" class="region-list">
              <li v-for="(region, index) in regions" :key="region.name" class="region">
                <span class="region-rank">{{ index + 1 }}</span>
                <span class="region-name" :title="region.name">{{ region.name }}</span>
                <span class="region-total">{{ formatCount(region.total) }}</span>
                <span class="region-track" aria-hidden="true">
                  <span :style="{ width: `${(region.total / maxRegionVisits) * 100}%` }"></span>
                </span>
              </li>
            </ol>
            <p v-else class="geo-empty">暂无访问地域数据</p>
          </template>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.dashboard {
  display: grid;
  container: dashboard / inline-size;
  gap: 18px;
  max-width: 1320px;
  margin: 0 auto;
  color: var(--text-primary);
}

.dashboard-header,
.dashboard-tools,
.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.dashboard-header {
  padding-block: 3px 5px;
}

.dashboard-header h1 {
  margin: 0;
  font-size: var(--font-size-5xl);
  font-weight: 700;
}

.day-note,
.panel-heading p {
  margin: 5px 0 0;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.dashboard-tools {
  justify-content: flex-end;
  flex-wrap: wrap;
}

.updated-time {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-variant-numeric: tabular-nums;
}

.refresh-button,
.segmented button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 11px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--font-size-control);
  white-space: nowrap;
  cursor: pointer;
}

.refresh-button:hover:not(:disabled),
.segmented button:hover {
  background: var(--bg-hover);
}

.refresh-button:disabled {
  color: var(--text-muted);
  cursor: default;
}

.spinning {
  animation: vc-spin 0.85s linear infinite;
}

button:focus-visible,
.task-link:focus-visible,
.daily-details summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.metrics,
.analytics {
  display: grid;
  gap: 16px;
}

.metrics {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 0;
}

.analytics {
  grid-template-columns: minmax(0, 1.8fr) minmax(250px, 1fr);
  align-items: start;
}

.metric,
.panel {
  min-width: 0;
  border: 1px solid var(--border-light);
  border-radius: 12px;
  background: var(--bg-card);
}

.metric {
  display: grid;
  align-content: start;
  gap: 5px;
  padding: 14px 17px 16px;
}

.metric dt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
  font-weight: 600;
}

.metric-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: var(--radius-sm);
  background: var(--accent-bg);
  color: var(--accent-text);
}

.metric dd {
  margin: 0;
}

.metric-value,
.trend-total strong {
  font-size: var(--font-size-6xl);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
  overflow-wrap: anywhere;
}

.metric-detail {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  line-height: 1.5;
}

.panel {
  padding: 17px 19px;
}

.panel h2 {
  margin: 0;
  font-size: var(--font-size-title-lg);
  font-weight: 650;
}

.pending-panel {
  display: flex;
  align-items: center;
  gap: 12px 20px;
  flex-wrap: wrap;
}

.pending-panel h2 {
  font-size: var(--font-size-body-lg);
}

.task-counts {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}

.task-counts li,
.task-link,
.task-empty {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.task-counts strong {
  color: var(--warning-text);
  font-variant-numeric: tabular-nums;
}

.task-link {
  min-height: 30px;
  margin-inline-start: auto;
  border-radius: var(--radius-sm);
  color: var(--accent-text);
  font-size: var(--font-size-control);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.task-link:hover {
  text-decoration: underline;
}

.task-empty {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}

.task-empty svg {
  color: var(--success-text);
}

.panel-heading {
  flex-wrap: wrap;
  align-items: flex-start;
}

.segmented {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
}

.segmented button {
  min-height: 29px;
  padding-inline: 9px;
  border-color: transparent;
  background: transparent;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.segmented button[aria-pressed='true'] {
  border-color: var(--border-light);
  background: var(--bg-card);
  color: var(--accent-text);
  font-weight: 600;
}

.chart-placeholder {
  margin-top: 15px;
}

.trend-total {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 7px;
  margin: 17px 0 18px;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}

.trend-total strong {
  color: var(--text-primary);
}

.trend-total span {
  margin-inline-start: 5px;
}

.daily-details {
  margin-top: 18px;
  border-top: 1px solid var(--border-light);
  padding-top: 8px;
}

.daily-details summary {
  width: fit-content;
  padding: 4px 2px;
  border-radius: var(--radius-sm);
  color: var(--accent-text);
  cursor: pointer;
  font-size: var(--font-size-control);
}

.daily-table-wrap {
  max-height: 260px;
  overflow: auto;
  margin-top: 8px;
}

.daily-table {
  width: 100%;
  border-collapse: collapse;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-variant-numeric: tabular-nums;
}

.daily-table :is(th, td) {
  padding: 7px 9px;
  border-bottom: 1px solid var(--border-light);
  text-align: left;
}

.daily-table :is(th, td):last-child {
  text-align: right;
}

.daily-table th {
  position: sticky;
  top: 0;
  background: var(--bg-card);
  color: var(--text-primary);
}

.geo-switch {
  margin-block: 13px 11px;
}

.region-list {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.region {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 7px;
  font-size: var(--font-size-control);
}

.region-rank,
.region-total {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-variant-numeric: tabular-nums;
}

.region-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.region-track {
  grid-column: 2 / -1;
  overflow: hidden;
  height: 5px;
  border-radius: 5px;
  background: var(--bg-hover);
}

.region-track span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
}

.geo-empty {
  margin: 12px 0 18px;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}

.load-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 13px 15px;
  border-radius: var(--radius-sm);
  background: var(--danger-bg);
  color: var(--danger-text);
  font-size: var(--font-size-control);
}

.load-error svg {
  flex: none;
}

.load-error p {
  margin: 4px 0 0;
}

@container dashboard (max-width: 750px) {
  .analytics {
    grid-template-columns: minmax(0, 1fr);
  }
}

@container dashboard (max-width: 555px) {
  .metrics {
    gap: 9px;
  }

  .metric {
    padding: 11px 10px 13px;
  }

  .metric-icon {
    display: none;
  }

  .metric-value {
    font-size: var(--font-size-4xl);
  }

  .panel {
    padding: 14px;
  }

  .pending-panel {
    gap: 8px 14px;
  }
}

@container dashboard (max-width: 380px) {
  .dashboard-header {
    align-items: flex-start;
  }

  .dashboard-tools {
    flex-direction: column-reverse;
    align-items: flex-end;
    gap: 5px;
  }

  .task-counts {
    flex-basis: 100%;
  }

  .metric-detail {
    font-size: var(--font-size-meta);
  }
}

@media (prefers-reduced-motion: reduce) {
  .spinning {
    animation: none;
  }
}
</style>
