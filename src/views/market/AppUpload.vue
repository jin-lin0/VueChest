<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { ArrowLeft, Check, FileCheck, FileUp, Info, Package, Settings } from '@lucide/vue'
import { formatFileSize } from '@/utils/common'
import { useAuthStore } from '@/stores/auth'
import { permissionLabels } from '@/lib/sandbox-permissions'
import AppScreenshots from './AppScreenshots.vue'
import { useRoute, useRouter } from 'vue-router'
import { compareVersions, useMarketStore, type MarketAppItem } from '@/stores/market'
import { extractMetaFromBundle } from '@/lib/app-loader'
import { api } from '@/lib/request'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import type { MarketAppMeta } from '@/lib/app-loader'

const router = useRouter()
const route = useRoute()
const market = useMarketStore()

const fileError = ref('')
const selectedFile = shallowRef<File | null>(null)
const category = ref('工具')
const readme = ref('')
const releaseNotes = ref('')
const networkDomains = ref('')
const screenshots = ref<string[]>([])
const uploadingShots = ref(false)
const auth = useAuthStore()
const publishingVersion = computed(() => route.query.appId !== undefined)
const uploading = ref(false)
const error = ref('')
const success = ref('')
const dragOver = ref(false)

const parsedMeta = ref<MarketAppMeta | null>(null)
const targetApp = ref<MarketAppItem | null>(null)
const fromDeveloper = computed(
  () =>
    route.query.from !== 'admin' && (route.query.from === 'developer' || publishingVersion.value),
)
const safeReturnTo = computed(() => {
  const value = route.query.returnTo
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')
    ? value
    : null
})
const returnPath = computed(() => {
  if (fromDeveloper.value) return '/developer'
  if (route.query.from === 'admin') return '/admin/apps'
  if (safeReturnTo.value) return safeReturnTo.value
  return '/'
})
const successPath = computed(() => {
  if (fromDeveloper.value) return '/developer'
  if (route.query.from === 'admin') return '/admin/apps'
  return '/market'
})
const successLabel = computed(() => {
  if (fromDeveloper.value) return '返回开发者中心'
  if (route.query.from === 'admin') return '返回应用管理'
  return '前往市场'
})
const fileInput = ref<HTMLInputElement>()

const DEFAULT_CATEGORIES = ['工具', '娱乐', '开发', '游戏', '生活', '教育']
const categoryOptions = ref<SelectOption[]>(DEFAULT_CATEGORIES.map((c) => ({ value: c, label: c })))

// 分类消费后端枚举（GET /api/market/categories），兜底默认类目保证下拉始终可用
watch(
  () => route.query.appId,
  async (id, _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    resetForm()
    targetApp.value = null
    const targetId = Number(id)
    if (publishingVersion.value) {
      try {
        if (!Number.isSafeInteger(targetId) || targetId < 1) throw new Error('无效的应用 ID')
        const { data } = await api.get<{ data: MarketAppItem }>(`/api/market/apps/${targetId}`, {
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        targetApp.value = data
        networkDomains.value = (data.allowNetwork ?? []).join('\n')
      } catch (reason) {
        if (controller.signal.aborted) return
        error.value = reason instanceof Error ? reason.message : '目标应用加载失败'
      }
      return
    }
    try {
      const { data } = await api.get<{ data: { name: string }[] }>('/api/market/categories', {
        auth: false,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (Array.isArray(data) && data.length) {
        const names = data.map((c) => c.name).filter(Boolean)
        const merged = [...names]
        DEFAULT_CATEGORIES.forEach((c) => {
          if (!merged.includes(c)) merged.push(c)
        })
        categoryOptions.value = merged.map((c) => ({ value: c, label: c }))
        if (!merged.includes(category.value)) category.value = merged[0]
      }
    } catch {
      /* 后端不可达时保留默认类目 */
    }
  },
  { immediate: true },
)

function resetForm() {
  success.value = ''
  fileError.value = ''
  selectedFile.value = null
  parsedMeta.value = null
  readme.value = ''
  releaseNotes.value = ''
  networkDomains.value = ''
  screenshots.value = []
  error.value = ''
}

async function processFile(file: File) {
  selectedFile.value = file
  parsedMeta.value = null
  fileError.value = error.value = ''
  if (!/\.js$/i.test(file.name) || !file.size || file.size > 10 * 1024 * 1024) {
    fileError.value = '请选择 10 MB 以内的非空 JS 文件'
    return
  }
  try {
    const code = await file.text()
    if (file !== selectedFile.value) return
    const meta = extractMetaFromBundle(code)
    if (!meta || !meta.name || !meta.icon) {
      fileError.value = '无法解析应用信息'
      return
    }
    if (targetApp.value && !meta.version) {
      fileError.value = '应用包缺少版本号'
      return
    }
    if (
      targetApp.value?.status === 'approved' &&
      compareVersions(meta.version || '0', targetApp.value.version) <= 0
    ) {
      fileError.value = `新版本必须高于当前线上版本 v${targetApp.value.version}`
      return
    }
    parsedMeta.value = meta
  } catch {
    if (file === selectedFile.value) fileError.value = '应用包读取失败'
  }
}

function handleFileUpload(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void processFile(file)
}

function handleDrop(e: DragEvent) {
  dragOver.value = false
  const file = e.dataTransfer?.files?.[0]
  if (file) void processFile(file)
}

async function handleSubmit() {
  if (uploading.value || uploadingShots.value || (publishingVersion.value && !targetApp.value))
    return
  if (!selectedFile.value || !parsedMeta.value) {
    error.value = '请选择有效的应用包文件'
    return
  }

  const file = selectedFile.value
  uploading.value = true
  error.value = ''
  try {
    const allowNetwork = networkDomains.value
      .split(/[,\n\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const result = await market.uploadApp({
      appId: targetApp.value?.id,
      name: parsedMeta.value.name,
      icon: parsedMeta.value.icon,
      description: parsedMeta.value.description || '',
      version: parsedMeta.value.version || '1.0.0',
      category: category.value,
      file,
      readme: readme.value,
      releaseNotes: releaseNotes.value,
      screenshots: screenshots.value,
      allowNetwork,
      permissions: parsedMeta.value.permissions || [],
    })
    if (selectedFile.value !== file) return
    success.value =
      result.status === 'approved'
        ? result.isListed
          ? '已发布'
          : '已发布，应用仍处于下架状态'
        : '已提交审核'
  } catch (e) {
    if (selectedFile.value === file) error.value = e instanceof Error ? e.message : '上传失败'
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <div class="upload-page">
    <div class="upload-container">
      <div class="upload-header">
        <div class="header-left">
          <button class="back-btn" @click="router.push(returnPath)">
            <ArrowLeft :size="16" aria-hidden="true" />
            返回
          </button>
        </div>
        <div class="header-center">
          <h1>{{ targetApp ? `发布 ${targetApp.name} 新版本` : '发布应用到市场' }}</h1>
          <p v-if="targetApp">当前版本 v{{ targetApp.version }}</p>
        </div>
        <div class="header-right" />
      </div>

      <div v-if="success" class="success-state">
        <div class="success-icon-wrap">
          <Check :size="32" aria-hidden="true" />
        </div>
        <h2>{{ success }}</h2>
        <p class="success-desc">
          {{ targetApp?.name || parsedMeta?.name }} · v{{ parsedMeta?.version || '1.0.0' }}
        </p>
        <div class="success-actions">
          <button class="btn btn-primary" @click="router.push(successPath)">
            {{ successLabel }}
          </button>
          <button v-if="!targetApp" class="btn btn-ghost" @click="resetForm">继续上传</button>
        </div>
      </div>

      <div v-else-if="publishingVersion && !targetApp" role="status">
        {{ error || '加载应用中…' }}
      </div>
      <form v-else class="upload-form" :inert="uploading" @submit.prevent="handleSubmit">
        <div class="form-section">
          <div class="section-title">
            <Package :size="18" aria-hidden="true" />
            <span>应用包</span>
          </div>

          <input ref="fileInput" type="file" accept=".js" hidden @change="handleFileUpload" />
          <button
            type="button"
            class="file-zone"
            :class="{
              'file-zone-filled': parsedMeta,
              'file-zone-error': fileError,
              dragging: dragOver,
            }"
            @click="fileInput?.click()"
            @dragenter.prevent="dragOver = true"
            @dragover.prevent="dragOver = true"
            @dragleave.prevent="dragOver = false"
            @drop.prevent="handleDrop"
          >
            <span v-if="selectedFile && parsedMeta" class="file-selected">
              <FileCheck :size="22" aria-hidden="true" />
              <span class="file-name">{{ selectedFile.name }}</span>
              <span class="file-size">{{ formatFileSize(selectedFile.size) }}</span>
              <span class="file-change">更换</span>
            </span>
            <template v-else>
              <FileUp :size="30" aria-hidden="true" />
              <span v-if="fileError" role="alert" class="file-error-text">{{ fileError }}</span>
              <span>{{ fileError ? '重新选择' : '选择或拖入 JS 文件' }}</span>
            </template>
          </button>
        </div>

        <transition name="slide">
          <div v-if="parsedMeta" class="form-section">
            <div class="section-title">
              <Info :size="18" aria-hidden="true" />
              <span>应用信息</span>
            </div>
            <div class="meta-card">
              <div class="meta-icon">{{ parsedMeta.icon }}</div>
              <div class="meta-body">
                <div class="meta-name">
                  {{ parsedMeta.name }}
                  <span v-if="parsedMeta.version" class="meta-version"
                    >v{{ parsedMeta.version }}</span
                  >
                </div>
                <div v-if="parsedMeta.description" class="meta-desc">
                  {{ parsedMeta.description }}
                </div>
              </div>
            </div>
          </div>
        </transition>

        <div class="form-section">
          <div class="section-title">
            <Settings :size="18" aria-hidden="true" />
            <span>市场配置</span>
          </div>

          <div v-if="!publishingVersion" class="form-group">
            <label class="form-label">分类</label>
            <CustomSelect v-model="category" :options="categoryOptions" />
          </div>

          <div class="form-group">
            <label class="form-label">更新说明 <span class="label-optional">选填</span></label>
            <textarea
              v-model="releaseNotes"
              class="form-textarea"
              aria-label="更新说明"
              rows="4"
            ></textarea>
          </div>

          <div v-if="!publishingVersion" class="form-group">
            <label class="form-label">说明文档 <span class="label-optional">选填</span></label>
            <textarea
              v-model="readme"
              class="form-textarea"
              aria-label="说明文档"
              rows="6"
            ></textarea>
          </div>

          <div class="form-group">
            <label class="form-label"
              >联网域名白名单 <span class="label-optional">选填</span></label
            >
            <textarea
              v-model="networkDomains"
              class="form-textarea"
              aria-label="联网域名白名单"
              rows="3"
            ></textarea>
          </div>
          <div v-if="parsedMeta" class="form-group">
            <span class="form-label">应用权限</span>
            <p>{{ permissionLabels(parsedMeta.permissions).join('、') || '无' }}</p>
          </div>
          <div v-if="!publishingVersion" class="form-group">
            <span class="form-label"
              >应用截图 <span class="label-optional">{{ screenshots.length }} / 3</span></span
            >
            <AppScreenshots v-model="screenshots" v-model:busy="uploadingShots" />
          </div>
        </div>

        <transition name="fade">
          <p v-if="error" role="alert" class="form-error">{{ error }}</p>
        </transition>

        <button class="submit-btn" :disabled="uploading || uploadingShots || !parsedMeta">
          <span v-if="uploading" class="vc-btn-spinner" />
          {{
            uploading
              ? '提交中…'
              : !auth.isAdmin
                ? '提交审核'
                : targetApp
                  ? '发布新版本'
                  : '发布应用'
          }}
        </button>
      </form>
    </div>
  </div>
</template>

<style scoped>
.upload-page {
  min-height: 100vh;
  background: linear-gradient(135deg, var(--bg-page) 0%, var(--bg-subtle) 100%);
  display: flex;
  justify-content: center;
  padding: 40px 24px;
}

.upload-container {
  width: 100%;
  max-width: 640px;
}

/* Header */
.upload-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 32px;
}

.header-left,
.header-right {
  flex: 1;
}

.header-center {
  overflow-wrap: anywhere;
  max-width: 65%;
  text-align: center;
}

.header-center h1 {
  margin: 0;
  font-size: var(--font-size-heading);
  font-weight: 700;
  color: var(--text-primary);
}

.header-center p {
  margin: 4px 0 0;
  font-size: var(--font-size-body);
  color: var(--text-secondary);
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  background: var(--bg-card);
  color: var(--text-primary);
  font-size: var(--font-size-body);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.back-btn:hover {
  background: var(--bg-hover);
  border-color: var(--text-muted);
  transform: translateY(-1px);
}

/* Form card */
.upload-form {
  background: var(--bg-card);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-light);
  padding: 32px;
}

.form-section {
  margin-bottom: 28px;
}

.form-section:last-of-type {
  margin-bottom: 24px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-body-lg);
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-light);
}

.section-title svg {
  color: var(--accent-text);
}
.file-zone {
  display: grid;
  justify-items: center;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 125px;
  padding: 18px;
  font: inherit;
  font-size: var(--font-size-body);
  font-weight: 500;
  color: var(--accent-text);
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  cursor: pointer;
}
.file-zone:hover,
.file-zone.dragging {
  border-color: var(--accent);
  background: var(--accent-bg);
}
.file-zone-filled {
  min-height: 0;
  grid-template-columns: minmax(0, 1fr);
  border-style: solid;
}
.file-zone-error {
  border-color: var(--danger);
}
.file-error-text {
  color: var(--danger-text);
}
.file-selected {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.file-selected svg,
.file-change {
  flex: none;
}
.file-name {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--text-primary);
}
.file-size {
  white-space: nowrap;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}
.file-change {
  margin-left: auto;
}

/* Meta card */
.meta-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-light);
  border-radius: 14px;
}

.meta-icon {
  font-size: var(--font-size-8xl);
  flex-shrink: 0;
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-card);
  border-radius: 14px;
  box-shadow: 0 2px 8px rgba(102, 126, 234, 0.15);
}

.meta-body {
  overflow-wrap: anywhere;
  flex: 1;
  min-width: 0;
}

.meta-name {
  flex-wrap: wrap;
  font-size: var(--font-size-title);
  font-weight: 600;
  color: var(--text-primary);
  display: flex;
  align-items: center;
  gap: 8px;
}

.meta-version {
  font-size: var(--font-size-small);
  color: var(--accent-text);
  background: var(--bg-card);
  padding: 2px 10px;
  border-radius: 6px;
  font-family: monospace;
  font-weight: 500;
}

.meta-desc {
  font-size: var(--font-size-body);
  color: var(--text-secondary);
  margin-top: 4px;
  line-height: 1.4;
}

/* Form controls */
.form-group {
  margin-bottom: 20px;
}

.form-group:last-child {
  margin-bottom: 0;
}

.form-label {
  display: block;
  font-size: var(--font-size-body);
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 6px;
}

.label-optional {
  font-weight: 400;
  color: var(--text-muted);
  font-size: var(--font-size-small);
}

.form-textarea {
  width: 100%;
  padding: 11px 14px;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  font-size: var(--font-size-body);
  font-family: inherit;
  resize: vertical;
  outline: none;
  transition: all 0.2s;
  background: var(--bg-card);
  box-sizing: border-box;
  line-height: 1.5;
  color: var(--text-primary);
}

.form-textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1);
}

.form-textarea::placeholder {
  color: var(--text-muted);
}

.form-error {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 16px;
  background: var(--danger-bg);
  border: 1px solid var(--danger);
  border-radius: 10px;
  color: var(--danger-text);
  font-size: var(--font-size-body);
  margin: 0 0 20px;
}

/* Submit button */
.submit-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 14px 24px;
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 12px;
  font-size: var(--font-size-body-lg);
  font-weight: 600;
  cursor: pointer;
  transition: all 0.25s;
}

.submit-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: var(--shadow-brand-lg);
}

.submit-btn:active:not(:disabled) {
  transform: translateY(0);
}

.submit-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Success state */
.success-state {
  text-align: center;
  padding: 60px 32px;
  background: var(--bg-card);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-light);
}

.success-icon-wrap {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: var(--success-bg);
  color: var(--success-text);
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 20px;
  animation: success-bounce 0.5s ease;
}

@keyframes success-bounce {
  0% {
    transform: scale(0);
  }
  50% {
    transform: scale(1.15);
  }
  100% {
    transform: scale(1);
  }
}

.success-state h2 {
  margin: 0 0 8px;
  font-size: var(--font-size-4xl);
  color: var(--text-primary);
}

.success-desc {
  margin: 0 0 28px;
  color: var(--text-secondary);
  font-size: var(--font-size-body-lg);
}

.success-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 11px 24px;
  border-radius: 10px;
  font-size: var(--font-size-body);
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  border: none;
}

.btn-primary {
  background: var(--gradient-primary);
  color: white;
}

.btn-primary:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-brand-md);
}

.btn-ghost {
  background: var(--bg-subtle);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
}

.btn-ghost:hover {
  background: var(--bg-hover);
  transform: translateY(-1px);
}

/* Transitions */
.slide-enter-active {
  transition: all 0.3s ease;
}

.slide-leave-active {
  transition: all 0.2s ease;
}

.slide-enter-from {
  opacity: 0;
  transform: translateY(-12px);
}

.slide-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

.fade-enter-active {
  transition: all 0.25s ease;
}

.fade-leave-active {
  transition: all 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Responsive */
@media (max-width: 640px) {
  .upload-page {
    padding: 20px 16px;
  }

  .upload-form {
    padding: 24px 20px;
  }

  .file-zone {
    padding: 28px 16px;
  }

  .upload-header {
    flex-direction: column;
    gap: 12px;
    align-items: flex-start;
  }

  .header-center {
    max-width: 100%;
    text-align: left;
  }

  .header-right {
    display: none;
  }
}
</style>
