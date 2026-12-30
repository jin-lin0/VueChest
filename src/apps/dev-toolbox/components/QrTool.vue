<script setup lang="ts">
import { computed, inject, onScopeDispose, ref, watch } from 'vue'
import { Download, Eraser, ScanLine } from '@lucide/vue'
import QRCode, { type QRCodeErrorCorrectionLevel } from 'qrcode'
import { downloadFile } from '@/utils/common'
import CopyButton from '@/components/common/CopyButton.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { useToast } from '@/composables/useToast'
import { useRealtime } from '../composables/useRealtime'
import { useFileDrop } from '../composables/useFileDrop'
import { OPEN_TOOL, useToolInput } from '../composables/useToolTab'
import { imageAccept } from '../images'
import { scanQr } from '../qr'
import SendResult from './SendResult.vue'

defineOptions({ name: 'QrTool' })

const { addToast } = useToast()
const seed = useToolInput()
const open = inject(OPEN_TOOL, null)
const input = ref(seed.text)
const bytes = computed(() => new TextEncoder().encode(input.value).length)
const width = ref(512)
const sizes = [256, 512, 1024, 2048].map((value) => ({ value, label: value + ' px' }))
const level = ref<QRCodeErrorCorrectionLevel>('M')
const levels = [
  { value: 'L', label: 'L · 7%' },
  { value: 'M', label: 'M · 15%' },
  { value: 'Q', label: 'Q · 25%' },
  { value: 'H', label: 'H · 30%' },
]
const dataUrl = ref('')
const error = ref('')
const reading = ref(false)
const pending = ref(false)
const { inputRef, onFile, openPicker, onDrop, dragging, onDragOver, onDragLeave } = useFileDrop({
  accept: imageAccept,
  onLoad: readImage,
  onError: () => addToast('warning', '请选择图片'),
})

let scanner: AbortController | undefined
function stopReading() {
  scanner?.abort()
  scanner = undefined
  reading.value = false
}
function clear() {
  stopReading()
  input.value = ''
}
async function readImage(source: File | string) {
  stopReading()
  const { signal } = (scanner = new AbortController())
  reading.value = true
  try {
    const text = await scanQr(source, signal)
    if (signal.aborted) return
    input.value = text
    addToast('success', '已识别二维码')
  } catch {
    if (!signal.aborted) addToast('warning', '未识别到二维码')
  } finally {
    if (!signal.aborted) stopReading()
  }
}
watch(input, stopReading, { flush: 'sync' })
if (seed.image) readImage(seed.image)

let revision = 0
let timer: ReturnType<typeof setTimeout>
function reset() {
  revision++
  clearTimeout(timer)
  pending.value = false
  error.value = dataUrl.value = ''
}
const settings = computed(() => ({ width: width.value, errorCorrectionLevel: level.value }))
function generate() {
  reset()
  if (!input.value) return
  const current = revision
  pending.value = true
  timer = setTimeout(async () => {
    try {
      // 版本 40-L 最多容纳 7089 位数字，避免将巨量文本送入分段优化。
      if (input.value.length > 7089) throw Error()
      const url = await QRCode.toDataURL(input.value, settings.value)
      if (revision === current) dataUrl.value = url
    } catch {
      if (revision === current) error.value = '生成失败，请缩短内容或降低纠错等级'
    } finally {
      if (revision === current) pending.value = false
    }
  }, 160)
}
watch([input, settings], reset)
useRealtime(generate, { watch: [input, settings], immediate: true })
onScopeDispose(() => {
  stopReading()
  reset()
})

async function saveSvg() {
  try {
    const svg = await QRCode.toString(input.value, { ...settings.value, type: 'svg' })
    downloadFile('qrcode.svg', svg, 'image/svg+xml')
  } catch {
    addToast('error', 'SVG 导出失败')
  }
}
const canCopyImage = !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
async function copyImage() {
  try {
    const bytes = Uint8Array.from(atob(dataUrl.value.split(',')[1]), (c) => c.charCodeAt(0))
    const blob = new Blob([bytes], { type: 'image/png' })
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    addToast('success', '已复制图片')
  } catch {
    addToast('error', '图片复制失败')
  }
}
</script>

<template>
  <div
    class="analysis-tool media-tool qr-app"
    @dragover.prevent="onDragOver"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <div class="media-grid">
      <section class="panel" :class="{ dragging }">
        <header>
          <strong>文本 / URL</strong>
          <span class="muted">{{ bytes }} B</span>
          <button class="control push" :disabled="reading" @click="openPicker">
            <ScanLine :size="15" />{{ reading ? '识别中…' : '识别图片' }}
          </button>
          <input hidden ref="inputRef" type="file" :accept="imageAccept" @change="onFile" />
          <button
            class="control icon"
            aria-label="清空文本"
            title="清空"
            :disabled="!input && !reading"
            @click="clear"
          >
            <Eraser :size="15" />
          </button>
        </header>
        <textarea
          v-model="input"
          aria-label="二维码内容"
          placeholder="文本或链接"
          spellcheck="false"
          autocapitalize="off"
          @keydown.ctrl.enter.prevent="generate"
          @keydown.meta.enter.prevent="generate"
        ></textarea>
        <div class="controls padded settings">
          <label
            >尺寸<CustomSelect
              v-model="width"
              size="sm"
              width="110px"
              aria-label="二维码尺寸"
              :options="sizes"
          /></label>
          <label
            >纠错等级<CustomSelect
              v-model="level"
              size="sm"
              width="110px"
              aria-label="纠错等级"
              :options="levels"
          /></label>
        </div>
        <div class="controls padded">
          <CopyButton
            :icon="false"
            variant="mini"
            :text="input"
            label="复制文本"
            :toast="addToast"
          />
          <SendResult :text="input" />
        </div>
      </section>
      <section class="panel qr-card" :aria-busy="pending">
        <header>
          <strong>二维码预览</strong>
          <button
            v-if="dataUrl && open"
            class="control push"
            @click="open('image-base64', { text: dataUrl })"
          >
            图片 Base64
          </button>
        </header>
        <div class="preview">
          <img v-if="dataUrl" :src="dataUrl" alt="二维码" class="qr-img" />
          <p v-else-if="error" class="status" role="alert">{{ error }}</p>
          <span v-else class="muted" role="status">{{
            pending ? '生成中…' : input ? '待生成' : '暂无二维码'
          }}</span>
        </div>
        <div v-if="dataUrl" class="controls padded">
          <button v-if="canCopyImage" class="control" @click="copyImage">复制图片</button>
          <CopyButton
            :text="dataUrl"
            variant="mini"
            label="复制 Data URL"
            :icon="false"
            :toast="addToast"
          />
          <a class="control" :href="dataUrl" download="qrcode.png"><Download :size="14" /> PNG</a>
          <button class="control" @click="saveSvg"><Download :size="14" /> SVG</button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped src="./analysis.css"></style>
<style scoped src="./media.css"></style>
<style scoped>
.settings {
  gap: 12px;
  border-bottom: 1px solid var(--border-light);
}
.settings label {
  gap: 8px;
  cursor: default;
}
.qr-img {
  width: min(100%, 280px);
  image-rendering: pixelated;
}
</style>
