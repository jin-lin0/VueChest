<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { Check, Plus, RefreshCw, Search, Users, X } from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'
import CustomPagination from '@/components/common/CustomPagination.vue'
import CustomSelect, { type SelectOption } from '@/components/common/CustomSelect.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Toast from '@/components/common/Toast.vue'
import { api } from '@/lib/request'
import { useConfirm } from '@/composables/useConfirm'
import { roleText } from '@/utils/common'
import AdminIconButton from './AdminIconButton.vue'

interface UserItem {
  id: number
  username: string
  email?: string | null
  role: string
  isActive: boolean
  installedApps: number[] | string
  createdAt: string
  lastLoginAt?: string | null
}

const roleOptions: SelectOption[] = [
  { value: 'user', label: '普通用户' },
  { value: 'admin', label: '管理员' },
  { value: 'super_admin', label: '超级管理员' },
]
const roleFilterOptions: SelectOption[] = [{ value: '', label: '全部角色' }, ...roleOptions]
const statusOptions: SelectOption[] = [
  { value: '', label: '全部状态' },
  { value: 'true', label: '正常' },
  { value: 'false', label: '已停用' },
]
const roleTones: Record<string, string> = { admin: 'warning', super_admin: 'accent' }
const formId = useId()
const date = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
const formatCount = new Intl.NumberFormat('zh-CN').format
const { confirm } = useConfirm()
const authStore = useAuthStore()
const toastRef = ref<InstanceType<typeof Toast> | null>(null)
const currentUserId = computed(() => authStore.user?.id)

const users = ref<UserItem[]>([])
const totalUsers = ref(0)
const totalPages = ref(0)
const currentPage = ref(1)
const pageSize = ref(20)
const loading = ref(true)
const loaded = ref(false)
const listError = ref('')
const keyword = ref('')
const roleFilter = ref('')
const statusFilter = ref('')
const hasFilters = computed(() =>
  Boolean(keyword.value.trim() || roleFilter.value || statusFilter.value),
)
let listRequest: AbortController | undefined
let searchTimer: ReturnType<typeof setTimeout> | undefined

const showModal = ref(false)
const editingUser = ref<UserItem | null>(null)
const form = ref({ username: '', email: '', password: '', role: 'user', isActive: true })
const saving = ref(false)
const formError = ref('')
const updatingUser = ref<number | null>(null)

function formatDate(value?: string | null) {
  if (!value) return '—'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? '—' : date.format(parsed)
}

async function fetchUsers(page = currentPage.value, limit = pageSize.value): Promise<void> {
  listRequest?.abort()
  const request = new AbortController()
  listRequest = request
  loading.value = true
  listError.value = ''
  try {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (keyword.value.trim()) params.set('keyword', keyword.value.trim())
    if (roleFilter.value) params.set('role', roleFilter.value)
    if (statusFilter.value) params.set('active', statusFilter.value)

    const { data } = await api.get<{
      data: { items: UserItem[]; total: number; page: number; totalPages: number }
    }>(`/api/users?${params}`, { signal: request.signal })
    if (request.signal.aborted) return
    const lastPage = Math.max(1, data.totalPages)
    if (page > lastPage) return fetchUsers(lastPage, limit)
    users.value = data.items
    totalUsers.value = data.total
    totalPages.value = data.totalPages
    currentPage.value = data.page
    pageSize.value = limit
    loaded.value = true
  } catch (error) {
    if (!request.signal.aborted)
      listError.value = error instanceof Error ? error.message : '获取用户列表失败'
  } finally {
    if (!request.signal.aborted) loading.value = false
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

function onSearch() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => goPage(1), 350)
}

function clearFilters() {
  keyword.value = ''
  roleFilter.value = ''
  statusFilter.value = ''
  goPage(1)
}

function openForm(user?: UserItem) {
  editingUser.value = user ?? null
  form.value = {
    username: user?.username ?? '',
    email: user?.email ?? '',
    password: '',
    role: user?.role ?? 'user',
    isActive: user?.isActive ?? true,
  }
  formError.value = ''
  showModal.value = true
}

function closeForm() {
  if (saving.value) return
  form.value.password = ''
  showModal.value = false
}

async function saveUser() {
  if (saving.value) return
  const user = editingUser.value
  const { password, role, isActive } = form.value
  const username = form.value.username.trim()
  formError.value = ''
  if (username.length < 3 || username.length > 20) {
    formError.value = '用户名需为 3–20 个字符'
    return
  }
  if ((!user || password) && password.length < 6) {
    formError.value = '密码至少需要 6 个字符'
    return
  }

  saving.value = true
  try {
    const body = {
      username,
      email: form.value.email.trim() || null,
      role,
      ...(password ? { password } : {}),
      ...(user && user.id !== currentUserId.value ? { isActive } : {}),
    }
    if (user) await api.put(`/api/users/${user.id}`, body)
    else await api.post('/api/users', body)
    form.value.password = ''
    showModal.value = false
    toastRef.value?.addToast('success', user ? '用户已更新' : '用户创建成功')
    await fetchUsers(user ? currentPage.value : 1)
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '保存失败'
  } finally {
    saving.value = false
  }
}

async function toggleStatus(user: UserItem) {
  if (updatingUser.value !== null || user.id === currentUserId.value) return
  const action = user.isActive ? '停用' : '恢复'
  if (!(await confirm(`确定要${action}用户「${user.username}」吗？`))) return
  updatingUser.value = user.id
  try {
    await api.put(`/api/users/${user.id}`, { isActive: !user.isActive })
    toastRef.value?.addToast('success', `用户已${action}`)
    await fetchUsers()
  } catch (error) {
    toastRef.value?.addToast('error', error instanceof Error ? error.message : '操作失败')
  } finally {
    updatingUser.value = null
  }
}

onMounted(() => fetchUsers())
onBeforeUnmount(() => {
  listRequest?.abort()
  clearTimeout(searchTimer)
})
</script>

<template>
  <div class="admin-page">
    <header class="admin-page-header">
      <div>
        <h1>用户管理</h1>
        <p v-if="loaded">{{ hasFilters ? '匹配' : '共' }} {{ formatCount(totalUsers) }} 个账号</p>
      </div>
      <div class="admin-actions">
        <button type="button" class="admin-button" :disabled="loading" @click="goPage(currentPage)">
          <RefreshCw :size="15" aria-hidden="true" /> {{ loading ? '刷新中' : '刷新' }}
        </button>
        <button type="button" class="admin-button primary" @click="openForm()">
          <Plus :size="17" aria-hidden="true" /> 新建用户
        </button>
      </div>
    </header>

    <section class="admin-panel" aria-label="账号列表">
      <form class="admin-toolbar user-toolbar" @submit.prevent="goPage(1)">
        <label class="admin-search">
          <Search :size="16" aria-hidden="true" />
          <input
            v-model="keyword"
            type="search"
            class="admin-input"
            aria-label="搜索用户"
            placeholder="搜索用户名或邮箱"
            @input="onSearch"
          />
        </label>
        <CustomSelect
          v-model="roleFilter"
          :options="roleFilterOptions"
          aria-label="按角色筛选"
          @change="goPage(1)"
        />
        <CustomSelect
          v-model="statusFilter"
          :options="statusOptions"
          aria-label="按账号状态筛选"
          @change="goPage(1)"
        />
        <button v-if="hasFilters" type="button" class="admin-button quiet" @click="clearFilters">
          清除筛选
        </button>
      </form>

      <div v-if="listError" class="admin-inline-state error" role="alert">
        {{ listError }}
        <button type="button" class="admin-button" @click="goPage(currentPage)">重试</button>
      </div>
      <div v-else-if="loading && !loaded" class="admin-inline-state" role="status">
        正在加载用户…
      </div>
      <EmptyState
        v-else-if="!users.length"
        :icon="Users"
        :title="hasFilters ? '没有符合条件的用户' : '暂无用户'"
      />
      <ul v-else class="admin-rows" :aria-busy="loading" :inert="loading">
        <li v-for="user in users" :key="user.id" class="admin-row user-row">
          <div class="admin-identity">
            <span class="admin-entity-icon account-icon" aria-hidden="true">{{
              user.username.charAt(0).toUpperCase()
            }}</span>
            <div class="admin-identity-copy">
              <strong>{{ user.username }}</strong>
              <small>{{ user.email || '未填写邮箱' }} · #{{ user.id }}</small>
            </div>
          </div>

          <div class="account-badges">
            <span class="admin-pill" :class="roleTones[user.role]">{{ roleText(user.role) }}</span>
            <span class="admin-pill" :class="{ success: user.isActive }">{{
              user.isActive ? '正常' : '已停用'
            }}</span>
            <span v-if="user.id === currentUserId" class="admin-pill">当前账号</span>
          </div>

          <dl class="account-facts">
            <div>
              <dt>注册</dt>
              <dd>{{ formatDate(user.createdAt) }}</dd>
            </div>
            <div>
              <dt>最后登录</dt>
              <dd>{{ formatDate(user.lastLoginAt) }}</dd>
            </div>
            <div>
              <dt>已装应用</dt>
              <dd>{{ Array.isArray(user.installedApps) ? user.installedApps.length : '—' }}</dd>
            </div>
          </dl>

          <div class="admin-actions account-actions">
            <button
              type="button"
              class="admin-button small"
              :aria-label="`编辑用户 ${user.username}`"
              @click="openForm(user)"
            >
              编辑
            </button>
            <button
              v-if="user.id !== currentUserId"
              type="button"
              class="admin-button small"
              :class="user.isActive ? 'danger' : 'primary'"
              :disabled="updatingUser !== null"
              @click="toggleStatus(user)"
            >
              {{ updatingUser === user.id ? '处理中' : user.isActive ? '停用' : '恢复' }}
            </button>
          </div>
        </li>
      </ul>
    </section>

    <CustomPagination
      v-if="loaded && totalUsers > 0 && !listError"
      class="admin-pagination"
      aria-label="用户管理分页"
      item-label="人"
      :current-page="currentPage"
      :page-count="totalPages"
      :page-size="pageSize"
      :page-sizes="[10, 20, 50]"
      :total="totalUsers"
      :disabled="loading"
      @update:current-page="goPage"
      @update:page-size="goPage(1, $event)"
    />

    <Modal
      class="admin-modal"
      :open="showModal"
      :width="480"
      :title="editingUser ? '编辑用户' : '新建用户'"
      :close-on-overlay="!saving"
      :show-close="!saving"
      @close="closeForm"
    >
      <form :id="formId" class="admin-form" @submit.prevent="saveUser">
        <label class="admin-field">
          <span>用户名</span>
          <input
            v-model="form.username"
            class="admin-input"
            placeholder="3–20 个字符"
            maxlength="20"
            required
          />
        </label>
        <label class="admin-field">
          <span>邮箱 <small>选填</small></span>
          <input v-model="form.email" type="email" class="admin-input" maxlength="100" />
        </label>
        <label class="admin-field">
          <span>{{ editingUser ? '新密码' : '密码' }}</span>
          <input
            v-model="form.password"
            class="admin-input"
            type="password"
            autocomplete="new-password"
            :required="!editingUser"
            :placeholder="editingUser ? '留空保留原密码' : '至少 6 个字符'"
          />
        </label>
        <div class="admin-field">
          <span>角色</span>
          <CustomSelect v-model="form.role" :options="roleOptions" aria-label="用户角色" block />
        </div>
        <label v-if="editingUser && editingUser.id !== currentUserId" class="account-checkbox">
          <input v-model="form.isActive" type="checkbox" />
          启用账号
        </label>
        <p v-if="formError" class="admin-field-error" role="alert">{{ formError }}</p>
      </form>
      <template #footer>
        <AdminIconButton label="取消" :disabled="saving" @click="closeForm"
          ><X :size="18" aria-hidden="true"
        /></AdminIconButton>
        <AdminIconButton
          :label="editingUser ? '保存用户' : '创建用户'"
          type="submit"
          variant="primary"
          :form="formId"
          :busy="saving"
          :disabled="saving"
        >
          <Check :size="19" aria-hidden="true" />
        </AdminIconButton>
      </template>
    </Modal>
    <Toast ref="toastRef" />
  </div>
</template>

<style scoped>
.user-toolbar :deep(.custom-select) {
  min-width: 125px;
}

.user-row {
  display: grid;
  grid-template-columns: minmax(150px, 1fr) 192px 138px 108px;
  align-items: center;
  gap: 12px;
  padding: 13px 16px;
}

.account-icon {
  border-radius: var(--radius-full);
}

.account-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.account-facts {
  display: grid;
  gap: 3px;
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-variant-numeric: tabular-nums;
}

.account-facts div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.account-facts dd {
  margin: 0;
  color: var(--text-primary);
}

.account-actions {
  justify-content: flex-end;
  gap: 5px;
}

.account-checkbox {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-control);
}

@container admin-page (max-width: 700px) {
  .user-row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .account-badges {
    justify-content: flex-end;
  }
}

@container admin-page (max-width: 455px) {
  .user-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding-inline: 12px;
  }

  .account-badges,
  .account-actions {
    justify-content: flex-start;
  }

  .account-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px 9px;
  }

  .account-facts div {
    justify-content: flex-start;
  }

  .user-toolbar :deep(.custom-select) {
    flex: 1 1 105px;
    min-width: 0;
  }
}
</style>
