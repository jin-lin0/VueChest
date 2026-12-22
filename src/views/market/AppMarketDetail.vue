<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowLeft,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Flag,
  History,
  ShieldCheck,
  TriangleAlert,
} from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'
import {
  useMarketStore,
  type MarketAppItem,
  type MarketAppVersion,
  type MarketReportReason,
} from '@/stores/market'
import { permissionDetails } from '@/lib/sandbox-permissions'
import { formatFileSize } from '@/utils/common'
import { useToast } from '@/composables/useToast'
import AppIcon from '@/components/business/AppIcon.vue'
import AppComments from '@/components/AppComments.vue'
import MarkdownView from '@/components/common/MarkdownViewLazy'
import EmptyState from '@/components/common/EmptyState.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Modal from '@/components/common/Modal.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import MarketActions from './MarketActions.vue'
import { useMarket } from './market'

const store = useMarketStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { addToast } = useToast()
const { goBack, source, install } = useMarket()
const backLabels = {
  discover: '发现应用',
  installed: '已安装',
  updates: '更新',
  developer: '开发者中心',
}
const app = ref<MarketAppItem | null>(null)
const installed = computed(() => store.installedApps.find((item) => item.id === app.value?.id))
const loading = ref(true)
const versions = ref<MarketAppVersion[]>([])
const versionError = ref(false)
const loadingVersions = ref(false)
const shot = ref<number | null>(null)
const screenshots = computed(() => app.value?.screenshots || [])
function moveShot(delta: number) {
  const count = screenshots.value.length
  if (count && shot.value !== null) shot.value = (shot.value + delta + count) % count
}
const reportOpen = ref(false)
const reportReason = ref<MarketReportReason>('privacy')
const reasons = [
  { value: 'malware', label: '恶意行为或病毒' },
  { value: 'privacy', label: '隐私或越权访问' },
  { value: 'fraud', label: '欺诈或误导' },
  { value: 'offensive', label: '不当内容' },
  { value: 'copyright', label: '版权问题' },
  { value: 'other', label: '其他' },
]
const details = ref('')
const submitting = ref(false)
const reportError = ref('')
function openReport() {
  if (!auth.isAuthenticated) {
    void router.push({ path: '/login', query: { redirect: route.fullPath } })
    return
  }
  reportError.value = ''
  reportOpen.value = true
}
async function submitReport() {
  const id = app.value?.id
  if (!id || submitting.value || details.value.trim().length < 5) return
  submitting.value = true
  reportError.value = ''
  try {
    await store.reportApp(id, { reason: reportReason.value, details: details.value.trim() })
    if (id !== app.value?.id) return
    reportOpen.value = false
    details.value = ''
    addToast('success', '举报已提交')
  } catch (e) {
    if (id === app.value?.id) reportError.value = e instanceof Error ? e.message : '举报提交失败'
  } finally {
    submitting.value = false
  }
}
async function loadVersions() {
  const current = app.value
  if (!current || loadingVersions.value) return
  loadingVersions.value = true
  versionError.value = false
  try {
    const list = await store.fetchAppVersions(current.id)
    if (app.value === current) versions.value = list
  } catch {
    if (app.value === current) versionError.value = true
  } finally {
    if (app.value === current) loadingVersions.value = false
  }
}
const retry = ref(0)
watch(
  [() => route.params.id, retry],
  async ([raw], _, onCleanup) => {
    if (!raw) return
    let active = true
    onCleanup(() => {
      active = false
    })
    loading.value = true
    app.value = null
    versions.value = []
    loadingVersions.value = false
    versionError.value = false
    shot.value = null
    reportOpen.value = false
    details.value = ''
    const result = await store.fetchAppDetail(Number(raw))
    if (!active) return
    loading.value = false
    app.value = result
    if (result && store.isInstalled(result.id)) store.latestApps[result.id] = result
  },
  { immediate: true },
)
function expandHistory(e: Event) {
  if ((e.currentTarget as HTMLDetailsElement).open && !versions.value.length) void loadVersions()
}
</script>
<template>
  <section class="mk-detail">
    <button class="mk-back" @click="goBack">
      <ArrowLeft :size="16" />返回{{ backLabels[source] }}
    </button>
    <div v-if="loading" class="mk-card mk-row" aria-label="正在加载应用" aria-busy="true">
      <Skeleton :width="72" :height="72" :radius="18" /><Skeleton :width="160" :height="22" />
    </div>
    <EmptyState v-else-if="!app" :icon="TriangleAlert" title="暂时无法获取应用详情">
      <button class="mk-btn" @click="retry++">重新加载</button>
    </EmptyState>
    <div v-else class="mk-stack">
      <article class="mk-card mk-panel">
        <div class="mk-hero">
          <AppIcon :app-key="'market:' + app.id" :icon="app.icon" :size="76" />
          <div class="mk-copy">
            <h2 class="mk-title">
              {{ app.name
              }}<BadgeCheck
                v-if="app.isOfficial"
                :size="20"
                class="mk-official"
                aria-label="官方应用"
                ><title>官方应用</title></BadgeCheck
              >
            </h2>
            <div class="mk-meta">
              <span v-if="app.author">{{ app.author }}</span
              ><span>{{ app.category }}</span
              ><span>v{{ app.version }}</span
              ><span>{{ formatFileSize(app.size) }}</span
              ><span><Download :size="13" />{{ app.downloads }} 次下载</span>
            </div>
          </div>
          <MarketActions :app="app" />
        </div>
        <p v-if="app.description" class="mk-note">{{ app.description }}</p>
        <div class="mk-shots" v-if="screenshots.length">
          <button v-for="(url, i) in screenshots" :key="i" @click="shot = i">
            <img :src="url" :alt="app.name + ' 截图 ' + (i + 1)" loading="lazy" />
          </button>
        </div>
      </article>
      <section v-if="app.readme" class="mk-card mk-panel">
        <h3 class="mk-title">应用介绍</h3>
        <MarkdownView :content="app.readme" />
      </section>
      <section class="mk-card mk-panel">
        <div class="mk-between">
          <h3 class="mk-title">版本更新</h3>
          <div class="mk-meta">
            <span>v{{ app.version }}</span
            ><time>{{ new Date(app.updatedAt).toLocaleDateString() }}</time>
          </div>
        </div>
        <p v-if="app.releaseNotes" class="mk-note">{{ app.releaseNotes }}</p>
        <details @toggle="expandHistory">
          <summary><History :size="16" />历史版本<ChevronRight :size="16" /></summary>
          <p v-if="loadingVersions" class="mk-muted">正在加载版本</p>
          <button v-else-if="versionError" class="mk-btn" @click="loadVersions">
            重新加载版本
          </button>
          <p class="mk-muted" v-else-if="!versions.length">暂无历史版本</p>
          <div class="mk-version" v-for="v in versions" :key="v.id">
            <div class="mk-between">
              <div class="mk-inline">
                <strong>v{{ v.version }}</strong>
                <span v-if="v.version === app.version">最新版</span>
                <span v-if="v.version === installed?.version">已安装</span>
                <span v-if="v.status === 'yanked'" class="mk-danger">已下架</span>
                <time>{{ new Date(v.createdAt).toLocaleDateString() }}</time>
              </div>
              <button
                v-if="
                  v.status === 'active' &&
                  v.version !== installed?.version &&
                  (installed || v.version !== app.version)
                "
                class="mk-btn"
                :disabled="store.isUpdating(app.id)"
                @click="install(app, v.id)"
              >
                {{ installed ? '切换版本' : '安装此版本' }}
              </button>
            </div>
            <p v-if="v.releaseNotes" class="mk-note">{{ v.releaseNotes }}</p>
          </div>
        </details>
      </section>
      <section class="mk-card mk-panel">
        <div class="mk-between">
          <h3 class="mk-title"><ShieldCheck :size="18" />权限与隐私</h3>
          <button class="mk-back" @click="openReport"><Flag :size="14" />举报应用</button>
        </div>
        <dl>
          <template v-for="perm in permissionDetails(app.permissions)" :key="perm.key"
            ><dt>{{ perm.label }}</dt>
            <dd>{{ perm.description }}</dd></template
          >
          <dt>联网权限</dt>
          <dd>{{ app.allowNetwork?.join('、') || '不允许联网' }}</dd>
          <dt>本地数据</dt>
          <dd>仅能访问该应用的隔离存储</dd>
        </dl>
        <details v-if="app.sha256">
          <summary>SHA-256 校验值<ChevronRight :size="16" /></summary>
          <code>{{ app.sha256 }}</code>
        </details>
      </section>
      <AppComments :app-id="app.id" :key="app.id" class="mk-card mk-panel" />
    </div>

    <Modal
      v-if="shot !== null"
      open
      :title="'截图 ' + (shot + 1) + ' / ' + screenshots.length"
      :width="1040"
      @close="shot = null"
    >
      <div class="mk-preview" @keydown.left="moveShot(-1)" @keydown.right="moveShot(1)">
        <button
          v-if="screenshots.length > 1"
          class="mk-icon"
          aria-label="上一张"
          @click="moveShot(-1)"
        >
          <ChevronLeft />
        </button>
        <img :src="screenshots[shot]" :alt="'应用截图 ' + (shot + 1)" />
        <button
          v-if="screenshots.length > 1"
          class="mk-icon"
          aria-label="下一张"
          @click="moveShot(1)"
        >
          <ChevronRight />
        </button>
      </div>
    </Modal>
    <Modal v-model:open="reportOpen" title="举报应用" :icon="Flag" :width="460">
      <div class="mk-stack">
        <div class="mk-stack">
          问题类型<CustomSelect
            aria-label="问题类型"
            v-model="reportReason"
            :options="reasons"
            width="100%"
          />
        </div>
        <label class="mk-stack"
          >问题说明（至少 5 个字）<textarea
            v-model="details"
            minlength="5"
            maxlength="1000"
            rows="5"
          />
        </label>
        <p class="mk-danger" role="alert" v-if="reportError">{{ reportError }}</p>
      </div>
      <template #footer
        ><button
          class="mk-btn mk-primary"
          :disabled="submitting || details.trim().length < 5"
          @click="submitReport"
        >
          {{ submitting ? '正在提交' : '提交举报' }}
        </button></template
      >
    </Modal>
  </section>
</template>
<style scoped>
.mk-detail {
  max-width: 920px;
  margin: 0 auto;
  overflow-wrap: anywhere;
}
.mk-back,
summary {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text-secondary);
  font: inherit;
  cursor: pointer;
}
.mk-back:hover,
summary:hover {
  color: var(--accent-text);
}
.mk-detail > .mk-back {
  margin-bottom: 18px;
}
.mk-panel {
  padding: 24px 28px;
  min-width: 0;
}
.mk-hero,
.mk-between,
.mk-preview {
  display: flex;
  align-items: center;
  gap: 16px;
  justify-content: space-between;
}
.mk-hero h2 {
  font-size: var(--font-size-4xl);
}
.mk-hero .mk-meta {
  font-size: var(--font-size-body);
}
.mk-hero + .mk-note {
  margin-top: 20px;
}
.mk-detail :deep(.mk-actions .mk-soft) {
  background: var(--mk-primary);
  color: var(--text-inverse);
  min-height: 40px;
  min-width: 96px;
}
.mk-shots {
  display: flex;
  gap: 14px;
  overflow: auto;
  margin-top: 22px;
  padding-bottom: 6px;
  scroll-snap-type: x proximity;
}
.mk-shots button {
  padding: 0;
  border: 1px solid var(--border-light);
  border-radius: 14px;
  flex: none;
  max-width: 92%;
  background: var(--bg-page);
  cursor: zoom-in;
  overflow: hidden;
  scroll-snap-align: start;
}
.mk-shots img {
  display: block;
  height: clamp(160px, 24vw, 275px);
  width: auto;
  max-width: 100%;
  object-fit: contain;
}
.mk-preview {
  justify-content: center;
  gap: 5px;
}
.mk-preview img {
  min-width: 0;
  max-width: 100%;
  max-height: 72vh;
  object-fit: contain;
}
.mk-panel > h3,
.mk-panel :deep(> h2) {
  font-size: var(--font-size-title);
  margin-bottom: 16px;
}
.comments-section.mk-panel {
  margin-top: 0;
}
details {
  border-top: 1px solid var(--border-light);
  margin-top: 18px;
  padding-top: 16px;
}
summary {
  list-style: none;
}
summary::-webkit-details-marker {
  display: none;
}
details[open] summary {
  margin-bottom: 16px;
}
details[open] summary svg:last-child {
  transform: rotate(90deg);
}
.mk-version {
  padding: 10px 0;
}
.mk-version .mk-inline {
  flex-wrap: wrap;
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.mk-version strong {
  color: var(--text-primary);
  font-size: var(--font-size-body);
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px 24px;
  margin-top: 20px;
}
dd {
  color: var(--text-secondary);
}
textarea {
  color: var(--text-primary);
  background: var(--bg-page);
  border: 1px solid var(--border);
  border-radius: 10px;
  resize: vertical;
  padding: 12px;
  font: inherit;
}
@media (max-width: 600px) {
  .mk-panel {
    padding: 18px 16px;
  }
  .mk-hero {
    flex-wrap: wrap;
    gap: 12px;
  }
  .mk-hero h2 {
    font-size: var(--font-size-heading);
  }
  .mk-hero .mk-meta {
    font-size: var(--font-size-small);
  }
  .mk-hero :deep(.mk-actions) {
    width: 100%;
  }
  .mk-hero :deep(.mk-btn) {
    flex: 1;
  }
  .mk-between {
    gap: 8px;
  }
}
</style>
