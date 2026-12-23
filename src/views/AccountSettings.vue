<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Cloud, KeyRound, Mail, Monitor, UserRound } from '@lucide/vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import PlatformPage from '@/components/business/PlatformPage.vue'
import AccountIdentity from '@/components/business/AccountIdentity.vue'
import DeviceSessions from './account/DeviceSessions.vue'
import CloudSettings from './account/CloudSettings.vue'
import { formatAbsoluteTime } from '@/lib/notification-format'

const route = useRoute()
const auth = useAuthStore()
const tabs = [
  { id: 'cloud', name: '云端数据', icon: Cloud },
  { id: 'devices', name: '登录设备', icon: Monitor },
  { id: 'profile', name: '账号资料', icon: UserRound },
]
const tab = computed(() => tabs.find((item) => item.id === route.query.tab)?.id || 'cloud')
const showCloud = ref(false)
watch(
  tab,
  (id) => {
    if (id === 'cloud') showCloud.value = true
  },
  { immediate: true },
)
</script>
<template>
  <PlatformPage title="设备与云端" narrow>
    <nav class="pf-tabs" aria-label="账号设置">
      <RouterLink
        v-for="item in tabs"
        :key="item.id"
        :to="{
          path: '/settings/account',
          query: { tab: item.id === 'cloud' ? undefined : item.id },
        }"
        :aria-current="item.id === tab ? 'page' : undefined"
        replace
      >
        <component :is="item.icon" :size="17" />{{ item.name }}
      </RouterLink>
    </nav>
    <CloudSettings v-if="showCloud" v-show="tab === 'cloud'" />
    <DeviceSessions v-if="tab === 'devices'" />
    <section v-if="tab === 'profile' && auth.user" class="pf-card">
      <div class="pf-pad"><AccountIdentity large /></div>
      <div class="row pf-pad pf-bar">
        <span class="pf-inline"><Mail :size="17" />邮箱</span
        ><strong>{{ auth.user.email || '未绑定' }}</strong>
      </div>
      <div v-if="auth.user.createdAt" class="row pf-pad pf-bar">
        <span class="pf-inline"><UserRound :size="17" />注册时间</span
        >{{ formatAbsoluteTime(Date.parse(auth.user.createdAt)) }}
      </div>
      <div v-if="auth.user.email" class="row pf-pad pf-bar">
        <span class="pf-inline"><KeyRound :size="17" />登录密码</span>
        <RouterLink
          class="pf-btn"
          :to="{ path: '/forgot-password', query: { redirect: route.fullPath } }"
          >重置密码</RouterLink
        >
      </div>
    </section>
  </PlatformPage>
</template>
<style scoped>
.row {
  border-top: 1px solid var(--border-light);
  overflow-wrap: anywhere;
}
.row span {
  color: var(--text-secondary);
}
</style>
