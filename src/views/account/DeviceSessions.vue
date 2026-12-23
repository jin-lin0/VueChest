<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Monitor, RefreshCw, Smartphone } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { useAuthStore, type UserSessionInfo } from '@/stores/auth'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import { formatAbsoluteTime, formatRelativeTime } from '@/lib/notification-format'
import Skeleton from '@/components/common/Skeleton.vue'
import EmptyState from '@/components/common/EmptyState.vue'

const auth = useAuthStore()
const router = useRouter()
const { confirm } = useConfirm()
const { addToast } = useToast()
const loading = ref(false)
const revoking = ref(false)
const error = ref('')
const sessions = computed(() =>
  [...auth.sessions].sort(
    (a, b) =>
      Number(b.isCurrent) - Number(a.isCurrent) ||
      Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt),
  ),
)
async function load() {
  loading.value = true
  error.value = ''
  try {
    await auth.fetchSessions()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '设备加载失败'
  } finally {
    loading.value = false
  }
}
async function revoke(session?: UserSessionInfo) {
  if (revoking.value || loading.value) return
  const prompt = !session
    ? '确定退出除当前设备外的所有登录设备吗？'
    : session.isCurrent
      ? '退出当前设备后需要重新登录，确定继续吗？'
      : '确定退出设备「' + session.deviceName + '」吗？'
  if (!(await confirm(prompt))) return
  revoking.value = true
  try {
    if (session) await auth.revokeSession(session.id)
    else await auth.revokeOtherSessions()
    if (!auth.isAuthenticated)
      await router.replace({ path: '/login', query: { redirect: '/settings/account?tab=devices' } })
    else addToast('success', session ? '设备已退出' : '其他设备已退出登录')
  } catch (e) {
    addToast('error', e instanceof Error ? e.message : '设备退出失败')
  } finally {
    revoking.value = false
  }
}
onMounted(load)
</script>
<template>
  <section class="pf-card">
    <div class="pf-bar heading">
      <h2 class="pf-title">
        登录设备<span v-if="!loading && !error" class="pf-tag">{{ sessions.length }}</span>
      </h2>
      <div class="pf-inline">
        <button class="pf-icon" aria-label="刷新设备" :disabled="revoking || loading" @click="load">
          <RefreshCw :size="17" />
        </button>
        <button
          v-if="sessions.some((s) => !s.isCurrent)"
          class="pf-btn"
          :disabled="revoking || loading"
          @click="revoke()"
        >
          退出其他设备
        </button>
      </div>
    </div>
    <div v-if="loading" class="pf-stack pf-pad">
      <Skeleton height="72" /><Skeleton height="72" />
    </div>
    <div v-else-if="error" role="alert" class="pf-error pf-bar pf-pad">
      {{ error }}<button class="pf-link" @click="load">重试</button>
    </div>
    <EmptyState v-else-if="!sessions.length" :icon="Monitor" title="暂无登录设备" />
    <div v-for="session in sessions" v-else :key="session.id" class="device pf-inline">
      <span class="symbol"
        ><component
          :is="/iphone|ipad|android|手机|mobile/i.test(session.deviceName) ? Smartphone : Monitor"
          :size="20"
      /></span>
      <div class="pf-copy">
        <div class="pf-inline">
          <strong>{{ session.deviceName }}</strong
          ><span v-if="session.isCurrent" class="pf-tag good">当前设备</span>
        </div>
        <div class="pf-meta">
          {{ session.ip || '未知 IP' }} ·
          <time :title="formatAbsoluteTime(Date.parse(session.lastActiveAt))"
            >{{ formatRelativeTime(Date.parse(session.lastActiveAt)) }}活跃</time
          >
        </div>
        <details class="pf-meta">
          <summary>登录详情</summary>
          登录于 {{ formatAbsoluteTime(Date.parse(session.createdAt)) }}<br />到期于
          {{ formatAbsoluteTime(Date.parse(session.expiresAt)) }}
        </details>
      </div>
      <button class="pf-btn" :disabled="revoking" @click="revoke(session)">退出</button>
    </div>
  </section>
</template>
<style scoped>
.heading,
.device {
  padding: 16px 22px;
}
.device {
  border-top: 1px solid var(--border-light);
  gap: 14px;
}
.symbol {
  display: grid;
  place-items: center;
  color: var(--accent-text);
  background: var(--accent-bg);
  border-radius: 12px;
  width: 42px;
  height: 42px;
}
.pf-copy .pf-inline {
  flex-wrap: wrap;
  margin-bottom: 3px;
}
summary {
  cursor: pointer;
  color: var(--accent-text);
  width: fit-content;
}
@media (max-width: 540px) {
  .heading,
  .device {
    padding: 12px;
    gap: 7px;
  }
  .symbol {
    display: none;
  }
  .pf-btn {
    padding: 6px 9px;
  }
}
</style>
