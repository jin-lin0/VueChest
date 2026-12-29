<script setup lang="ts">
import { computed, onScopeDispose, reactive, ref, useId } from 'vue'
import { Eye, EyeOff, ExternalLink, KeyRound, LogIn, Trash2 } from '@lucide/vue'
import CopyButton from '@/components/common/CopyButton.vue'
import { loginSite } from './site-login'
import Modal from '@/components/common/Modal.vue'
import { api } from '@/lib/request'
import { useConfirm } from '@/composables/useConfirm'
import AdminIconButton from '../AdminIconButton.vue'
import { taskSites } from './task-sites'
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
const minimax = computed(() => props.task.id === 'minimax')
const loginCommand = computed(() => {
  if (props.task.id === 'apifuli') return 'pnpm run login apifuli'
  if (lobster.value && !props.task.localLogin) return 'pnpm run login lobsterai'
  return ''
})
const canToggleManual = computed(() => lobster.value || !!loginCommand.value)
const showFields = computed(() => !minimax.value && (!canToggleManual.value || manual.value))
const userCode = ref('')
const authorizing = ref(false)
let loginController: AbortController | undefined
onScopeDispose(() => loginController?.abort())
const jsonValue = ref('')
const visible = reactive(new Set<string>())
const values = reactive<Record<string, string>>({})
const site = computed(() => props.task.site ?? taskSites[props.task.id])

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
  if (saving.value || authorizing.value || (!minimax.value && !props.task.localLogin)) return
  const controller = new AbortController()
  loginController = controller
  authorizing.value = true
  manual.value = false
  formError.value = ''
  try {
    await loginSite(minimax.value ? 'minimax' : 'lobsterai', controller.signal, (code) => {
      userCode.value = code
    })
    if (controller.signal.aborted) return
    emit('notify', 'success', `${props.task.name} 登录成功，凭据已保存`)
    emit('changed')
  } catch (error) {
    if (!controller.signal.aborted)
      formError.value = error instanceof Error ? error.message : '授权登录失败'
  } finally {
    userCode.value = ''
    authorizing.value = false
    loginController = undefined
  }
}

// 只向后台提交网易云音乐签到所需的 Cookie。
function musicCookie(value: string) {
  if (!/[;:\s]/.test(value) && !/^[\w-]+=/.test(value)) return 'MUSIC_U=' + value
  const pairs = value
    .replace(/^Cookie:\s*/i, '')
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => pair.startsWith('MUSIC_U=') || pair.startsWith('__csrf='))
  if (!pairs.some((pair) => pair.startsWith('MUSIC_U=')))
    throw new Error('请检查 MUSIC_U 登录 Cookie')
  return pairs.join('; ')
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
    if (value) {
      payload[field.key] =
        props.task.id === 'netease-music' && field.key === 'cookie' ? musicCookie(value) : value
    }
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
      <template v-if="canToggleManual || minimax">
        <button
          v-if="!loginCommand"
          type="button"
          class="admin-button primary"
          :disabled="saving || authorizing"
          @click="authorize"
        >
          <LogIn :size="16" aria-hidden="true" />
          {{ authorizing ? '等待授权…' : minimax ? 'MiniMax 一键登录' : '有道一键登录' }}
        </button>
        <div v-else class="admin-field">
          <span>本机登录 · VueChestServer</span>
          <div class="login-command">
            <code>{{ loginCommand }}</code>
            <CopyButton :text="loginCommand" :icon="false" variant="mini" label="复制命令" />
          </div>
        </div>
        <div v-if="userCode" class="admin-field" role="status">
          <span>设备确认码</span>
          <div class="login-command">
            <code>{{ userCode }}</code>
            <CopyButton :text="userCode" :icon="false" variant="mini" label="复制确认码" />
          </div>
        </div>
        <button
          v-if="canToggleManual && !authorizing"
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
            v-if="index === 0 && site?.credentialTitle"
            :href="site.credentialHref ?? site.href"
            target="_blank"
            rel="noopener noreferrer"
            class="token-link"
            >{{ site.credentialTitle }}<ExternalLink :size="13" aria-hidden="true"
          /></a>
        </div>
        <details v-if="task.id === 'rainyun'" class="credential-help">
          <summary>需要哪些权限？</summary>
          <p>创建独立密钥，勾选积分任务读取权限（user:reward:read）。领取受限时可去官网签到。</p>
        </details>
        <details v-else-if="task.id === 'netease-music'" class="credential-help">
          <summary>如何获取登录信息？</summary>
          <p>
            登录官网，打开浏览器开发者工具的「网络」页并刷新。选中本站请求，复制请求标头中的
            Cookie。
          </p>
          <p>也可以只填写 MUSIC_U 的值。</p>
        </details>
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
        v-if="loginCommand && !manual"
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
.credential-help {
  font-size: var(--font-size-small);
  line-height: 1.65;
  color: var(--text-secondary);
}
.credential-help summary {
  cursor: pointer;
  color: var(--accent-text);
}
.credential-help p {
  margin: 6px 0 0;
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
