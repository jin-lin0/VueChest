<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStockStore } from '@/stores/stock'
import { STOCK_COLORS } from './config'
import { debounce } from '@/utils/common'
import { formatLargeNumber } from './research'
import { buildResearchDecision, type DecisionSummary } from './decision'
import { QUICK_DISCOVER as DISCOVER_QUICK_ENTRIES } from './westock-discover'
import { useToast } from '@/composables/useToast'
import { finiteOrNull, formatPrice } from './data-quality'
import {
  resolveInstrument,
  instrumentKey,
  type InstrumentInput,
  type SearchResult,
  type KlinePeriod,
} from './model'
import {
  ArrowLeft,
  BookOpen,
  Search,
  ChartCandlestick,
  Globe,
  Star,
  ChartNoAxesCombined,
  NotebookPen,
  RefreshCw,
  ChevronRight,
} from '@lucide/vue'
import { getStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { copyToClipboard } from '@/utils/clipboard'
import { marketClock } from './market-time'

defineOptions({ name: 'StockResearchWorkspace' })

const sections = [
  {
    name: '市场',
    icon: Globe,
    panels: [
      { id: 'market', label: '大盘行情' },
      { id: 'westockDiscover', label: '选股发现' },
    ],
  },
  { name: '自选', icon: Star, panels: [{ id: 'watchlist', label: '自选观察' }] },
  {
    name: '个股',
    icon: ChartCandlestick,
    panels: [
      { id: 'overview', label: '行情研判' },
      { id: 'financials', label: '财务数据' },
      { id: 'notices', label: '公司公告' },
      { id: 'westockStock', label: '深度研究' },
    ],
  },
  {
    name: '分析',
    icon: ChartNoAxesCombined,
    panels: [
      { id: 'compare', label: '股票对比' },
      { id: 'backtest', label: '策略回测' },
    ],
  },
  {
    name: '我的',
    icon: NotebookPen,
    panels: [
      { id: 'portfolio', label: '模拟持仓' },
      { id: 'journal', label: '研究笔记' },
    ],
  },
] as const
type Section = (typeof sections)[number]
type ResearchPanel = Section['panels'][number]['id']
const panelIds = new Set<ResearchPanel>(
  sections.flatMap((section) => section.panels.map((p) => p.id)),
)
const PERIODS: KlinePeriod[] = ['day', 'week', 'month']
const previous = getStorage<{ panel: ResearchPanel; period: KlinePeriod; code: string }>(
  STORAGE_KEYS.STOCK_VIEW,
)
const activePanel = ref<ResearchPanel>('market')
const activePeriod = ref<KlinePeriod>(
  previous && PERIODS.includes(previous.period) ? previous.period : 'day',
)
const section = computed(
  () => sections.find((s) => s.panels.some((p) => p.id === activePanel.value))!,
)
const lastPanel = new Map<string, ResearchPanel>()
watch(activePanel, (id) => lastPanel.set(section.value.name, id))
function navigate(item: Section) {
  activePanel.value = lastPanel.get(item.name) || item.panels[0].id
}
const WatchlistPanel = defineAsyncComponent(() => import('./components/WatchlistPanel.vue'))
const router = useRouter()
const route = useRoute()
const stock = useStockStore()
const { addToast } = useToast()
const OverviewPanel = defineAsyncComponent(() => import('./components/OverviewPanel.vue'))
const PortfolioPanel = defineAsyncComponent(() => import('./components/PortfolioPanel.vue'))
const ComparePanel = defineAsyncComponent(() => import('./components/ComparePanel.vue'))
const BacktestPanel = defineAsyncComponent(() => import('./components/BacktestPanel.vue'))
const JournalPanel = defineAsyncComponent(() => import('./components/JournalPanel.vue'))
const WestockStockPanel = defineAsyncComponent(() => import('./components/WestockStockPanel.vue'))
const WestockDiscoverPanel = defineAsyncComponent(
  () => import('./components/WestockDiscoverPanel.vue'),
)

let portfolioRefreshTimer: ReturnType<typeof setInterval> | null = null

const quote = computed(() => stock.researchSummary)
const currentPrice = computed(() => finiteOrNull(stock.result?.close) ?? quote.value?.price ?? null)
const changePercent = computed(
  () => stock.result?.changePercent ?? quote.value?.changePercent ?? null,
)

const researchDecision = computed<DecisionSummary>(() =>
  buildResearchDecision({
    technical: stock.technicalSnapshot,
    valuation: quote.value,
    technicalPrice: finiteOrNull(stock.completedResearchData.at(-1)?.close),
    technicalVolatility: stock.technicalSnapshot?.volatility20 ?? null,
    support: stock.technicalSnapshot?.support ?? null,
    resistance: stock.technicalSnapshot?.resistance ?? null,
    klineLength: stock.completedResearchData.length,
    asOfDate: marketClock(new Date(stock.marketNow)).date,
  }),
)

/** 选股预设通过 URL query 传递，支持异步面板加载、刷新和分享。 */
const QUICK_DISCOVER = DISCOVER_QUICK_ENTRIES

/** 跳到选股发现并预选一个条件（走 query，保证异步面板能收到）。 */
function openDiscover(id: string) {
  router.push({
    path: '/stock',
    query: { panel: 'westockDiscover', preset: id, command: String(Date.now()) },
  })
}

const debouncedSearch = debounce(() => {
  if (stock.searchQuery.trim()) stock.searchStocks(stock.searchQuery)
  else stock.clearSearch()
}, 260)

function formatPercent(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '--'
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`
}

function hideSearchResults(event: FocusEvent) {
  if (event.relatedTarget instanceof Element && event.relatedTarget.closest('.search-card')) return
  window.setTimeout(() => {
    stock.showSearchResults = false
  }, 160)
}

// ── 搜索框键盘操作 ────────────────────────────────────────────
// 输入即出结果，但原先只能点鼠标或按回车打开第一条；候选多时效率很低。
// 这里补齐 ↑↓ 选择、Enter 打开当前项、Esc 收起，以及页面级 `/` 聚焦。
const addition = ref<SearchResult | null>(null)
const comparing = computed(() => activePanel.value === 'compare')
function selectSymbol(input: InstrumentInput) {
  if (comparing.value) {
    try {
      addition.value = resolveInstrument(input)
    } catch {
      addToast('warning', '无效的标的代码')
    }
    return
  }
  return openStock(input)
}
const searchInput = ref<HTMLInputElement | null>(null)
const searchActiveIndex = ref(-1)

watch(
  () => stock.searchResults,
  () => {
    searchActiveIndex.value = -1
  },
)

function closeSearchResults() {
  stock.showSearchResults = false
  searchActiveIndex.value = -1
}

function moveSearchActive(delta: number) {
  const total = stock.searchResults.length
  if (!total) return
  stock.showSearchResults = true
  // 还没选中任何项时：↓ 从第一条开始，↑ 直接落到最后一条
  if (searchActiveIndex.value < 0) {
    searchActiveIndex.value = delta > 0 ? 0 : total - 1
    return
  }
  searchActiveIndex.value = (searchActiveIndex.value + delta + total) % total
}

async function chooseActiveSearchResult() {
  const active = stock.searchResults[searchActiveIndex.value]
  if (active) {
    await chooseSearchResult(active)
    searchActiveIndex.value = -1
    return
  }
  await runSearch()
}

/** `/` 聚焦搜索、Esc 收起结果；在输入控件内不劫持按键。 */
function onGlobalShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return
  if (event.key === 'Escape') {
    closeSearchResults()
    return
  }
  const target = event.target as HTMLElement | null
  const typing =
    !!target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable)
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === '/') {
    event.preventDefault()
    searchInput.value?.focus()
    searchInput.value?.select()
  }
}

async function openStock(
  code: InstrumentInput,
  preservePanel = ['financials', 'notices', 'westockStock', 'journal', 'backtest'].includes(
    activePanel.value,
  ),
) {
  if (!preservePanel) activePanel.value = 'overview'
  await stock.loadStock(code, activePeriod.value)
}
function openResearch(code: string) {
  return openStock(code, false)
}
const summary = computed(() => {
  let rising = 0,
    falling = 0,
    flat = 0
  for (const item of stock.favoritesData) {
    if (item.changePercent == null) continue
    if (item.changePercent > 0) rising++
    else if (item.changePercent < 0) falling++
    else flat++
  }
  return { rising, falling, flat }
})
const noted = computed(() => Object.values(stock.snapshots).sort((a, b) => b.savedAt - a.savedAt))
function openNote(symbol: string) {
  activePanel.value = 'journal'
  if (stock.formattedCode !== symbol || !stock.result) void openStock(symbol, true)
}
let routeCommandsReady = false
let applyingRoute = 0
async function applyRouteCommand(restore = false) {
  if (!routeCommandsReady) return
  const query = route.query
  const empty = restore && !query.panel && !query.code && !query.period
  const requested = (empty ? previous?.panel : query.panel) as ResearchPanel
  const panel = panelIds.has(requested) ? requested : null
  const period = query.period as KlinePeriod
  const code = typeof query.code === 'string' ? query.code : (restore ? previous?.code : '') || ''
  const valid = /^(sh|sz)\d{6}$/i.test(code)
  applyingRoute++
  try {
    if (PERIODS.includes(period)) activePeriod.value = period
    if (panel) activePanel.value = panel
    else if (valid) activePanel.value = 'overview'
    if (
      valid &&
      (code.toLowerCase() !== stock.formattedCode ||
        activePeriod.value !== stock.klinePeriod ||
        (!stock.isLoading && !stock.result && restore))
    ) {
      await stock.loadStock(code, activePeriod.value)
    }
  } finally {
    applyingRoute--
    if (!applyingRoute) syncRouteState()
  }
}
/**
 * 把当前工作台状态写回 URL。
 * 刷新、分享链接、浏览器前进后退都能回到同一只股票、同一个面板和周期；
 * 用 replace 而非 push，避免切面板时把历史记录塞满。
 *
 * preset / command 是一次性意图：离开选股页就清掉，防止以后再次进入时
 * 被旧条件覆盖。仍停留在选股页时保留，交给面板消费。
 */
function syncRouteState() {
  if (applyingRoute || !routeCommandsReady) return
  setStorage(STORAGE_KEYS.STOCK_VIEW, {
    panel: activePanel.value,
    period: activePeriod.value,
    code: stock.formattedCode,
  })
  const query: Record<string, string> = {}
  for (const [key, value] of Object.entries(route.query)) {
    if (typeof value === 'string' && key !== 'command' && key !== 'preset') query[key] = value
  }
  if (activePanel.value === 'westockDiscover') {
    if (typeof route.query.preset === 'string') query.preset = route.query.preset
    if (typeof route.query.command === 'string') query.command = route.query.command
  }
  if (stock.formattedCode) query.code = stock.formattedCode
  else delete query.code
  query.panel = activePanel.value
  query.period = activePeriod.value

  const dirty =
    query.code !== route.query.code ||
    query.panel !== route.query.panel ||
    query.period !== route.query.period ||
    query.preset !== route.query.preset ||
    query.command !== route.query.command
  if (!dirty) return
  void router.replace({ path: '/stock', query })
}

watch([activePanel, activePeriod, () => stock.formattedCode], syncRouteState)

async function chooseSearchResult(item: SearchResult) {
  stock.clearSearch()
  await selectSymbol(item)
}

async function runSearch() {
  const raw = stock.searchQuery.trim()
  if (/^(sh|sz)\d{6}$/i.test(raw)) {
    stock.clearSearch()
    await selectSymbol(raw)
    return
  }
  await stock.searchStocks(raw)
  if (stock.searchQuery.trim() !== raw) return
  if (stock.searchResults[0]) await chooseSearchResult(stock.searchResults[0])
}

async function copyResearchCard() {
  if (!stock.result) return
  const tech = stock.technicalSnapshot
  const decision = researchDecision.value
  const summary = [
    `${stock.result.name}（${stock.formattedCode}）`,
    `现价：${formatPrice(currentPrice.value, stock.pricePrecision)}，涨跌：${formatPercent(changePercent.value)}`,
    tech ? `技术状态：${tech.trendLabel}（${tech.score}/100）` : '',
    tech?.support ? `20日支撑/压力：${tech.support} / ${tech.resistance}` : '',
    `行情研判：${decision.label}（${decision.score}/100，基于日线技术与腾讯估值）`,
    `数据充分程度：${decision.dataAdequacy}（不代表预测胜率）`,
    `行情时间：${stock.result.asOf || '未知'}；技术日线截至 ${stock.completedResearchData.at(-1)?.date || '未知'}`,
    `技术与估值数据覆盖率：${decision.dataCoverage}%`,
    decision.missingData.length ? `缺失项：${decision.missingData.join('；')}` : '',
    decision.highlights.length ? `利好要点：${decision.highlights.join('；')}` : '',
    decision.watchItems.length ? `关键触发：${decision.watchItems.join('；')}` : '',
    decision.risks.length ? `风险提示：${decision.risks.join('；')}` : '',
    '数据仅供研究记录，不构成投资建议。',
  ]
    .filter(Boolean)
    .join('\n')
  if (await copyToClipboard(summary)) addToast('success', '研究卡片已复制')
  else addToast('error', '复制失败')
}

function refreshVisibleData() {
  if (document.hidden) return
  void stock.refreshData()
}

onMounted(() => {
  routeCommandsReady = true
  void applyRouteCommand(true)
  void stock.refreshData()
  portfolioRefreshTimer = setInterval(refreshVisibleData, 60_000)
  document.addEventListener('visibilitychange', refreshVisibleData)
  window.addEventListener('keydown', onGlobalShortcut)
})
onUnmounted(() => {
  routeCommandsReady = false
  if (portfolioRefreshTimer) clearInterval(portfolioRefreshTimer)
  document.removeEventListener('visibilitychange', refreshVisibleData)
  window.removeEventListener('keydown', onGlobalShortcut)
})

watch(
  () => stock.alerts.map((alert) => (alert.triggeredAt ? alert.id : '')).filter(Boolean),
  (ids, previous) => {
    const old = new Set(previous)
    for (const id of ids) {
      if (old.has(id)) continue
      const alert = stock.alerts.find((item) => item.id === id)
      if (alert)
        addToast(
          'info',
          `价格提醒：${alert.name} ${alert.direction === 'above' ? '达到' : '低于'} ¥${formatPrice(alert.target)}`,
        )
    }
  },
)

watch(
  () => [
    route.query.code,
    route.query.panel,
    route.query.period,
    route.query.preset,
    route.query.command,
  ],
  () => void applyRouteCommand(),
)
</script>
<template>
  <div
    class="research-page"
    :style="{ '--stock-up': STOCK_COLORS.UP, '--stock-down': STOCK_COLORS.DOWN }"
  >
    <header class="research-header">
      <div class="top">
        <button title="返回工作台" @click="router.push('/')"><ArrowLeft :size="19" /></button>
        <strong class="brand">股票研究</strong>
        <nav aria-label="股票研究导航" class="sections">
          <button
            v-for="item in sections"
            :key="item.name"
            :aria-current="section === item ? 'page' : undefined"
            @click="navigate(item)"
          >
            <component :is="item.icon" :size="17" />{{ item.name }}
          </button>
        </nav>
        <section class="search-card" @focusout="hideSearchResults">
          <div class="stock-search">
            <Search :size="17" />
            <input
              ref="searchInput"
              v-model="stock.searchQuery"
              type="search"
              :placeholder="comparing ? '添加对比标的' : '股票名称或代码'"
              aria-label="搜索股票"
              @input="debouncedSearch"
              @focus="stock.showSearchResults = true"
              @keydown.down.prevent="moveSearchActive(1)"
              @keydown.up.prevent="moveSearchActive(-1)"
              @keydown.esc.prevent="closeSearchResults"
              @keydown.enter.prevent="chooseActiveSearchResult"
            />
            <button type="button" :disabled="stock.isSearching" @click="runSearch">
              {{ stock.isSearching ? '···' : comparing ? '添加' : '查询' }}
            </button>
          </div>
          <div v-if="stock.showSearchResults && stock.searchResults.length" class="search-results">
            <button
              v-for="(item, index) in stock.searchResults"
              :key="item.symbol"
              type="button"
              :class="{ active: index === searchActiveIndex }"
              @mouseenter="searchActiveIndex = index"
              @click="chooseSearchResult(item)"
            >
              <span
                ><strong>{{ item.name }}</strong
                ><small>{{ item.code }}</small></span
              >
              <b
                >{{ item.market === 'sh' ? '沪' : '深' }} ·
                {{ item.type === 'index' ? '指数' : item.type === 'fund' ? '基金' : '股票' }}</b
              >
            </button>
          </div>
        </section>

        <button title="知识中心" @click="router.push('/stock/knowledge')">
          <BookOpen :size="17" /><span class="knowledge">知识中心</span>
        </button>
      </div>
    </header>
    <main class="research-shell" :class="{ full: activePanel === 'watchlist' }">
      <aside v-if="activePanel !== 'watchlist'" class="research-sidebar">
        <WatchlistPanel
          compact
          @open="selectSymbol"
          @manage="activePanel = 'watchlist'"
          @search="searchInput?.focus()"
        />
        <section v-if="stock.recentStocks.length" class="sidebar-card recent-card">
          <div class="sidebar-heading">
            <strong>最近研究</strong><small>{{ stock.recentStocks.length }}</small>
          </div>
          <div class="recent-list">
            <button
              v-for="item in stock.recentStocks.slice(0, 6)"
              :key="instrumentKey(item)"
              type="button"
              :class="{ active: stock.formattedCode === instrumentKey(item) }"
              @click="selectSymbol(item)"
            >
              <span>{{ item.name }}</span
              ><small>{{ item.code }}</small>
            </button>
          </div>
        </section>
      </aside>
      <section class="research-content">
        <nav v-if="section.panels.length > 1" class="workspace-tabs" aria-label="工作台视图">
          <button
            v-for="item in section.panels"
            :key="item.id"
            :class="{ active: activePanel === item.id }"
            @click="activePanel = item.id"
          >
            {{ item.label }}
          </button>
        </nav>
        <p v-if="stock.quoteError" class="status-banner" role="status">{{ stock.quoteError }}</p>
        <div v-if="stock.error" class="status-banner error" role="alert">
          {{ stock.error }} <button @click="stock.error = ''">关闭</button>
        </div>
        <template v-if="activePanel === 'market'">
          <section class="card">
            <div class="heading">
              <h2>市场概览</h2>
              <small v-if="stock.marketFetchedAt"
                >获取于 {{ new Date(stock.marketFetchedAt).toLocaleString('zh-CN') }}</small
              >
              <button
                aria-label="刷新大盘行情"
                :disabled="stock.isMarketLoading"
                @click="stock.fetchMarketOverview()"
              >
                <RefreshCw :size="16" />
              </button>
            </div>
            <div v-if="stock.marketOverview.length" class="indices">
              <button
                v-for="item in stock.marketOverview"
                :key="instrumentKey(item)"
                @click="openResearch(item.symbol)"
              >
                <b>{{ item.name }}</b
                ><strong>{{ formatPrice(item.price) }}</strong>
                <span
                  :class="{
                    up: (item.changePercent ?? 0) > 0,
                    down: (item.changePercent ?? 0) < 0,
                  }"
                  >{{ formatPercent(item.changePercent) }}</span
                >
              </button>
            </div>
            <div v-else-if="stock.isMarketLoading" class="indices" aria-label="正在加载大盘行情">
              <i v-for="i in 3" :key="i"></i>
            </div>
            <p
              v-if="stock.marketError || (!stock.marketOverview.length && !stock.isMarketLoading)"
              class="empty"
              role="status"
            >
              {{ stock.marketError || '暂无大盘行情' }}
              <button @click="stock.fetchMarketOverview()">重试</button>
            </p>
          </section>
          <section v-if="stock.favorites.length" class="card">
            <div class="heading">
              <h2>自选表现</h2>
              <button @click="activePanel = 'watchlist'">
                全部自选 <ChevronRight :size="15" />
              </button>
            </div>
            <div class="moves">
              <span class="up">上涨 {{ summary.rising }}</span
              ><span>平盘 {{ summary.flat }}</span
              ><span class="down">下跌 {{ summary.falling }}</span>
            </div>
            <div class="breadth">
              <i class="up" :style="{ flex: summary.rising }"></i
              ><i :style="{ flex: summary.flat }"></i
              ><i class="down" :style="{ flex: summary.falling }"></i>
            </div>
          </section>
          <section class="card">
            <div class="heading">
              <h2>快速选股</h2>
              <button @click="activePanel = 'westockDiscover'">
                选股发现<ChevronRight :size="15" />
              </button>
            </div>
            <div class="presets">
              <button v-for="item in QUICK_DISCOVER" :key="item.id" @click="openDiscover(item.id)">
                {{ item.label }}<ChevronRight :size="15" />
              </button>
            </div>
          </section>
        </template>
        <WatchlistPanel
          v-else-if="activePanel === 'watchlist'"
          @open="openResearch"
          @search="searchInput?.focus()"
        />
        <PortfolioPanel v-else-if="activePanel === 'portfolio'" @open-stock="openResearch" />
        <WestockDiscoverPanel
          v-else-if="activePanel === 'westockDiscover'"
          @open-stock="openResearch"
        />
        <ComparePanel
          v-else-if="comparing"
          :addition="addition"
          @consumed="addition = null"
          @search="searchInput?.focus()"
        />
        <template v-else>
          <section v-if="activePanel === 'journal' && noted.length" class="note-tabs">
            <button
              v-for="item in noted"
              :key="item.symbol"
              :class="{ active: item.symbol === stock.formattedCode }"
              @click="openNote(item.symbol)"
            >
              {{ item.name }}
            </button>
          </section>
          <div v-if="stock.isLoading && !stock.result" class="card empty">正在加载行情…</div>
          <div v-else-if="!stock.result" class="card empty">
            <h2>选择研究标的</h2>
            <button class="primary" @click="searchInput?.focus()">
              <Search :size="16" />搜索标的
            </button>
            <button v-if="stock.formattedCode" @click="openStock(stock.formattedCode, true)">
              重试
            </button>
            <div class="note-tabs">
              <button
                v-for="item in stock.recentStocks.slice(0, 5)"
                :key="item.symbol"
                @click="openStock(item)"
              >
                {{ item.name }}
              </button>
            </div>
          </div>
          <template v-else>
            <section class="quote-hero">
              <div class="quote-identity">
                <div class="ticker-badge">{{ stock.result.name.slice(0, 1) }}</div>
                <div>
                  <span class="quote-code">{{ stock.formattedCode.toUpperCase() }}</span>
                  <h1>{{ stock.result.name }}</h1>
                  <small>{{ stock.result.asOf || '行情时间未知' }} · 腾讯行情</small>
                </div>
              </div>
              <div
                class="quote-price"
                :class="{ up: (changePercent ?? 0) > 0, down: (changePercent ?? 0) < 0 }"
              >
                <span v-if="stock.selectedInstrument?.type !== 'index'">¥</span
                ><strong>{{ formatPrice(currentPrice, stock.pricePrecision) }}</strong
                ><span v-if="stock.selectedInstrument?.type === 'index'">点</span>
                <b>{{ formatPercent(changePercent) }}</b>
              </div>
              <div class="quote-range">
                <span
                  ><small>今开</small
                  ><strong>{{
                    formatPrice(quote?.open ?? stock.result.open, stock.pricePrecision)
                  }}</strong></span
                >
                <span
                  ><small>最高</small
                  ><strong>{{
                    formatPrice(quote?.high ?? stock.result.high, stock.pricePrecision)
                  }}</strong></span
                >
                <span
                  ><small>最低</small
                  ><strong>{{
                    formatPrice(quote?.low ?? stock.result.low, stock.pricePrecision)
                  }}</strong></span
                >
                <span
                  ><small>成交额</small
                  ><strong>{{ formatLargeNumber(quote?.amount) }}</strong></span
                >
              </div>
              <div class="quote-actions">
                <button
                  type="button"
                  :class="{ active: stock.isFavorite(stock.formattedCode) }"
                  @click="stock.toggleFavorite()"
                >
                  {{ stock.isFavorite(stock.formattedCode) ? '★ 已自选' : '☆ 加入自选' }}
                </button>
                <button v-if="activePanel !== 'journal'" @click="activePanel = 'journal'">
                  记笔记</button
                ><button type="button" @click="copyResearchCard">复制研究卡片</button>
              </div>
            </section>

            <OverviewPanel
              v-if="activePanel === 'overview'"
              v-model:period="activePeriod"
              :decision="researchDecision"
              @open-panel="activePanel = $event"
            />

            <WestockStockPanel
              v-else-if="['westockStock', 'financials', 'notices'].includes(activePanel)"
              :mode="
                activePanel === 'financials'
                  ? 'finance'
                  : activePanel === 'notices'
                    ? 'notice'
                    : 'research'
              "
            />

            <BacktestPanel v-else-if="activePanel === 'backtest'" :key="stock.formattedCode" />
            <JournalPanel v-else />
            <p v-if="stock.researchError" class="status-banner">{{ stock.researchError }}</p>
          </template></template
        >
        <footer>行情可能延迟 · 仅供研究，不构成投资建议</footer>
      </section>
    </main>
  </div>
</template>
<style scoped>
.research-page {
  min-height: 100%;
  background: var(--bg-page);
  color: var(--text-primary);
  font-size: var(--font-size-body);
  --teal: color-mix(in srgb, #0d9488 69%, var(--text-primary));
}
.research-header {
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-light);
  position: sticky;
  top: 0;
  z-index: 20;
}
.top,
.research-shell {
  max-width: 1530px;
  padding: 0 clamp(16px, 3vw, 48px);
  margin: auto;
}
.top,
.sections,
button,
.stock-search,
.workspace-tabs,
.heading,
.sidebar-heading,
.moves,
.note-tabs,
.quote-identity,
.quote-actions,
.status-banner {
  display: flex;
  align-items: center;
  gap: 8px;
}
.top {
  min-height: 70px;
}
.brand {
  font-size: var(--font-size-heading);
  margin-right: 20px;
  white-space: nowrap;
}
button {
  justify-content: center;
  cursor: pointer;
  font-size: var(--font-size-small);
  background: none;
  border: 0;
  border-radius: 9px;
  color: var(--text-secondary);
  padding: 8px 10px;
  white-space: nowrap;
}
button:not(:disabled):hover,
button.active,
.sections button[aria-current] {
  background: color-mix(in srgb, #0d9488 11%, var(--bg-card));
  color: var(--teal);
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.sections button {
  font-size: var(--font-size-body);
  font-weight: 600;
  padding: 10px 15px;
}
.search-card {
  position: relative;
  margin-left: auto;
  flex: 1;
  max-width: 335px;
  min-width: 0;
}
.stock-search {
  padding: 4px 6px 4px 12px;
  border-radius: 12px;
  background: var(--bg-subtle);
  color: var(--text-muted);
}
.stock-search:focus-within {
  box-shadow: 0 0 0 2px var(--teal);
}
.stock-search input {
  width: 0;
  flex: 1;
  background: transparent;
  outline: none;
  border: 0;
  color: var(--text-primary);
  font-size: var(--font-size-body);
}
.stock-search button {
  font-weight: 650;
  color: var(--teal);
}
.search-results {
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  width: max(100%, min(78vw, 340px));
  background: var(--bg-elevated);
  border-radius: 14px;
  box-shadow: 0 12px 40px #0002;
  padding: 8px;
  max-height: 58dvh;
  overflow: auto;
  border: 1px solid var(--border-light);
  box-sizing: border-box;
}
.search-results button,
.recent-list button {
  justify-content: space-between;
  width: 100%;
  text-align: left;
  padding: 9px;
}
.search-results small {
  margin-left: 9px;
}
.search-results b {
  font-size: var(--font-size-meta);
  font-weight: 500;
}
.research-shell {
  display: grid;
  grid-template-columns: 258px minmax(0, 1fr);
  gap: 22px;
  align-items: start;
  padding-block: 22px 48px;
}
.research-shell.full {
  display: block;
  max-width: 1140px;
}
.research-sidebar {
  position: sticky;
  top: 89px;
  max-height: calc(100dvh - 110px);
  overflow: auto;
  scrollbar-width: thin;
  display: grid;
  gap: 14px;
}
.research-content {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.card,
.sidebar-card,
.quote-hero,
.workspace-tabs {
  border: 1px solid var(--border-light);
  border-radius: 16px;
  background: var(--bg-card);
  padding: 20px;
}
.sidebar-card {
  padding: 14px;
}
.sidebar-heading {
  justify-content: space-between;
  margin: 0 5px 8px;
}
.workspace-tabs,
.note-tabs {
  overflow: auto;
  scrollbar-width: none;
  gap: 4px;
  flex: none;
}
.workspace-tabs {
  padding: 5px;
  border-radius: 13px;
  align-self: start;
  max-width: 100%;
  box-sizing: border-box;
}
.workspace-tabs button {
  font-weight: 600;
  padding: 9px 16px;
  font-size: var(--font-size-body);
}
small,
footer {
  font-size: var(--font-size-meta);
  color: var(--text-muted);
}
footer {
  text-align: center;
  padding: 4px;
}
.heading {
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.heading h2,
h2 {
  font-size: var(--font-size-heading);
  margin: 0 auto 0 0;
}
.heading button {
  color: var(--teal);
}
.indices,
.presets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr));
  gap: 12px;
  font-variant-numeric: tabular-nums;
}
.indices button,
.indices i,
.presets button {
  background: var(--bg-page);
  border: 1px solid var(--border-light);
  border-radius: 13px;
  text-align: left;
  padding: 18px;
}
.indices button {
  display: grid;
  grid-template-columns: 1fr auto;
  justify-items: start;
  gap: 12px;
}
.indices i {
  height: 76px;
}
.indices strong {
  grid-column: 1/-1;
  grid-row: 2;
  font-size: clamp(22px, 2vw, 30px);
  color: var(--text-primary);
}
.indices span,
.moves span {
  font-weight: 650;
}
.presets button {
  justify-content: space-between;
  font-size: var(--font-size-body);
  padding: 14px 16px;
}
.moves {
  justify-content: space-between;
  color: var(--text-muted);
}
.breadth {
  display: flex;
  gap: 3px;
  height: 7px;
  border-radius: 6px;
  overflow: hidden;
  margin-top: 10px;
  color: var(--border);
}
.breadth i {
  background: currentColor;
}
.status-banner {
  border-radius: 12px;
  padding: 10px 14px;
  background: var(--bg-card);
  justify-content: space-between;
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 15px;
  padding: 38px 14px;
  color: var(--text-muted);
}
.empty h2 {
  margin: 0;
}
.empty .note-tabs {
  flex-wrap: wrap;
  justify-content: center;
}
.primary {
  background: #0f766e;
  color: white;
  padding: 10px 20px;
}
.up {
  color: var(--stock-up);
}
.down {
  color: var(--stock-down);
}
.quote-hero {
  display: grid;
  grid-template-columns: minmax(210px, 1fr) auto auto;
  align-items: center;
  gap: 16px;
  padding: 22px 24px;
  border-radius: 22px;
}
.quote-identity {
  gap: 13px;
  min-width: 0;
}
.ticker-badge {
  display: grid;
  width: 52px;
  height: 52px;
  place-items: center;
  border-radius: 16px;
  background: linear-gradient(135deg, #0f766e, #2563eb);
  color: white;
  font-size: var(--font-size-heading);
  font-weight: 900;
}
.quote-code {
  color: var(--teal);
  font-size: var(--font-size-caption);
  font-weight: 900;
  letter-spacing: 0.12em;
}
.quote-identity h1 {
  margin: 1px 0;
  font-size: var(--font-size-4xl);
}
.quote-identity small {
  display: block;
  margin-top: 4px;
  overflow-wrap: anywhere;
  color: var(--text-muted);
  font-size: var(--font-size-caption);
}
.quote-price {
  display: flex;
  align-items: baseline;
  gap: 4px;
}
.quote-price > span {
  font-size: var(--font-size-title-lg);
}
.quote-price > strong {
  font-size: var(--font-size-8xl);
  line-height: 1;
}
.quote-price > b {
  margin-left: 8px;
  padding: 4px 7px;
  border-radius: 7px;
  background: color-mix(in srgb, currentColor 10%, transparent);
  font-size: var(--font-size-small);
}
.quote-range {
  grid-column: 1/-1;
  grid-row: 2;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.quote-range span {
  display: flex;
  flex-direction: column;
  padding-left: 12px;
  border-left: 1px solid var(--border-light);
}
.quote-range small {
  color: var(--text-muted);
  font-size: var(--font-size-caption);
}
.quote-range strong {
  font-size: var(--font-size-control);
}
.quote-actions {
  justify-content: flex-end;
  gap: 7px;
  flex-wrap: wrap;
}
.quote-actions button {
  white-space: nowrap;
  padding: 8px 10px;
  border: 1px solid var(--border-light);
  border-radius: 9px;
  background: var(--bg-page);
  color: var(--text-primary);
  cursor: pointer;
  font-size: var(--font-size-meta);
  font-weight: 700;
}
.quote-actions button.active {
  color: #e8a317;
  border-color: rgba(232, 163, 23, 0.35);
}

@media (max-width: 1220px) {
  .sections {
    gap: 0;
  }
  .sections button {
    padding: 9px;
  }
  .brand {
    margin-right: 4px;
  }
  .quote-hero {
    grid-template-columns: 1fr auto;
  }
  .quote-actions {
    grid-column: 1/-1;
    justify-content: flex-start;
  }
  .knowledge {
    display: none;
  }
}
@media (max-width: 980px) {
  .research-shell {
    grid-template-columns: 1fr;
  }
  .research-sidebar {
    position: static;
    max-height: none;
    grid-row: 2;
  }
  .top {
    flex-wrap: wrap;
    padding-block: 12px 6px;
    gap: 5px;
  }
  .sections {
    order: 1;
    width: 100%;
    justify-content: space-between;
  }
  .sections button {
    flex: 1;
    font-size: var(--font-size-body);
  }
  .search-card {
    max-width: 390px;
  }
}
@media (max-width: 650px) {
  .research-shell {
    padding: 12px 10px 32px;
    gap: 12px;
  }
  .top {
    padding: 8px 7px 6px;
  }
  .research-content {
    gap: 12px;
  }
  .brand {
    font-size: var(--font-size-title);
  }
  .top > button {
    padding: 6px;
  }
  .stock-search {
    padding: 3px 2px 3px 8px;
    gap: 4px;
  }
  .stock-search input {
    font-size: var(--font-size-small);
  }
  .sections button {
    gap: 4px;
    padding: 9px 4px;
    font-size: var(--font-size-small);
  }
  .workspace-tabs {
    width: 100%;
    gap: 0;
  }
  .workspace-tabs button {
    font-size: var(--font-size-small);
    flex: 1;
    padding: 9px 7px;
  }
  .card,
  .quote-hero {
    padding: 14px;
  }
  .indices,
  .presets {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .indices button,
  .presets button {
    padding: 12px 10px;
    font-size: var(--font-size-small);
    gap: 3px;
  }
  .indices button {
    gap: 7px 3px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }
  .indices strong {
    font-size: var(--font-size-heading);
  }
  .indices {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .indices button {
    padding: 12px 8px;
  }
  .indices strong {
    font-size: var(--font-size-title);
    letter-spacing: -0.03em;
  }
  .heading {
    gap: 4px;
  }
  .heading h2 {
    font-size: var(--font-size-title);
  }
  .heading small {
    font-size: var(--font-size-meta);
  }
  .ticker-badge {
    display: none;
  }
  .quote-hero {
    grid-template-columns: 1fr auto;
    gap: 14px 4px;
  }
  .quote-identity h1 {
    font-size: var(--font-size-heading);
  }
  .quote-price {
    flex-wrap: wrap;
    max-width: 122px;
    justify-content: flex-end;
  }
  .quote-price > strong {
    font-size: var(--font-size-4xl);
  }
  .quote-price > b {
    font-size: var(--font-size-meta);
  }
  .quote-range span {
    padding-left: 6px;
  }
  .quote-range strong {
    font-size: var(--font-size-small);
  }
  .quote-actions button {
    padding: 7px 9px;
    font-size: var(--font-size-meta);
  }
}
@media (max-width: 380px) {
  .indices {
    grid-template-columns: 1fr;
  }
  .indices button {
    display: flex;
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }
  .sections svg,
  .stock-search svg {
    display: none;
  }
  .presets button {
    white-space: normal;
  }
  .brand {
    display: none;
  }
  .search-results {
    width: 100%;
  }
}
</style>
