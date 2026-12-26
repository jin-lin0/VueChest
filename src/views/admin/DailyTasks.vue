<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  CalendarClock,
  CircleCheck,
  CircleAlert,
  Clock3,
  KeyRound,
  ListRestart,
  RefreshCw,
} from '@lucide/vue'
import Toast from '@/components/common/Toast.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { api } from '@/lib/request'
import DailyTaskCard from './daily/DailyTaskCard.vue'
import CredentialDialog from './daily/CredentialDialog.vue'
import ExecutionLogs from './daily/ExecutionLogs.vue'
import ConfigAudits from './daily/ConfigAudits.vue'
import {
  canCatchUp,
  hasFailed,
  isScheduled,
  isUnfinished,
  managesCredentials,
  needsManualCheckin,
} from './daily/task-state'
import { useTaskActions } from './daily/useTaskActions'
import type { TaskItem, ToastType } from './daily/types'

const tabs = [
  { key: 'tasks', label: '任务列表' },
  { key: 'logs', label: '执行日志' },
  { key: 'audits', label: '操作记录' },
] as const
const toastRef = ref<InstanceType<typeof Toast> | null>(null)
const activeTab = ref<(typeof tabs)[number]['key']>('tasks')
const tasks = ref<TaskItem[]>([])
const loading = ref(true)
const loaded = ref(false)
const loadError = ref('')
const filter = ref('')
const logTask = ref('')
const logResult = ref('')
const auditTask = ref('')
const editing = ref<TaskItem>()
let requests: AbortController | undefined

const { runningId, togglingId, batch, run, catchUp, toggle } = useTaskActions(loadTasks, showToast)
const busy = computed(() => Boolean(batch.value || runningId.value || togglingId.value))
const filters = [
  { value: '', label: '全部状态', matches: () => true },
  {
    value: 'completed',
    label: '今日已完成',
    matches: (t: TaskItem) => isScheduled(t) && t.todayCompleted,
  },
  { value: 'open', label: '今日待完成', matches: isUnfinished },
  { value: 'manual', label: '手动签到', matches: needsManualCheckin },
  { value: 'failed', label: '最近执行失败', matches: hasFailed },
  { value: 'accounts', label: '站点凭据', matches: managesCredentials },
  { value: 'missing', label: '未配置', matches: (t: TaskItem) => !t.configured },
  { value: 'paused', label: '已暂停', matches: (t: TaskItem) => t.configured && !t.enabled },
]
const visibleTasks = computed(() => {
  const current = filters.find((f) => f.value === filter.value)
  return current ? tasks.value.filter(current.matches) : tasks.value
})
// 仅调整列表展示顺序，保留配置、日志和批量补跑的原顺序。
const displayTasks = computed(() =>
  [...visibleTasks.value].sort(
    (a, b) => Number(needsManualCheckin(b)) - Number(needsManualCheckin(a)),
  ),
)
const runnable = computed(() => visibleTasks.value.filter(canCatchUp))
const summaries = computed(() => {
  const scheduled = tasks.value.filter(isScheduled)
  const completed = scheduled.filter((t) => t.todayCompleted).length
  const sites = tasks.value.filter(managesCredentials)
  return [
    {
      key: 'completed',
      label: '今日已完成',
      value: completed,
      total: scheduled.length,
      icon: CircleCheck,
    },
    { key: 'open', label: '今日待完成', value: scheduled.length - completed, icon: Clock3 },
    {
      key: 'failed',
      label: '最近执行失败',
      value: tasks.value.filter(hasFailed).length,
      icon: CircleAlert,
    },
    {
      key: 'accounts',
      label: '凭据已配置',
      value: sites.filter((t) => t.configured).length,
      total: sites.length,
      icon: KeyRound,
    },
  ]
})

function showToast(type: ToastType, message: string) {
  toastRef.value?.addToast(type, message)
}

function showTaskLogs(taskId = '', result = '') {
  logTask.value = taskId
  logResult.value = result
  activeTab.value = 'logs'
}

function configure(task: TaskItem) {
  editing.value = task.credentialSource
    ? tasks.value.find((t) => t.id === task.credentialSource)
    : task
}

async function credentialsChanged() {
  editing.value = undefined
  await loadTasks()
}

async function loadTasks() {
  requests?.abort()
  const request = new AbortController()
  requests = request
  loading.value = true
  loadError.value = ''
  try {
    const { data } = await api.get<{ data: { items: TaskItem[] } }>('/api/daily/admin/tasks', {
      signal: request.signal,
    })
    if (request.signal.aborted) return
    tasks.value = data.items
    loaded.value = true
  } catch (error) {
    if (!request.signal.aborted)
      loadError.value = error instanceof Error ? error.message : '加载每日任务失败'
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}

// 只跟踪服务端正在执行的任务。猫咪在途时无需轮询。
watch([activeTab, tasks, loading], ([tab, items, isLoading], _, onCleanup) => {
  if (tab !== 'tasks' || isLoading || loadError.value || !items.some((t) => t.running)) return
  const timer = setTimeout(() => {
    if (!document.hidden) void loadTasks()
  }, 5000)
  onCleanup(() => clearTimeout(timer))
})
function resume() {
  if (!document.hidden && activeTab.value === 'tasks' && !busy.value && !loading.value)
    void loadTasks()
}
onMounted(() => {
  document.addEventListener('visibilitychange', resume)
  void loadTasks()
})
onBeforeUnmount(() => {
  requests?.abort()
  document.removeEventListener('visibilitychange', resume)
})
</script>

<template>
  <div class="admin-page daily-page">
    <header class="admin-page-header">
      <h1>每日任务</h1>
      <div v-if="activeTab === 'tasks'" class="admin-actions">
        <button
          type="button"
          class="admin-button refresh-button"
          :disabled="loading || busy"
          aria-label="刷新任务"
          @click="loadTasks"
        >
          <RefreshCw :size="15" aria-hidden="true" :class="{ spinning: loading }" />
          <span>刷新</span>
        </button>
        <button
          v-if="runnable.length || batch"
          type="button"
          class="admin-button primary"
          :disabled="busy || loading || !!loadError"
          @click="catchUp(visibleTasks)"
        >
          <ListRestart :size="17" aria-hidden="true" />
          {{ batch ? '补跑中' : '补跑 ' + runnable.length + ' 项' }}
        </button>
      </div>
    </header>
    <div v-if="loadError" class="admin-panel admin-inline-state error" role="alert">
      {{ loadError }}
      <button type="button" class="admin-button" @click="loadTasks">重试</button>
    </div>

    <div
      v-if="activeTab === 'tasks' && (loaded || loading)"
      class="admin-panel task-summary"
      role="group"
      aria-label="任务概览"
    >
      <button
        v-for="item in summaries"
        :key="item.key"
        class="summary-item"
        :class="[item.key, { 'has-failure': item.key === 'failed' && item.value > 0 }]"
        type="button"
        :aria-pressed="filter === item.key"
        :disabled="!loaded"
        @click="filter = filter === item.key ? '' : item.key"
      >
        <span class="summary-label"
          ><component :is="item.icon" :size="16" aria-hidden="true" />{{ item.label }}</span
        >
        <Skeleton v-if="!loaded" :width="45" :height="28" />
        <span v-else class="summary-number"
          >{{ item.value }} <small v-if="item.total !== undefined">/ {{ item.total }}</small></span
        >
      </button>
    </div>

    <div class="view-bar">
      <div class="admin-tabs" role="group" aria-label="每日任务视图">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          class="admin-tab"
          :aria-pressed="activeTab === tab.key"
          @click="activeTab = tab.key"
        >
          {{ tab.label }}
        </button>
      </div>
      <div v-if="activeTab === 'tasks' && loaded" class="admin-actions filter-bar">
        <button
          v-if="filter === 'failed'"
          type="button"
          class="admin-button small quiet"
          @click="showTaskLogs('', 'failed')"
        >
          查看失败日志
        </button>
        <CustomSelect
          v-model="filter"
          :width="filter ? '145px' : 'var(--daily-filter-width, 145px)'"
          :options="filters"
          aria-label="筛选任务状态"
        />
      </div>
    </div>
    <section
      v-if="activeTab === 'tasks'"
      class="admin-panel task-list"
      aria-label="任务列表"
      :aria-busy="loading"
    >
      <div v-if="loading && !loaded" class="admin-inline-state" role="status">正在加载任务…</div>
      <div v-else-if="!visibleTasks.length && !loadError" class="empty-tasks">
        <EmptyState
          :icon="CalendarClock"
          :title="filter ? '没有符合条件的任务' : '暂无已注册的任务'"
        />
        <button v-if="filter" class="admin-button" type="button" @click="filter = ''">
          显示全部任务
        </button>
      </div>
      <div v-if="visibleTasks.length" class="task-columns" aria-hidden="true">
        <span>任务与计划（北京时间）</span><span>最近执行</span><span>定时</span><span>操作</span>
      </div>
      <DailyTaskCard
        v-for="task in displayTasks"
        :key="task.id"
        :task="task"
        :busy="busy"
        :running="runningId === task.id"
        :toggling="togglingId === task.id"
        @logs="showTaskLogs(task.id)"
        @configure="configure(task)"
        @run="run(task)"
        @toggle="toggle(task)"
      />
    </section>
    <ExecutionLogs
      v-else-if="activeTab === 'logs'"
      v-model:task-filter="logTask"
      v-model:result-filter="logResult"
      :tasks="tasks"
    />
    <ConfigAudits v-else v-model:task-filter="auditTask" :tasks="tasks" />
    <CredentialDialog
      v-if="editing"
      :task="editing"
      @close="editing = undefined"
      @changed="credentialsChanged"
      @notify="showToast"
    />
    <Toast ref="toastRef" />
  </div>
</template>

<style scoped>
.daily-page {
  gap: 12px;
}
.task-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  padding: 6px;
  gap: 4px;
}
.summary-item {
  position: relative;
  display: grid;
  justify-items: start;
  align-content: center;
  gap: 4px;
  border: 1px solid transparent;
  background: transparent;
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  padding: 8px 16px;
  font: inherit;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
}
.summary-item + .summary-item::before {
  content: '';
  position: absolute;
  inset: 15% auto 15% -3px;
  width: 1px;
  background: var(--border-light);
}
.summary-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}
.summary-number {
  font-weight: 700;
  font-size: var(--font-size-5xl);
  line-height: 1.2;
}
.summary-number small {
  font-weight: 500;
  font-size: var(--font-size-body);
  color: var(--text-secondary);
}
.summary-item.completed svg {
  color: var(--success-text);
}
.summary-item.open svg,
.summary-item.accounts svg {
  color: var(--accent-text);
}
.summary-item.has-failure :is(svg, .summary-number) {
  color: var(--danger-text);
}
.summary-item:hover {
  background: var(--bg-hover);
}
.summary-item[aria-pressed='true'] {
  background: var(--accent-bg);
  border-color: var(--accent-light);
}
.summary-item:focus-visible {
  outline: 2px solid var(--accent);
}
.view-bar {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}
.task-list {
  --task-columns: minmax(268px, 1.1fr) minmax(0, 1.35fr) 48px 164px;
}
.task-columns {
  display: grid;
  grid-template-columns: var(--task-columns);
  align-items: center;
  gap: 16px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--border-light);
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-weight: 500;
}
.task-columns span:nth-child(3) {
  text-align: center;
}
.task-columns span:last-child {
  text-align: right;
  padding-right: 5px;
}
.empty-tasks {
  padding-bottom: 24px;
  text-align: center;
}
.spinning {
  animation: vc-spin 0.8s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .spinning {
    animation: none;
  }
}
@container admin-page (max-width:820px) {
  .task-columns {
    display: none;
  }
  .summary-item {
    padding: 9px 11px;
  }
  .summary-label {
    font-size: var(--font-size-small);
  }
}
@container admin-page (max-width:550px) {
  .task-summary {
    grid-template-columns: 1fr 1fr;
    gap: 2px;
    padding: 4px;
  }
  .summary-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 4px;
    padding: 10px 8px;
  }
  .summary-item:nth-child(3)::before {
    display: none;
  }
  .summary-label {
    gap: 4px;
  }
  .summary-number {
    font-size: var(--font-size-title-lg);
    white-space: nowrap;
  }
  .summary-number small {
    font-size: var(--font-size-small);
  }
  .refresh-button span {
    display: none;
  }
  .admin-page-header h1 {
    font-size: var(--font-size-4xl);
  }
  .filter-bar {
    --daily-filter-width: 102px;
    margin-left: auto;
  }
  .view-bar {
    gap: 6px;
  }
}
@container admin-page (max-width:370px) {
  .summary-label svg {
    display: none;
  }
  .admin-actions {
    gap: 5px;
  }
  .summary-item {
    padding-inline: 5px;
  }
}
</style>
