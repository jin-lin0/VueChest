<script setup lang="ts">
import { computed, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import CustomSelect, { type SelectOption } from '@/components/common/CustomSelect.vue'
import { usePagedRuns } from '@/composables/usePagedRuns'
import RunsTable from './RunsTable.vue'
import type { LogRecord, TaskItem } from './types'

const props = defineProps<{ tasks: TaskItem[] }>()
const taskFilter = defineModel<string>('taskFilter', { required: true })
const taskOptions = computed<SelectOption[]>(() => [
  { value: '', label: '全部任务' },
  ...props.tasks.map((task) => ({ value: task.id, label: task.name })),
])
const taskNames = computed(() =>
  Object.fromEntries(props.tasks.map((task) => [task.id, task.name])),
)
const { items, total, page, pageSize, loading, error, load } = usePagedRuns<LogRecord>(
  '/api/daily/admin/audits',
  { errorMessage: '加载操作记录失败' },
)

function reload(target = 1) {
  void load(target, { task: taskFilter.value })
}

watch(taskFilter, () => reload(), { immediate: true })
</script>

<template>
  <section class="admin-panel" aria-label="操作记录">
    <div class="admin-toolbar">
      <CustomSelect
        v-model="taskFilter"
        :options="taskOptions"
        :searchable="taskOptions.length > 7"
        aria-label="按任务筛选操作记录"
      />
      <button type="button" class="admin-button" :disabled="loading" @click="reload(page)">
        <RefreshCw :size="15" aria-hidden="true" /> 刷新
      </button>
      <button v-if="taskFilter" type="button" class="admin-button quiet" @click="taskFilter = ''">
        清除筛选
      </button>
    </div>
    <RunsTable
      variant="audit"
      :rows="items"
      :task-names="taskNames"
      :loading="loading"
      :error="error"
      :page="page"
      :page-size="pageSize"
      :total="total"
      :filtered="Boolean(taskFilter)"
      @retry="reload(page)"
      @page="load($event)"
      @page-size="load(1, undefined, $event)"
    />
  </section>
</template>
