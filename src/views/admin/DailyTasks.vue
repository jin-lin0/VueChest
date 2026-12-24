<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CalendarClock, RefreshCw } from '@lucide/vue'
import Toast from '@/components/common/Toast.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import { api } from '@/lib/request'
import DailyTaskCard from './daily/DailyTaskCard.vue'
import ExecutionLogs from './daily/ExecutionLogs.vue'
import ConfigAudits from './daily/ConfigAudits.vue'
import type { TaskItem, ToastType } from './daily/types'

type TabKey = 'tasks' | 'logs' | 'audits'

const tabs: { key: TabKey; label: string }[] = [
  { key: 'tasks', label: '任务列表' },
  { key: 'logs', label: '执行日志' },
  { key: 'audits', label: '操作记录' },
]
const toastRef = ref<InstanceType<typeof Toast> | null>(null)
const activeTab = ref<TabKey>('tasks')
const tasks = ref<TaskItem[]>([])
const loading = ref(true)
const loaded = ref(false)
const loadError = ref('')
const logTask = ref('')
const logSuccess = ref('')
const auditTask = ref('')
let requests: AbortController | undefined

const groups = computed(() =>
  [
    {
      key: 'global',
      title: '全局任务',
      tasks: tasks.value.filter((task) => task.requiresCredentials === false),
    },
    {
      key: 'sites',
      title: '站点任务',
      tasks: tasks.value.filter((task) => task.requiresCredentials !== false),
    },
  ].filter(({ tasks }) => tasks.length > 0),
)
const sites = computed(() =>
  tasks.value.filter((task) => task.requiresCredentials !== false && !task.credentialSourceName),
)
const summaries = computed(() => [
  {
    label: '凭据已配置',
    value: sites.value.filter((task) => task.configured).length,
    total: sites.value.length,
  },
  {
    label: '今日已完成',
    value: tasks.value.filter((task) => task.todayCompleted).length,
    total: tasks.value.length,
  },
  {
    label: '最近执行失败',
    value: tasks.value.filter((task) => task.lastRun && !task.lastRun.success).length,
    failure: true,
  },
])

function showToast(type: ToastType, message: string) {
  toastRef.value?.addToast(type, message)
}

function showTaskLogs(task = '', success = '') {
  logTask.value = task
  logSuccess.value = success
  activeTab.value = 'logs'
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

onMounted(loadTasks)
onBeforeUnmount(() => requests?.abort())
</script>

<template>
  <div class="admin-page">
    <header class="admin-page-header">
      <div>
        <h1>每日任务</h1>
        <p>今日完成情况按各任务的时区统计</p>
      </div>
      <button
        v-if="activeTab === 'tasks'"
        type="button"
        class="admin-button"
        :disabled="loading"
        @click="loadTasks"
      >
        <RefreshCw :size="15" aria-hidden="true" />
        {{ loading ? '刷新中' : '刷新' }}
      </button>
    </header>

    <div v-if="loadError" class="admin-panel admin-inline-state error" role="alert">
      {{ loadError }}
      <button type="button" class="admin-button" @click="loadTasks">重试</button>
    </div>
    <dl v-if="loaded || loading" class="task-summary" aria-label="任务概览">
      <div v-for="item in summaries" :key="item.label" class="admin-panel summary-item">
        <dt>{{ item.label }}</dt>
        <dd :class="{ 'failure-value': item.failure && item.value }">
          <Skeleton v-if="!loaded" :width="45" :height="24" />
          <template v-else>
            {{ item.value }}
            <small v-if="item.total !== undefined">/ {{ item.total }}</small>
          </template>
        </dd>
        <button
          v-if="item.failure && loaded && item.value"
          type="button"
          class="admin-button small quiet summary-link"
          @click="showTaskLogs('', 'false')"
        >
          查看失败日志
        </button>
      </div>
    </dl>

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

    <div v-if="activeTab === 'tasks'" class="task-groups">
      <div v-if="loading && !loaded" class="admin-inline-state" role="status">正在加载任务…</div>
      <EmptyState
        v-else-if="!groups.length && !loadError"
        :icon="CalendarClock"
        title="暂无已注册的任务"
      />
      <section v-for="group in groups" :key="group.key" :aria-labelledby="`daily-${group.key}`">
        <h2 :id="`daily-${group.key}`">{{ group.title }}</h2>
        <div class="admin-panel" :aria-busy="loading">
          <DailyTaskCard
            v-for="task in group.tasks"
            :key="task.id"
            :task="task"
            :refresh="loadTasks"
            @notify="showToast"
            @logs="showTaskLogs($event)"
          />
        </div>
      </section>
    </div>

    <ExecutionLogs
      v-else-if="activeTab === 'logs'"
      v-model:task-filter="logTask"
      v-model:result-filter="logSuccess"
      :tasks="tasks"
    />
    <ConfigAudits v-else v-model:task-filter="auditTask" :tasks="tasks" />

    <Toast ref="toastRef" />
  </div>
</template>

<style scoped>
.task-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
}

.summary-item {
  display: grid;
  align-content: start;
  gap: 5px;
  padding: 13px 16px;
}

.summary-item dt {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.summary-item dd {
  margin: 0;
  font-size: var(--font-size-5xl);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.summary-item small {
  color: var(--text-secondary);
  font-size: var(--font-size-control);
  font-weight: 500;
}

.failure-value {
  color: var(--danger-text);
}

.summary-link {
  justify-self: start;
  padding-inline: 0;
  color: var(--accent-text);
  white-space: normal;
  text-align: left;
}

.task-groups {
  display: grid;
  gap: 16px;
}

.task-groups h2 {
  margin: 0 0 9px;
  font-size: var(--font-size-body-lg);
}

@container admin-page (max-width: 430px) {
  .task-summary {
    gap: 7px;
  }

  .summary-item {
    padding: 10px;
  }

  .summary-item dd {
    font-size: var(--font-size-4xl);
  }
}
</style>
