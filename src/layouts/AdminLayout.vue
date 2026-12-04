<template>
  <div
    class="admin-layout"
    :class="{ 'dark-mode': isDark, 'question-workspace': isQuestionEditor }"
  >
    <aside class="sidebar" :class="{ collapsed: isCollapsed }">
      <AdminSidebar
        :id="sidebarId"
        :collapsed="isCollapsed"
        :menu-items="menuItems"
        :user="authStore.user"
        :is-dark="isDark"
        :role-label="getRoleLabel(authStore.user?.role ?? '')"
        @select="mobileOpen = false"
        @toggle-dark="toggleDark"
        @logout="handleLogout"
        @upload-avatar="uploadAvatar"
      />
      <button
        class="sidebar-edge-toggle"
        type="button"
        :aria-label="isCollapsed ? '展开后台侧栏' : '收起后台侧栏'"
        :title="isCollapsed ? '展开后台侧栏' : '收起后台侧栏'"
        :aria-expanded="!isCollapsed"
        :aria-controls="sidebarId"
        @click="isCollapsed = !isCollapsed"
      >
        <ChevronRight v-if="isCollapsed" :size="14" aria-hidden="true" />
        <ChevronLeft v-else :size="14" aria-hidden="true" />
      </button>
    </aside>

    <Drawer :open="mobileOpen" :width="260" :no-padding="true" @close="mobileOpen = false">
      <AdminSidebar
        :collapsed="false"
        :menu-items="menuItems"
        :user="authStore.user"
        :is-dark="isDark"
        :role-label="getRoleLabel(authStore.user?.role ?? '')"
        @select="mobileOpen = false"
        @toggle-dark="toggleDark"
        @logout="handleLogout"
        @upload-avatar="uploadAvatar"
      />
    </Drawer>

    <main class="main-content">
      <header class="top-header">
        <div class="header-left">
          <button
            class="mobile-menu-btn"
            type="button"
            aria-label="打开后台导航"
            :aria-expanded="mobileOpen"
            @click="mobileOpen = true"
          >
            <Menu :size="20" aria-hidden="true" />
          </button>
          <nav class="breadcrumb" aria-label="当前位置">
            <router-link v-if="isQuestionEditor" :to="{ name: 'admin-questions' }">
              题目管理
            </router-link>
            <span v-else class="breadcrumb-item">后台管理</span>
            <span class="breadcrumb-sep">/</span>
            <span class="breadcrumb-item active">{{ currentPageTitle }}</span>
          </nav>
        </div>
        <div class="header-right">
          <button class="header-btn" @click="goToHome" title="返回前台" aria-label="返回前台">
            <House :size="18" aria-hidden="true" />
            <span v-if="!isQuestionEditor" class="header-btn-text">返回前台</span>
          </button>
        </div>
        <div :id="questionActionsId" class="question-actions"></div>
      </header>

      <div class="page-content">
        <router-view v-slot="{ Component }">
          <transition name="page" mode="out-in">
            <component
              :is="Component"
              v-bind="isQuestionEditor ? { actionsId: questionActionsId } : {}"
            />
          </transition>
        </router-view>
      </div>
    </main>

    <Toast ref="toastRef" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, useId } from 'vue'
import {
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  Folder,
  House,
  LayoutGrid,
  Layers,
  ListTodo,
  Menu,
  Users,
} from '@lucide/vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { api } from '@/lib/request'
import { useTheme } from '@/composables/useTheme'
import Toast from '@/components/common/Toast.vue'
import Drawer from '@/components/common/Drawer.vue'
import AdminSidebar from './AdminSidebar.vue'
import { roleText } from '@/utils/common'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

const toastRef = ref<InstanceType<typeof Toast> | null>(null)
function showToast(type: 'success' | 'error' | 'warning' | 'info', message: string) {
  toastRef.value?.addToast(type, message)
}

const isCollapsed = ref(false)
const sidebarId = useId()
const questionActionsId = `question-actions-${useId()}`
const mobileOpen = ref(false)
// 主题状态与公开页共享同一份（composables/useTheme 模块级单例）
const { isDark, toggleTheme } = useTheme()

async function uploadAvatar(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (file.size > 2 * 1024 * 1024) {
    showToast('error', '头像不能超过 2MB')
    return
  }

  try {
    const { data } = await api.post<{ data: { key: string; uploadUrl: string } }>(
      '/api/uploads/presign',
      { kind: 'avatar', contentType: file.type, size: file.size, name: file.name },
    )
    const uploaded = await fetch(data.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
    })
    if (!uploaded.ok) throw new Error('upload failed')
    await api.post('/api/uploads/complete', { kind: 'avatar', key: data.key })
    await authStore.fetchUserInfo()
  } catch (error) {
    showToast('error', error instanceof Error ? error.message : '头像上传失败，请稍后重试')
  }
}

const menuItems = computed(() => {
  const items = [
    { path: '/admin', name: '仪表盘', icon: ChartNoAxesColumn },
    { path: '/admin/questions', name: '题目管理', icon: Layers },
    { path: '/admin/categories', name: '分类管理', icon: Folder },
    { path: '/admin/apps', name: '应用管理', icon: LayoutGrid },
  ]
  if (authStore.isSuperAdmin) {
    items.push({ path: '/admin/users', name: '用户管理', icon: Users })
    items.push({ path: '/admin/daily', name: '每日任务', icon: ListTodo })
  }
  return items
})

const isQuestionEditor = computed(
  () => route.name === 'admin-question-edit' || route.name === 'admin-question-create',
)
const currentPageTitle = computed(() => route.meta.title ?? '仪表盘')

function toggleDark() {
  // 切换到全局主题（同步 html.dark + localStorage + 公开页状态）
  toggleTheme()
}

function getRoleLabel(role: string) {
  return roleText(role)
}

async function handleLogout() {
  authStore.logout()
  router.push('/login')
}

function goToHome() {
  router.push('/')
}
</script>

<style scoped>
.admin-layout {
  --admin-header-height: 64px;
  display: flex;
  height: 100%;
  background: #f3f4f6;
  color: #111827;
  transition:
    background 0.3s,
    color 0.3s;
}

.admin-layout.dark-mode {
  background: #111827;
  color: #f3f4f6;
}

/* ===== Sidebar ===== */
.sidebar {
  flex-shrink: 0;
  width: 214px;
  background: var(--bg-card);
  border-inline-end: 1px solid var(--border-light);
  display: flex;
  flex-direction: column;
  transition: width 0.24s ease;
  position: relative;
  z-index: 50;
}

.dark-mode .sidebar {
  background: linear-gradient(180deg, #1e293b 0%, #0f172a 100%);
}

.sidebar.collapsed {
  width: 72px;
}

.sidebar-edge-toggle {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: calc(100% - 18px);
  display: grid;
  inline-size: 36px;
  block-size: 44px;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transform: translateY(-50%);
}

.sidebar-edge-toggle::before {
  position: absolute;
  inline-size: 20px;
  block-size: 32px;
  border: 1px solid var(--border-color);
  border-radius: 999px;
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
  content: '';
}

.sidebar-edge-toggle svg {
  position: relative;
}

.sidebar-edge-toggle:is(:hover, :focus-visible) {
  color: var(--accent-text);
}

.sidebar-edge-toggle:is(:hover, :focus-visible)::before {
  border-color: var(--accent-light);
  background: var(--accent-bg);
}

.sidebar-edge-toggle:focus-visible {
  outline: none;
}

.sidebar-edge-toggle:focus-visible::before {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .sidebar {
    transition: none;
  }
}

@media (max-width: 768px) {
  .sidebar {
    display: none;
  }
}

/* ===== Main Content ===== */
.main-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.top-header {
  flex-shrink: 0;
  min-block-size: var(--admin-header-height);
  background: var(--bg-card);
  padding: 10px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid #e5e7eb;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  gap: 12px;
}

.dark-mode .top-header {
  background: #1e293b;
  border-color: #334155;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
}

.mobile-menu-btn {
  display: none;
  background: none;
  border: none;
  font-size: var(--font-size-heading);
  cursor: pointer;
  color: #374151;
  padding: 4px;
}

@media (max-width: 768px) {
  .mobile-menu-btn {
    display: block;
  }
}

.dark-mode .mobile-menu-btn {
  color: #f3f4f6;
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--font-size-body);
  color: var(--text-muted);
}

.breadcrumb a {
  color: var(--text-secondary);
  text-decoration: none;
}

.breadcrumb a:hover {
  color: var(--accent-text);
  text-decoration: underline;
}

.breadcrumb-item.active {
  color: #111827;
  font-weight: 500;
}

.dark-mode .breadcrumb-item.active {
  color: #f3f4f6;
}

.breadcrumb-sep {
  color: #d1d5db;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.header-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: none;
  background: #f3f4f6;
  border-radius: 8px;
  font-size: var(--font-size-body-lg);
  cursor: pointer;
  transition: all 0.2s;
  color: #374151;
}

.header-btn:hover {
  background: #e5e7eb;
  transform: translateY(-1px);
}

.header-btn-text {
  font-size: var(--font-size-control);
}

@media (max-width: 480px) {
  .header-btn-text {
    display: none;
  }
}

.dark-mode .header-btn {
  background: #334155;
  color: #f3f4f6;
}

.dark-mode .header-btn:hover {
  background: #475569;
}

.page-content {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
}

.question-actions:empty {
  display: none;
}

.question-workspace .top-header {
  padding: 10px 16px 10px 28px;
  box-shadow: none;
}

.question-workspace .header-btn {
  padding: 8px;
}

.question-workspace .page-content {
  padding: 28px 24px 28px 28px;
}

:global(#app:has(.question-workspace) .toast-container) {
  inset-block: auto 16px;
  inset-inline-end: 16px;
}

@media (max-width: 940px) {
  .question-workspace .top-header {
    flex-wrap: wrap;
    padding-inline: 16px;
  }

  .question-actions:not(:empty) {
    flex: 1 0 100%;
    order: 1;
  }

  .question-workspace .page-content {
    padding: 20px 16px;
  }
}

/* Page transition */
.page-enter-active {
  transition: all 0.25s ease;
}
.page-leave-active {
  transition: all 0.15s ease;
}
.page-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.page-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
