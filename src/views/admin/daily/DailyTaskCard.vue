<script setup lang="ts">
import { computed, reactive, ref, useId } from 'vue'
import { Check, Eye, EyeOff, Trash2, X } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import { api } from '@/lib/request'
import { useConfirm } from '@/composables/useConfirm'
import AdminIconButton from '../AdminIconButton.vue'
import { formatRunTime } from './format'
import type { CredentialField, RunResult, TaskItem, ToastType } from './types'

const props = defineProps<{ task: TaskItem; refresh: () => Promise<void> }>()
const emit = defineEmits<{
  notify: [type: ToastType, message: string]
  logs: [taskId: string]
}>()
const formId = useId()
const { confirm } = useConfirm()
const configuring = ref(false)
const saving = ref(false)
const running = ref(false)
const toggling = ref(false)
const formError = ref('')
const jsonValue = ref('')
const visible = reactive(new Set<string>())
const values = reactive<Record<string, string>>({})
const usesCredentials = computed(() => props.task.requiresCredentials !== false)
const managesCredentials = computed(() => usesCredentials.value && !props.task.credentialSourceName)
const busy = computed(() => running.value || saving.value || toggling.value || props.task.running)
const runLabel = computed(() => {
  if (running.value) return '执行中'
  if (props.task.pending) return '检查奖励'
  return props.task.todayCompleted ? '重新执行' : '立即执行'
})

const status = computed(() => {
  const task = props.task
  if (task.running || running.value) return { label: '执行中', tone: 'accent' }
  if (!task.enabled) return { label: '已暂停', tone: '' }
  if (!task.configured)
    return {
      label: task.credentialSourceName ? `待配置 ${task.credentialSourceName}` : '未配置',
      tone: 'warning',
    }
  if (task.pending) return { label: '旅行中', tone: 'accent' }
  if (task.todayCompleted) return { label: '今日已完成', tone: 'success' }
  return { label: '待执行', tone: '' }
})

function fieldId(field: CredentialField) {
  return `${formId}-${field.key}`
}

function resetForm() {
  for (const field of props.task.credentialFields) values[field.key] = ''
  jsonValue.value = ''
  formError.value = ''
  visible.clear()
}

function openForm() {
  resetForm()
  configuring.value = true
}

function closeForm() {
  if (saving.value) return
  resetForm()
  configuring.value = false
}

function buildPayload(): Record<string, unknown> {
  if (!props.task.credentialFields.length) {
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonValue.value)
    } catch {
      throw new Error('凭据 JSON 格式不正确')
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error('凭据 JSON 必须是对象')
    return parsed as Record<string, unknown>
  }

  const payload: Record<string, string> = {}
  for (const field of props.task.credentialFields) {
    const value = (values[field.key] ?? '').trim()
    if (!value && field.required) throw new Error(`请填写 ${field.label}`)
    if (value) payload[field.key] = value
  }
  if (!Object.keys(payload).length) throw new Error('请至少填写一个凭据字段')
  return payload
}

async function saveCredentials() {
  if (busy.value) return
  let payload: Record<string, unknown>
  try {
    payload = buildPayload()
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '凭据格式不正确'
    return
  }

  const { task } = props
  saving.value = true
  formError.value = ''
  try {
    await api.put(`/api/daily/admin/credentials/${encodeURIComponent(task.id)}`, payload)
    resetForm()
    configuring.value = false
    emit('notify', 'success', `${task.name} 凭据已保存`)
    await props.refresh()
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '保存凭据失败'
  } finally {
    saving.value = false
  }
}

function statusLabel(value?: string) {
  const labels: Record<string, string> = {
    success: managesCredentials.value ? '签到成功' : '执行成功',
    already_done: '今日已完成',
    pending: '旅行中',
    inactive: '已跳过',
    unconfigured: '未配置凭据',
    skipped: '已跳过',
    failed: '执行失败',
    deferred: '预算不足',
  }
  return (value && labels[value]) || value || '执行完成'
}

async function runNow() {
  const { task } = props
  if (busy.value || !task.configured || task.executor === 'worker') return
  const force = task.todayCompleted
  const message = !usesCredentials.value
    ? force
      ? `${task.name} 今天已经发过。确定再生成并发送一次吗？`
      : `确定立即生成 ${task.name} 并发送邮件吗？`
    : force
      ? `${task.name} 今日已完成。确定再次请求上游并重新执行吗？`
      : `确定立即执行 ${task.name} 吗？`
  if (!(await confirm(task.pending ? '检查并领取已到站的旅行奖励吗？' : message))) return

  running.value = true
  try {
    const { data } = await api.post<{ data: { success: boolean; results: RunResult[] } }>(
      `/api/daily/admin/tasks/${encodeURIComponent(task.id)}/run`,
      task.pending ? { collectOnly: true } : { force },
    )
    const result = data.results[0]
    emit(
      'notify',
      !data.success
        ? 'error'
        : ['pending', 'inactive'].includes(result?.status ?? '')
          ? 'info'
          : 'success',
      `${task.name}：${statusLabel(result?.status)}${result?.summary ? ` · ${result.summary}` : ''}`,
    )
  } catch (error) {
    emit('notify', 'error', error instanceof Error ? error.message : '执行任务失败')
  } finally {
    await props.refresh()
    running.value = false
  }
}

async function toggleEnabled() {
  const { task } = props
  if (busy.value || (usesCredentials.value && !task.configured)) return
  const enabled = !task.enabled
  toggling.value = true
  try {
    await api.put(`/api/daily/admin/tasks/${encodeURIComponent(task.id)}/enabled`, { enabled })
    emit('notify', 'success', enabled ? `${task.name} 已恢复定时执行` : `${task.name} 已暂停`)
    await props.refresh()
  } catch (error) {
    emit('notify', 'error', error instanceof Error ? error.message : '切换任务开关失败')
  } finally {
    toggling.value = false
  }
}

async function clearCredentials() {
  const { task } = props
  if (busy.value || !task.configured) return
  if (!(await confirm(`确定清除 ${task.name} 的凭据吗？所有使用这份凭据的任务都将停止定时执行。`)))
    return

  saving.value = true
  formError.value = ''
  try {
    await api.delete(`/api/daily/admin/credentials/${encodeURIComponent(task.id)}`)
    resetForm()
    configuring.value = false
    emit('notify', 'success', `${task.name} 凭据已清除`)
    await props.refresh()
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '清除凭据失败'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <article class="admin-row task-row">
    <header class="task-header">
      <div class="task-title">
        <h3>{{ task.name }}</h3>
        <span class="admin-pill" :class="status.tone">{{ status.label }}</span>
        <template v-if="task.executor === 'worker'">
          <span class="task-meta">GitHub Actions</span>
        </template>
      </div>
      <p v-if="task.description" class="task-description">{{ task.description }}</p>
    </header>
    <dl class="task-facts">
      <div>
        <dt>最近执行</dt>
        <dd v-if="task.lastRun">
          <span v-if="task.lastRun.pending" class="admin-pill accent">待领奖</span>
          <span v-else class="admin-pill" :class="task.lastRun.success ? 'success' : 'danger'">
            {{ task.lastRun.success ? '成功' : '失败' }}
          </span>
          <time :datetime="task.lastRun.createdAt">{{
            formatRunTime(task.lastRun.createdAt)
          }}</time>
        </dd>
        <dd v-else>暂无记录</dd>
      </div>
      <div>
        <dt>最近完成日</dt>
        <dd>{{ task.lastCompletedDate || '—' }}</dd>
      </div>
      <div>
        <dt>任务时区</dt>
        <dd>{{ task.timeZone }}</dd>
      </div>
    </dl>
    <details v-if="task.lastRun" class="task-detail">
      <summary>{{ task.lastRun.success ? '最近执行详情' : '查看失败原因' }}</summary>
      <dl class="task-facts">
        <div>
          <dt>耗时</dt>
          <dd>{{ task.lastRun.durationMs }} ms</dd>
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
      <p v-if="task.lastRun.detail">{{ task.lastRun.detail }}</p>
    </details>
    <footer class="task-footer">
      <button
        type="button"
        role="switch"
        class="admin-button quiet schedule-button"
        :aria-checked="task.enabled"
        :aria-label="`${task.name}定时执行`"
        :aria-busy="toggling"
        :disabled="busy || (usesCredentials && !task.configured)"
        @click="toggleEnabled"
      >
        <span class="schedule-track" aria-hidden="true"></span>
        定时执行
      </button>
      <div class="admin-actions task-actions">
        <button type="button" class="admin-button small quiet" @click="emit('logs', task.id)">
          查看日志
        </button>
        <button
          v-if="managesCredentials"
          type="button"
          class="admin-button small"
          :disabled="busy"
          @click="openForm"
        >
          {{ task.configured ? '更新凭据' : '配置凭据' }}
        </button>
        <button
          v-if="task.executor !== 'worker'"
          type="button"
          class="admin-button small primary"
          :disabled="busy || !task.configured"
          @click="runNow"
        >
          {{ runLabel }}
        </button>
      </div>
    </footer>

    <Modal
      v-if="managesCredentials"
      class="admin-modal"
      :open="configuring"
      :title="task.configured ? '更新凭据' : '配置凭据'"
      :width="500"
      :close-on-overlay="!saving"
      :show-close="!saving"
      @close="closeForm"
    >
      <form :id="formId" class="admin-form" novalidate @submit.prevent="saveCredentials">
        <div>
          <strong>{{ task.name }}</strong>
          <p v-if="task.configured" class="credential-note">
            保存时会替换已有凭据，请重新填写所需字段。
          </p>
        </div>

        <template v-if="task.credentialFields.length">
          <div v-for="field in task.credentialFields" :key="field.key" class="admin-field">
            <label :for="fieldId(field)"
              >{{ field.label }} <small v-if="!field.required">选填</small></label
            >
            <div v-if="field.type === 'password'" class="secret-input">
              <input
                :id="fieldId(field)"
                v-model="values[field.key]"
                class="admin-input"
                :type="visible.has(field.key) ? 'text' : 'password'"
                :placeholder="field.placeholder"
                :required="field.required"
                autocomplete="new-password"
                spellcheck="false"
              />
              <AdminIconButton
                :label="`${visible.has(field.key) ? '隐藏' : '显示'}${field.label}`"
                variant="quiet"
                @click="visible.has(field.key) ? visible.delete(field.key) : visible.add(field.key)"
              >
                <component
                  :is="visible.has(field.key) ? EyeOff : Eye"
                  :size="17"
                  aria-hidden="true"
                />
              </AdminIconButton>
            </div>
            <textarea
              v-else-if="field.type === 'textarea'"
              :id="fieldId(field)"
              v-model="values[field.key]"
              class="admin-input"
              rows="3"
              :placeholder="field.placeholder"
              :required="field.required"
              spellcheck="false"
            ></textarea>
            <input
              v-else
              :id="fieldId(field)"
              v-model="values[field.key]"
              class="admin-input"
              :placeholder="field.placeholder"
              :required="field.required"
              spellcheck="false"
            />
            <small v-if="field.help">{{ field.help }}</small>
          </div>
        </template>
        <label v-else class="admin-field">
          <span>凭据 JSON</span>
          <textarea
            v-model="jsonValue"
            class="admin-input"
            rows="4"
            placeholder='{"key": "value"}'
            spellcheck="false"
          ></textarea>
        </label>
        <p v-if="formError" class="admin-field-error" role="alert">{{ formError }}</p>
      </form>
      <template #footer>
        <AdminIconButton
          v-if="task.configured"
          class="credential-delete"
          label="清除凭据"
          variant="danger"
          :disabled="busy"
          @click="clearCredentials"
        >
          <Trash2 :size="17" aria-hidden="true" />
        </AdminIconButton>
        <AdminIconButton label="取消" :disabled="saving" @click="closeForm"
          ><X :size="18" aria-hidden="true"
        /></AdminIconButton>
        <AdminIconButton
          label="保存凭据"
          type="submit"
          variant="primary"
          :form="formId"
          :disabled="busy"
          :busy="saving"
        >
          <Check :size="19" aria-hidden="true" />
        </AdminIconButton>
      </template>
    </Modal>
  </article>
</template>

<style scoped>
.task-row {
  display: grid;
  gap: 13px;
  padding: 16px;
}

.task-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 9px;
}

.task-title h3 {
  margin: 0;
  font-size: var(--font-size-body-lg);
  overflow-wrap: anywhere;
}

.task-meta,
.task-description,
.task-detail p,
.credential-note {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.task-description,
.credential-note {
  margin: 5px 0 0;
}

.task-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 23px;
  margin: 0;
}

.task-facts div {
  display: grid;
  gap: 4px;
}

.task-facts dt,
.task-facts dd {
  font-size: var(--font-size-small);
}

.task-facts dt {
  color: var(--text-secondary);
}

.task-facts dd {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
  margin: 0;
  font-variant-numeric: tabular-nums;
}

.task-detail {
  font-size: var(--font-size-small);
}

.task-detail summary {
  width: fit-content;
  color: var(--accent-text);
  cursor: pointer;
}

.task-detail .task-facts {
  margin-top: 8px;
}

.task-detail p {
  margin: 8px 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.task-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 7px 12px;
  padding-top: 8px;
  border-top: 1px solid var(--border-light);
}

.schedule-button {
  min-height: 32px;
  padding-inline: 4px;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.schedule-track {
  display: inline-flex;
  align-items: center;
  width: 29px;
  height: 16px;
  padding: 2px;
  border-radius: var(--radius-pill);
  background: var(--border-color);
}

.schedule-track::before {
  content: '';
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: white;
}

.schedule-button[aria-checked='true'] .schedule-track {
  justify-content: flex-end;
  background: var(--accent);
}

.secret-input {
  position: relative;
  display: flex;
  align-items: center;
}

.secret-input .admin-input {
  padding-inline-end: 45px;
}

.secret-input .icon-button {
  --admin-icon-size: 30px;
  position: absolute;
  inset-inline-end: 4px;
}

.credential-delete {
  margin-inline-end: auto;
}

@container admin-page (max-width: 480px) {
  .task-row {
    padding: 13px;
  }

  .task-actions {
    gap: 5px;
  }
}
</style>
