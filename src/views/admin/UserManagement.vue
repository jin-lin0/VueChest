<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import {
  Eye,
  EyeOff,
  LockKeyhole,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  UserPen,
  UserPlus,
  Users,
  X,
} from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'
import CustomPagination from '@/components/common/CustomPagination.vue'
import CustomSelect, { type SelectOption } from '@/components/common/CustomSelect.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toast from '@/components/common/Toast.vue'
import { api } from '@/lib/request'
import { useConfirm } from '@/composables/useConfirm'
import AdminIconButton from './AdminIconButton.vue'
import UserTable, { type UserItem } from './UserTable.vue'

const roleOptions = [
  { value: 'user', label: '普通用户' },
  { value: 'admin', label: '管理员' },
  { value: 'super_admin', label: '超级管理员' },
]
const roleFilterOptions: SelectOption[] = [{ value: '', label: '全部角色' }, ...roleOptions]
const statusOptions = [
  { value: '', label: '全部' },
  { value: 'true', label: '正常' },
  { value: 'false', label: '已停用' },
]
const formId = useId()
const searchInput = ref<HTMLInputElement>()
const usernameInput = ref<HTMLInputElement>()
const passwordInput = ref<HTMLInputElement>()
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
const hasFilters = ref(false)
let listRequest: AbortController | undefined
let searchTimer: ReturnType<typeof setTimeout> | undefined

const showModal = ref(false)
const editingUser = ref<UserItem | null>(null)
const form = ref({ username: '', email: '', password: '', role: 'user', isActive: true })
const saving = ref(false)
const formError = ref('')
const updatingUser = ref<number | null>(null)
const changePassword = ref(false)
const showPassword = ref(false)
const invalidField = ref<'username' | 'password' | null>(null)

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
    hasFilters.value = params.has('keyword') || params.has('role') || params.has('active')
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

function onSearch(event: Event) {
  clearTimeout(searchTimer)
  if ((event as InputEvent).isComposing) return
  searchTimer = setTimeout(() => goPage(1), 350)
}

function clearSearch() {
  keyword.value = ''
  goPage(1)
  searchInput.value?.focus()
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
  changePassword.value = !user
  showPassword.value = false
  clearFormError()
  showModal.value = true
}

function closeForm() {
  if (saving.value) return
  form.value.password = ''
  showModal.value = false
}

function clearFormError() {
  formError.value = ''
  invalidField.value = null
}

async function togglePasswordField() {
  changePassword.value = !changePassword.value
  form.value.password = ''
  showPassword.value = false
  if (invalidField.value === 'password') clearFormError()
  await nextTick()
  passwordInput.value?.focus()
}

async function saveUser() {
  if (saving.value) return
  const user = editingUser.value
  const { password, role, isActive } = form.value
  const username = form.value.username.trim()
  clearFormError()
  if (username.length < 3 || username.length > 20) {
    invalidField.value = 'username'
    usernameInput.value?.focus()
    formError.value = '用户名需为 3–20 个字符'
    return
  }
  if ((!user || password) && password.length < 6) {
    invalidField.value = 'password'
    passwordInput.value?.focus()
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
    goPage(user ? currentPage.value : 1)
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
    goPage(currentPage.value)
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
  <div class="admin-page user-management">
    <header class="admin-page-header">
      <div class="heading">
        <h1>用户管理</h1>
        <span v-if="loaded && !listError" class="admin-pill accent" role="status">
          <span v-if="hasFilters" class="matched">匹配</span>{{ formatCount(totalUsers) }} 人
        </span>
      </div>
      <div class="admin-actions">
        <AdminIconButton
          label="刷新用户列表"
          :busy="loading"
          :disabled="loading"
          @click="goPage(currentPage)"
        >
          <RefreshCw :size="16" aria-hidden="true" />
        </AdminIconButton>
        <button
          type="button"
          class="admin-button primary-action"
          aria-haspopup="dialog"
          @click="openForm()"
        >
          <Plus :size="17" aria-hidden="true" />新建用户
        </button>
      </div>
    </header>

    <section class="admin-panel" aria-label="账号列表">
      <form class="admin-toolbar user-toolbar" @submit.prevent="goPage(1)">
        <div class="admin-search">
          <Search :size="16" aria-hidden="true" />
          <input
            ref="searchInput"
            v-model="keyword"
            type="search"
            class="admin-input"
            aria-label="搜索用户"
            placeholder="搜索用户名或邮箱"
            @input="onSearch"
          />
          <AdminIconButton
            v-if="keyword"
            class="clear-search"
            label="清除搜索"
            variant="quiet"
            @click="clearSearch"
          >
            <X :size="16" aria-hidden="true" />
          </AdminIconButton>
        </div>
        <AdminIconButton
          v-if="roleFilter || statusFilter"
          class="clear-filters"
          label="清除筛选"
          variant="quiet"
          @click="clearFilters"
        >
          <RotateCcw :size="16" aria-hidden="true" />
        </AdminIconButton>
        <CustomSelect
          v-model="roleFilter"
          class="role-filter"
          :options="roleFilterOptions"
          aria-label="按角色筛选"
          @change="goPage(1)"
        />
        <SettingChoices
          v-model="statusFilter"
          class="status-filter"
          :options="statusOptions"
          label="按账号状态筛选"
          @update:model-value="goPage(1)"
        />
      </form>

      <div v-if="listError" class="admin-inline-state error" role="alert">
        {{ listError }}
        <button type="button" class="admin-button small" @click="goPage(currentPage)">重试</button>
      </div>
      <EmptyState
        v-else-if="!loading && !users.length"
        :icon="hasFilters ? SearchX : Users"
        :title="hasFilters ? '没有符合条件的用户' : '暂无用户'"
      >
        <button v-if="hasFilters" type="button" class="admin-button" @click="clearFilters">
          清除筛选
        </button>
        <button v-else type="button" class="admin-button primary" @click="openForm()">
          新建用户
        </button>
      </EmptyState>
      <UserTable
        v-else
        :users="users"
        :current-user-id="currentUserId"
        :updating-user="updatingUser"
        :loading="loading"
        @edit="openForm"
        @toggle="toggleStatus"
      />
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
      :width="460"
      :icon="editingUser ? UserPen : UserPlus"
      :title="editingUser ? '编辑用户' : '新建用户'"
      :close-on-overlay="!saving"
      :show-close="!saving"
      @close="closeForm"
    >
      <form
        :id="formId"
        class="admin-form"
        :inert="saving"
        @submit.prevent="saveUser"
        @input="clearFormError"
      >
        <div class="admin-field">
          <label :for="formId + '-username'">用户名</label>
          <input
            :id="formId + '-username'"
            ref="usernameInput"
            v-model="form.username"
            class="admin-input"
            placeholder="3–20 个字符"
            maxlength="20"
            required
            autofocus
            autocomplete="off"
            :aria-invalid="invalidField === 'username'"
            :aria-describedby="invalidField === 'username' ? formId + '-error' : undefined"
          />
          <span
            v-if="invalidField === 'username'"
            :id="formId + '-error'"
            class="admin-field-error"
            role="alert"
            >{{ formError }}</span
          >
        </div>
        <label class="admin-field">
          <span>邮箱 <small>选填</small></span>
          <input
            v-model="form.email"
            type="email"
            class="admin-input"
            maxlength="100"
            autocomplete="off"
          />
        </label>
        <div class="admin-field">
          <span>角色</span>
          <SettingChoices
            v-model="form.role"
            class="role-options"
            label="用户角色"
            :options="roleOptions"
          />
        </div>
        <SettingRow
          v-if="editingUser && editingUser.id !== currentUserId"
          v-model="form.isActive"
          label="启用账号"
        />
        <div v-if="changePassword" class="admin-field">
          <div class="password-label">
            <label :for="formId + '-password'">{{ editingUser ? '新密码' : '密码' }}</label>
            <button
              v-if="editingUser"
              type="button"
              class="password-action"
              @click="togglePasswordField"
            >
              取消修改
            </button>
          </div>
          <div class="password-input">
            <input
              :id="formId + '-password'"
              ref="passwordInput"
              v-model="form.password"
              class="admin-input"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              :required="!editingUser"
              placeholder="至少 6 个字符"
              :aria-invalid="invalidField === 'password'"
              :aria-describedby="invalidField === 'password' ? formId + '-error' : undefined"
            />
            <AdminIconButton
              :label="showPassword ? '隐藏密码' : '显示密码'"
              variant="quiet"
              @click="showPassword = !showPassword"
            >
              <component :is="showPassword ? EyeOff : Eye" :size="16" aria-hidden="true" />
            </AdminIconButton>
          </div>
          <span
            v-if="invalidField === 'password'"
            :id="formId + '-error'"
            class="admin-field-error"
            role="alert"
            >{{ formError }}</span
          >
        </div>
        <button v-else type="button" class="password-action" @click="togglePasswordField">
          <LockKeyhole :size="15" aria-hidden="true" />修改密码
        </button>
        <p v-if="formError && !invalidField" class="admin-field-error" role="alert">
          {{ formError }}
        </p>
      </form>
      <template #footer>
        <button type="button" class="admin-button" :disabled="saving" @click="closeForm">
          取消
        </button>
        <button
          type="submit"
          class="admin-button primary-action"
          :form="formId"
          :aria-busy="saving"
          :disabled="saving"
        >
          {{ saving ? '保存中…' : editingUser ? '保存修改' : '创建用户' }}
        </button>
      </template>
    </Modal>
    <Toast ref="toastRef" />
  </div>
</template>

<style scoped>
.user-management {
  gap: 16px;
}
.heading,
.password-label,
.password-input,
.password-action {
  display: flex;
  align-items: center;
  gap: 12px;
}
.matched {
  margin-right: 4px;
}
.admin-actions {
  --admin-icon-size: 36px;
}
.primary-action,
.primary-action:hover:not(:disabled) {
  border-color: transparent;
  background: var(--gradient-primary);
  color: var(--accent-contrast);
  padding-inline: 15px;
}
.primary-action:hover:not(:disabled) {
  filter: brightness(1.06);
}
.user-toolbar {
  gap: 8px;
  padding: 16px;
}
.role-filter {
  min-width: 0;
  width: 144px;
}
.status-filter,
.role-options {
  min-height: 38px;
}
.status-filter :deep(button),
.role-options :deep(button) {
  font-size: var(--font-size-control);
  padding-inline: 14px;
}
.admin-search input,
.password-input input {
  padding-right: 38px;
  height: 38px;
}
.admin-search input::-webkit-search-cancel-button {
  display: none;
}
.clear-search,
.password-input .icon-button {
  --admin-icon-size: 30px;
  position: absolute;
  right: 4px;
}
.clear-search :deep(svg) {
  position: static;
}
.password-input {
  position: relative;
}
.password-label {
  justify-content: space-between;
  font-weight: 600;
}
.password-action {
  width: fit-content;
  gap: 6px;
  padding: 2px 0;
  background: transparent;
  border: 0;
  font: inherit;
  font-size: var(--font-size-control);
  font-weight: 500;
  color: var(--accent-text);
  cursor: pointer;
}
.password-action:hover {
  text-decoration: underline;
}
@container admin-page (max-width: 680px) {
  .heading {
    gap: 8px;
  }
  .heading h1 {
    font-size: var(--font-size-heading);
  }
  .user-toolbar {
    display: grid;
    grid-template-columns: clamp(114px, 40%, 188px) minmax(0, 1fr) auto;
    gap: 10px 0;
    padding: 12px;
  }
  .admin-search {
    grid-column: 1 / 3;
  }
  .clear-filters {
    grid-area: 1 / 3;
    margin-left: 6px;
  }
  .role-filter {
    grid-area: 2 / 1;
    width: auto;
    margin-right: 8px;
  }
  .status-filter {
    grid-area: 2 / 2 / 3 / 4;
  }
  .status-filter :deep(button) {
    white-space: nowrap;
    padding-inline: 1px;
    min-width: 0;
    font-size: var(--font-size-small);
  }
}
@container admin-page (max-width: 380px) {
  .admin-actions {
    gap: 6px;
  }
  .primary-action {
    padding-inline: 9px;
  }
  .role-filter :deep(.select-trigger) {
    padding-inline: 8px;
    font-size: var(--font-size-small);
  }
  .user-toolbar {
    padding: 10px;
  }
}
@container admin-page (max-width: 310px) {
  .matched {
    display: none;
  }
  .primary-action {
    padding-inline: 7px;
    font-size: var(--font-size-small);
  }
  .admin-actions {
    --admin-icon-size: 32px;
  }
  .status-filter {
    grid-auto-columns: auto;
  }
}
@media (max-width: 420px) {
  .role-options :deep(button) {
    padding-inline: 4px;
    font-size: var(--font-size-small);
  }
}
</style>
