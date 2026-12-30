<script setup lang="ts">
import { computed, inject, onScopeDispose, ref, shallowRef } from 'vue'
import { Download, Eraser, ImagePlus, Pipette } from '@lucide/vue'
import CopyButton from '@/components/common/CopyButton.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { useToast } from '@/composables/useToast'
import { downloadFile } from '@/utils/common'
import { useFileDrop } from '../composables/useFileDrop'
import { CHANGE_VIEW, OPEN_TOOL, useSharedInput, useToolInput } from '../composables/useToolTab'
import { imageAccept, imageFrame, loadImage } from '../images'
import { extractPalette, formatPalette, pixelColor, type PaletteFormat } from '../palette'

defineOptions({ name: 'PaletteTool' })
const { addToast } = useToast()
const input = useSharedInput()
const select = inject(CHANGE_VIEW, null)
const open = inject(OPEN_TOOL, null)
const seed = useToolInput()
const image = shallowRef<HTMLImageElement>()
const colors = shallowRef<ReturnType<typeof extractPalette>>([])
const limit = ref(6)
const picked = ref('')
const error = ref('')
const busy = ref(false)
const format = ref<PaletteFormat>('HEX')
const formats = [
  { value: 'HEX', label: 'HEX' },
  { value: 'CSS', label: 'CSS' },
  { value: 'JSON', label: 'JSON' },
] as const
const visible = computed(() => colors.value.slice(0, limit.value))
const output = computed(() =>
  formatPalette(
    visible.value.map((c) => c.hex),
    format.value,
  ),
)
const { dragging, inputRef, onFile, onDragOver, onDragLeave, onDrop, openPicker } = useFileDrop({
  accept: imageAccept,
  onLoad: read,
  onError: () => {
    clear()
    error.value = '请选择图片'
  },
})
let objectUrl = ''
let revision = 0
function clear() {
  revision++
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = picked.value = error.value = ''
  image.value = undefined
  colors.value = []
  busy.value = false
}
onScopeDispose(clear)

async function read(source: File | string) {
  clear()
  const current = revision
  busy.value = true
  try {
    const url = typeof source === 'string' ? source : (objectUrl = URL.createObjectURL(source))
    const loaded = await loadImage(url)
    if (current !== revision) return
    image.value = loaded
    colors.value = extractPalette(imageFrame(loaded, 240))
    if (!colors.value.length) error.value = '图片没有可见颜色'
  } catch {
    if (current !== revision) return
    clear()
    error.value = '图片读取失败'
  } finally {
    if (current === revision) busy.value = false
  }
}
if (seed.image) read(seed.image)

function pick(e: MouseEvent) {
  const preview = (e.currentTarget as HTMLButtonElement).querySelector('img')
  if (!preview || !image.value) return
  const rect = preview.getBoundingClientRect()
  const x = e.detail ? (e.clientX - rect.left) / rect.width : 0.5
  const y = e.detail ? (e.clientY - rect.top) / rect.height : 0.5
  try {
    picked.value = pixelColor(image.value, x, y)
  } catch {
    picked.value = ''
    addToast('error', '无法取色')
  }
}
function convert(hex: string) {
  input.value = hex
  select?.('color')
}
function download() {
  const [ext, mime] = {
    HEX: ['txt', 'text/plain'],
    CSS: ['css', 'text/css'],
    JSON: ['json', 'application/json'],
  }[format.value]
  downloadFile('palette.' + ext, output.value, mime)
}
</script>

<template>
  <div
    class="analysis-tool media-tool palette-app"
    @dragover.prevent="onDragOver"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <div class="media-grid">
      <section class="panel source" :class="{ dragging }" :aria-busy="busy">
        <input ref="inputRef" type="file" :accept="imageAccept" hidden @change="onFile" />
        <header>
          <strong>图片</strong>
          <span v-if="image" class="muted"
            >{{ image.naturalWidth }} × {{ image.naturalHeight }}</span
          >
          <button v-if="image" class="control push" @click="openPicker">
            <ImagePlus :size="15" />更换图片
          </button>
          <button
            v-if="image || busy || error"
            class="control icon"
            :class="{ push: !image }"
            aria-label="清空图片"
            title="清空"
            @click="clear"
          >
            <Eraser :size="15" />
          </button>
        </header>
        <div v-if="image" class="preview">
          <button class="pick" title="从图片取色" aria-label="从图片取色" @click="pick">
            <img :src="image.src" alt="图片预览" />
          </button>
        </div>
        <button v-else class="drop" @click="openPicker">
          <ImagePlus :size="22" />
          {{ busy ? '读取中…' : '选择、拖入或粘贴图片' }}
        </button>
        <p v-if="error" role="alert" class="status">{{ error }}</p>
        <div v-if="picked" class="controls padded">
          <Pipette :size="15" />
          <button class="convert" :aria-label="'转换 ' + picked" @click="convert(picked)">
            <span class="swatch" :style="{ background: picked }"></span>
            <code>{{ picked }}</code>
          </button>
          <CopyButton :text="picked" :icon="false" variant="mini" :toast="addToast" />
        </div>
      </section>
      <section class="panel">
        <header>
          <strong>主色调</strong>
          <label class="controls push"
            >最多
            <input type="range" min="1" max="20" v-model.number="limit" aria-label="主色数量" />
            <output>{{ limit }}</output>
          </label>
        </header>
        <template v-if="visible.length">
          <ul class="palette">
            <li v-for="c in visible" :key="c.hex">
              <button
                class="convert"
                :aria-label="'转换 ' + c.hex"
                title="颜色转换"
                @click="convert(c.hex)"
              >
                <span class="swatch" :style="{ background: c.hex }"></span>
                <span
                  ><code>{{ c.hex }}</code
                  ><code class="muted">{{ c.rgb }}</code></span
                >
              </button>
              <span class="share"
                >{{ c.share < 0.001 ? '<0.1' : +(c.share * 100).toFixed(1) }}%</span
              >
              <CopyButton
                :text="c.hex"
                :icon="false"
                variant="mini"
                :toast="addToast"
                :success-text="'已复制 ' + c.hex"
              />
            </li>
          </ul>
          <div class="controls padded export">
            <SettingChoices v-model="format" label="调色板格式" :options="formats" outlined />
            <CopyButton
              label="复制全部"
              :text="output"
              :icon="false"
              variant="mini"
              :toast="addToast"
            />
            <button class="control" @click="download"><Download :size="15" />下载</button>
            <button v-if="open" class="control" @click="open('text-transform', { text: output })">
              文本转换
            </button>
          </div>
        </template>
        <div v-else class="preview muted" role="status">{{ busy ? '提取中…' : '暂无颜色' }}</div>
      </section>
    </div>
  </div>
</template>

<style scoped src="./analysis.css"></style>
<style scoped src="./media.css"></style>
<style scoped>
.media-grid {
  align-items: start;
}
.preview {
  background: repeating-conic-gradient(var(--border-light) 0 25%, var(--bg-card) 0 50%) 0 0 / 20px
    20px;
}
.pick {
  padding: 0;
  border: none;
  background: none;
  max-width: 100%;
  cursor: crosshair;
}
.pick img {
  display: block;
  max-width: 100%;
  max-height: min(48dvh, 420px);
}
input[type='range'] {
  width: min(112px, 30cqw);
  accent-color: var(--accent);
}
output {
  width: 2ch;
  font-variant-numeric: tabular-nums;
}
.palette {
  margin: 0;
  padding: 0 12px;
}
.palette li,
.convert {
  display: flex;
  align-items: center;
  gap: 10px;
}
.palette li {
  padding-block: 8px;
}
.palette li + li,
.export {
  border-top: 1px solid var(--border-light);
}
.convert {
  min-width: 0;
  padding: 0;
  background: none;
  border: none;
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;
}
.convert:hover code:first-child {
  text-decoration: underline;
}
.swatch {
  flex: none;
  width: 40px;
  height: 40px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
}
code {
  display: block;
  font-size: var(--font-size-body);
}
.share {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}
@container (max-width: 390px) {
  .palette {
    padding: 0 8px;
  }
  .palette li,
  .convert {
    gap: 6px;
  }
  .swatch {
    width: 30px;
    height: 34px;
  }
}
</style>
