<script setup lang="ts">
import { ref } from 'vue'
import CopyButton from '@/components/common/CopyButton.vue'
import { useToast } from '@/composables/useToast'
import { useFileDrop } from '../composables/useFileDrop'

defineOptions({ name: 'ImageBase64Tool' })

const { addToast } = useToast()

const previewUrl = ref('')
const raw = ref('')
const decode = ref(false)
let generation = 0
function toggle(reverse: boolean) {
  if (reverse === decode.value) return
  generation++
  raw.value = reverse ? dataUrl.value : ''
  decode.value = reverse
  error.value = fileName.value = previewUrl.value = dataUrl.value = ''
}
function clearPreview() {
  generation++
  error.value = dataUrl.value = previewUrl.value = ''
}
async function restore() {
  const current = ++generation
  error.value = dataUrl.value = previewUrl.value = ''
  try {
    const payload = raw.value
      .trim()
      .replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '')
      .replace(/\s+/g, '')
    const header = atob(payload.slice(0, 24))
    const kind = header.startsWith('\x89PNG')
      ? 'png'
      : header.startsWith('\xff\xd8\xff')
        ? 'jpeg'
        : header.startsWith('GIF8')
          ? 'gif'
          : header.slice(8, 12) === 'WEBP'
            ? 'webp'
            : header.startsWith('BM')
              ? 'bmp'
              : null
    if (!kind) throw Error()
    const image = new Image()
    image.src = 'data:image/' + kind + ';base64,' + payload
    await image.decode()
    if (current !== generation) return
    dataUrl.value = previewUrl.value = image.src
    fileName.value = 'image.' + kind
  } catch {
    if (current === generation) error.value = '无法还原图片，请检查 Base64 或图片格式'
  }
}
const dataUrl = ref('')
const fileName = ref('')
const fileSize = ref(0)
const error = ref('')

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function loadFile(file: File) {
  const current = ++generation
  error.value = dataUrl.value = previewUrl.value = ''
  fileName.value = file.name
  fileSize.value = file.size
  const reader = new FileReader()
  reader.onload = () => {
    if (current !== generation) return
    const result = reader.result
    if (typeof result === 'string') {
      dataUrl.value = result
      previewUrl.value = result
    } else {
      error.value = '读取文件失败：结果非字符串'
      addToast('error', error.value)
    }
  }
  reader.onerror = () => {
    if (current !== generation) return
    error.value = '读取文件失败'
    addToast('error', error.value)
  }
  reader.readAsDataURL(file)
}

const { dragging, inputRef, onFile, onDragOver, onDragLeave, onDrop, openPicker } = useFileDrop({
  accept: 'image/*',
  onLoad: loadFile,
  onError: (m) => addToast('error', m),
})
</script>

<template>
  <div class="image-base64-app">
    <section class="card">
      <div class="actions">
        <button :aria-pressed="!decode" @click="toggle(false)">图片转 Base64</button>
        <button :aria-pressed="decode" @click="toggle(true)">Base64 转图片</button>
      </div>
      <template v-if="decode">
        <textarea
          class="mono out"
          v-model="raw"
          aria-label="图片 Base64"
          placeholder="Base64 或 Data URL"
          @input="clearPreview"
        ></textarea>
        <div class="actions">
          <button :disabled="!raw.trim()" @click="restore">还原图片</button
          ><a v-if="dataUrl" :href="dataUrl" :download="fileName">下载图片</a>
        </div>
      </template>
      <template v-else>
        <input ref="inputRef" type="file" accept="image/*" class="hidden-input" @change="onFile" />
        <div
          class="drop"
          :class="{ dragging }"
          role="button"
          tabindex="0"
          @click="openPicker"
          @keydown.enter.prevent="openPicker"
          @keydown.space.prevent="openPicker"
          @dragover.prevent="onDragOver"
          @dragleave.prevent="onDragLeave"
          @drop.prevent="onDrop"
        >
          <span>点击选择图片，或拖入图片文件</span>
        </div>
      </template>
      <p v-if="error" class="err">{{ error }}</p>
      <p v-else-if="fileName && !decode" class="hint">
        已选择：<code class="mono">{{ fileName }}</code> · 大小 {{ formatSize(fileSize) }}
      </p>
    </section>

    <div class="grid" v-if="dataUrl">
      <section class="card preview-card">
        <div class="card-title">预览</div>
        <img class="preview" :src="previewUrl" alt="预览" />
      </section>

      <section class="card">
        <div class="card-title">DataURL</div>
        <textarea class="mono out" readonly :value="dataUrl" spellcheck="false"></textarea>
        <div class="actions">
          <CopyButton
            :text="dataUrl"
            variant="mini"
            success-text="已复制 DataURL"
            :toast="addToast"
          />
          <CopyButton
            :text="dataUrl.indexOf(',') >= 0 ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl"
            variant="mini"
            success-text="已复制 Base64"
            :toast="addToast"
          />
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.actions button,
.actions a {
  cursor: pointer;
  border: 0;
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-control);
  padding: 8px 11px;
  border-radius: var(--radius-sm);
}
.actions button[aria-pressed='true'],
.actions a {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.actions {
  margin: 9px 0;
}
.image-base64-app {
  max-width: 1320px;
  margin: 0 auto;
  width: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 1.5rem 1rem;
  color: var(--text-body);
  gap: 1rem;
}
.card {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: 1rem 1.1rem 1.15rem;
}
.card-title {
  font-weight: 600;
  color: var(--text-primary);
  font-size: var(--font-size-title);
  margin-bottom: 0.7rem;
}
.hidden-input {
  display: none;
}
.drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  border: 1px dashed var(--border-light);
  border-radius: var(--radius-lg);
  padding: 1.6rem 1rem;
  color: var(--text-secondary);
  cursor: pointer;
  transition:
    border-color var(--transition-fast),
    color var(--transition-fast);
}
.drop:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.drop:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.drop.dragging {
  border-color: var(--accent);
  color: var(--accent-text);
  background: var(--bg-input);
}
.hint {
  color: var(--text-muted);
  font-size: var(--font-size-control);
  margin: 0.6rem 0 0;
}
.err {
  color: var(--danger-text);
  font-size: var(--font-size-control);
  margin: 0.6rem 0 0;
}
.grid {
  display: grid;
  grid-template-columns: 1fr 2fr;
  gap: 1rem;
}
.preview-card {
  display: flex;
  flex-direction: column;
  align-items: center;
}
.preview {
  max-width: 100%;
  max-height: 360px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-light);
  object-fit: contain;
}
.out {
  width: 100%;
  min-height: 200px;
  resize: vertical;
  background: var(--bg-input);
  color: var(--text-body);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 0.6rem 0.7rem;
  font-size: var(--font-size-control);
  line-height: 1.4;
  outline: none;
  word-break: break-all;
}
.actions {
  display: flex;
  gap: 0.6rem;
  margin-top: 0.8rem;
}
.mini {
  background: var(--bg-card);
  color: var(--text-secondary);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-xs);
  padding: 0.3rem 0.7rem;
  font-size: var(--font-size-small);
  cursor: pointer;
  white-space: nowrap;
}
.mini:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
}
@media (max-width: 880px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
</style>
