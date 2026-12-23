<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue'
import { timeLabel, linkedSummary } from './transcript'
import { sendToApp } from '@/lib/app-transfer'
import { useRouter } from 'vue-router'
import {
  ArrowLeft,
  Braces,
  Captions,
  ChevronDown,
  ChevronUp,
  Clock3,
  Columns2,
  Copy,
  Download,
  FileText,
  Link2,
  LoaderCircle,
  PanelLeft,
  PanelRight,
  Settings2,
  ShieldCheck,
  Sparkles,
  TextAlignStart,
} from '@lucide/vue'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { api } from '@/lib/request'
import { getStorage, setStorage, removeStorage } from '@/lib/storage'
import { copyToClipboard } from '@/utils/clipboard'
import { downloadFile } from '@/utils/common'
import ActionMenu from '@/components/common/ActionMenu.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import MarkdownView from '@/components/common/MarkdownViewLazy'
import EmptyState from '@/components/common/EmptyState.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import SplitPane from '@/components/common/SplitPane.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { useToast } from '@/composables/useToast'
import { useBilibiliAnalysis } from './composables/useBilibiliAnalysis'
import {
  loadBilibiliSubtitleSettings,
  saveBilibiliSubtitleSettings,
  type BilibiliSubtitleSettings,
} from './settings'
import type { ExtractResult, VideoInfo } from './types'

const BilibiliCredentialPanel = defineAsyncComponent(
  () => import('./components/BilibiliCredentialPanel.vue'),
)
const BilibiliSettingsDrawer = defineAsyncComponent(
  () => import('./components/BilibiliSettingsDrawer.vue'),
)
const TranscriptReader = defineAsyncComponent(() => import('./components/TranscriptReader.vue'))
const SaveToNotebook = defineAsyncComponent(
  () => import('@/components/business/SaveToNotebook.vue'),
)
const AnalysisFollowUp = defineAsyncComponent(() => import('./components/AnalysisFollowUp.vue'))

const STORAGE_KEY_BILI_SESSDATA = 'bili_sessdata'

const router = useRouter()
const { addToast } = useToast()
function goBack() {
  router.push('/')
}

const url = ref('')
const savedSessdata = ref(getStorage<string>(STORAGE_KEY_BILI_SESSDATA) ?? '')
const sessdata = ref(savedSessdata.value)
const credentialSaved = computed(
  () => Boolean(sessdata.value.trim()) && sessdata.value.trim() === savedSessdata.value,
)

const parsing = ref(false)
const infoError = ref('')
const videoInfo = ref<VideoInfo | null>(null)

// 分P选择：'all' 表示全部P，否则为某个分P 的 cid（number）
const selMode = ref<number | 'all'>(0)
const extracting = ref(false)
const subError = ref('')
const result = ref<ExtractResult | null>(null)
const setupExpanded = ref(true)
const settingsOpen = ref(false)
const settings = reactive(loadBilibiliSubtitleSettings())
const pendingAutoAnalysis = ref(false)
const compact = useMediaQuery('(max-width: 960px)')
const desktopModes = [
  { value: 'left', label: '仅字幕', icon: PanelLeft },
  { value: 'split', label: '分屏', icon: Columns2 },
  { value: 'right', label: '仅分析', icon: PanelRight },
] as const
const mobileModes = [
  { value: 'left', label: '字幕' },
  { value: 'right', label: '分析' },
] as const
const viewMode = ref<(typeof desktopModes)[number]['value']>('split')
const visibleMode = computed(() =>
  compact.value && viewMode.value === 'split' ? 'left' : viewMode.value,
)
const analysisTypes = [
  { value: 'overview', label: '内容概览' },
  { value: 'translate', label: '中文翻译' },
  { value: 'mindmap', label: '思维导图' },
  { value: 'custom', label: '自定义' },
] as const

const archiveKey = 'bili:recent'
interface ArchiveEntry {
  info: VideoInfo
  result: ExtractResult
}
const archive = ref(getStorage<ArchiveEntry[]>(archiveKey, []) || [])
let epoch = 0
function restore(entry: ArchiveEntry) {
  url.value = 'https://www.bilibili.com/video/' + entry.info.bvid
  videoInfo.value = entry.info
  result.value = entry.result
  selMode.value = entry.result.all
    ? 'all'
    : (entry.info.pages.find((p) => p.page === (entry.result as { page?: number }).page)?.cid ??
      entry.info.pages[0].cid)
  setupExpanded.value = false
  resetAnalysis()
}
function remember(info: VideoInfo, value: ExtractResult) {
  const list = [{ info, result: value }, ...archive.value.filter((v) => v.info.bvid !== info.bvid)]
  let size = 0
  archive.value = list.slice(0, 10).filter((entry) => {
    const len = JSON.stringify(entry).length
    if (size + len > 2500000) return false
    size += len
    return true
  })
  setStorage(archiveKey, archive.value)
}
function clearArchive() {
  archive.value = []
  removeStorage(archiveKey)
}

const showTimestamps = ref(settings.showTimestampsByDefault)
const useAnalysisCache = computed(() => settings.useAnalysisCache)
const {
  analysisProvider,
  analysisModel,
  analysisType,
  customPrompt,
  analyzing,
  analysisError,
  analysisDone,
  analysisTotal,
  analysisStatus,
  analysisResults,
  analysisResultCounts,
  analysisProviderOptions,
  analysisModelOptions,
  selectAnalysisProvider,
  runAnalysis,
  cancelAnalysis,
  copyAnalysis,
  exportAnalysisMarkdown,
  exportAnalysisJson,
  analysisThreadFor,
  askAnalysisQuestion,
  resetAnalysis,
} = useBilibiliAnalysis(result, () => addToast('success', '已复制分析'), useAnalysisCache)
// 拖动分隔线时沿用已解析的时间戳链接。
const analysisCards = computed(() => {
  const current = result.value
  if (!current) return []
  return analysisResults.value.map((item) => ({
    item,
    heading: current.all ? item.title.replace(current.title + ' · ', '') : '',
    markdown: item.streaming ? item.content : linkedSummary(item.content, current, item.id),
  }))
})
const analysisConfigExpanded = ref(true)
const selectedProviderLabel = computed(
  () =>
    analysisProviderOptions.value.find((item) => item.value === analysisProvider.value)?.label ||
    '选择平台',
)
const selectedModelLabel = computed(
  () =>
    analysisModelOptions.value.find((item) => item.value === analysisModel.value)?.label ||
    '选择模型',
)

// 修改链接后清空已解析状态，避免拿到旧视频的分P列表
watch(
  url,
  () => {
    epoch++
    parsing.value = false
    extracting.value = false
    viewMode.value = 'split'
    pendingAutoAnalysis.value = false
    setupExpanded.value = true
    videoInfo.value = null
    result.value = null
    infoError.value = ''
    subError.value = ''
    resetAnalysis()
  },
  { flush: 'sync' },
)

watch([analysisProvider, analysisModel], tryPendingAutoAnalysis)

const videoMeta = computed(() => {
  const video = videoInfo.value
  const current = result.value
  if (!video || !current) return ''
  const part = current.all
    ? `${current.pages.length} 个分P`
    : video.pages.length > 1 && `P${current.page} ${current.part || ''}`
  return [
    video.author,
    video.duration && timeLabel(video.duration),
    part,
    !current.all && current.lanDoc,
  ]
    .filter(Boolean)
    .join(' · ')
})

function saveSessdata() {
  const value = sessdata.value.trim()
  if (!value) return
  setStorage(STORAGE_KEY_BILI_SESSDATA, value)
  savedSessdata.value = value
}

function clearSessdata() {
  sessdata.value = ''
  savedSessdata.value = ''
  removeStorage(STORAGE_KEY_BILI_SESSDATA)
}

// 第一步：解析视频，拿到标题 + 完整分P列表（用于选P）
async function parseVideo() {
  const input = url.value.trim()
  if (!input) {
    infoError.value = '请先粘贴 B站视频链接'
    return
  }
  if (parsing.value || extracting.value) return
  const stamp = ++epoch
  parsing.value = true
  infoError.value = ''
  videoInfo.value = null
  result.value = null
  subError.value = ''
  try {
    const res = await api.post<{ data: VideoInfo }>('/api/bilibili/info', {
      url: input,
      sessdata: sessdata.value.trim() || undefined,
    })
    if (stamp !== epoch) return
    videoInfo.value = res.data
    const firstPage = res.data.pages[0]
    selMode.value =
      res.data.pages.length > 1 && settings.defaultPageMode === 'all'
        ? 'all'
        : (firstPage?.cid ?? 'all')
    if (settings.autoExtractAfterParse) {
      void extractSubtitle()
    }
  } catch (e) {
    if (stamp !== epoch) return
    infoError.value = e instanceof Error ? e.message : '视频解析失败，请稍后重试'
  } finally {
    if (stamp === epoch || extracting.value) parsing.value = false
  }
}

// 第二步：按选择（单P 或 全部P）提取字幕
async function extractSubtitle() {
  if (!videoInfo.value) return
  if (extracting.value) return
  const stamp = epoch
  extracting.value = true
  subError.value = ''
  result.value = null
  try {
    const res = await api.post<{ data: ExtractResult }>('/api/bilibili/subtitle', {
      bvid: videoInfo.value.bvid,
      cid: selMode.value === 'all' ? undefined : selMode.value,
      all: selMode.value === 'all' ? true : undefined,
      sessdata: sessdata.value.trim() || undefined,
    })
    if (stamp !== epoch) return
    result.value = res.data
    remember(videoInfo.value, res.data)
    resetAnalysis()
    setupExpanded.value = !settings.collapseSetupAfterExtract
    if (settings.autoAnalyzeOverview) {
      analysisType.value = 'overview'
      pendingAutoAnalysis.value = true
      tryPendingAutoAnalysis()
    }
  } catch (e) {
    if (stamp !== epoch) return
    subError.value = e instanceof Error ? e.message : '字幕获取失败，请稍后重试'
  } finally {
    if (stamp === epoch) extracting.value = false
  }
}

function pickText(item: { text?: string; timed?: string }) {
  return showTimestamps.value ? item.timed || '' : item.text || ''
}

const subtitleText = computed(() => {
  const current = result.value
  if (!current) return ''
  if (!current.all) return pickText(current)
  return current.pages
    .map((page) => {
      const head = `【P${page.page} · ${page.part}】`
      return head + '\n' + (page.error ? `（${page.error}）` : pickText(page))
    })
    .join('\n\n')
})

async function copySubtitle() {
  const ok = await copyToClipboard(subtitleText.value)
  if (ok) addToast('success', '已复制字幕')
  else addToast('error', '复制失败')
}

function exportTxt() {
  const current = result.value
  if (!current || !subtitleText.value) return
  const name = current.all ? '全部分P字幕' : '字幕'
  downloadFile(`${current.bvid}-${name}.txt`, subtitleText.value, 'text/plain;charset=utf-8')
}

function exportJson() {
  const current = result.value
  if (!current || current.all) return
  downloadFile(`${current.bvid}-字幕.json`, JSON.stringify(current, null, 2), 'application/json')
}

function startAnalysis() {
  if (
    analysisProvider.value &&
    analysisModel.value &&
    (analysisType.value !== 'custom' || customPrompt.value.trim()) &&
    settings.collapseAnalysisConfigAfterStart
  ) {
    analysisConfigExpanded.value = false
  }
  void runAnalysis()
}

function tryPendingAutoAnalysis() {
  if (
    !pendingAutoAnalysis.value ||
    !result.value ||
    !analysisProvider.value ||
    !analysisModel.value
  ) {
    return
  }
  pendingAutoAnalysis.value = false
  startAnalysis()
}

function applySettings(value: BilibiliSubtitleSettings) {
  Object.assign(settings, value)
  saveBilibiliSubtitleSettings(value)
  showTimestamps.value = value.showTimestampsByDefault
}

function clearAnalysisCache() {
  removeStorage(STORAGE_KEYS.BILI_ANALYSIS_CACHE)
}
</script>

<template>
  <div class="bili-workbench" :class="{ 'has-result': result, 'setup-expanded': setupExpanded }">
    <header class="app-header">
      <button class="back-button" type="button" aria-label="返回首页" @click="goBack">
        <ArrowLeft :size="18" />
      </button>
      <div class="app-identity">
        <span class="app-mark"><Captions :size="22" /></span>
        <h1>B站字幕工作台</h1>
      </div>
      <SettingChoices
        v-if="result"
        class="view-modes"
        label="工作台视图"
        :model-value="visibleMode"
        :options="compact ? mobileModes : desktopModes"
        outlined
        @update:model-value="viewMode = $event"
      />
      <button
        class="settings-button"
        type="button"
        aria-label="打开字幕工作台设置"
        title="工作台设置"
        @click="settingsOpen = true"
      >
        <Settings2 :size="17" />
      </button>
    </header>

    <section class="setup-area">
      <div v-if="result" class="setup-summary">
        <div>
          <img
            v-if="videoInfo?.cover"
            class="poster"
            :src="videoInfo.cover"
            referrerpolicy="no-referrer"
            alt=""
          /><span v-else><Link2 :size="16" /></span>
          <p>
            <strong :title="result.title">{{ result.title }}</strong>
            <small v-if="videoMeta" :title="videoMeta">{{ videoMeta }}</small>
          </p>
        </div>
        <button
          type="button"
          :aria-expanded="setupExpanded"
          @click="setupExpanded = !setupExpanded"
        >
          {{ setupExpanded ? '收起' : '更换视频' }}
          <ChevronUp v-if="setupExpanded" :size="14" />
          <ChevronDown v-else :size="14" />
        </button>
      </div>

      <template v-if="!result || setupExpanded">
        <article class="source-card">
          <div class="panel-heading">
            <span><Link2 :size="18" /></span>
            <h2>提取视频字幕</h2>
            <button type="button" class="setting-link" @click="settingsOpen = true">
              <ShieldCheck :size="16" /> {{ sessdata.trim() ? '凭证已启用' : '登录凭证' }}
            </button>
          </div>

          <form class="source-field" @submit.prevent="parseVideo">
            <input
              v-model="url"
              type="text"
              aria-label="视频链接"
              placeholder="B 站视频链接或 BV 号"
            />
            <button class="primary-action" type="submit" :disabled="parsing || extracting">
              <LoaderCircle v-if="parsing" class="spin" :size="16" />
              <Captions v-else :size="16" />
              {{ parsing ? '解析中…' : '解析视频' }}
            </button>
          </form>

          <p v-if="infoError" class="error-message">{{ infoError }}</p>

          <div v-if="videoInfo && videoInfo.pages.length === 1 && !result" class="source-progress">
            <span><FileText :size="17" /></span>
            <div>
              <strong>{{ videoInfo.title }}</strong>
              <small v-if="extracting">正在自动提取字幕…</small>
              <small v-else>单分P · 已完成视频解析</small>
            </div>
            <button
              v-if="!settings.autoExtractAfterParse && !extracting"
              type="button"
              @click="extractSubtitle"
            >
              生成字幕
            </button>
          </div>
          <p v-if="subError && videoInfo?.pages.length === 1" class="error-message">
            {{ subError }}
            <button type="button" @click="extractSubtitle">重试</button>
          </p>
        </article>

        <section v-if="!videoInfo && archive.length" class="archive">
          <header><strong>最近解析</strong><button @click="clearArchive">清空记录</button></header>
          <button v-for="entry in archive" :key="entry.info.bvid" @click="restore(entry)">
            <Captions :size="17" aria-hidden="true" />
            <span>{{ entry.info.title }}</span>
            <small>{{ entry.info.author || entry.info.bvid }}</small>
          </button>
        </section>
        <section v-if="videoInfo && videoInfo.pages.length > 1" class="page-selection-card">
          <div class="panel-heading compact">
            <span><FileText :size="18" /></span>
            <div>
              <h2>{{ videoInfo.title }}</h2>
              <p>{{ videoInfo.pages.length }} 个分P</p>
            </div>
          </div>

          <div class="page-options">
            <label
              v-for="page in videoInfo.pages"
              :key="page.cid"
              :class="{ active: selMode === page.cid }"
            >
              <input
                type="radio"
                name="pageSel"
                :checked="selMode === page.cid"
                @change="selMode = page.cid"
              />
              <span>P{{ page.page }}</span>
              <strong>{{ page.part }}</strong>
              <small>{{ Math.ceil(page.duration / 60) }} 分钟</small>
            </label>
            <label class="all-pages" :class="{ active: selMode === 'all' }">
              <input
                type="radio"
                name="pageSel"
                :checked="selMode === 'all'"
                @change="selMode = 'all'"
              />
              <span>ALL</span>
              <strong>全部分P</strong>
              <small>{{ videoInfo.pages.length }} 个部分</small>
            </label>
          </div>

          <div class="selection-actions">
            <button
              class="primary-action"
              type="button"
              :disabled="extracting"
              @click="extractSubtitle"
            >
              <LoaderCircle v-if="extracting" class="spin" :size="16" />
              <Captions v-else :size="16" />
              {{ extracting ? '正在生成字幕…' : '生成字幕' }}
            </button>
            <p v-if="subError" class="error-message">{{ subError }}</p>
          </div>
        </section>
      </template>
    </section>

    <SplitPane
      v-if="result"
      class="content-workspace"
      label="调整字幕区宽度"
      :mode="visibleMode"
      :max="63"
    >
      <template #left>
        <article class="transcript-panel">
          <header class="panel-toolbar">
            <h2><TextAlignStart :size="18" />字幕原文</h2>
            <div class="tool-actions">
              <button
                type="button"
                class="tool-button"
                aria-label="显示时间戳"
                title="显示时间戳"
                :aria-pressed="showTimestamps"
                @click="showTimestamps = !showTimestamps"
              >
                <Clock3 :size="16" /><span>时间戳</span>
              </button>
              <SaveToNotebook :title="result.title" :text="subtitleText"
                ><span>存为笔记</span></SaveToNotebook
              >
              <button
                type="button"
                class="tool-button"
                aria-label="复制字幕"
                title="复制字幕"
                :disabled="!subtitleText"
                @click="copySubtitle"
              >
                <Copy :size="16" /><span>{{ result.all ? '复制全部' : '复制' }}</span>
              </button>
              <ActionMenu v-if="!result.all" label="导出字幕">
                <template #icon
                  ><Download :size="16" /><span>导出</span><ChevronDown :size="13"
                /></template>
                <button type="button" @click="exportTxt"><FileText :size="16" />导出 TXT</button>
                <button type="button" @click="exportJson"><Braces :size="16" />导出 JSON</button>
              </ActionMenu>
              <button
                v-else
                type="button"
                class="tool-button"
                title="导出全部分P TXT"
                aria-label="导出全部分P TXT"
                @click="exportTxt"
              >
                <Download :size="16" /><span>导出 TXT</span>
              </button>
            </div>
          </header>
          <TranscriptReader :result="result" :timed="showTimestamps" />
        </article>
      </template>
      <template #right>
        <aside class="analysis-panel">
          <header class="panel-toolbar">
            <h2><Sparkles :size="18" />分析与追问</h2>
            <div class="tool-actions">
              <template v-if="analysisResults.length && !analyzing">
                <button
                  type="button"
                  class="tool-button"
                  aria-label="复制分析"
                  title="复制分析"
                  @click="copyAnalysis"
                >
                  <Copy :size="16" /><span>复制</span>
                </button>
                <ActionMenu label="导出分析">
                  <template #icon
                    ><Download :size="16" /><span>导出</span><ChevronDown :size="13"
                  /></template>
                  <button type="button" @click="exportAnalysisMarkdown">
                    <FileText :size="16" />导出 Markdown
                  </button>
                  <button type="button" @click="exportAnalysisJson">
                    <Braces :size="16" />导出 JSON
                  </button>
                </ActionMenu>
              </template>
              <button v-if="!analyzing" class="primary-action" type="button" @click="startAnalysis">
                {{ analysisResults.length ? '重新分析' : '开始分析' }}
              </button>
              <template v-else>
                <small>{{ analysisDone }}/{{ analysisTotal }}</small>
                <button class="cancel-action" type="button" @click="cancelAnalysis">取消</button>
              </template>
            </div>
          </header>
          <div class="analysis-config">
            <div class="analysis-types" role="group" aria-label="分析类型">
              <button
                v-for="item in analysisTypes"
                :key="item.value"
                type="button"
                :aria-pressed="analysisType === item.value"
                @click="analysisType = item.value"
              >
                {{ item.label }}
                <span v-if="analysisResultCounts[item.value]">{{
                  analysisResultCounts[item.value]
                }}</span>
              </button>
            </div>
            <div class="analysis-models" :class="{ collapsed: !analysisConfigExpanded }">
              <template v-if="analysisConfigExpanded">
                <CustomSelect
                  v-model="analysisProvider"
                  :options="analysisProviderOptions"
                  aria-label="模型平台"
                  placeholder="选择平台"
                  size="sm"
                  block
                  @change="selectAnalysisProvider"
                />
                <CustomSelect
                  v-model="analysisModel"
                  :options="analysisModelOptions"
                  aria-label="分析模型"
                  placeholder="选择模型"
                  size="sm"
                  searchable
                  block
                />
              </template>
              <button
                class="model-config-toggle"
                type="button"
                :aria-expanded="analysisConfigExpanded"
                :aria-label="analysisConfigExpanded ? '收起模型设置' : '展开模型设置'"
                :title="analysisConfigExpanded ? '收起模型设置' : '展开模型设置'"
                @click="analysisConfigExpanded = !analysisConfigExpanded"
              >
                <ChevronUp v-if="analysisConfigExpanded" :size="16" />
                <template v-else>
                  <span>{{ selectedProviderLabel }} · {{ selectedModelLabel }}</span>
                  <ChevronDown :size="16" />
                </template>
              </button>
            </div>
            <textarea
              v-if="analysisType === 'custom'"
              v-model="customPrompt"
              class="custom-prompt"
              maxlength="1000"
              aria-label="自定义分析要求"
              placeholder="自定义分析要求"
            />

            <div v-if="analyzing" class="analysis-progress">
              <i
                :style="{
                  width: analysisTotal ? (analysisDone / analysisTotal) * 100 + '%' : '0%',
                }"
              ></i>
            </div>
            <p v-if="analysisError" class="error-message">
              {{ analysisError }}
              <button v-if="!analyzing" type="button" @click="runAnalysis(true)">
                重试未完成项
              </button>
            </p>
          </div>

          <div class="analysis-scroll">
            <div v-if="!analysisResults.length && analyzing" class="streaming-empty">
              <LoaderCircle class="spin" :size="22" />
              <strong>{{ analysisStatus || '正在准备分析…' }}</strong>
            </div>
            <EmptyState v-else-if="!analysisResults.length" :icon="Sparkles" title="暂无分析结果" />

            <article
              v-for="{ item, markdown, heading } in analysisCards"
              :key="item.id"
              class="analysis-result"
            >
              <header>
                <div>
                  <strong v-if="heading">{{ heading }}</strong>
                  <small v-if="item.streaming" class="streaming-label">
                    <LoaderCircle class="spin" :size="11" /> 正在生成
                  </small>
                  <small v-else>{{ item.model }} · {{ item.chunkCount }} 个分块</small>
                </div>
                <span v-if="item.cached">缓存结果</span>
              </header>
              <div
                class="analysis-content"
                :class="{ 'mind-map': analysisType === 'mindmap' && !item.streaming }"
              >
                <MarkdownView v-if="item.content" :content="markdown" :streaming="item.streaming" />
                <p v-else-if="item.streaming" class="stream-preparing">
                  {{ analysisStatus || '正在连接 AI…' }}
                </p>
                <i
                  v-if="item.streaming && item.content"
                  class="stream-cursor"
                  aria-hidden="true"
                ></i>
              </div>
              <p v-if="item.error" class="error-message" role="status">{{ item.error }}</p>
              <div v-if="item.content && !item.streaming && !item.error" class="content-actions">
                <SaveToNotebook :title="item.title" :text="markdown">保存笔记</SaveToNotebook>
                <button
                  @click="
                    sendToApp(router, { tool: 'chat', text: item.title + '\n\n' + item.content })
                  "
                >
                  继续对话
                </button>
              </div>
              <AnalysisFollowUp
                v-if="item.content && !item.streaming && !item.error"
                :thread="analysisThreadFor(item.id)"
                @ask="askAnalysisQuestion(item, $event)"
              />
            </article>
          </div>
        </aside>
      </template>
    </SplitPane>

    <BilibiliSettingsDrawer
      v-if="settingsOpen"
      v-model:open="settingsOpen"
      :settings="settings"
      @save="applySettings"
      @clear-cache="clearAnalysisCache"
    >
      <BilibiliCredentialPanel
        v-model="sessdata"
        :saved="credentialSaved"
        :has-stored-credential="Boolean(savedSessdata)"
        @save="saveSessdata"
        @clear="clearSessdata"
      />
    </BilibiliSettingsDrawer>
  </div>
</template>

<style scoped>
.bili-workbench {
  width: min(1440px, 100% - 32px);
  min-height: 100%;
  margin: 0 auto;
  padding: 20px 0 40px;
  color: var(--text-body);
}
.bili-workbench.has-result {
  display: grid;
  height: 100%;
  min-height: 520px;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto minmax(0, 1fr);
  gap: 12px;
  padding-block: 14px;
}
.bili-workbench.has-result.setup-expanded {
  height: auto;
  grid-template-rows: auto auto max(480px, 70dvh);
}

button,
input,
textarea {
  font: inherit;
}

button:focus-visible,
input:focus-visible,
textarea:focus-visible {
  outline: 3px solid rgba(var(--accent-rgb), 0.2);
  outline-offset: 2px;
}

.app-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.back-button,
.settings-button {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  flex: none;
  border: 1px solid var(--border-light);
  border-radius: 10px;
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
  box-shadow: var(--shadow-xs);
}
.back-button:hover,
.settings-button:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}

.app-identity {
  display: flex;
  margin-right: auto;
  min-width: 0;
  align-items: center;
  gap: 11px;
}

.app-mark {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 13px;
  background: linear-gradient(145deg, var(--accent), var(--accent-strong));
  color: var(--accent-contrast);
  box-shadow: var(--shadow-brand-md);
}

.app-identity h1 {
  margin: 0;
  color: var(--text-primary);
  font-size: var(--font-size-heading);
  letter-spacing: -0.025em;
}

.setup-area {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.bili-workbench:not(.has-result) .setup-area {
  max-width: 760px;
  margin: clamp(24px, 12vh, 130px) auto 0;
}
.bili-workbench:not(.has-result) .source-card {
  padding: clamp(16px, 3vw, 32px);
  gap: 20px;
}
.poster {
  width: 72px;
  height: 42px;
  flex: none;
  object-fit: cover;
  border-radius: 7px;
}
.setup-summary {
  display: flex;
  min-height: 46px;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 14px;
  border: 1px solid var(--border-light);
  border-radius: 12px;
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
}

.setup-summary > div {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 9px;
}

.setup-summary > div > span {
  display: grid;
  width: 30px;
  height: 30px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 9px;
  background: var(--accent-bg);
  color: var(--accent-text);
}

.setup-summary p {
  display: grid;
  min-width: 0;
  gap: 1px;
  margin: 0;
}

.setup-summary strong,
.setup-summary small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.setup-summary strong {
  color: var(--text-primary);
  font-size: var(--font-size-body);
}
.setup-summary small {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}

.setup-summary > button {
  display: inline-flex;
  min-height: 30px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0 9px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
  font-size: var(--font-size-meta);
  font-weight: 700;
}

.setup-summary > button:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}

.source-card,
.page-selection-card,
.content-workspace {
  border: 1px solid var(--border-light);
  border-radius: var(--radius-lg);
  background: var(--bg-card);
  box-shadow: var(--shadow-sm);
}

.source-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 10px;
  padding: 14px;
}

.panel-heading {
  display: flex;
  align-items: center;
  gap: 10px;
}

.panel-heading > span {
  display: grid;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 10px;
  background: var(--accent-bg);
  color: var(--accent-text);
}

.panel-heading h2 {
  margin: 0;
  color: var(--text-primary);
  font-size: var(--font-size-body-lg);
}

.panel-heading p {
  margin: 4px 0 0;
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
}

.panel-heading.compact h2 {
  font-size: var(--font-size-body);
}

.setting-link,
.archive button {
  display: flex;
  align-items: center;
  gap: 6px;
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  font-size: var(--font-size-small);
}
.setting-link {
  margin-left: auto;
  white-space: nowrap;
}
.setting-link:hover,
.archive button:hover {
  color: var(--accent-text);
}
.archive {
  padding: 12px 4px;
}
.archive header,
.archive > button {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px;
  width: 100%;
  font-size: var(--font-size-body);
}
.archive > button {
  border-bottom: 1px solid var(--border-light);
  text-align: left;
}
.archive > button:hover {
  background: var(--accent-bg);
}
.archive > button span {
  flex: 1;
}
.archive small {
  max-width: 32%;
  color: var(--text-muted);
}
.archive > button span,
.archive small {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.source-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
}
.source-field input {
  box-sizing: border-box;
  width: 100%;
  height: 40px;
  padding: 0 13px;
  border: 1px solid var(--border);
  border-radius: 11px;
  outline: 0;
  background: var(--bg-input);
  color: var(--text-primary);
  font-size: var(--font-size-control);
}

.source-field input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1);
}

.selection-actions,
.content-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.primary-action {
  display: inline-flex;
  min-height: 38px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 14px;
  border: 0;
  border-radius: 9px;
  background: linear-gradient(135deg, var(--accent), var(--accent-strong));
  color: var(--accent-contrast);
  cursor: pointer;
  font-size: var(--font-size-small);
  font-weight: 750;
  box-shadow: var(--shadow-brand-sm);
}

.primary-action:disabled {
  opacity: 0.58;
  cursor: default;
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.error-message {
  margin: 0;
  padding: 9px 11px;
  border-radius: 9px;
  background: var(--danger-bg);
  color: var(--danger-text);
  font-size: var(--font-size-meta);
  line-height: 1.55;
}

.error-message button {
  margin-left: 6px;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-weight: 700;
  text-decoration: underline;
}

.source-progress {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 11px 12px;
  border-radius: 10px;
  background: var(--bg-subtle);
}

.source-progress > span {
  color: var(--accent-text);
}

.source-progress > div {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.source-progress strong {
  overflow: hidden;
  color: var(--text-primary);
  font-size: var(--font-size-meta);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.source-progress small {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}

.source-progress > button {
  min-height: 30px;
  flex: 0 0 auto;
  margin-left: auto;
  padding: 0 10px;
  border: 1px solid var(--accent);
  border-radius: 8px;
  background: var(--accent-bg);
  color: var(--accent-text);
  cursor: pointer;
  font-size: var(--font-size-meta);
  font-weight: 700;
}

.page-selection-card {
  display: grid;
  gap: 15px;
  padding: 18px 20px;
}

.page-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px;
}

.page-options label {
  display: grid;
  min-width: 0;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 7px;
  padding: 10px 11px;
  border: 1px solid var(--border-light);
  border-radius: 10px;
  background: var(--bg-subtle);
  cursor: pointer;
}

.page-options label.active {
  border-color: var(--accent);
  background: var(--accent-bg);
}

.page-options input {
  position: absolute;
  opacity: 0;
}

.page-options label > span {
  display: grid;
  min-width: 32px;
  height: 25px;
  place-items: center;
  border-radius: 7px;
  background: var(--bg-card);
  color: var(--accent-text);
  font-size: var(--font-size-meta);
  font-weight: 800;
}

.page-options strong {
  overflow: hidden;
  color: var(--text-primary);
  font-size: var(--font-size-meta);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.page-options small {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}

.content-workspace {
  overflow: hidden;
}
.transcript-panel,
.analysis-panel {
  container-type: inline-size;
  display: grid;
  min-height: 0;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  padding: 14px 18px;
  gap: 12px;
  width: min(100%, 960px);
  justify-self: center;
}
.analysis-panel {
  grid-template-rows: auto minmax(0, max-content) minmax(90px, 1fr);
}
.panel-toolbar,
.panel-toolbar h2,
.tool-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}
.panel-toolbar {
  justify-content: space-between;
  min-height: 34px;
}
.panel-toolbar h2 {
  color: var(--text-primary);
  font-size: var(--font-size-title);
}
.panel-toolbar h2 svg {
  color: var(--accent-text);
}
.tool-actions {
  gap: 3px;
}
.tool-button,
.tool-actions :deep(.trigger),
.tool-actions :deep(.note-action),
.model-config-toggle,
.cancel-action,
.content-actions button {
  display: inline-flex;
  min-height: 32px;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  font-size: var(--font-size-small);
  font-weight: 500;
}
.tool-button[aria-pressed='true'] {
  background: color-mix(in srgb, var(--accent) 12%, var(--bg-card));
  color: var(--accent-text);
}
.tool-button:enabled:hover,
.tool-actions :deep(.note-action:enabled:hover),
.model-config-toggle:hover,
.content-actions button:hover {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.tool-actions .primary-action {
  min-height: 32px;
  margin-left: 4px;
}
.cancel-action {
  color: var(--danger-text);
  background: var(--danger-bg);
}
@container (max-width: 440px) {
  .tool-actions span {
    display: none;
  }
  .panel-toolbar h2 {
    font-size: var(--font-size-body);
    gap: 5px;
  }
  .tool-actions .primary-action {
    padding-inline: 9px;
  }
}
@container (max-width: 295px) {
  .panel-toolbar h2 svg {
    display: none;
  }
  .tool-actions {
    gap: 0;
  }
}

.analysis-config {
  display: grid;
  min-height: 0;
  max-height: max(200px, 48dvh);
  overflow-y: auto;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
}
.analysis-types {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2px;
  padding: 3px;
  border-radius: 10px;
  background: var(--bg-subtle);
}
.analysis-types button {
  display: inline-flex;
  min-height: 30px;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  font-size: var(--font-size-small);
  font-weight: 550;
  white-space: nowrap;
}
.analysis-types button:hover {
  color: var(--accent-text);
}
.analysis-types button[aria-pressed='true'] {
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
  color: var(--accent-text);
}
.analysis-types button span {
  min-width: 16px;
  padding: 0 4px;
  border-radius: var(--radius-pill);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: var(--font-size-meta);
}
@container (max-width: 345px) {
  .analysis-types button span {
    min-width: 5px;
    width: 5px;
    height: 5px;
    overflow: hidden;
    background: var(--accent);
    color: transparent;
    padding: 0;
  }
}

.analysis-models {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr) auto;
  gap: 8px;
}
.analysis-models.collapsed {
  grid-template-columns: minmax(0, 1fr);
}
.collapsed .model-config-toggle {
  justify-content: space-between;
  background: var(--bg-subtle);
}
.model-config-toggle span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.analysis-scroll {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
}
.analysis-scroll > :only-child:not(.analysis-result) {
  min-height: 100%;
}
.streaming-empty {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-body);
}

.mind-map :deep(ul) {
  padding: 0;
  margin: 0;
  list-style: none;
}
.mind-map :deep(li) {
  position: relative;
  padding: 6px 0 0;
  font-weight: 500;
  color: var(--text-primary);
}
.mind-map :deep(.markdown-body > ul > li) {
  font-weight: 700;
  color: var(--accent-text);
}
.mind-map :deep(li > ul) {
  margin-left: 7px;
  padding-left: 18px;
  border-left: 2px solid var(--border-light);
}
.mind-map :deep(li li) {
  margin: 9px 0;
  padding: 7px 11px;
  border-radius: var(--radius-sm);
  background: var(--accent-bg);
}
.mind-map :deep(li li li) {
  background: var(--bg-card);
  color: var(--text-body);
  font-weight: 400;
}
.mind-map :deep(li li::before) {
  content: '';
  position: absolute;
  left: -18px;
  top: 17px;
  width: 18px;
  height: 2px;
  background: var(--border-light);
}
.custom-prompt {
  box-sizing: border-box;
  width: 100%;
  min-height: 72px;
  max-height: min(24dvh, 200px);
  resize: vertical;
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: 9px;
  outline: 0;
  background: var(--bg-input);
  color: var(--text-primary);
  font-size: var(--font-size-meta);
}

.analysis-progress {
  height: 3px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--border-light);
}

.analysis-progress i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent), var(--accent-strong));
  transition: width 0.2s ease;
}

.streaming-empty svg {
  color: var(--accent-text);
}

.streaming-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--accent-text) !important;
}

.stream-preparing {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}

.stream-cursor {
  display: inline-block;
  width: 2px;
  height: 1em;
  margin-left: 2px;
  background: var(--accent);
  vertical-align: -0.12em;
  animation: stream-blink 0.8s steps(1) infinite;
}

@keyframes stream-blink {
  50% {
    opacity: 0;
  }
}

.analysis-result + .analysis-result {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid var(--border-light);
}
.content-actions {
  margin-block: 12px;
}
.content-actions button {
  border: 1px solid var(--border-light);
}

.analysis-result > header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border-light);
}

.analysis-result > header > div {
  display: grid;
  min-width: 0;
  gap: 3px;
}

.analysis-result > header strong {
  overflow: hidden;
  color: var(--text-primary);
  font-size: var(--font-size-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.analysis-result > header small {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}

.analysis-result > header > span {
  flex: 0 0 auto;
  padding: 3px 6px;
  border-radius: 6px;
  background: var(--success-bg);
  color: var(--success-text);
  font-size: var(--font-size-meta);
  font-weight: 700;
}

.analysis-content {
  padding: 4px 3px 2px;
}
.analysis-scroll :deep(.follow-up-thread) {
  max-height: none;
  overflow: visible;
}

@media (max-width: 960px) {
  .bili-workbench,
  .bili-workbench.has-result {
    width: calc(100% - 20px);
    padding-block: 10px;
    gap: 8px;
  }
  .transcript-panel,
  .analysis-panel {
    padding: 10px 12px;
    gap: 10px;
  }
  .setup-summary {
    padding: 8px 10px;
    gap: 8px;
  }
}

@media (max-width: 560px) {
  .app-header {
    gap: 6px;
  }
  .app-mark,
  .setup-summary > div > span {
    display: none;
  }
  .app-identity h1 {
    font-size: var(--font-size-title);
    white-space: nowrap;
  }
  .view-modes :deep(button) {
    min-width: 44px;
    padding-inline: 8px;
  }
  .setup-summary strong {
    white-space: normal;
    display: -webkit-box;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
  .poster {
    width: 52px;
    height: 34px;
  }
  .source-field {
    grid-template-columns: minmax(0, 1fr);
  }
  .bili-workbench:not(.has-result) .setup-area {
    margin-top: 28px;
  }
}
</style>
