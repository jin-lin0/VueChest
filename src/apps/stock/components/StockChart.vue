<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick, inject } from 'vue'
import {
  createChart,
  ColorType,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  createSeriesMarkers,
} from 'lightweight-charts'
import type { IChartApi, ISeriesApi, ISeriesMarkersPluginApi, Time } from 'lightweight-charts'
import type { KlineData } from '../model'
import { Maximize, Minimize } from '@lucide/vue'
import { getStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { useOverlay } from '@/composables/useOverlay'
import { STOCK_COLORS } from '../config'
import { sma } from '../research'
import { minimumBarSpacing, recentLogicalRange } from '../chart-range'
import { formatChartDate, formatChartTick } from '../chart-date'

// 平台注入的主题对象（opt-in）：CSS 变量管不到 lightweight-charts 的 JS 上色，
// 所以图表背景/文字/网格必须读 isDark 主动重绘。拿不到时降级为浅色。
interface AppTheme {
  isDark: boolean
  onChange: (cb: (isDark: boolean) => void) => () => void
}
const appTheme = inject<AppTheme | null>('appTheme', null)
let unsubscribeTheme: (() => void) | null = null

// 图表主题色（对齐 public/tokens.css：浅色 #fff/#333/#f0f0f0；深色 #1e293b/#94a3b8/#334155）
const chartTheme = (dark: boolean) =>
  dark
    ? { background: '#1e293b', text: '#94a3b8', grid: '#334155' }
    : { background: '#ffffff', text: '#333333', grid: '#f0f0f0' }

const applyChartTheme = (dark: boolean) => {
  if (!chart) return
  const c = chartTheme(dark)
  chart.applyOptions({
    layout: { background: { type: ColorType.Solid, color: c.background }, textColor: c.text },
    grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
  })
}

const props = defineProps<{
  data: KlineData[]
  pricePrecision?: number
  selectedDate: string
}>()

const emit = defineEmits<{
  candleClick: [data: KlineData]
}>()

const chartContainer = ref<HTMLDivElement | null>(null)
let chart: IChartApi | null = null
let candlestickSeries: ISeriesApi<'Candlestick'> | null = null
let volumeSeries: ISeriesApi<'Histogram'> | null = null
let ma5Series: ISeriesApi<'Line'> | null = null
let ma10Series: ISeriesApi<'Line'> | null = null
let ma20Series: ISeriesApi<'Line'> | null = null
let markersPlugin: ISeriesMarkersPluginApi<Time> | null = null

const expanded = ref(false)
const wrapper = ref<HTMLElement | null>(null)
useOverlay({
  isOpen: () => expanded.value,
  element: () => wrapper.value,
  onClose: () => {
    expanded.value = false
  },
})
const indicators = [
  { key: 'ma5', label: 'MA5', series: () => ma5Series },
  { key: 'ma10', label: 'MA10', series: () => ma10Series },
  { key: 'ma20', label: 'MA20', series: () => ma20Series },
  { key: 'volume', label: '成交量', series: () => volumeSeries },
]
const hidden = ref(getStorage<string[]>(STORAGE_KEYS.STOCK_CHART, []) || [])
function applyVisibility() {
  for (const item of indicators)
    item.series()?.applyOptions({ visible: !hidden.value.includes(item.key) })
}
function toggle(key: string) {
  hidden.value = hidden.value.includes(key)
    ? hidden.value.filter((v) => v !== key)
    : [...hidden.value, key]
  setStorage(STORAGE_KEYS.STOCK_CHART, hidden.value)
  applyVisibility()
}
let observer: ResizeObserver | undefined
const initChart = () => {
  if (!chartContainer.value) return

  const c = chartTheme(appTheme?.isDark ?? false)
  chart = createChart(chartContainer.value, {
    layout: {
      background: { type: ColorType.Solid, color: c.background },
      textColor: c.text,
    },
    grid: {
      vertLines: { color: c.grid },
      horzLines: { color: c.grid },
    },
    width: chartContainer.value.clientWidth,
    height: chartContainer.value.clientHeight,
    localization: {
      locale: 'zh-CN',
      dateFormat: 'yyyy-MM-dd',
      timeFormatter: formatChartDate,
    },
    timeScale: {
      timeVisible: false,
      secondsVisible: false,
      rightOffset: 0,
      minBarSpacing: 2,
      maxBarSpacing: 40,
      fixLeftEdge: true,
      fixRightEdge: true,
      tickMarkFormatter: formatChartTick,
    },
  })

  candlestickSeries = chart.addSeries(CandlestickSeries, {
    upColor: STOCK_COLORS.UP,
    downColor: STOCK_COLORS.DOWN,
    borderDownColor: STOCK_COLORS.DOWN,
    borderUpColor: STOCK_COLORS.UP,
    wickDownColor: STOCK_COLORS.DOWN,
    wickUpColor: STOCK_COLORS.UP,
  })

  volumeSeries = chart.addSeries(HistogramSeries, {
    priceFormat: { type: 'volume' },
    priceScaleId: '',
  })
  volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } })

  ma5Series = chart.addSeries(LineSeries, {
    color: '#f59e0b',
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: false,
    title: 'MA5',
  })
  ma10Series = chart.addSeries(LineSeries, {
    color: '#8b5cf6',
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: false,
    title: 'MA10',
  })
  ma20Series = chart.addSeries(LineSeries, {
    color: '#0ea5e9',
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: false,
    title: 'MA20',
  })

  applyVisibility()
  chart.subscribeClick(handleClick)
  updateChart()
}

const handleClick = (param: { time?: Time }) => {
  if (!param.time) return
  const timeStr = String(param.time)
  const found = props.data.find((item) => {
    const [year, month, day] = item.date.split('-')
    return `${year}-${month}-${day}` === timeStr
  })
  if (found) {
    emit('candleClick', found)
  }
}

const updateChart = () => {
  if (!candlestickSeries) return
  if (!props.data.length) {
    if (markersPlugin) {
      markersPlugin.detach()
      markersPlugin = null
    }
    candlestickSeries.setData([])
    volumeSeries?.setData([])
    ma5Series?.setData([])
    ma10Series?.setData([])
    ma20Series?.setData([])
    return
  }

  const chartData = props.data.map((item) => {
    const [year, month, day] = item.date.split('-')
    return {
      time: `${year}-${month}-${day}`,
      open: item.open,
      high: item.high,
      low: item.low,
      close: item.close,
    }
  })

  candlestickSeries.applyOptions({
    priceFormat: {
      type: 'price',
      precision: props.pricePrecision ?? 2,
      minMove: 10 ** -(props.pricePrecision ?? 2),
    },
  })
  candlestickSeries.setData(chartData)
  volumeSeries?.setData(
    props.data.map((item) => ({
      time: item.date as Time,
      value: item.volume,
      color: item.close >= item.open ? 'rgba(220, 38, 38, 0.32)' : 'rgba(5, 150, 105, 0.32)',
    })),
  )
  const toLine = (period: number) =>
    sma(props.data, period).map((item) => ({ time: item.date as Time, value: item.value }))
  ma5Series?.setData(toLine(5))
  ma10Series?.setData(toLine(10))
  ma20Series?.setData(toLine(20))

  if (markersPlugin) {
    markersPlugin.detach()
    markersPlugin = null
  }

  chart?.applyOptions({
    timeScale: {
      minBarSpacing: minimumBarSpacing(chartContainer.value?.clientWidth || 0, chartData.length),
    },
  })

  if (!props.selectedDate) {
    const range = recentLogicalRange(chartData.length)
    if (range) chart?.timeScale().setVisibleLogicalRange(range)
  }

  if (props.selectedDate && chart && candlestickSeries) {
    const selectedIndex = props.data.findIndex((item) => item.date === props.selectedDate)
    if (selectedIndex !== -1) {
      markersPlugin = createSeriesMarkers(candlestickSeries, [
        {
          time: chartData[selectedIndex].time,
          position: 'belowBar',
          color: '#3498db',
          shape: 'arrowUp',
          text: '查询日',
        },
      ])

      const viewStart = Math.max(0, selectedIndex - 10)
      const viewEnd = Math.min(chartData.length - 1, selectedIndex + 10)
      chart.timeScale().setVisibleRange({
        from: chartData[viewStart].time,
        to: chartData[viewEnd].time,
      })
    }
  }
}

const handleResize = () => {
  if (chart && chartContainer.value) {
    chart.resize(chartContainer.value.clientWidth, chartContainer.value.clientHeight)
  }
}

onMounted(() => {
  nextTick(() => {
    initChart()
    if (chartContainer.value && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(handleResize)
      observer.observe(chartContainer.value)
    }
    window.addEventListener('resize', handleResize)
    // 主题切换时重绘图表（app 主动 opt-in 消费平台主题）
    if (appTheme?.onChange) {
      unsubscribeTheme = appTheme.onChange((isDark) => applyChartTheme(isDark))
    }
  })
})

watch(expanded, handleResize, { flush: 'post' })
onUnmounted(() => {
  observer?.disconnect()
  window.removeEventListener('resize', handleResize)
  if (unsubscribeTheme) {
    unsubscribeTheme()
    unsubscribeTheme = null
  }
  if (chart) {
    chart.remove()
    chart = null
  }
})

watch(
  () => props.data,
  () => {
    updateChart()
  },
  { deep: true },
)

watch(
  () => props.selectedDate,
  () => {
    updateChart()
  },
)
</script>

<template>
  <Teleport to="body" :disabled="!expanded">
    <div
      ref="wrapper"
      class="chart-wrapper"
      :class="{ expanded }"
      :role="expanded ? 'dialog' : undefined"
      aria-label="K 线图"
      :aria-modal="expanded || undefined"
    >
      <div class="chart-legend" aria-label="图表指标">
        <button
          v-for="item in indicators"
          :key="item.key"
          :class="item.key"
          :aria-pressed="!hidden.includes(item.key)"
          @click="toggle(item.key)"
        >
          <i></i>{{ item.label }}
        </button>
        <button
          class="expand"
          :title="expanded ? '退出全屏' : '全屏查看'"
          @click="expanded = !expanded"
        >
          <component :is="expanded ? Minimize : Maximize" :size="16" />
        </button>
      </div>
      <div ref="chartContainer" class="chart-container"></div></div
  ></Teleport>
</template>

<style scoped>
.chart-wrapper {
  width: 100%;
  margin-top: 0.75rem;
  overflow: hidden;
  border: 1px solid var(--border-light);
  border-radius: 18px;
  background: var(--bg-card);
}

.chart-container {
  width: 100%;
  height: 460px;
}

.chart-legend {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 16px 0;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-weight: 700;
}

.chart-wrapper.expanded {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  margin: 0;
  border-radius: 0;
  z-index: 1500;
  padding: 8px;
  box-sizing: border-box;
}
.expanded .chart-container {
  flex: 1;
  min-height: 0;
}
.chart-legend .expand {
  margin-left: auto;
  color: var(--text-primary);
}
.chart-legend button:hover {
  background: var(--bg-hover);
}
.chart-legend button[aria-pressed='false'] {
  text-decoration: line-through;
  color: var(--text-muted);
  opacity: 0.75;
}
.chart-legend button {
  border: none;
  border-radius: 6px;
  background: transparent;
  padding: 6px 4px;
  font: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.chart-legend i {
  width: 11px;
  height: 3px;
  border-radius: 999px;
  background: currentColor;
}

.chart-legend .ma5 {
  color: #f59e0b;
}
.chart-legend .ma10 {
  color: #8b5cf6;
}
.chart-legend .ma20 {
  color: #0ea5e9;
}
.chart-legend .volume {
  color: var(--text-muted);
}

@media (max-width: 720px) {
  .chart-container {
    height: 380px;
  }
  .chart-legend {
    flex-wrap: wrap;
    gap: 2px;
    padding: 8px;
    font-size: var(--font-size-meta);
  }
}
</style>
