<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserRound,
  Zap,
} from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'
import { useMarketStore } from '@/stores/market'
import { useCountdown } from '@/composables/useCountdown'
import { useTheme } from '@/composables/useTheme'
import { useToast } from '@/composables/useToast'
import { authReturnPath } from '@/lib/internal-link'
import '@/styles/platform.css'

const props = defineProps<{ mode: 'login' | 'register' | 'reset' }>()
const auth = useAuthStore()
const market = useMarketStore()
const router = useRouter()
const route = useRoute()
const { isDark, toggleTheme } = useTheme()
const { addToast } = useToast()
const { count, start } = useCountdown()
const form = ref<HTMLFormElement>()
const username = ref('')
const email = ref('')
const code = ref('')
const password = ref('')
const confirmation = ref('')
const visible = ref(false)
const confirmVisible = ref(false)
const sending = ref(false)
const submitting = ref(false)
const error = ref('')
const isLogin = computed(() => props.mode === 'login')
const isReset = computed(() => props.mode === 'reset')
const passwordLabel = computed(() => (isReset.value ? '新密码' : '密码'))
const submitLabel = computed(() => (isLogin.value ? '登录' : isReset.value ? '重置密码' : '注册'))
const redirect = computed(() => authReturnPath(route.query.redirect))
const query = computed(() => ({ redirect: redirect.value }))
const lockedEmail = computed(() => isReset.value && !!auth.user?.email)
const busy = computed(() => sending.value || submitting.value || auth.isLoading)
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const touched = reactive(new Set<string>())
const cooldowns = new Map<string, number>()
const addressKey = computed(() => props.mode + '|' + email.value.trim().toLowerCase())

watch(
  () => props.mode,
  () => {
    username.value = password.value = confirmation.value = error.value = code.value = ''
    email.value = isReset.value ? auth.user?.email || '' : ''
    visible.value = confirmVisible.value = false
    touched.clear()
  },
  { immediate: true },
)
watch(addressKey, (key) => {
  code.value = ''
  touched.delete('code')
  start(Math.max(0, Math.ceil(((cooldowns.get(key) || 0) - Date.now()) / 1000)))
})

const errors = computed(() => {
  const issues: Record<string, string> = {}
  if (isLogin.value) {
    if (!username.value.trim()) issues.username = '请输入用户名或邮箱'
    if (!password.value) issues.password = '请输入密码'
    return issues
  }
  if (!isReset.value) {
    if (username.value.trim().length < 3) issues.username = '用户名至少需要 3 个字符'
    else if (emailPattern.test(username.value.trim())) issues.username = '用户名不能是邮箱格式'
  }
  if (!emailPattern.test(email.value.trim())) issues.email = '请输入有效的邮箱地址'
  if (!/^\d{6}$/.test(code.value)) issues.code = '请输入 6 位数字验证码'
  if (password.value.length < 6) issues.password = '密码至少需要 6 个字符'
  if (!confirmation.value || confirmation.value !== password.value)
    issues.confirmation = '两次输入的密码不一致'
  return issues
})
const issue = (key: string) => (touched.has(key) ? errors.value[key] : undefined)
const focus = (name: string) =>
  (form.value?.elements.namedItem(name) as HTMLInputElement | null)?.focus()

async function sendCode() {
  if (busy.value || count.value) return
  touched.add('email')
  if (errors.value.email) return focus('email')
  const key = addressKey.value
  error.value = ''
  sending.value = true
  try {
    const result = await (isReset.value ? auth.sendResetCode : auth.sendVerificationCode)(
      email.value.trim(),
    )
    if (key !== addressKey.value) return
    if (!result.success) {
      error.value = result.message
      return
    }
    const duration = result.cooldown || 60
    cooldowns.set(key, Date.now() + duration * 1000)
    start(duration)
    addToast('success', '验证码已发送')
    focus('code')
  } finally {
    sending.value = false
  }
}

async function submit() {
  if (busy.value) return
  const invalid = Object.keys(errors.value)
  if (invalid.length) {
    invalid.forEach((name) => touched.add(name))
    return focus(invalid[0])
  }
  error.value = ''
  submitting.value = true
  const credentials = { username: username.value.trim(), password: password.value }
  const verification = { email: email.value.trim(), code: code.value }
  const mode = props.mode
  try {
    const result =
      mode === 'reset'
        ? await auth.resetPassword({ ...verification, newPassword: password.value })
        : mode === 'login'
          ? await auth.login(credentials)
          : await auth.register({ ...credentials, ...verification })
    if (mode !== props.mode) return
    if (!result.success) {
      error.value = result.message
      return
    }
    if (mode === 'reset') {
      if (auth.isAuthenticated) auth.clearAuth()
      addToast('success', '密码已重置，请重新登录')
      await router.replace({ path: '/login', query: query.value })
      username.value = verification.email
      focus('password')
      return
    }
    void market.syncWithServer()
    await router.replace(redirect.value || '/')
  } finally {
    submitting.value = false
  }
}
</script>
<template>
  <div class="auth-page">
    <header class="pf-bar">
      <RouterLink class="pf-link pf-muted" :to="lockedEmail ? '/settings/account?tab=profile' : '/'"
        ><ArrowLeft :size="17" />{{ lockedEmail ? '账号资料' : '工作台' }}</RouterLink
      >
      <button
        class="pf-icon"
        :aria-label="isDark ? '切换浅色模式' : '切换深色模式'"
        @click="toggleTheme"
      >
        <component :is="isDark ? Sun : Moon" :size="18" />
      </button>
    </header>
    <section class="auth-wrap">
      <RouterLink to="/" class="pf-logo"
        ><span><Zap :size="22" fill="currentColor" /></span><b>VueChest</b></RouterLink
      >
      <div class="pf-card auth-card">
        <h1>{{ isLogin ? '登录账号' : isReset ? '重置密码' : '创建账号' }}</h1>
        <form ref="form" novalidate @submit.prevent="submit" @input="error = ''">
          <div v-if="!isReset" class="field">
            <label for="username">{{ isLogin ? '用户名或邮箱' : '用户名' }}</label>
            <div class="input-wrap">
              <UserRound :size="17" />
              <input
                id="username"
                v-model="username"
                class="pf-input"
                name="username"
                autocomplete="username"
                autocapitalize="none"
                :maxlength="isLogin ? undefined : 50"
                :readonly="submitting"
                :aria-invalid="!!issue('username')"
                aria-describedby="username-error"
                @blur="touched.add('username')"
              />
            </div>
            <small id="username-error" v-if="issue('username')" class="pf-error">{{
              issue('username')
            }}</small>
          </div>
          <template v-if="!isLogin">
            <div class="field">
              <label for="email">邮箱</label>
              <div class="input-wrap">
                <Mail :size="17" />
                <input
                  id="email"
                  v-model="email"
                  name="email"
                  class="pf-input"
                  type="email"
                  autocomplete="email"
                  :readonly="busy || lockedEmail"
                  :aria-invalid="!!issue('email')"
                  aria-describedby="email-error"
                  @blur="touched.add('email')"
                />
              </div>
              <small id="email-error" v-if="issue('email')" class="pf-error">{{
                issue('email')
              }}</small>
            </div>
            <div class="field">
              <label for="code">邮箱验证码</label>
              <div class="pf-inline">
                <div class="input-wrap pf-copy">
                  <ShieldCheck :size="17" />
                  <input
                    id="code"
                    v-model="code"
                    name="code"
                    class="pf-input"
                    type="text"
                    inputmode="numeric"
                    maxlength="6"
                    autocomplete="one-time-code"
                    :readonly="submitting"
                    :aria-invalid="!!issue('code')"
                    aria-describedby="code-error"
                    @blur="touched.add('code')"
                  />
                </div>
                <button
                  type="button"
                  class="pf-btn send"
                  :disabled="busy || count > 0"
                  @click="sendCode"
                >
                  {{ sending ? '发送中…' : count ? count + ' 秒后重发' : '发送验证码' }}
                </button>
              </div>
              <small id="code-error" v-if="issue('code')" class="pf-error">{{
                issue('code')
              }}</small>
            </div>
          </template>
          <div class="field">
            <div class="pf-bar">
              <label for="password">{{ passwordLabel }}</label>
              <RouterLink v-if="isLogin" class="pf-link" :to="{ path: '/forgot-password', query }"
                >忘记密码？</RouterLink
              >
            </div>
            <div class="input-wrap">
              <LockKeyhole :size="17" />
              <input
                id="password"
                v-model="password"
                name="password"
                class="pf-input"
                :type="visible ? 'text' : 'password'"
                :autocomplete="isLogin ? 'current-password' : 'new-password'"
                :readonly="submitting"
                :aria-invalid="!!issue('password')"
                aria-describedby="password-error"
                @blur="touched.add('password')"
              />
              <button
                type="button"
                class="pf-icon"
                :aria-label="(visible ? '隐藏' : '显示') + passwordLabel"
                @click="visible = !visible"
              >
                <component :is="visible ? EyeOff : Eye" :size="17" />
              </button>
            </div>
            <small id="password-error" v-if="issue('password')" class="pf-error">{{
              issue('password')
            }}</small>
          </div>
          <div v-if="!isLogin" class="field">
            <label for="confirmation">确认{{ passwordLabel }}</label>
            <div class="input-wrap">
              <LockKeyhole :size="17" />
              <input
                id="confirmation"
                v-model="confirmation"
                name="confirmation"
                class="pf-input"
                :type="confirmVisible ? 'text' : 'password'"
                autocomplete="new-password"
                :readonly="submitting"
                :aria-invalid="!!issue('confirmation')"
                aria-describedby="confirmation-error"
                @blur="touched.add('confirmation')"
              />
              <button
                type="button"
                class="pf-icon"
                :aria-label="confirmVisible ? '隐藏确认密码' : '显示确认密码'"
                @click="confirmVisible = !confirmVisible"
              >
                <component :is="confirmVisible ? EyeOff : Eye" :size="17" />
              </button>
            </div>
            <small id="confirmation-error" v-if="issue('confirmation')" class="pf-error">{{
              issue('confirmation')
            }}</small>
          </div>
          <p v-if="error" role="alert" class="pf-error">{{ error }}</p>
          <p v-if="lockedEmail" class="pf-meta">重置密码后，所有设备都需要重新登录。</p>
          <button class="pf-btn primary submit" type="submit" :disabled="busy">
            <span v-if="submitting" class="vc-btn-spinner" />{{ submitLabel }}
          </button>
        </form>
        <footer>
          <template v-if="isLogin"
            >还没有账号？<RouterLink class="pf-link" :to="{ path: '/register', query }"
              >立即注册</RouterLink
            ></template
          >
          <RouterLink v-else-if="lockedEmail" class="pf-link" to="/settings/account?tab=profile"
            >返回账号资料</RouterLink
          >
          <template v-else
            ><span v-if="!isReset">已有账号？</span
            ><RouterLink class="pf-link" :to="{ path: '/login', query }">{{
              isReset ? '返回登录' : '立即登录'
            }}</RouterLink></template
          >
        </footer>
      </div>
    </section>
  </div>
</template>
<style scoped>
.auth-page {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  color: var(--text-primary);
  background:
    radial-gradient(ellipse at 36% 10%, rgba(var(--accent-rgb), 0.1), transparent 60%),
    radial-gradient(ellipse at 75% 90%, rgba(151, 112, 218, 0.075), transparent 55%), var(--bg-page);
  font-size: var(--font-size-body);
  padding: 18px clamp(16px, 4vw, 52px) 48px;
}
.auth-wrap {
  width: min(414px, 100%);
  margin: auto;
  display: grid;
  gap: 24px;
  padding: 16px 0;
  grid-template-columns: minmax(0, 1fr);
}
.pf-logo {
  justify-self: center;
}
.auth-card {
  padding: 28px 32px 24px;
  box-shadow: 0 12px 44px rgba(45, 53, 102, 0.07);
  border-radius: 20px;
}
h1 {
  font-weight: 680;
  font-size: var(--font-size-4xl);
  margin-bottom: 21px;
}
form {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
}
.field {
  display: grid;
  gap: 6px;
  grid-template-columns: minmax(0, 1fr);
}
label {
  font-weight: 550;
}
.input-wrap {
  position: relative;
}
.input-wrap > svg {
  position: absolute;
  left: 13px;
  top: 14px;
  color: var(--text-muted);
  pointer-events: none;
}
.input-wrap button {
  position: absolute;
  right: 4px;
  top: 4px;
}
.pf-input {
  height: 44px;
  padding-left: 39px;
  font-size: var(--font-size-body-lg);
}
.pf-input[autocomplete$='password'] {
  padding-right: 42px;
}
.pf-input[aria-invalid='true'] {
  border-color: var(--danger);
}
.pf-input[readonly] {
  background: var(--bg-subtle);
}
.pf-error,
.field .pf-link {
  font-size: var(--font-size-small);
  min-height: 0;
}
.send {
  height: 44px;
  min-width: 110px;
  color: var(--accent-text);
  background: var(--accent-bg);
  border-color: transparent;
}
.submit {
  margin-top: 6px;
  height: 44px;
  font-size: var(--font-size-body-lg);
}
footer {
  margin-top: 20px;
  text-align: center;
  color: var(--text-muted);
}
footer .pf-link {
  min-height: 26px;
}
@media (max-width: 700px) {
  .pf-logo b {
    display: block;
  }
}
@media (max-width: 480px), (max-height: 780px) {
  .auth-page {
    padding: 10px 14px 24px;
  }
  .auth-wrap {
    gap: 16px;
    padding-top: 4px;
  }
  .auth-card {
    padding: 20px;
  }
  h1 {
    font-size: var(--font-size-heading);
    margin-bottom: 15px;
  }
  form {
    gap: 12px;
  }
  footer {
    margin-top: 14px;
  }
}
</style>
