<script setup lang="ts">
import { computed, onScopeDispose, reactive, ref, useId } from 'vue'
import { Eye, EyeOff, ExternalLink, KeyRound, LogIn, Trash2 } from '@lucide/vue'
import CopyButton from '@/components/common/CopyButton.vue'
import { loginLobster } from './lobster-login'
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
const manual = ref(false)
const lobster = computed(() => props.task.id === 'lobsterai')
const showFields = computed(() => !lobster.value || manual.value)
const loginCommand = 'pnpm run login lobsterai'
const authorizing = ref(false)
let loginController: AbortController | undefined
onScopeDispose(() => loginController?.abort())
const jsonValue = ref('')
const visible = reactive(new Set<string>())
const values = reactive<Record<string, string>>({})
const links: Record<string, { href: string; title: string }> = {
  modelscope: { href: 'https://modelscope.cn/my/access/token', title: '获取访问令牌' },
  apifuli: { href: 'https://apifuli.com/checkin', title: '打开签到页' },
  'wps-lingxi': { href: 'https://lingxi.wps.cn/', title: '打开 WPS 灵犀' },
  teleagent: { href: 'https://agent.teleai.com.cn/teleagent', title: '打开天翼 AI' },
}
const siteLink = computed(() => links[props.task.id])

function fieldId(field: CredentialField) {
  return `${formId}-${field.key}`
}

function closeForm() {
  if (saving.value) return
  loginController?.abort()
  emit('close')
}

function toggleManual() {
  manual.value = !manual.value
  formError.value = ''
}

async function authorize() {
  if (saving.value || authorizing.value || !props.task.localLogin) return
  const controller = new AbortController()
  loginController = controller
  authorizing.value = true
  manual.value = false
  formError.value = ''
  try {
    await loginLobster(controller.signal)
    if (controller.signal.aborted) return
    emit('notify', 'success', '有道 LobsterAI 登录成功，凭据已保存')
    emit('changed')
  } catch (error) {
    if (!controller.signal.aborted)
      formError.value = error instanceof Error ? error.message : '有道登录失败'
  } finally {
    authorizing.value = false
    loginController = undefined
  }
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
  if (saving.value || authorizing.value || !showFields.value) return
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
      <template v-if="lobster">
        <button
          v-if="task.localLogin"
          type="button"
          class="admin-button primary"
          :disabled="saving || authorizing"
          @click="authorize"
        >
          <LogIn :size="16" aria-hidden="true" />
          {{ authorizing ? '等待有道授权…' : '有道一键登录' }}
        </button>
        <div v-else class="admin-field">
          <span>本机登录 · VueChestServer</span>
          <div class="login-command">
            <code>{{ loginCommand }}</code>
            <CopyButton :text="loginCommand" :icon="false" variant="mini" label="复制命令" />
          </div>
        </div>
        <button
          v-if="!authorizing"
          class="admin-button quiet small"
          type="button"
          :disabled="saving"
          :aria-expanded="manual"
          @click="toggleManual"
        >
          {{ manual ? '收起手动填写' : '手动填写令牌' }}
        </button>
      </template>
      <template v-if="showFields && task.credentialFields.length">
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
            v-if="index === 0 && siteLink"
            :href="siteLink.href"
            target="_blank"
            rel="noopener noreferrer"
            class="token-link"
            >{{ siteLink.title }}<ExternalLink :size="13" aria-hidden="true"
          /></a>
        </div>
      </template>
      <label v-else-if="showFields" class="admin-field">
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
        :disabled="saving || authorizing"
        @click="clearCredentials"
      >
        <Trash2 :size="15" aria-hidden="true" />{{ clearing ? '清除中' : '清除凭据' }}
      </button>
      <button class="admin-button" type="button" :disabled="saving" @click="closeForm">
        {{ authorizing ? '取消登录' : '取消' }}
      </button>
      <button
        v-if="lobster && !task.localLogin && !manual"
        type="button"
        class="admin-button primary"
        @click="emit('changed')"
      >
        刷新状态
      </button>
      <button
        v-if="showFields"
        class="admin-button primary"
        type="submit"
        :form="formId"
        :disabled="saving || authorizing"
      >
        {{ saving && !clearing ? '保存中' : '保存凭据' }}
      </button>
    </template>
  </Modal>
</template>
<style scoped>
.login-command {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  font-size: var(--font-size-small);
}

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
