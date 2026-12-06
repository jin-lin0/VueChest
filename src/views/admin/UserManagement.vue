<template>
  <div class="user-management">
    <div class="page-header">
      <div>
        <h1>👥 用户管理</h1>
        <p class="page-desc">管理所有用户与管理员账号，共 {{ totalUsers }} 人</p>
      </div>
      <button class="btn-primary" @click="showCreateModal">
        <span class="btn-icon">+</span> 新建用户
      </button>
    </div>

    <div class="toolbar">
      <div class="search-box">
        <span class="search-icon">🔍</span>
        <input
          v-model="keyword"
          class="search-input"
          placeholder="搜索用户名或邮箱..."
          @input="onSearch"
        />
      </div>
      <CustomSelect
        v-model="roleFilter"
        :options="roleFilterOptions"
        placeholder="全部角色"
        width="200px"
        @change="goPage(1)"
      />
    </div>

    <div v-if="isLoading && !users.length" class="loading-state">
      <div class="vc-loading-spinner"></div>
      <span>加载中...</span>
    </div>

    <EmptyState v-else-if="users.length === 0" icon="📭" title="暂无用户数据" />

    <div v-else class="table-wrapper" :aria-busy="isLoading" :inert="isLoading">
      <table class="user-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>用户名</th>
            <th>邮箱</th>
            <th>角色</th>
            <th>状态</th>
            <th>已装应用</th>
            <th>注册时间</th>
            <th>最后登录</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in users" :key="u.id" :class="{ 'row-deleted': !u.isActive }">
            <td class="col-id">{{ u.id }}</td>
            <td>
              <div class="user-cell">
                <span class="user-avatar-sm">{{ u.username.charAt(0).toUpperCase() }}</span>
                <span>{{ u.username }}</span>
              </div>
            </td>
            <td class="col-email">{{ u.email || '-' }}</td>
            <td>
              <span class="role-badge" :class="`role-${u.role}`">{{ roleLabel(u.role) }}</span>
            </td>
            <td>
              <span class="status-dot" :class="u.isActive ? 'active' : 'inactive'"></span>
              {{ u.isActive ? '正常' : '已停用' }}
            </td>
            <td>{{ Array.isArray(u.installedApps) ? u.installedApps.length : 0 }}</td>
            <td class="col-date">{{ formatDate(u.createdAt) }}</td>
            <td class="col-date">{{ formatDate(u.lastLoginAt) || '-' }}</td>
            <td class="col-actions">
              <button class="btn-secondary btn-sm" @click="showEditModal(u)">✏️</button>
              <button
                v-if="u.id !== currentUserId"
                class="btn-danger btn-sm"
                @click="toggleStatus(u)"
              >
                {{ u.isActive ? '🔒' : '🔓' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <CustomPagination
      class="list-pagination"
      aria-label="用户管理分页"
      item-label="人"
      :current-page="currentPage"
      :page-count="totalPages"
      :page-size="pageSize"
      :page-sizes="[10, 20, 50]"
      :total="totalUsers"
      :disabled="isLoading"
      @update:current-page="goPage"
      @update:page-size="goPage(1, $event)"
    />

    <Modal
      :open="showModal"
      :width="500"
      :title="editingUser ? '✏️ 编辑用户' : '👤 新建用户'"
      @close="showModal = false"
    >
      <div class="form-group">
        <label>用户名 <span class="required">*</span></label>
        <input v-model="form.username" class="form-input" placeholder="至少3个字符" />
      </div>
      <div class="form-group">
        <label>邮箱</label>
        <input v-model="form.email" class="form-input" placeholder="选填" />
      </div>
      <div class="form-group">
        <label
          >{{ editingUser ? '新密码（留空不修改）' : '密码' }}
          <span v-if="!editingUser" class="required">*</span></label
        >
        <input
          v-model="form.password"
          type="password"
          class="form-input"
          placeholder="至少6个字符"
        />
      </div>
      <div class="form-group">
        <label>角色</label>
        <CustomSelect v-model="form.role" :options="roleOptions" placeholder="请选择角色" />
      </div>
      <div class="form-group" v-if="editingUser">
        <label>状态</label>
        <label class="checkbox-label">
          <input type="checkbox" v-model="form.isActive" />
          账号已激活
        </label>
      </div>

      <template #footer>
        <button class="btn-secondary" @click="showModal = false">取消</button>
        <button class="btn-primary" :disabled="saving" @click="saveUser">
          <span v-if="saving" class="vc-loading-spinner-sm"></span>
          {{ editingUser ? '保存' : '创建' }}
        </button>
      </template>
    </Modal>

    <Toast ref="toastRef" />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import CustomPagination from '@/components/common/CustomPagination.vue'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Modal from '@/components/common/Modal.vue'
import Toast from '@/components/common/Toast.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { api } from '@/lib/request'
import { useConfirm } from '@/composables/useConfirm'
import { roleText } from '@/utils/common'

const { confirm } = useConfirm()
const authStore = useAuthStore()
const toastRef = ref<InstanceType<typeof Toast> | null>(null)
const currentUserId = computed(() => authStore.user?.id)

const roleFilterOptions: SelectOption[] = [
  { value: '', label: '全部角色' },
  { value: 'user', label: '普通用户' },
  { value: 'admin', label: '管理员' },
  { value: 'super_admin', label: '超级管理员' },
]
const roleOptions: SelectOption[] = [
  { value: 'user', label: '普通用户' },
  { value: 'admin', label: '管理员' },
  { value: 'super_admin', label: '超级管理员' },
]

function showToast(type: 'success' | 'error' | 'warning' | 'info', message: string) {
  toastRef.value?.addToast(type, message)
}

interface UserItem {
  id: number
  username: string
  email?: string
  role: string
  isActive: boolean
  installedApps: number[] | string
  createdAt: string
  lastLoginAt?: string
}

const users = ref<UserItem[]>([])
const totalUsers = ref(0)
const totalPages = ref(0)
const currentPage = ref(1)
const pageSize = ref(20)
const isLoading = ref(false)
const keyword = ref('')
const roleFilter = ref('')
let searchTimer: ReturnType<typeof setTimeout> | undefined
let listRequestId = 0

const showModal = ref(false)
const editingUser = ref<UserItem | null>(null)
const form = ref({ username: '', email: '', password: '', role: 'user', isActive: true })
const saving = ref(false)

onMounted(() => fetchUsers())

onUnmounted(() => {
  clearTimeout(searchTimer)
  listRequestId++
})

function roleLabel(role: string) {
  return roleText(role)
}

function formatDate(d?: string) {
  if (!d) return ''
  return new Date(d).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

function onSearch() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    searchTimer = undefined
    void fetchUsers(1)
  }, 400)
}

async function fetchUsers(page = currentPage.value, limit = pageSize.value) {
  const requestId = ++listRequestId
  isLoading.value = true
  try {
    const params = new URLSearchParams()
    params.set('page', String(page))
    params.set('limit', String(limit))
    if (keyword.value) params.set('keyword', keyword.value)
    if (roleFilter.value) params.set('role', roleFilter.value)

    const { data } = await api.get<{
      data: { items: UserItem[]; total: number; page: number; totalPages: number }
    }>(`/api/users?${params}`)
    if (requestId !== listRequestId) return
    const lastPage = Math.max(1, data.totalPages)
    if (page > lastPage) return fetchUsers(lastPage, limit)
    users.value = data.items
    totalUsers.value = data.total
    totalPages.value = data.totalPages
    currentPage.value = data.page
    pageSize.value = limit
  } catch {
    if (requestId === listRequestId) showToast('error', '获取用户列表失败')
  } finally {
    if (requestId === listRequestId) isLoading.value = false
  }
}

function goPage(page: number, limit = pageSize.value) {
  if (searchTimer !== undefined) {
    clearTimeout(searchTimer)
    searchTimer = undefined
    page = 1
  }
  void fetchUsers(page, limit)
}

function showCreateModal() {
  editingUser.value = null
  form.value = { username: '', email: '', password: '', role: 'user', isActive: true }
  showModal.value = true
}

function showEditModal(u: UserItem) {
  editingUser.value = u
  form.value = {
    username: u.username,
    email: u.email || '',
    password: '',
    role: u.role,
    isActive: u.isActive,
  }
  showModal.value = true
}

async function saveUser() {
  if (!form.value.username.trim()) {
    showToast('warning', '用户名不能为空')
    return
  }
  if (!editingUser.value && form.value.password.length < 6) {
    showToast('warning', '密码至少需要6个字符')
    return
  }

  saving.value = true
  try {
    const body: Record<string, string | boolean | undefined> = {
      username: form.value.username,
      email: form.value.email || undefined,
      role: form.value.role,
    }
    if (form.value.password) body.password = form.value.password
    if (editingUser.value) {
      body.isActive = form.value.isActive
    }

    if (editingUser.value) {
      await api.put(`/api/users/${editingUser.value.id}`, body)
    } else {
      await api.post('/api/users', body)
    }

    showToast('success', editingUser.value ? '用户已更新' : '用户创建成功')
    showModal.value = false
    fetchUsers()
  } catch (e) {
    showToast('error', e instanceof Error ? e.message : '操作失败')
  } finally {
    saving.value = false
  }
}

async function toggleStatus(u: UserItem) {
  const action = u.isActive ? '停用' : '恢复'
  const ok = await confirm(`确定要${action}用户「${u.username}」吗？`)
  if (!ok) return

  try {
    await api.put(`/api/users/${u.id}`, { isActive: !u.isActive })
    showToast('success', `用户已${action}`)
    fetchUsers()
  } catch (e) {
    showToast('error', e instanceof Error ? e.message : '操作失败')
  }
}
</script>

<style scoped>
.user-management {
  max-width: 1200px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  margin-bottom: 24px;
}

.page-header h1 {
  margin: 0;
  font-size: var(--font-size-5xl);
  color: var(--text-primary);
}
.page-desc {
  margin: 4px 0 0;
  color: var(--text-secondary);
  font-size: var(--font-size-body);
}
.btn-icon {
  font-size: var(--font-size-title-lg);
  font-weight: 300;
}
.btn-sm {
  padding: 8px 14px;
  font-size: var(--font-size-control);
}

.btn-primary {
  background: linear-gradient(135deg, #667eea, #764ba2);
  color: white;
  border: none;
  padding: 12px 24px;
  border-radius: 10px;
  font-size: var(--font-size-body);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  text-decoration: none;
}
.btn-primary:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 4px 14px rgba(102, 126, 234, 0.4);
}
.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.btn-secondary {
  background: var(--bg-card);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
  padding: 10px 18px;
  border-radius: 8px;
  font-size: var(--font-size-body);
  cursor: pointer;
  transition: all 0.2s;
}
.btn-secondary:hover {
  background: var(--bg-hover);
  border-color: var(--text-muted);
}
.btn-danger {
  background: var(--danger-bg);
  color: var(--danger-text);
  border: 1px solid var(--danger-bg);
  padding: 10px 18px;
  border-radius: 8px;
  font-size: var(--font-size-body);
  cursor: pointer;
  transition: all 0.2s;
}
.btn-danger:hover:not(:disabled) {
  filter: brightness(1.1);
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}
.search-box {
  flex: 1;
  min-width: 200px;
  position: relative;
}
.search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  font-size: var(--font-size-title);
  pointer-events: none;
}
.search-input {
  width: 100%;
  padding: 10px 14px 10px 38px;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  font-size: var(--font-size-body);
  outline: none;
  background: var(--bg-input);
  color: var(--text-primary);
  transition: all 0.2s;
  box-sizing: border-box;
}
.search-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 64px 0;
  color: var(--text-secondary);
}
.table-wrapper {
  background: var(--bg-card);
  border-radius: 14px;
  box-shadow: var(--shadow-sm);
  overflow-x: auto;
}
.user-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--font-size-body);
  color: var(--text-primary);
}
.user-table thead {
  background: var(--bg-hover);
}
.user-table th {
  text-align: left;
  padding: 14px 16px;
  color: var(--text-secondary);
  font-weight: 600;
  font-size: var(--font-size-control);
  white-space: nowrap;
  border-bottom: 1px solid var(--border-light);
}
.user-table td {
  padding: 14px 16px;
  border-bottom: 1px solid var(--border-light);
  vertical-align: middle;
}
.user-table tbody tr:hover {
  background: var(--bg-hover);
}
.row-deleted {
  opacity: 0.5;
}
.col-id {
  font-family: monospace;
  color: var(--text-muted);
  width: 50px;
}
.col-email {
  color: var(--text-secondary);
}
.col-date {
  color: var(--text-secondary);
  font-size: var(--font-size-control);
  white-space: nowrap;
}
.col-actions {
  display: flex;
  gap: 6px;
  white-space: nowrap;
}
.user-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}
.user-avatar-sm {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, #667eea, #764ba2);
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-weight: 600;
  font-size: var(--font-size-body);
  flex-shrink: 0;
}
.role-badge {
  padding: 2px 10px;
  border-radius: 6px;
  font-size: var(--font-size-small);
  font-weight: 500;
}
.role-user {
  background: var(--tag-bg);
  color: var(--text-secondary);
}
.role-admin {
  background: var(--warning-bg);
  color: var(--warning-text);
}
.role-super_admin {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.status-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 6px;
}
.status-dot.active {
  background: var(--success);
}
.status-dot.inactive {
  background: var(--border-color);
}

.list-pagination {
  margin-top: 24px;
}

.form-group {
  margin-bottom: 20px;
}
.form-group label {
  display: block;
  margin-bottom: 6px;
  font-weight: 500;
  color: var(--text-primary);
  font-size: var(--font-size-body);
}
.required {
  color: var(--danger-text);
}
.form-input {
  width: 100%;
  padding: 10px 14px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  font-size: var(--font-size-body);
  outline: none;
  transition: all 0.2s;
  background: var(--bg-input);
  color: var(--text-primary);
  box-sizing: border-box;
}
.form-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}
.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 400;
  cursor: pointer;
  color: var(--text-primary);
}
.checkbox-label input {
  width: auto;
}
</style>
