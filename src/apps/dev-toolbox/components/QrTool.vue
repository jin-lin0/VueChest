<script setup lang="ts">
import { useFileDrop } from '../composables/useFileDrop'
import { ref } from 'vue'
import QRCode from 'qrcode'
import { debounce } from '@/utils/common'
import CopyButton from '@/components/common/CopyButton.vue'
import { useToast } from '@/composables/useToast'
import { useRealtime } from '../composables/useRealtime'

defineOptions({ name: 'QrTool' })

const input = ref('')
const reading = ref(false)
const { inputRef, onFile, openPicker, onDrop, dragging, onDragOver, onDragLeave } = useFileDrop({
  accept: 'image/*',
  onLoad: readImage,
  onError: (msg) => addToast('warning', msg),
})
async function readImage(file: File) {
  if (reading.value) return
  reading.value = true
  try {
    const { default: decode } = await import('jsqr')
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) {
      bitmap.close()
      throw Error()
    }
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const result = decode(
      ctx.getImageData(0, 0, canvas.width, canvas.height).data,
      canvas.width,
      canvas.height,
    )
    if (!result) throw Error()
    input.value = result.data
    generate()
    addToast('success', '已识别二维码')
  } catch {
    addToast('warning', '未识别到二维码')
  } finally {
    reading.value = false
  }
}
let ticket = 0
const dataUrl = ref('')
const error = ref('')

const { addToast } = useToast()

function generate() {
  const id = ++ticket
  error.value = ''
  const text = input.value
  if (!text) {
    dataUrl.value = ''
    return
  }
  QRCode.toDataURL(text)
    .then((url) => {
      if (id === ticket) dataUrl.value = url
    })
    .catch(() => {
      if (id !== ticket) return
      dataUrl.value = ''
      error.value = '二维码生成失败，内容可能过长或包含无法编码的字符'
      addToast('error', error.value)
    })
}

const run = debounce(() => generate(), 200)
useRealtime(run, { watch: input })

generate()
</script>

<template>
  <div class="qr-app">
    <section
      class="card"
      :class="{ dragging }"
      @dragover.prevent="onDragOver"
      @dragleave.prevent="onDragLeave"
      @drop.prevent="onDrop"
    >
      <div class="card-title">
        文本 / URL
        <button class="btn" :disabled="reading" @click="openPicker">
          {{ reading ? '识别中…' : '识别图片' }}
        </button>
        <input hidden ref="inputRef" type="file" accept="image/*" @change="onFile" />
      </div>
      <textarea
        v-model="input"
        class="plain"
        rows="3"
        placeholder="输入要生成二维码的文本或链接…"
        spellcheck="false"
      ></textarea>
      <p v-if="error" class="err">{{ error }}</p>
      <CopyButton :icon="false" :text="input" label="复制文本" :toast="addToast" />
    </section>

    <section class="card qr-card">
      <div class="card-title">二维码预览</div>
      <div class="img-wrap">
        <img v-if="dataUrl" :src="dataUrl" alt="QR Code" class="qr-img" />
        <p v-else class="hint">暂无二维码</p>
      </div>
      <div class="row actions">
        <CopyButton
          :text="dataUrl"
          variant="primary"
          label="复制图片 (data URL)"
          :icon="false"
          success-text="已复制图片 data URL"
          :toast="addToast"
        />
        <a v-if="dataUrl" class="btn" :href="dataUrl" download="qrcode.png">下载 PNG</a>
      </div>
    </section>
  </div>
</template>

<style scoped>
.card.dragging {
  outline: 2px dashed var(--accent);
}
.card-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.card-title button {
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-control);
}

.qr-app {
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
.plain {
  background: var(--bg-input);
  color: var(--text-body);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 0.5rem 0.7rem;
  font-size: var(--font-size-body);
  outline: none;
  width: 100%;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  resize: vertical;
}
.plain:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.15);
}
.hint {
  color: var(--text-muted);
  font-size: var(--font-size-control);
  margin: 0.5rem 0 0;
}
.err {
  color: var(--danger-text);
  font-size: var(--font-size-control);
  margin: 0.5rem 0 0;
}
.qr-card {
  display: flex;
  flex-direction: column;
  align-items: center;
}
.img-wrap {
  width: 240px;
  height: 240px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  padding: 0.5rem;
}
.qr-img {
  max-width: 100%;
  max-height: 100%;
  display: block;
}
.row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}
.actions {
  margin-top: 1rem;
}
.btn {
  background: var(--bg-card);
  color: var(--text-body);
  border: 1px solid var(--border-light);
  padding: 0.5rem 0.9rem;
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-size: var(--font-size-body);
  transition: var(--transition-fast);
  white-space: nowrap;
  text-decoration: none;
}
.btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-text);
}
.btn.primary {
  background: var(--gradient-primary);
  color: var(--accent-contrast);
  border: none;
  font-weight: 600;
}
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
