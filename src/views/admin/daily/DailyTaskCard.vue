<script setup lang="ts">
import { computed } from 'vue'
import {
  Bot,
  Boxes,
  CalendarCheck,
  Cat,
  ChartNoAxesCombined,
  ChevronDown,
  Cloud,
  CloudRain,
  CodeXml,
  ExternalLink,
  FileText,
  Gift,
  History,
  KeyRound,
  Layers,
  LoaderCircle,
  Music2,
  Orbit,
  Wallet,
  type LucideIcon,
} from '@lucide/vue'
import AdminIconButton from '../AdminIconButton.vue'
import { formatRunTime } from './format'
import { taskSites } from './task-sites'
import { hasFailed, managesCredentials, needsManualCheckin, taskStatus } from './task-state'
import type { TaskItem } from './types'

const props = defineProps<{ task: TaskItem; busy: boolean; running: boolean; toggling: boolean }>()
defineEmits<{
  logs: []
  configure: []
  run: []
  toggle: []
}>()

const icons: Record<string, LucideIcon> = {
  'workbuddy-travel': Cat,
  'stock-digest': ChartNoAxesCombined,
  modelscope: Boxes,
  apifuli: Gift,
  xingchi: Orbit,
  minimax: CodeXml,
  'wps-lingxi': FileText,
  lobsterai: Bot,
  teleagent: Cloud,
  'netease-music': Music2,
  rainyun: CloudRain,
  juejin: Layers,
}
const siteHref = computed(() => (props.task.site ?? taskSites[props.task.id])?.href)
const manual = computed(() => needsManualCheckin(props.task))
const icon = computed(() =>
  props.task.id.startsWith('newapi-') ? Wallet : icons[props.task.id] || CalendarCheck,
)
const status = computed(() =>
  props.running ? { label: '执行中', tone: 'accent' } : taskStatus(props.task),
)
const runLabel = computed(() => {
  const task = props.task
  if (props.running || task.running) return '执行中'
  if (task.pending) return '检查奖励'
  if (task.todayCompleted) return '重新执行'
  if (manual.value) return '核对状态'
  if (hasFailed(task)) return '重试'
  return '立即执行'
})
const last = computed(() => props.task.lastRun)
const failed = computed(() => hasFailed(props.task))
const disabled = computed(() => props.busy || props.task.running)
</script>

<template>
  <article class="admin-row task-row" :aria-label="task.name" :aria-busy="running || task.running">
    <header class="admin-identity">
      <span class="admin-entity-icon" :class="task.id">
        <component :is="icon" :size="20" aria-hidden="true" />
      </span>
      <div class="admin-identity-copy">
        <div class="task-title">
          <h3>
            <a
              v-if="siteHref"
              :href="siteHref"
              target="_blank"
              rel="noopener noreferrer"
              :aria-label="task.name + ' 官网（在新标签页打开）'"
            >
              {{ task.name }}
              <ExternalLink :size="13" aria-hidden="true" />
            </a>
            <template v-else>{{ task.name }}</template>
          </h3>
          <a
            v-if="siteHref && manual && !running && !task.running"
            :href="siteHref"
            class="admin-pill warning verify-link"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="'前往' + task.name + '签到'"
            >去签到<ExternalLink :size="12" aria-hidden="true"
          /></a>
          <span v-else class="admin-pill" :class="status.tone">{{ status.label }}</span>
        </div>
        <small>
          {{ task.schedule || task.timeZone }}
          <template v-if="task.executor === 'worker'"> · GitHub Actions</template>
        </small>
      </div>
    </header>
    <details v-if="last" class="run-info">
      <summary>
        <span class="run-summary" :class="{ failed }">{{
          last.detail || (failed ? '执行失败' : '暂无摘要')
        }}</span>
        <span class="run-time">
          <time :datetime="last.createdAt">{{ formatRunTime(last.createdAt) }}</time>
          <ChevronDown :size="14" aria-hidden="true" />
        </span>
      </summary>
      <dl class="run-facts">
        <div>
          <dt>耗时</dt>
          <dd>{{ last.durationMs }} ms</dd>
        </div>
        <div>
          <dt>最近完成日</dt>
          <dd>{{ task.lastCompletedDate || '—' }}</dd>
        </div>
        <div v-if="task.lastSuccessAt">
          <dt>最近成功</dt>
          <dd>{{ formatRunTime(task.lastSuccessAt) }}</dd>
        </div>
        <div v-if="task.lastFailureAt">
          <dt>最近失败</dt>
          <dd>{{ formatRunTime(task.lastFailureAt) }}</dd>
        </div>
      </dl>
    </details>
    <span class="no-record" v-else>{{
      !task.configured && task.credentialSourceName
        ? '待配置 ' + task.credentialSourceName
        : '暂无记录'
    }}</span>

    <button
      type="button"
      role="switch"
      class="admin-button quiet schedule-button"
      :aria-checked="task.configured && task.enabled"
      :aria-label="task.name + '定时执行'"
      :aria-busy="toggling"
      :disabled="disabled || !task.configured"
      :title="!task.configured ? '未配置凭据' : task.enabled ? '暂停定时执行' : '恢复定时执行'"
      @click="$emit('toggle')"
    >
      <span class="schedule-track" aria-hidden="true"></span>
      <span class="toggle-label">定时执行</span>
    </button>

    <div class="admin-actions task-actions">
      <AdminIconButton variant="quiet" :label="'查看' + task.name + '日志'" @click="$emit('logs')">
        <History :size="17" aria-hidden="true" />
      </AdminIconButton>
      <AdminIconButton
        v-if="managesCredentials(task) && task.configured && task.executor !== 'worker'"
        :label="'更新' + task.name + '凭据'"
        variant="quiet"
        :disabled="disabled"
        @click="$emit('configure')"
      >
        <KeyRound :size="17" aria-hidden="true" />
      </AdminIconButton>
      <button
        v-if="!task.configured || task.executor === 'worker'"
        type="button"
        class="admin-button small task-action"
        :class="{ primary: !task.configured }"
        :disabled="disabled"
        @click="$emit('configure')"
      >
        {{ task.configured ? '更新凭据' : '配置凭据' }}
      </button>
      <button
        v-else
        type="button"
        class="admin-button small task-action"
        :class="{
          primary: !manual && !task.todayCompleted && !failed,
          danger: failed && !task.todayCompleted,
        }"
        :disabled="disabled"
        @click="$emit('run')"
      >
        <LoaderCircle
          v-if="running || task.running"
          class="spinner"
          :size="14"
          aria-hidden="true"
        />
        {{ runLabel }}
      </button>
    </div>
  </article>
</template>

<style scoped>
.task-row {
  display: grid;
  grid-template-columns: var(--task-columns);
  align-items: center;
  gap: 10px 16px;
  padding: 12px 18px;
}
.task-title,
.run-time,
.run-facts div {
  display: flex;
  align-items: center;
  gap: 5px 8px;
  flex-wrap: wrap;
}
.task-title h3 {
  margin: 0;
  font-size: var(--font-size-body);
  font-weight: 650;
  overflow-wrap: anywhere;
}
.task-title h3 a {
  display: flex;
  align-items: center;
  gap: 4px;
  color: inherit;
  text-decoration: none;
}
.task-title h3 a svg {
  flex: none;
  color: var(--text-secondary);
}
.verify-link {
  gap: 3px;
  min-height: 28px;
  padding-inline: 10px;
  text-decoration: none;
}
.task-title a:is(:hover, :focus-visible) {
  color: var(--accent-text);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.admin-identity-copy small,
.run-time,
.run-facts {
  font-variant-numeric: tabular-nums;
}
.admin-entity-icon.workbuddy-travel,
.admin-entity-icon.apifuli {
  background: var(--warning-bg);
  color: var(--warning-text);
}
.admin-entity-icon.modelscope,
.admin-entity-icon.xingchi,
.admin-entity-icon.teleagent {
  background: var(--success-bg);
  color: var(--success-text);
}
.admin-entity-icon.stock-digest {
  background: var(--bg-subtle);
  color: var(--text-secondary);
}
.run-info,
.no-record {
  min-width: 0;
  font-size: var(--font-size-control);
}
.run-info summary {
  list-style: none;
  cursor: pointer;
  border-radius: var(--radius-sm);
}
.run-info summary::-webkit-details-marker {
  display: none;
}
.task-title a:focus-visible,
.run-info summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}
.run-summary {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.run-info[open] .run-summary {
  display: block;
  white-space: pre-wrap;
}
.run-summary.failed {
  color: var(--danger-text);
}
.run-time,
.run-facts,
.no-record {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}
.run-time {
  margin-top: 3px;
  gap: 4px;
}
.run-info summary:hover .run-time {
  color: var(--accent-text);
}
.run-info[open] .run-time svg {
  transform: rotate(180deg);
}
.run-facts {
  margin: 6px 0 0;
  display: grid;
  gap: 3px;
}
.run-facts dd {
  margin: 0;
  color: var(--text-primary);
}
.task-row:has(.run-info[open]) {
  align-items: start;
}
.schedule-button {
  padding: 0;
  min-height: 34px;
  font-size: var(--font-size-small);
  color: var(--text-secondary);
}
.schedule-track {
  display: inline-flex;
  align-items: center;
  width: 32px;
  height: 19px;
  padding: 2px;
  border-radius: var(--radius-pill);
  background: var(--text-muted);
}
.schedule-track::before {
  content: '';
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: white;
  transition: transform var(--transition-fast);
}
.schedule-button[aria-checked='true'] .schedule-track {
  background: var(--accent);
}
.schedule-button[aria-checked='true'] .schedule-track::before {
  transform: translateX(13px);
}
.toggle-label {
  display: none;
}
.task-actions {
  justify-content: flex-end;
  gap: 4px;
  --admin-icon-size: 34px;
}
.task-action {
  min-width: 80px;
  min-height: 34px;
  margin-left: 4px;
}
.spinner {
  animation: vc-spin 0.8s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation: none;
  }
  .schedule-track::before {
    transition: none;
  }
}

@container admin-page (max-width: 820px) {
  .task-row {
    grid-template-columns: minmax(0, 1fr) auto;
    padding: 14px 16px;
  }
  .schedule-button {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
  }
  .toggle-label {
    display: inline;
  }
  .task-actions {
    grid-column: 2;
    grid-row: 2;
  }
  .run-info,
  .no-record {
    grid-column: 1;
    grid-row: 2;
    padding-left: 47px;
  }
}
@container admin-page (max-width: 550px) {
  .task-row {
    padding: 14px 12px;
    column-gap: 6px;
  }
  .task-title {
    gap: 4px 6px;
  }
  .admin-identity {
    grid-column: 1/-1;
    gap: 9px;
  }
  .run-info,
  .no-record {
    grid-column: 1/-1;
    grid-row: 2;
    padding: 0;
  }
  .schedule-button {
    grid-column: 1;
    grid-row: 3;
    justify-self: start;
  }
  .task-actions {
    grid-row: 3;
    gap: 2px;
    --admin-icon-size: 36px;
  }
  .task-action {
    min-height: 36px;
    min-width: 74px;
  }
}
@container admin-page (max-width: 305px) {
  .toggle-label {
    display: none;
  }
}
</style>
