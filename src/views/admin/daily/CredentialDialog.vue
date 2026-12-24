<script setup lang="ts">
import { reactive, ref, useId } from 'vue'
import { Eye, EyeOff, ExternalLink, KeyRound, Trash2 } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import { api } from '@/lib/request'
import { useConfirm } from '@/composables/useConfirm'
import AdminIconButton from '../AdminIconButton.vue'
import type { CredentialField, TaskItem, ToastType } from './types'

const props = defineProps<{ task: TaskItem }>()
const emit = defineEmits<{
  notify: [type: ToastType, message: string]
  close: []
  changed: []
}>()
const formId = useId()
const { confirm } = useConfirm()
const saving = ref(false)
const clearing = ref(false)
const formError = ref('')
const jsonValue = ref('')
const visible = reactive(new Set<string>())
const values = reactive<Record<string, string>>({})
function fieldId(field: CredentialField) {
  return `${formId}-${field.key}`
}

function closeForm() {
  if (!saving.value) emit('close')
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
    if (!value && field.required) {
      document.getElementById(fieldId(field))?.focus()
      throw new Error(`请填写${field.label}`)
    }
    if (value) payload[field.key] = value
  }
  if (!Object.keys(payload).length) throw new Error('请至少填写一个凭据字段')
  return payload
}

async function saveCredentials() {
  if (saving.value) return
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
    emit('notify', 'success', `${task.name} 凭据已保存`)
    emit('changed')
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '保存凭据失败'
  } finally {
    saving.value = false
  }
}

async function clearCredentials() {
  const { task } = props
  if (saving.value || !task.configured) return
  if (!(await confirm(`确定清除 ${task.name} 的凭据吗？所有使用这份凭据的任务都将停止定时执行。`)))
    return

  saving.value = true
  clearing.value = true
  formError.value = ''
  try {
    await api.delete(`/api/daily/admin/credentials/${encodeURIComponent(task.id)}`)
    emit('notify', 'success', `${task.name} 凭据已清除`)
    emit('changed')
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '清除凭据失败'
  } finally {
    clearing.value = false
    saving.value = false
  }
}
</script>
<template>
  <Modal
    class="admin-modal"
    :open="true"
    :icon="KeyRound"
    :title="task.name + (task.configured ? ' · 更新凭据' : ' · 配置凭据')"
    :width="480"
    :close-on-overlay="false"
    :show-close="!saving"
    @close="closeForm"
  >
    <form
      :id="formId"
      class="admin-form"
      novalidate
      @input="formError = ''"
      @submit.prevent="saveCredentials"
    >
      <template v-if="task.credentialFields.length">
        <div v-for="(field, index) in task.credentialFields" :key="field.key" class="admin-field">
          <label :for="fieldId(field)"
            >{{ field.label }} <small v-if="!field.required">选填</small></label
          >
          <div v-if="field.type === 'password'" class="secret-input">
            <input
              :id="fieldId(field)"
              v-model="values[field.key]"
              class="admin-input"
              :type="visible.has(field.key) ? 'text' : 'password'"
              :autofocus="index === 0"
              :disabled="saving"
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
            :autofocus="index === 0"
            :disabled="saving"
            :required="field.required"
            spellcheck="false"
          ></textarea>
          <input
            v-else
            :id="fieldId(field)"
            v-model="values[field.key]"
            class="admin-input"
            :autofocus="index === 0"
            :disabled="saving"
            :required="field.required"
            spellcheck="false"
          />
          <a
            v-if="task.id === 'modelscope' && field.key === 'token'"
            href="https://modelscope.cn/my/access/token"
            target="_blank"
            rel="noopener noreferrer"
            class="token-link"
            >获取访问令牌<ExternalLink :size="13" aria-hidden="true"
          /></a>
        </div>
      </template>
      <label v-else class="admin-field">
        <span>凭据 JSON</span>
        <textarea
          v-model="jsonValue"
          class="admin-input"
          rows="4"
          autofocus
          :disabled="saving"
          spellcheck="false"
        ></textarea>
      </label>
      <p v-if="formError" class="admin-field-error" role="alert">{{ formError }}</p>
    </form>

    <template #footer>
      <button
        v-if="task.configured"
        class="admin-button quiet danger credential-delete"
        type="button"
        :disabled="saving"
        @click="clearCredentials"
      >
        <Trash2 :size="15" aria-hidden="true" />{{ clearing ? '清除中' : '清除凭据' }}
      </button>
      <button class="admin-button" type="button" :disabled="saving" @click="closeForm">取消</button>
      <button class="admin-button primary" type="submit" :form="formId" :disabled="saving">
        {{ saving && !clearing ? '保存中' : '保存凭据' }}
      </button>
    </template>
  </Modal>
</template>
<style scoped>
.token-link {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  width: fit-content;
  color: var(--accent-text);
  font-size: var(--font-size-small);
  text-decoration: none;
}
.token-link:hover {
  text-decoration: underline;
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

@media (max-width: 380px) {
  .admin-button {
    padding-inline: 7px;
    font-size: var(--font-size-small);
  }
}
</style>
