<script setup lang="ts">
import { LogOut, Moon, Settings, Sun, type LucideIcon } from '@lucide/vue'
import { useRoute } from 'vue-router'
import type { UserInfo } from '@/stores/auth'

interface AdminMenuItem {
  path: string
  name: string
  icon: LucideIcon
}

defineProps<{
  collapsed: boolean
  menuItems: AdminMenuItem[]
  user: UserInfo | null
  isDark: boolean
  roleLabel: string
}>()

const emit = defineEmits<{
  select: []
  'toggle-dark': []
  logout: []
  'upload-avatar': [event: Event]
}>()

const route = useRoute()

function isRouteActive(path: string) {
  if (path === '/admin') return route.path === '/admin'
  return route.path === path || route.path.startsWith(path + '/')
}
</script>

<template>
  <div class="admin-sidebar" :class="{ 'dark-mode': isDark }">
    <div class="sidebar-header" :class="{ 'is-collapsed': collapsed }">
      <div class="logo">
        <span class="logo-icon"><Settings :size="19" aria-hidden="true" /></span>
        <span v-if="!collapsed" class="logo-text">VueChest 后台</span>
      </div>
    </div>

    <nav class="sidebar-nav" :class="{ 'is-collapsed': collapsed }" aria-label="后台导航">
      <router-link
        v-for="item in menuItems"
        :key="item.path"
        :to="item.path"
        class="nav-item"
        :class="{ active: isRouteActive(item.path) }"
        :aria-label="item.name"
        :title="collapsed ? item.name : undefined"
        @click="emit('select')"
      >
        <component :is="item.icon" :size="19" class="nav-icon" aria-hidden="true" />
        <span v-if="!collapsed" class="nav-text">{{ item.name }}</span>
      </router-link>
    </nav>

    <div class="sidebar-footer" :class="{ 'is-collapsed': collapsed }">
      <div class="user-info" v-if="user">
        <label class="user-avatar" title="更换头像">
          <img v-if="user.avatar" :src="user.avatar" alt="用户头像" />
          <span v-else>{{ user.username.charAt(0).toUpperCase() }}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            @change="emit('upload-avatar', $event)"
          />
        </label>
        <div v-if="!collapsed" class="user-details">
          <div class="user-name">{{ user.username }}</div>
          <div class="user-role">{{ roleLabel }}</div>
        </div>
      </div>
      <div class="footer-actions">
        <button
          class="theme-toggle"
          @click="emit('toggle-dark')"
          :title="isDark ? '亮色模式' : '暗色模式'"
        >
          <Sun v-if="isDark" :size="18" aria-hidden="true" />
          <Moon v-else :size="18" aria-hidden="true" />
        </button>
        <button class="logout-btn" @click="emit('logout')" title="退出登录">
          <LogOut :size="16" aria-hidden="true" />
          <span v-if="!collapsed">退出登录</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-sidebar {
  display: flex;
  flex-direction: column;
  height: 100%;
}

/* ===== Sidebar header ===== */
.sidebar-header {
  display: flex;
  min-block-size: var(--admin-header-height, 64px);
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-light);
}

.sidebar-header.is-collapsed {
  justify-content: center;
  padding-inline: 8px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  overflow: hidden;
}

.logo-icon {
  display: grid;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  place-items: center;
  border-radius: 10px;
  background: var(--accent-bg);
  color: var(--accent-text);
}

.logo-text {
  font-size: var(--font-size-title-lg);
  font-weight: 600;
  color: #111827;
  white-space: nowrap;
}

.dark-mode .logo-text {
  color: white;
}

/* ===== Navigation ===== */
.sidebar-nav {
  flex: 1;
  padding: 12px 8px;
  overflow-y: auto;
  min-height: 0;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 12px;
  margin: 2px 0;
  border-radius: 8px;
  color: var(--text-secondary);
  text-decoration: none;
  transition: all 0.2s;
}

.sidebar-nav.is-collapsed .nav-item {
  justify-content: center;
  padding-inline: 0;
}

.nav-item:hover:not(.active) {
  background: #f3f4f6;
  color: #111827;
}

.dark-mode .nav-item {
  color: #94a3b8;
}

.dark-mode .nav-item:hover:not(.active) {
  background: #334155;
  color: white;
}

.nav-item.active {
  background: var(--accent-bg);
  color: var(--accent-text);
}

.nav-icon {
  flex-shrink: 0;
}

.nav-text {
  font-size: var(--font-size-body);
  font-weight: 500;
  white-space: nowrap;
}

/* ===== Sidebar footer ===== */
.sidebar-footer {
  padding: 12px 16px;
  border-top: 1px solid #e5e7eb;
}

/* 收起态：头像与操作按钮改成纵向居中，避免横向挤爆 72px */
.sidebar-footer.is-collapsed {
  padding: 12px 8px;
}

.sidebar-footer.is-collapsed .user-info {
  justify-content: center;
}

.sidebar-footer.is-collapsed .footer-actions {
  flex-direction: column;
}

.dark-mode .sidebar-footer {
  border-top-color: #334155;
}

.user-info {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  overflow: hidden;
}

.user-avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-weight: 600;
  font-size: var(--font-size-body-lg);
  flex-shrink: 0;
  overflow: hidden;
  cursor: pointer;
}

.user-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-details {
  flex: 1;
  min-width: 0;
}

.user-name {
  font-size: var(--font-size-body);
  font-weight: 500;
  color: #111827;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dark-mode .user-name {
  color: white;
}

.user-role {
  font-size: var(--font-size-small);
  color: var(--text-secondary);
  margin-top: 1px;
}

.dark-mode .user-role {
  color: #94a3b8;
}

.footer-actions {
  display: flex;
  gap: 8px;
}

.sidebar-footer:not(.is-collapsed) .theme-toggle {
  flex: 0 0 40px;
}

.theme-toggle {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 9px;
  background: #f3f4f6;
  border: none;
  border-radius: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-title);
  cursor: pointer;
  transition: all 0.2s;
}

.theme-toggle:hover {
  background: #e5e7eb;
  color: #111827;
}

.dark-mode .theme-toggle {
  background: #334155;
  color: #94a3b8;
}

.dark-mode .theme-toggle:hover {
  background: #475569;
  color: white;
}

.logout-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px;
  background: #fef2f2;
  border: none;
  border-radius: 8px;
  color: #dc2626;
  font-size: var(--font-size-body);
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.2s;
}

.logout-btn:hover {
  background: #fee2e2;
}

.dark-mode .logout-btn {
  background: #4a1a1a;
  color: #fca5a5;
}

.dark-mode .logout-btn:hover {
  background: #450a0a;
  color: #f87171;
}
</style>
