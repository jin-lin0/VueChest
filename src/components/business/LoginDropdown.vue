<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Cloud, CodeXml, LogIn, LogOut, Settings, Upload, UserRound } from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'
import AccountIdentity from './AccountIdentity.vue'
import Popover from '@/components/common/Popover.vue'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

const showDropdown = ref(false)

function closeDropdown() {
  showDropdown.value = false
}

/** 导航前显式关闭 Popover。 */
function goTo(path: string) {
  closeDropdown()
  void router.push(path)
}

function goToLogin() {
  closeDropdown()
  router.push({ path: '/login', query: { redirect: route.fullPath } })
}

function goToUpload() {
  closeDropdown()
  router.push({ path: '/market/upload', query: { returnTo: route.fullPath } })
}

async function handleLogout() {
  await authStore.logout()
  showDropdown.value = false
}
</script>

<template>
  <div class="login-dropdown" @click.stop>
    <Popover :open="showDropdown" align="end" @update:open="showDropdown = $event">
      <template #trigger="{ toggle }">
        <button
          class="user-btn"
          :aria-label="authStore.user?.username || '账号菜单'"
          @click="toggle"
        >
          <span class="user-icon">
            <img v-if="authStore.user?.avatar" :src="authStore.user.avatar" alt="用户头像" />
            <UserRound v-else :size="18" aria-hidden="true" />
          </span>
          <span v-if="authStore.isAuthenticated" class="user-name">
            {{ authStore.user?.username }}
          </span>
        </button>
      </template>

      <div class="dropdown-menu">
        <template v-if="authStore.isAuthenticated">
          <div class="dropdown-info">
            <AccountIdentity />
          </div>
          <div class="dropdown-divider"></div>
          <button class="dropdown-item" @click="goTo('/settings/account?tab=profile')">
            <UserRound :size="17" />账号资料
          </button>
          <button class="dropdown-item upload-link" @click="goToUpload">
            <Upload :size="17" aria-hidden="true" /> 发布应用
          </button>
          <button class="dropdown-item" @click="goTo('/developer')">
            <CodeXml :size="17" aria-hidden="true" /> 开发者中心
          </button>
          <button class="dropdown-item" @click="goTo('/settings/account')">
            <Cloud :size="17" aria-hidden="true" /> 设备与云端
          </button>
          <button v-if="authStore.isAdmin" class="dropdown-item" @click="goTo('/admin')">
            <Settings :size="17" aria-hidden="true" /> 管理后台
          </button>
          <div class="dropdown-divider"></div>
          <button class="dropdown-item logout" @click="handleLogout">
            <LogOut :size="17" aria-hidden="true" /> 退出登录
          </button>
        </template>
        <template v-else>
          <button class="dropdown-item" @click="goToLogin">
            <LogIn :size="17" aria-hidden="true" /> 登录
          </button>
        </template>
      </div>
    </Popover>
  </div>
</template>

<style scoped>
.login-dropdown {
  position: relative;
}

.user-btn {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.8rem;
  border: 1px solid rgba(255, 255, 255, 0.8);
  background: var(--bg-glass);
  border-radius: 10px;
  cursor: pointer;
  font-size: var(--font-size-body);
  transition: all 0.2s ease;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.user-btn:hover {
  border-color: rgba(102, 126, 234, 0.3);
  box-shadow: 0 4px 16px rgba(102, 126, 234, 0.1);
}

.user-icon {
  font-size: var(--font-size-title-lg);
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 50%;
}

.user-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-name {
  color: var(--text-primary);
  font-weight: 600;
  max-width: 80px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 定位、层级与入场动画由 Popover 提供，这里只管外观 */
.dropdown-menu {
  min-width: 200px;
  max-width: 260px;
  padding: 5px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12);
  overflow: hidden;
}

.dropdown-info {
  padding: 0.8rem 1rem;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}

.dropdown-divider {
  height: 1px;
  background: var(--border-light);
}

.dropdown-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 10px 12px;
  border-radius: 8px;
  border: none;
  background: none;
  cursor: pointer;
  font-size: var(--font-size-body);
  color: var(--text-primary);
  transition: background-color 0.15s ease;
  text-align: left;
}

.dropdown-item:hover {
  background: var(--accent-bg);
}

.dropdown-item.logout {
  color: var(--danger-text);
}

.upload-link {
  color: var(--accent-text);
  font-weight: 600;
}
</style>
