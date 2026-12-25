<script setup lang="ts">
import { computed, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import CustomSelect, { type SelectOption } from '@/components/common/CustomSelect.vue'
import { usePagedRuns } from '@/composables/usePagedRuns'
import RunsTable from './RunsTable.vue'
import type { LogRecord, TaskItem } from './types'

const props = defineProps<{ tasks: TaskItem[] }>()
const taskFilter = defineModel<string>('taskFilter', { required: true })
const resultFilter = defineModel<string>('resultFilter', { required: true })
const taskOptions = computed<SelectOption[]>(() => [
  { value: '', label: '全部任务' },
  ...props.tasks.map((task) => ({ value: task.id, label: task.name })),
])
const resultOptions: SelectOption[] = [
  { value: '', label: '全部结果' },
  { value: 'completed', label: '已完成' },
  { value: 'pending', label: '待领奖' },
  { value: 'manual', label: '待验证' },
  { value: 'skipped', label: '已跳过' },
  { value: 'failed', label: '失败' },
]
const taskNames = computed(() =>
  Object.fromEntries(props.tasks.map((task) => [task.id, task.name])),
)
const { items, total, page, pageSize, loading, error, load } = usePagedRuns<LogRecord>(
  '/api/daily/admin/logs',
  { errorMessage: '加载执行日志失败' },
)

function reload(target = 1) {
  void load(target, { task: taskFilter.value, result: resultFilter.value })
}

function clearFilters() {
  taskFilter.value = ''
  resultFilter.value = ''
}

watch([taskFilter, resultFilter], () => reload(), { immediate: true })
</script>

<template>
  <section class="admin-panel" aria-label="执行日志">
    <div class="admin-toolbar">
      <CustomSelect
        v-model="taskFilter"
        :options="taskOptions"
        :searchable="taskOptions.length > 7"
        aria-label="按任务筛选执行日志"
      />
      <CustomSelect
        v-model="resultFilter"
        :options="resultOptions"
        aria-label="按结果筛选执行日志"
      />
      <button type="button" class="admin-button" :disabled="loading" @click="reload(page)">
        <RefreshCw :size="15" aria-hidden="true" /> 刷新
      </button>
      <button
        v-if="taskFilter || resultFilter"
        type="button"
        class="admin-button quiet"
        @click="clearFilters"
      >
        清除筛选
      </button>
    </div>
    <RunsTable
      variant="execution"
      :rows="items"
      :task-names="taskNames"
      :loading="loading"
      :error="error"
      :page="page"
      :page-size="pageSize"
      :total="total"
      :filtered="Boolean(taskFilter || resultFilter)"
      @retry="reload(page)"
      @page="load($event)"
      @page-size="load(1, undefined, $event)"
    />
  </section>
</template>
