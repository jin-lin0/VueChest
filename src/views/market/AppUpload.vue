<script setup lang="ts">
import AppIcon from '@/components/business/AppIcon.vue'
import { computed, ref, shallowRef, watch } from 'vue'
import { Check, FileCheck, FileUp, Package, Settings, ShieldCheck, UploadCloud } from '@lucide/vue'
import { formatFileSize } from '@/utils/common'
import { useAuthStore } from '@/stores/auth'
import PlatformPage from '@/components/business/PlatformPage.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import { isSafeInternalLink } from '@/lib/internal-link'
import { addedNetworkPermissions } from '@/lib/bundle-integrity'
import { addedPermissions, isSandboxPermission, permissionLabels } from '@/lib/sandbox-permissions'
import AppScreenshots from './AppScreenshots.vue'
import { useRoute, useRouter } from 'vue-router'
import { compareVersions, useMarketStore, type MarketAppItem } from '@/stores/market'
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
const submission = shallowRef<Awaited<ReturnType<typeof market.uploadApp>>>()
const success = computed(() => {
  const result = submission.value
  if (!result) return ''
  if (result.status !== 'approved') return '已提交审核'
  return result.isListed ? '已发布' : '已发布，应用仍处于下架状态'
})
const dragOver = ref(false)

const parsedMeta = ref<MarketAppMeta | null>(null)
const targetApp = ref<MarketAppItem | null>(null)
const fromDeveloper = computed(
  () =>
    route.query.from !== 'admin' && (route.query.from === 'developer' || publishingVersion.value),
)
const safeReturnTo = computed(() => {
  const value = route.query.returnTo
  return typeof value === 'string' && isSafeInternalLink(value) ? value : null
})
const returnPath = computed(() => {
  if (fromDeveloper.value) return '/developer'
  if (route.query.from === 'admin') return '/admin/apps'
  if (safeReturnTo.value) return safeReturnTo.value.trim()
  return '/'
})
const nextStep = computed(() => {
  if (route.query.from === 'admin') return { to: '/admin/apps', label: '返回应用管理' }
  const result = submission.value
  if (result && (fromDeveloper.value || result.status !== 'approved' || !result.isListed))
    return {
      to: {
        path: '/developer',
        query: {
          appId: result.id,
          version: result.version || parsedMeta.value?.version || '1.0.0',
        },
      },
      label: fromDeveloper.value ? '返回开发者中心' : '查看提交记录',
    }
  return { to: '/market', label: '前往市场' }
})
const retry = ref(0)
const reading = ref(false)
const domains = computed(() => [
  ...new Set(
    networkDomains.value
      .toLowerCase()
      .split(/[,，\s]+/)
      .filter(Boolean),
  ),
])
const invalidDomain = computed(() =>
  domains.value.find((rule) => {
    const host = rule.replace(/^\*\./, '')
    if (!host || /[\/?#@*\\]/.test(host)) return true
    try {
      return new URL('https://' + host).host !== host && new URL('http://' + host).host !== host
    } catch {
      return true
    }
  }),
)
const extraPermissions = computed(() =>
  permissionLabels(addedPermissions(targetApp.value?.permissions, parsedMeta.value?.permissions)),
)
const extraDomains = computed(() =>
  addedNetworkPermissions(targetApp.value?.allowNetwork, domains.value),
)
const accessRows = computed(() => [
  {
    label: '应用权限',
    values: permissionLabels(parsedMeta.value?.permissions),
    added: extraPermissions.value,
  },
  { label: '联网域名', values: domains.value, added: extraDomains.value },
])
const versionLabel = (value?: string) => 'v' + (value || '1.0.0').replace(/^v/, '')
const fileInput = ref<HTMLInputElement>()

const DEFAULT_CATEGORIES = ['工具', '娱乐', '开发', '游戏', '生活', '教育']
const categoryOptions = ref<SelectOption[]>(DEFAULT_CATEGORIES.map((c) => ({ value: c, label: c })))

// 分类消费后端枚举（GET /api/market/categories），兜底默认类目保证下拉始终可用
watch(
  [() => route.query.appId, retry],
  async ([id], _, onCleanup) => {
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
  reading.value = false
  category.value = '工具'
  submission.value = undefined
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
  reading.value = false
  selectedFile.value = file
  parsedMeta.value = null
  fileError.value = error.value = ''
  if (!/\.js$/i.test(file.name) || !file.size || file.size > 10 * 1024 * 1024) {
    fileError.value = '请选择 10 MB 以内的非空 JS 文件'
    return
  }
  try {
    reading.value = true
    const [code, { extractMetaFromBundle }] = await Promise.all([
      file.text(),
      import('@/lib/app-loader'),
    ])
    if (file !== selectedFile.value) return
    const meta = extractMetaFromBundle(code)
    if (!meta || !meta.name || !meta.icon) {
      fileError.value = '无法读取应用包中的静态 meta 信息'
      return
    }
    if (!targetApp.value && (meta.name.length > 100 || meta.icon.length > 50)) {
      fileError.value = '名称不能超过 100 个字符，图标不能超过 50 个字符'
      return
    }
    if (meta.permissions?.some((key) => !isSandboxPermission(key))) {
      fileError.value = '应用包声明了不支持的权限'
      return
    }
    if (
      meta.version &&
      (meta.version.length > 20 ||
        !/^v?\d+(?:\.\d+){0,3}(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(meta.version))
    ) {
      fileError.value = '应用包版本号格式无效'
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
      fileError.value = `新版本必须高于当前线上版本 ${versionLabel(targetApp.value.version)}`
      return
    }
    parsedMeta.value = meta
  } catch {
    if (file === selectedFile.value) fileError.value = '应用包读取失败'
  } finally {
    if (file === selectedFile.value) reading.value = false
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
  if (
    uploading.value ||
    uploadingShots.value ||
    invalidDomain.value ||
    (publishingVersion.value && !targetApp.value)
  )
    return
  if (!selectedFile.value || !parsedMeta.value) {
    error.value = '请选择有效的应用包文件'
    return
  }

  const file = selectedFile.value
  uploading.value = true
  error.value = ''
  try {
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
      allowNetwork: domains.value,
      permissions: parsedMeta.value.permissions || [],
    })
    if (selectedFile.value !== file) return
    submission.value = result
  } catch (e) {
    if (selectedFile.value === file) error.value = e instanceof Error ? e.message : '上传失败'
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <PlatformPage
    :title="publishingVersion ? '发布新版本' : '发布应用'"
    :back="returnPath"
    :back-label="fromDeveloper ? '开发者中心' : route.query.from === 'admin' ? '应用管理' : '返回'"
  >
    <div v-if="success" class="pf-card success" role="status">
      <span><Check :size="28" /></span>
      <h2>{{ success }}</h2>
      <p>{{ targetApp?.name || parsedMeta?.name }} · {{ versionLabel(parsedMeta?.version) }}</p>
      <div class="pf-inline">
        <button class="pf-btn primary" @click="router.push(nextStep.to)">
          {{ nextStep.label }}
        </button>
        <button v-if="!targetApp" class="pf-btn" @click="resetForm">继续上传</button>
      </div>
    </div>
    <template v-else-if="publishingVersion && !targetApp">
      <div v-if="error" class="pf-error pf-card pf-pad pf-bar" role="alert">
        {{ error }}<button class="pf-link" @click="retry++">重试</button>
      </div>
      <Skeleton v-else height="186" />
    </template>
    <form v-else class="upload-form" @submit.prevent="handleSubmit" :inert="uploading">
      <div class="pf-stack">
        <section class="pf-card pf-pad pf-stack">
          <div class="pf-bar">
            <h2 class="pf-title"><Package :size="18" />应用包</h2>
            <small class="pf-meta">JS · 最大 10 MB</small>
          </div>
          <input ref="fileInput" type="file" accept=".js" hidden @change="handleFileUpload" />
          <button
            type="button"
            class="file-zone"
            :class="{ dragging: dragOver, invalid: fileError, filled: parsedMeta }"
            @click="fileInput?.click()"
            @dragenter.prevent="dragOver = true"
            @dragover.prevent="dragOver = true"
            @dragleave.prevent="dragOver = false"
            @drop.prevent="handleDrop"
          >
            <template v-if="selectedFile && parsedMeta">
              <FileCheck :size="25" />
              <span class="pf-copy file-name"
                >{{ selectedFile.name
                }}<small class="pf-meta">{{ formatFileSize(selectedFile.size) }}</small></span
              >
              <span>更换</span>
            </template>
            <template v-else>
              <FileUp :size="26" />
              <span v-if="fileError" role="alert" class="pf-error">{{ fileError }}</span>
              {{ reading ? '读取中…' : fileError ? '重新选择' : '选择或拖入 JS 文件' }}
            </template>
          </button>
        </section>
        <section class="pf-card pf-pad pf-stack">
          <h2 class="pf-title"><Settings :size="18" />发布信息</h2>
          <div v-if="!publishingVersion" class="field">
            分类<CustomSelect
              v-model="category"
              :options="categoryOptions"
              aria-label="分类"
              block
            />
          </div>
          <label class="field"
            >更新说明<textarea
              v-model="releaseNotes"
              aria-label="更新说明"
              class="pf-input"
              rows="3"
            />
          </label>
          <template v-if="!publishingVersion">
            <label class="field"
              >说明文档<textarea v-model="readme" aria-label="说明文档" class="pf-input" rows="5" />
            </label>
            <div class="field">
              <div class="pf-bar">
                应用截图<small class="pf-meta">{{ screenshots.length }} / 3</small>
              </div>
              <AppScreenshots v-model="screenshots" v-model:busy="uploadingShots" />
            </div>
          </template>
          <label class="field"
            >联网域名白名单<textarea
              v-model="networkDomains"
              aria-label="联网域名白名单"
              :aria-invalid="!!invalidDomain"
              class="pf-input"
              rows="2"
            />
          </label>
          <p v-if="invalidDomain" role="alert" class="pf-error">
            域名格式无效，请检查「{{ invalidDomain }}」
          </p>
        </section>
      </div>
      <aside class="pf-card pf-pad pf-stack preview">
        <h2 class="pf-title"><ShieldCheck :size="18" />发布预览</h2>
        <div v-if="targetApp || parsedMeta" class="pf-inline">
          <AppIcon
            :app-key="targetApp ? 'market:' + targetApp.id : undefined"
            :icon="targetApp?.icon || parsedMeta?.icon"
            :size="48"
          />
          <div class="pf-copy">
            <strong>{{ targetApp?.name || parsedMeta?.name }}</strong>
            <div class="pf-meta">
              {{ targetApp?.category || category
              }}<template v-if="targetApp"> · 当前 {{ versionLabel(targetApp.version) }}</template>
            </div>
          </div>
        </div>
        <div v-else class="waiting"><UploadCloud :size="32" />未选择应用包</div>
        <p v-if="targetApp && parsedMeta && targetApp.name !== parsedMeta.name" class="pf-meta">
          包内名称 · {{ parsedMeta.name }}
        </p>
        <p v-if="parsedMeta && (targetApp?.description || parsedMeta.description)" class="desc">
          {{ targetApp?.description || parsedMeta.description }}
        </p>
        <dl v-if="parsedMeta">
          <div>
            <dt>提交版本</dt>
            <dd>{{ versionLabel(parsedMeta.version) }}</dd>
          </div>
          <div v-for="row in accessRows" :key="row.label">
            <dt>{{ row.label }}</dt>
            <dd class="access-list">
              <template v-if="!row.values.length">无</template>
              <span v-for="value in row.values" :key="value"
                >{{ value
                }}<small v-if="targetApp && row.added.includes(value)" class="pf-tag warn"
                  >新增</small
                ></span
              >
            </dd>
          </div>
        </dl>
        <p v-if="error" role="alert" class="pf-error">{{ error }}</p>
        <button
          type="submit"
          class="pf-btn primary submit-btn"
          :disabled="uploading || uploadingShots || !parsedMeta || !!invalidDomain"
        >
          <span v-if="uploading" class="vc-btn-spinner" />
          {{
            uploading
              ? '提交中…'
              : uploadingShots
                ? '截图上传中…'
                : !auth.isAdmin
                  ? '提交审核'
                  : targetApp
                    ? '发布新版本'
                    : '发布应用'
          }}
        </button>
      </aside>
    </form>
  </PlatformPage>
</template>
<style scoped>
.upload-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(312px, 33%);
  align-items: start;
  gap: 22px;
}
.file-zone,
.waiting,
.success {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex-direction: column;
}
.file-zone {
  padding: 22px;
  border: 1px dashed var(--accent-light);
  border-radius: 12px;
  background: rgba(var(--accent-rgb), 0.05);
  cursor: pointer;
  font-size: var(--font-size-body);
  color: var(--accent-text);
  min-height: 128px;
}
.file-zone > * {
  pointer-events: none;
}
.file-zone:hover,
.file-zone.dragging {
  border-color: var(--accent);
  background: var(--accent-bg);
}
.file-zone.invalid {
  border-color: var(--danger);
}
.file-zone.filled {
  flex-direction: row;
  min-height: 86px;
  text-align: left;
}
.file-name {
  color: var(--text-primary);
}
.file-name small {
  display: block;
}
.field {
  display: grid;
  gap: 7px;
  color: var(--text-secondary);
  font-weight: 550;
}
.field textarea {
  font-weight: 400;
}
.preview {
  position: sticky;
  top: 20px;
  min-width: 0;
  max-height: calc(100dvh - 64px);
  overflow: auto;
}
.preview h2 {
  padding-bottom: 15px;
  border-bottom: 1px solid var(--border-light);
}
.waiting {
  height: 126px;
  color: var(--text-muted);
}
.waiting svg,
.pf-title svg {
  color: var(--accent-text);
}
.preview dl {
  display: grid;
  gap: 11px;
}
.preview dl div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}
dt {
  color: var(--text-muted);
  flex: none;
}
dd {
  text-align: right;
  overflow-wrap: anywhere;
}
.access-list {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px 10px;
}
.access-list small {
  margin-left: 4px;
}
.desc {
  overflow-wrap: anywhere;
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.submit-btn {
  min-height: 42px;
}
.success {
  max-width: 580px;
  margin: 8vh auto 0;
  padding: 56px 16px;
  overflow-wrap: anywhere;
  text-align: center;
}
.success > span {
  border-radius: 50%;
  background: var(--success-bg);
  color: var(--success-text);
  padding: 14px;
  display: flex;
}
.success .pf-inline {
  margin-top: 16px;
  flex-wrap: wrap;
  justify-content: center;
}
@media (max-width: 800px) {
  .upload-form {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
  .preview {
    position: static;
    max-height: none;
  }
  .waiting {
    height: 75px;
  }
}
</style>
