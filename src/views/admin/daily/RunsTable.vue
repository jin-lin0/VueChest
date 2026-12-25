<script setup lang="ts">
import { ClipboardList, History } from '@lucide/vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { formatRunTime } from './format'
import type { LogRecord } from './types'

defineProps<{
  variant: 'execution' | 'audit'
  rows: LogRecord[]
  taskNames: Record<string, string>
  loading: boolean
  error: string
  page: number
  pageSize: number
  total: number
  filtered: boolean
}>()

const emit = defineEmits<{ page: [page: number]; pageSize: [size: number]; retry: [] }>()
</script>

<template>
  <div v-if="error" class="admin-inline-state error" role="alert">
    {{ error }}
    <button type="button" class="admin-button" @click="emit('retry')">重试</button>
  </div>
  <div v-else-if="loading && !rows.length" class="admin-inline-state" role="status">
    正在加载记录…
  </div>
  <EmptyState
    v-else-if="!rows.length"
    :icon="variant === 'execution' ? History : ClipboardList"
    :title="
      filtered
        ? '没有符合筛选条件的记录'
        : variant === 'execution'
          ? '暂无执行记录'
          : '暂无操作记录'
    "
  />
  <template v-else>
    <ol class="admin-rows records" :aria-busy="loading">
      <li v-for="row in rows" :key="row.id" class="admin-row record-row">
        <div class="record-title">
          <strong>{{ taskNames[row.task] || row.task }}</strong>
          <time :datetime="row.createdAt">{{ formatRunTime(row.createdAt) }}</time>
        </div>
        <p class="record-detail">{{ row.detail || '—' }}</p>
        <div v-if="variant === 'execution'" class="run-result">
          <span v-if="row.pending" class="admin-pill accent">待领奖</span>
          <span v-else-if="row.status === 'manual'" class="admin-pill warning">待验证</span>
          <span v-else-if="row.status === 'inactive' || row.status === 'skipped'" class="admin-pill"
            >已跳过</span
          >
          <span v-else-if="row.status === 'already_done'" class="admin-pill success">已完成</span>
          <span v-else class="admin-pill" :class="row.success ? 'success' : 'danger'">{{
            row.success ? '成功' : '失败'
          }}</span>
          <small>{{ row.durationMs }} ms</small>
        </div>
      </li>
    </ol>
    <CustomPagination
      class="runs-pagination"
      :aria-label="variant === 'execution' ? '执行日志分页' : '操作记录分页'"
      :current-page="page"
      :page-size="pageSize"
      :page-sizes="[20, 50, 100]"
      :total="total"
      :disabled="loading"
      @update:current-page="emit('page', $event)"
      @update:page-size="emit('pageSize', $event)"
    />
  </template>
</template>

<style scoped>
.record-row {
  display: grid;
  grid-template-columns: minmax(135px, 1fr) minmax(0, 2fr) auto;
  align-items: start;
  gap: 8px 16px;
  padding: 13px 16px;
}

.record-title {
  display: grid;
  gap: 4px;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: var(--font-size-body);
}

.record-detail {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.run-result {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
}

.record-title time,
.run-result small {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-variant-numeric: tabular-nums;
}

.runs-pagination {
  padding: 8px 12px 12px;
  border-top: 1px solid var(--border-light);
}

@container admin-page (max-width: 540px) {
  .record-row {
    grid-template-columns: minmax(0, 1fr) auto;
    padding-inline: 12px;
  }

  .record-detail {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}
</style>
