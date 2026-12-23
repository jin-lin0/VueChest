<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { Camera, PencilLine } from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { roleText } from '@/utils/common'
import { api } from '@/lib/request'

defineProps<{ large?: boolean }>()
const { addToast: showToast } = useToast()
const authStore = useAuthStore()
const picker = ref<HTMLInputElement>()
const uploading = ref(false)
async function uploadAvatar(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || uploading.value || savingName.value) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size)
    return showToast('error', '请选择 JPG、PNG 或 WebP 图片')
  if (file.size > 2 * 1024 * 1024) return showToast('error', '头像不能超过 2MB')

  uploading.value = true
  const token = authStore.token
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
    if (!uploaded.ok) throw new Error('头像上传失败')
    if (token !== authStore.token) return
    await api.post('/api/uploads/complete', { kind: 'avatar', key: data.key })
    if (token !== authStore.token || !(await authStore.fetchUserInfo()))
      return showToast('warning', '请刷新后查看头像')
    showToast('success', '头像已更新')
  } catch (error) {
    showToast('error', error instanceof Error ? error.message : '头像上传失败，请稍后重试')
  } finally {
    uploading.value = false
  }
}

// ─── 修改用户名（内联编辑）───────────────────────
const editingName = ref(false)
const nameDraft = ref('')
const savingName = ref(false)
const nameInput = ref<HTMLInputElement | null>(null)

function startEditName() {
  nameDraft.value = authStore.user?.username || ''
  editingName.value = true
  nextTick(() => nameInput.value?.focus())
}

function cancelEditName() {
  editingName.value = false
  nameDraft.value = ''
}

async function saveName() {
  if (savingName.value || uploading.value) return
  const next = nameDraft.value.trim()
  if (next.length < 3) return showToast('warning', '用户名至少需要 3 个字符')
  if (next === authStore.user?.username) return cancelEditName()

  savingName.value = true
  try {
    const result = await authStore.updateProfile({ username: next })
    if (result.success) {
      showToast('success', result.message)
      editingName.value = false
    } else {
      showToast('error', result.message)
    }
  } finally {
    savingName.value = false
  }
}
</script>
<template>
  <div class="profile-row" :class="{ large }">
    <button
      type="button"
      class="profile-avatar"
      :disabled="uploading || savingName"
      aria-label="更换头像"
      title="更换头像"
      @click="picker?.click()"
    >
      <img v-if="authStore.user?.avatar" :src="authStore.user.avatar" alt="用户头像" />
      <span v-else>{{ authStore.user?.username?.charAt(0).toUpperCase() }}</span>
      <Camera v-if="large" :size="22" /></button
    ><input
      ref="picker"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      hidden
      @change="uploadAvatar"
    />

    <template v-if="!editingName">
      <div class="profile-meta">
        <span class="profile-name-line">
          <strong>{{ authStore.user?.username }}</strong>
          <button
            class="name-edit-icon"
            title="修改用户名"
            aria-label="修改用户名"
            @click="startEditName"
          >
            <PencilLine :size="14" aria-hidden="true" />
          </button>
        </span>
        <span class="dropdown-role">{{ roleText(authStore.user?.role || '') }}</span>
      </div>
    </template>

    <div v-else class="name-edit">
      <input
        ref="nameInput"
        v-model="nameDraft"
        class="name-input"
        type="text"
        maxlength="50"
        aria-label="用户名"
        :disabled="savingName"
        @keydown.enter.prevent="!$event.isComposing && saveName()"
        @keydown.esc.stop
        @keyup.esc="cancelEditName"
      />
      <div class="name-edit-actions">
        <button class="name-save" :disabled="savingName" @click="saveName">
          {{ savingName ? '保存中…' : '保存' }}
        </button>
        <button class="name-cancel" :disabled="savingName" @click="cancelEditName">取消</button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.profile-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.profile-avatar {
  position: relative;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  flex: 0 0 34px;
  overflow: hidden;
  border-radius: 50%;
  background: var(--accent-bg);
  color: var(--accent-text);
  font-weight: 700;
  cursor: pointer;
  border: 2px solid transparent;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.profile-avatar:hover {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-bg);
}

.profile-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.profile-meta {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.profile-meta strong {
  overflow: hidden;
  color: var(--text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-name-line {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  min-width: 0;
}

.name-edit-icon {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  background: none;
  color: var(--text-muted);
  cursor: pointer;
  border-radius: 4px;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

.name-edit-icon:hover {
  color: var(--accent-text);
  background: var(--accent-bg);
}

.dropdown-role {
  font-weight: 500;
  white-space: nowrap;
}

/* 内联修改用户名 */
.name-edit {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.name-input {
  width: 100%;
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--accent-light);
  border-radius: 6px;
  background: var(--bg-elevated);
  color: var(--text-primary);
  font-size: var(--font-size-body);
  outline: none;
}

.name-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-bg);
}

.name-edit-actions {
  display: flex;
  gap: 0.4rem;
}

.name-save,
.name-cancel {
  flex: 1;
  padding: 0.35rem 0;
  border-radius: 6px;
  font-size: var(--font-size-control);
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s ease;
}

.name-save {
  background: #5365d5;
  color: #fff;
}

.name-save:hover:not(:disabled) {
  filter: brightness(1.05);
}

.name-save:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.name-cancel {
  background: transparent;
  border-color: var(--border-light);
  color: var(--text-secondary);
}

.name-cancel:hover {
  background: rgba(0, 0, 0, 0.04);
}

.profile-row.large {
  gap: 18px;
}
.large .profile-avatar {
  width: 64px;
  height: 64px;
  flex-basis: 64px;
  font-size: var(--font-size-4xl);
}
.large .profile-avatar svg {
  position: absolute;
  right: 4px;
  bottom: 3px;
  background: #5365d5;
  color: var(--accent-contrast);
  border-radius: 50%;
  padding: 4px;
}
.large strong {
  font-size: var(--font-size-title-lg);
}
.large .name-edit {
  max-width: 320px;
}
.large .name-edit-icon {
  width: 32px;
  height: 32px;
}
.dropdown-role {
  font-size: var(--font-size-meta);
  color: var(--text-muted);
}
</style>
