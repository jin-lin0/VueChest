<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import Skeleton from '@/components/common/Skeleton.vue'
import { formatDate, roleText } from '@/utils/common'

export interface UserItem {
  id: number
  username: string
  email?: string | null
  avatar?: string | null
  role: string
  isActive: boolean
  installedApps: number[]
  createdAt: string
  lastLoginAt?: string | null
}

defineProps<{
  users: UserItem[]
  currentUserId?: number
  updatingUser: number | null
  loading: boolean
}>()
defineEmits<{ edit: [user: UserItem]; toggle: [user: UserItem] }>()

const roleTones: Record<string, string> = { admin: 'warning', super_admin: 'accent' }
</script>

<template>
  <table class="user-table" aria-label="用户列表" :aria-busy="loading">
    <thead>
      <tr>
        <th scope="col">用户</th>
        <th scope="col" class="role">角色</th>
        <th scope="col" class="status">状态</th>
        <th scope="col" class="apps">已装应用</th>
        <th scope="col" class="created">注册日期</th>
        <th scope="col" class="login">最近登录</th>
        <th scope="col" class="actions">操作</th>
      </tr>
    </thead>
    <tbody v-if="loading && !users.length" aria-hidden="true">
      <tr v-for="row in 4" :key="row" class="placeholder">
        <td colspan="7">
          <div class="admin-identity">
            <Skeleton circle :height="36" :width="36" />
            <Skeleton width="24%" :height="14" />
            <Skeleton width="55%" :height="12" />
          </div>
        </td>
      </tr>
    </tbody>
    <tbody v-else :inert="loading">
      <tr v-for="user in users" :key="user.id" class="user-row">
        <th scope="row" class="identity">
          <div class="admin-identity">
            <span class="admin-entity-icon avatar" aria-hidden="true">
              {{ Array.from(user.username)[0]?.toUpperCase() }}
              <img
                v-if="user.avatar"
                :key="user.avatar"
                :src="user.avatar"
                alt=""
                loading="lazy"
                referrerpolicy="no-referrer"
                @error="($event.target as HTMLImageElement).hidden = true"
              />
            </span>
            <div class="admin-identity-copy">
              <div class="name">
                <strong>{{ user.username }}</strong>
                <span>#{{ user.id }}</span>
                <span v-if="user.id === currentUserId" class="self">当前账号</span>
              </div>
              <small>{{ user.email || '未填写邮箱' }}</small>
            </div>
          </div>
        </th>
        <td class="role">
          <span class="admin-pill" :class="roleTones[user.role]">{{ roleText(user.role) }}</span>
        </td>
        <td class="status">
          <span class="state" :class="{ active: user.isActive }">
            {{ user.isActive ? '正常' : '已停用' }}
          </span>
        </td>
        <td class="apps">
          <span class="mobile-label">已装应用</span>
          {{ Array.isArray(user.installedApps) ? user.installedApps.length : '—' }}
        </td>
        <td class="created">
          <span class="mobile-label">注册</span>
          {{ formatDate(user.createdAt, 'YYYY-MM-DD') || '—' }}
        </td>
        <td class="login">
          <span class="mobile-label">最近登录</span>
          {{
            user.lastLoginAt ? formatDate(user.lastLoginAt, 'YYYY-MM-DD HH:mm') || '—' : '未登录过'
          }}
        </td>
        <td class="actions">
          <div class="admin-actions">
            <button
              type="button"
              class="admin-button small quiet edit"
              :aria-label="`编辑用户 ${user.username}`"
              aria-haspopup="dialog"
              :disabled="updatingUser === user.id"
              @click="$emit('edit', user)"
            >
              编辑
            </button>
            <button
              v-if="user.id !== currentUserId"
              type="button"
              class="admin-button small quiet"
              :class="user.isActive ? 'disable' : 'restore'"
              :aria-label="`${user.isActive ? '停用' : '恢复'}用户 ${user.username}`"
              aria-haspopup="dialog"
              :aria-busy="updatingUser === user.id"
              :disabled="updatingUser !== null"
              @click="$emit('toggle', user)"
            >
              <LoaderCircle v-if="updatingUser === user.id" :size="15" aria-hidden="true" />
              <template v-else>{{ user.isActive ? '停用' : '恢复' }}</template>
            </button>
          </div>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
.user-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  text-align: left;
  font-size: var(--font-size-control);
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}
th,
td {
  border-top: 1px solid var(--border-light);
  padding: 13px 8px;
  text-align: inherit;
}
th:first-child {
  padding-left: 18px;
}
thead th {
  padding-block: 10px;
  background: var(--bg-subtle);
  font-size: var(--font-size-small);
  font-weight: 600;
}
.role {
  width: 12%;
}
.status {
  width: 9%;
}
.apps {
  width: 10%;
  text-align: center;
}
.created {
  width: 12%;
}
.login {
  width: 16%;
}
.actions {
  width: 118px;
  text-align: center;
}
.placeholder td {
  padding: 16px 18px;
}
.user-row:hover,
.user-row:focus-within {
  background: var(--bg-hover);
}
.identity {
  font-weight: 400;
  font-size: var(--font-size-small);
}
.avatar {
  position: relative;
  border-radius: var(--radius-full);
  font-size: var(--font-size-title);
}
.avatar img {
  position: absolute;
  inset: 0;
}
.avatar img[hidden] {
  display: none;
}
.name,
.state {
  display: flex;
  align-items: center;
  gap: 6px;
}
.name {
  flex-wrap: wrap;
  row-gap: 2px;
  color: var(--text-muted);
}
.self,
.edit {
  color: var(--accent-text);
}
.state {
  font-size: var(--font-size-small);
  font-weight: 500;
}
.state::before {
  content: '';
  width: 7px;
  height: 7px;
  background: currentColor;
  border-radius: 50%;
}
.state.active,
.restore {
  color: var(--success-text);
}
.admin-actions {
  gap: 0;
  flex-wrap: nowrap;
  justify-content: center;
}
.admin-button {
  width: 48px;
  font-size: var(--font-size-control);
}
.edit:hover:not(:disabled) {
  background: var(--accent-bg);
}
.disable {
  color: var(--text-secondary);
}
.disable:hover:not(:disabled) {
  color: var(--danger-text);
  background: var(--danger-bg);
}
.restore:hover:not(:disabled) {
  background: var(--success-bg);
}
.mobile-label {
  display: none;
}
@media (prefers-reduced-motion: no-preference) {
  .admin-button svg {
    animation: vc-spin 0.75s linear infinite;
  }
}
@container admin-page (max-width: 840px) {
  .user-table,
  tbody {
    display: block;
  }
  thead {
    position: absolute;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
    overflow: hidden;
  }
  .user-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 98px 156px 96px;
    grid-template-areas: 'identity role status actions' 'identity created login apps';
    gap: 8px 14px;
    align-items: center;
    padding: 12px 16px;
    border-top: 1px solid var(--border-light);
    font-size: var(--font-size-small);
  }
  .user-row > :is(th, td) {
    width: auto;
    min-width: 0;
    border: none;
    padding: 0;
    text-align: left;
  }
  .identity {
    grid-area: identity;
  }
  .role {
    grid-area: role;
  }
  .status {
    grid-area: status;
  }
  .apps {
    grid-area: apps;
  }
  .created {
    grid-area: created;
  }
  .login {
    grid-area: login;
  }
  .actions {
    grid-area: actions;
  }
  .mobile-label {
    display: inline;
    margin-right: 4px;
    color: var(--text-muted);
  }
  .placeholder,
  .placeholder td {
    display: block;
  }
}
@container admin-page (max-width: 640px) {
  .user-row {
    grid-template-columns: 98px minmax(0, 1fr) 96px;
    grid-template-areas: 'identity identity actions' 'role status apps' 'created login login';
    gap: 9px 8px;
    padding: 14px 12px;
  }
  .admin-actions {
    justify-content: flex-end;
  }
  .apps,
  .login {
    justify-self: end;
  }
}
@container admin-page (max-width: 306px) {
  .user-row {
    grid-template-columns: 84px minmax(0, 1fr) 88px;
    grid-template-areas: 'identity identity identity' 'role status apps' 'created created actions' 'login login actions';
    gap: 6px;
  }
  .admin-button {
    width: 44px;
  }
  .login {
    justify-self: start;
  }
  .mobile-label {
    margin-right: 0;
  }
}
</style>
