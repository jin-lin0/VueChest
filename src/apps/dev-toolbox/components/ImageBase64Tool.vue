<script setup lang="ts">
import { computed, inject, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { Download, Eraser, ImagePlus, Palette, ScanLine } from '@lucide/vue'
import CopyButton from '@/components/common/CopyButton.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { formatFileSize } from '@/utils/common'
import { useToast } from '@/composables/useToast'
import { useFileDrop } from '../composables/useFileDrop'
import { OPEN_TOOL, useToolInput } from '../composables/useToolTab'
import { imageAccept, imageData, fileDataUrl, loadImage } from '../images'

defineOptions({ name: 'ImageBase64Tool' })

const { addToast } = useToast()
const open = inject(OPEN_TOOL, null)
const raw = ref(useToolInput().text)
const mode = ref<'encode' | 'decode'>(raw.value ? 'decode' : 'encode')
const modes = [
  { value: 'encode', label: '图片转 Base64' },
  { value: 'decode', label: 'Base64 转图片' },
] as const
const format = ref<'dataUrl' | 'base64'>('dataUrl')
const formats = [
  { value: 'dataUrl', label: 'Data URL' },
  { value: 'base64', label: 'Base64' },
] as const
const result = shallowRef<
  ReturnType<typeof imageData> & { name: string; width: number; height: number }
>()
const output = computed(() => result.value?.[format.value] ?? '')
const busy = ref(false)
const error = ref('')
const { dragging, inputRef, onFile, onDragOver, onDragLeave, onDrop, openPicker } = useFileDrop({
  accept: imageAccept,
  onLoad: (file) => convert(file),
  onError: () => {
    clear()
    error.value = '请选择图片'
  },
})

let revision = 0
function reset() {
  revision++
  error.value = ''
  result.value = undefined
  busy.value = false
}
function clear() {
  reset()
  raw.value = ''
}
watch(
  mode,
  (next) => {
    if (busy.value) reset()
    error.value = ''
    if (next === 'decode' && result.value) raw.value = result.value.dataUrl
  },
  { flush: 'sync' },
)
onScopeDispose(reset)

async function convert(file?: File) {
  if (file) {
    mode.value = 'encode'
    raw.value = ''
  }
  reset()
  if (!file && !raw.value.trim()) return
  const current = revision
  busy.value = true
  try {
    const value = file ? await fileDataUrl(file) : raw.value
    if (revision !== current) return
    const data = imageData(value)
    const image = await loadImage(data.dataUrl)
    if (revision !== current) return
    result.value = {
      ...data,
      name: file?.name || 'image.' + data.ext,
      width: image.naturalWidth,
      height: image.naturalHeight,
    }
  } catch (reason) {
    if (revision !== current) return
    error.value =
      reason instanceof Error && !(reason instanceof DOMException)
        ? reason.message
        : '无法读取图片，请检查图片内容'
  } finally {
    if (revision === current) busy.value = false
  }
}

if (raw.value) convert()
</script>

<template>
  <div
    class="analysis-tool media-tool image-base64-app"
    @dragover.prevent="onDragOver"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <div class="controls">
      <SettingChoices v-model="mode" label="转换方向" :options="modes" outlined />
      <button
        class="control icon push"
        aria-label="清空图片"
        title="清空"
        :disabled="!raw && !result && !busy && !error"
        @click="clear"
      >
        <Eraser :size="15" />
      </button>
    </div>
    <div class="media-grid" :aria-busy="busy">
      <section class="panel" :class="{ dragging }">
        <input ref="inputRef" type="file" :accept="imageAccept" hidden @change="onFile" />
        <template v-if="mode === 'decode'">
          <header>
            <strong>Base64 / Data URL</strong>
            <button class="control push restore" :disabled="busy || !raw.trim()" @click="convert()">
              还原图片
            </button>
          </header>
          <textarea
            v-model="raw"
            aria-label="图片 Base64"
            spellcheck="false"
            autocapitalize="off"
            :wrap="raw.length > 200000 ? 'off' : 'soft'"
            @input="reset"
            @keydown.ctrl.enter.prevent="convert()"
            @keydown.meta.enter.prevent="convert()"
          ></textarea>
        </template>
        <template v-else>
          <button class="drop" @click="openPicker">
            <ImagePlus :size="22" />{{ result ? '更换图片' : '选择、拖入或粘贴图片' }}
          </button>
          <template v-if="result">
            <header>
              <SettingChoices v-model="format" label="输出格式" :options="formats" outlined />
              <span class="muted push">{{ output.length }} 字符</span>
            </header>
            <textarea
              readonly
              :aria-label="format === 'base64' ? 'Base64 结果' : 'Data URL 结果'"
              :value="output"
              :wrap="output.length > 200000 ? 'off' : 'soft'"
              spellcheck="false"
            ></textarea>
          </template>
        </template>
        <p v-if="error" class="status" role="alert">{{ error }}</p>
        <div v-if="result" class="controls padded">
          <CopyButton
            :text="result.dataUrl"
            label="复制 Data URL"
            variant="mini"
            :icon="false"
            :toast="addToast"
          />
          <CopyButton
            :text="result.base64"
            label="复制 Base64"
            variant="mini"
            :icon="false"
            :toast="addToast"
          />
          <button
            v-if="open"
            class="control"
            @click="open('text-transform', { text: mode === 'decode' ? result.base64 : output })"
          >
            文本转换
          </button>
        </div>
      </section>
      <section class="panel">
        <header>
          <strong>图片预览</strong>
          <span v-if="result" class="muted"
            >{{ result.width }} × {{ result.height }} · {{ formatFileSize(result.size) }}</span
          >
        </header>
        <div class="preview">
          <img v-if="result" :src="result.dataUrl" alt="图片预览" />
          <span v-else class="muted" role="status">{{ busy ? '读取中…' : '暂无图片' }}</span>
        </div>
        <div v-if="result" class="controls padded">
          <span class="muted filename" :title="result.name">{{ result.name }}</span>
          <button
            v-if="open"
            class="control scan"
            @click="open('qrcode', { text: '', image: result.dataUrl })"
          >
            <ScanLine :size="15" />识别二维码
          </button>
          <button
            v-if="open"
            class="control palette"
            @click="open('palette', { text: '', image: result.dataUrl })"
          >
            <Palette :size="15" />提取主色
          </button>
          <a class="control" :href="result.dataUrl" :download="'image.' + result.ext">
            <Download :size="15" />下载图片
          </a>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped src="./analysis.css"></style>
<style scoped src="./media.css"></style>
<style scoped>
.preview img {
  max-width: 100%;
  max-height: min(400px, 48dvh);
  object-fit: contain;
}
.filename {
  min-width: 0;
  max-width: 100%;
  margin-right: auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.restore:enabled {
  background: var(--accent);
  color: var(--accent-contrast);
}
</style>
