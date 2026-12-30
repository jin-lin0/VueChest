<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Link, Pencil, Trash2, X } from '@lucide/vue'
import PinButton from './PinButton.vue'
import { usePins } from '../composables/usePins'
import { presetId } from '../navigation'
import Drawer from '@/components/common/Drawer.vue'
import { strToU8, zipSync } from 'fflate'
import { downloadFile } from '@/utils/common'
import { copyToClipboard } from '@/utils/clipboard'
import { useToast } from '@/composables/useToast'
import { shareable, encodePipeline, runPipeline, type PipelineStep } from '../pipeline'
import { stepLabel, isCustom } from '../operations'
import {
  STORAGE,
  presets,
  history,
  customOperations,
  persistHistory,
  runCustom,
  type PipelinePlan,
  type Preset,
  type HistoryItem,
} from '../textLibrary'
const props = defineProps<{ steps: PipelineStep[]; stepwise: boolean; panel: string }>()
const steps = computed(() => props.steps)
const emit = defineEmits<{
  apply: [plan: PipelinePlan | HistoryItem]
  close: []
}>()
const { addToast } = useToast()
interface BatchResult {
  id: string
  name: string
  size: number
  output?: string
  error?: string
}

const pins = usePins()
const presetName = ref('')
const batchResults = ref<BatchResult[]>([])
const pendingFiles = ref<File[]>([])
const batchBusy = ref(false)
const batchCompleted = ref(0)
const batchTotal = ref(0)
const batchDragging = ref(false)
const batchInput = ref<HTMLInputElement | null>(null)
const editingPresetId = ref<string | null>(null)
const editingPresetName = ref('')
let batchDragDepth = 0

const successfulBatchResults = computed(() =>
  batchResults.value.filter((item) => item.output !== undefined),
)
const failedBatchCount = computed(
  () => batchResults.value.length - successfulBatchResults.value.length,
)

function persistPresets(next: Preset[]) {
  try {
    localStorage.setItem(STORAGE.presets, JSON.stringify(next))
    presets.value = next
    return true
  } catch {
    addToast('error', '预设保存失败')
    return false
  }
}

function savePreset(pin = false) {
  const name = presetName.value.trim()
  if (!name || !steps.value.length) return
  if (presets.value.some((p) => p.name === name)) {
    addToast('warning', '预设名称已存在')
    return
  }
  const preset = {
    id: crypto.randomUUID(),
    name,
    stepwise: props.stepwise,
    steps: steps.value.map((step) => ({ ...step })),
  }
  if (!persistPresets([preset, ...presets.value])) return
  if (pin) pins.toggle(presetId(preset.id))
  presetName.value = ''
  addToast('success', pin ? '已保存并置顶' : '预设已保存')
}

function removePreset(id: string) {
  if (editingPresetId.value === id) cancelEditPreset()
  persistPresets(presets.value.filter((preset) => preset.id !== id))
}

function clearHistory() {
  history.value = []
  localStorage.removeItem(STORAGE.history)
}

function removeHistoryItem(id: string) {
  history.value = history.value.filter((item) => item.id !== id)
  persistHistory()
}

function beginEditPreset(preset: Preset) {
  editingPresetId.value = preset.id
  editingPresetName.value = preset.name
}

function cancelEditPreset() {
  editingPresetId.value = null
  editingPresetName.value = ''
}

function commitPresetName(preset: Preset) {
  const name = editingPresetName.value.trim()
  if (!name || name === preset.name) {
    cancelEditPreset()
    return
  }
  if (presets.value.some((p) => p.name === name && p.id !== preset.id)) {
    addToast('warning', '预设名称已存在')
    return
  }
  if (
    !persistPresets(presets.value.map((item) => (item.id === preset.id ? { ...item, name } : item)))
  )
    return
  cancelEditPreset()
  addToast('success', `预设已改名为「${name}」`)
}

function onPresetNameKeydown(event: KeyboardEvent, preset: Preset) {
  if (event.key === 'Enter') {
    event.preventDefault()
    commitPresetName(preset)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    cancelEditPreset()
  }
}

function buildPipelineShareUrl(plan: PipelinePlan) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  url.searchParams.set('tool', 'text-transform')
  url.searchParams.set('p', encodePipeline(plan.steps))
  if (plan.stepwise) url.searchParams.set('mode', 'step')
  else url.searchParams.delete('mode')
  return url.toString()
}

async function sharePreset(preset: Preset) {
  await copyToClipboard(buildPipelineShareUrl(preset), () =>
    addToast('success', `预设「${preset.name}」链接已复制`),
  )
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function formatHistoryTime(createdAt: number) {
  return new Date(createdAt).toLocaleString([], {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function historyPreview(value: string) {
  return value.replace(/\s+/g, ' ').trim().slice(0, 90) || '空输入'
}

function describeSteps(historySteps: PipelineStep[]) {
  return historySteps.map((step) => stepLabel(step, customOperations.value)).join(' → ')
}

async function processBatchFiles(files: File[], confirmed = false) {
  if (!files.length || batchBusy.value) return
  if (!steps.value.some((s) => !s.disabled)) {
    addToast('warning', '请先添加至少一个处理步骤')
    return
  }

  if (!confirmed && steps.value.some((s) => isCustom(s.operation) && !s.disabled)) {
    pendingFiles.value = files
    return
  }
  pendingFiles.value = []
  const plan = steps.value.map((s) => ({ ...s }))
  const acceptedFiles = files.slice(0, 30)
  if (files.length > 30) addToast('warning', '单次最多处理 30 个文件，已忽略其余文件')
  batchResults.value = []
  batchCompleted.value = 0
  batchTotal.value = acceptedFiles.length
  batchBusy.value = true
  try {
    for (const file of acceptedFiles) {
      try {
        const result = await runPipeline(await file.text(), plan, runCustom)
        batchResults.value.push({
          id: crypto.randomUUID(),
          name: file.name,
          size: file.size,
          output: result.output,
        })
      } catch (reason) {
        batchResults.value.push({
          id: crypto.randomUUID(),
          name: file.name,
          size: file.size,
          error: reason instanceof Error ? reason.message : '处理失败',
        })
      } finally {
        batchCompleted.value += 1
      }
    }
  } finally {
    batchBusy.value = false
  }

  const successCount = successfulBatchResults.value.length
  const message = failedBatchCount.value
    ? `批量处理完成：${successCount} 个成功，${failedBatchCount.value} 个失败`
    : `${successCount} 个文件处理完成`
  addToast(failedBatchCount.value ? 'warning' : 'success', message)
}

async function runBatch(event: Event) {
  const target = event.target as HTMLInputElement
  await processBatchFiles(Array.from(target.files || []))
  target.value = ''
}

function openBatchPicker() {
  batchInput.value?.click()
}

function isFileDrag(event: DragEvent) {
  return [...(event.dataTransfer?.types || [])].includes('Files')
}

function onBatchDragEnter(event: DragEvent) {
  if (batchBusy.value || !isFileDrag(event)) return
  batchDragDepth += 1
  batchDragging.value = true
}

function onBatchDragOver(event: DragEvent) {
  if (batchBusy.value || !isFileDrag(event)) return
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

function onBatchDragLeave() {
  batchDragDepth = Math.max(0, batchDragDepth - 1)
  if (!batchDragDepth) batchDragging.value = false
}

async function runDroppedBatch(event: DragEvent) {
  batchDragDepth = 0
  batchDragging.value = false
  await processBatchFiles(Array.from(event.dataTransfer?.files || []))
}

function clearBatchResults() {
  batchResults.value = []
  batchCompleted.value = 0
  batchTotal.value = 0
}

function downloadBatch() {
  const usedNames = new Set<string>()
  const entries = Object.fromEntries(
    successfulBatchResults.value.map((item) => {
      let name = item.name
      let count = 1
      while (usedNames.has(name)) name = item.name + '-' + ++count
      usedNames.add(name)
      return [name + '.out.txt', strToU8(item.output || '')]
    }),
  )
  downloadFile('pipeline-results.zip', new Blob([zipSync(entries)], { type: 'application/zip' }))
  addToast('success', `已打包 ${successfulBatchResults.value.length} 个处理结果`)
}
</script>
<template>
  <Drawer :open="!!panel" side="right" :width="480" :title="panel" @close="emit('close')">
    <section class="library">
      <div v-if="panel === '预设'" class="extra-card preset-card">
        <div class="preset-create">
          <input
            v-model="presetName"
            maxlength="40"
            aria-label="新预设名称"
            placeholder="预设名称"
            @keydown.enter="!$event.isComposing && savePreset()"
          /><button :disabled="!presetName.trim() || !steps.length" @click="savePreset()">
            保存
          </button>
          <button :disabled="!presetName.trim() || !steps.length" @click="savePreset(true)">
            保存并置顶
          </button>
        </div>
        <p v-if="!presets.length" class="empty-state">暂无预设</p>
        <div v-for="preset in presets" :key="preset.id" class="preset-row">
          <template v-if="editingPresetId === preset.id">
            <input
              v-model="editingPresetName"
              class="preset-name-input"
              maxlength="40"
              autofocus
              aria-label="修改预设名称"
              @blur="commitPresetName(preset)"
              @keydown="onPresetNameKeydown($event, preset)"
            />
            <button
              class="icon-button confirm-action"
              title="保存名称"
              aria-label="保存预设名称"
              @mousedown.prevent
              @click="commitPresetName(preset)"
            >
              <Check :size="15" />
            </button>
            <button
              class="icon-button"
              title="取消改名"
              aria-label="取消修改预设名称"
              @mousedown.prevent
              @click="cancelEditPreset"
            >
              <X :size="15" />
            </button>
          </template>
          <template v-else>
            <button
              class="preset-apply"
              :title="`应用预设：${preset.name}`"
              @click="emit('apply', preset)"
            >
              <span>{{ preset.name }}</span>
              <small>{{ preset.stepwise ? '分步 · ' : '' }}{{ preset.steps.length }} 步</small>
            </button>
            <div class="row-actions">
              <PinButton
                class="icon-button"
                :item-id="presetId(preset.id)"
                :name="'预设 ' + preset.name"
              />
              <button
                class="icon-button"
                title="重命名"
                :aria-label="`重命名预设：${preset.name}`"
                @click="beginEditPreset(preset)"
              >
                <Pencil :size="15" />
              </button>
              <button
                v-if="shareable(preset.steps)"
                class="icon-button"
                title="复制分享链接"
                :aria-label="`分享预设：${preset.name}`"
                @click.stop="sharePreset(preset)"
              >
                <Link :size="15" />
              </button>
              <button
                class="icon-button danger-action"
                title="删除预设"
                :aria-label="`删除预设：${preset.name}`"
                @click="removePreset(preset.id)"
              >
                <Trash2 :size="15" />
              </button>
            </div>
          </template>
        </div>
      </div>
      <div
        v-if="panel === '批量处理'"
        class="extra-card batch-card"
        @dragenter.prevent="onBatchDragEnter"
        @dragover.prevent="onBatchDragOver"
        @dragleave.prevent="onBatchDragLeave"
        @drop.stop.prevent="runDroppedBatch"
      >
        <header>
          <span>▦</span>
          <div>
            <h3>批量文件</h3>
          </div>
          <small v-if="batchBusy" class="card-count">{{ batchCompleted }}/{{ batchTotal }}</small>
        </header>
        <div class="batch-intake">
          <span class="batch-file-icon">▤</span>
          <span class="batch-intake-copy">
            <strong>{{
              batchBusy ? `正在处理 ${batchCompleted} / ${batchTotal}` : '添加待处理文件'
            }}</strong>
            <small>TXT、JSON、CSV、XML、YAML · 最多 30 个</small>
          </span>
          <button
            type="button"
            class="choose-files-button"
            :disabled="batchBusy"
            @click="openBatchPicker"
          >
            {{ batchBusy ? '处理中…' : '＋ 选择文件' }}
          </button>
        </div>
        <input
          ref="batchInput"
          class="file-input"
          type="file"
          multiple
          :disabled="batchBusy"
          accept="text/*,.json,.csv,.xml,.yaml,.yml"
          @change="runBatch"
        />
        <div v-if="batchDragging" class="batch-drop-overlay" role="status">
          <span>↓</span>
          <strong>松开添加文件</strong>
          <small>最多接收 30 个文本文件</small>
        </div>
        <div v-if="pendingFiles.length" class="batch-summary">
          <button @click="processBatchFiles(pendingFiles, true)">
            运行 JS · {{ Math.min(30, pendingFiles.length) }} 个文件
          </button>
          <button @click="pendingFiles = []">取消</button>
        </div>
        <div v-if="batchBusy" class="batch-progress" aria-label="批量处理进度">
          <span
            :style="{ width: `${batchTotal ? (batchCompleted / batchTotal) * 100 : 0}%` }"
          ></span>
        </div>
        <template v-if="batchResults.length">
          <div class="batch-summary">
            <p>
              <strong>{{ successfulBatchResults.length }}</strong> 成功
              <span v-if="failedBatchCount"
                >· <strong class="failed">{{ failedBatchCount }}</strong> 失败</span
              >
            </p>
            <div class="row-actions">
              <button
                v-if="successfulBatchResults.length"
                class="download-batch"
                :disabled="batchBusy"
                @click="downloadBatch"
              >
                ↓ 下载 ZIP
              </button>
              <button
                class="icon-button"
                title="清空结果"
                :disabled="batchBusy"
                aria-label="清空批量处理结果"
                @click="clearBatchResults"
              >
                ×
              </button>
            </div>
          </div>
          <ul class="batch-result-list">
            <li v-for="item in batchResults" :key="item.id" :class="{ failed: item.error }">
              <span class="result-status">{{ item.error ? '!' : '✓' }}</span>
              <span class="result-file">
                <strong :title="item.name">{{ item.name }}</strong>
                <small>{{ item.error || formatFileSize(item.size) }}</small>
              </span>
            </li>
          </ul>
        </template>
      </div>
      <div v-if="panel === '运行记录'" class="extra-card history-card">
        <header>
          <button v-if="history.length" class="text-button danger-action" @click="clearHistory">
            清空记录
          </button>
        </header>
        <p v-if="!history.length" class="empty-state">暂无记录</p>
        <div v-else class="history-list">
          <article v-for="item in history" :key="item.id" class="history-row">
            <button class="history-main" @click="emit('apply', item)">
              <span class="history-meta">
                <time
                  :datetime="new Date(item.createdAt).toISOString()"
                  :title="new Date(item.createdAt).toLocaleString()"
                >
                  {{ formatHistoryTime(item.createdAt) }}
                </time>
                <small
                  >{{ item.steps.length }} 步 · 输出
                  {{ item.output.length.toLocaleString() }} 字符</small
                >
              </span>
              <strong :title="describeSteps(item.steps)">{{ describeSteps(item.steps) }}</strong>
              <span class="history-preview">{{ historyPreview(item.input) }}</span>
            </button>
            <button
              class="icon-button danger-action history-delete"
              title="删除这条记录"
              aria-label="删除这条运行记录"
              @click="removeHistoryItem(item.id)"
            >
              ×
            </button>
          </article>
        </div>
      </div>
    </section>
  </Drawer>
</template>
<style scoped>
.library {
  font-size: var(--font-size-body);
  color: var(--text-body);
}
.extra-card button {
  background: var(--bg-subtle);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--text-secondary);
  cursor: pointer;
}
.extra-card button:enabled:hover {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.extra-card .failed {
  color: var(--danger-text);
}
.extra-card > header {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 14px;
}

.extra-card > header > span {
  display: grid;
  width: 30px;
  height: 30px;
  flex: none;
  place-items: center;
  border-radius: 9px;
  background: var(--accent-bg);
  color: var(--accent-text);
}

.extra-card > header > div {
  min-width: 0;
  flex: 1;
}

.extra-card h3,
.extra-card p {
  margin: 0;
}

.extra-card h3 {
  color: var(--text-primary);
  font-size: var(--font-size-body);
}

.extra-card header p {
  margin-top: 2px;
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}

.card-count {
  display: inline-flex;
  min-width: 25px;
  height: 25px;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  padding: 0 8px;
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
  font-weight: 700;
}

.extra-card input:not([type='file']) {
  box-sizing: border-box;
  min-width: 0;
  flex: 1;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  outline: none;
  padding: 8px 9px;
  background: var(--bg-input);
  color: var(--text-primary);
}

.extra-card input:not([type='file']):focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.08);
}

.preset-create {
  display: flex;
  font-size: var(--font-size-control);
  white-space: nowrap;
  gap: 7px;
  margin-bottom: 10px;
}

.preset-create button,
.download-batch,
.extra-card > header > button {
  padding: 7px 9px;
}

.extra-card button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.empty-state {
  display: grid;
  min-height: 64px;
  place-items: center;
  border: 1px dashed var(--border-light);
  border-radius: 10px;
  padding: 12px;
  color: var(--text-muted);
  font-size: var(--font-size-small);
  text-align: center;
}

.preset-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 7px;
  align-items: center;
  margin-top: 7px;
}

.preset-row:has(.preset-name-input) {
  grid-template-columns: minmax(0, 1fr) 32px 32px;
}

.preset-apply {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  overflow: hidden;
  text-align: left;
}

.preset-apply > span {
  overflow: hidden;
  color: var(--text-primary);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preset-apply > small {
  flex: none;
  color: var(--text-muted);
  font-size: var(--font-size-caption);
}

.row-actions {
  display: flex;
  gap: 5px;
}

.extra-card .icon-button {
  display: grid;
  width: 32px;
  height: 32px;
  flex: none;
  place-items: center;
  padding: 0;
}

.extra-card .icon-button[aria-pressed='true'] {
  color: var(--accent-text);
  background: var(--accent-bg);
}
@media (max-width: 440px) {
  .preset-row:not(:has(.preset-name-input)) {
    grid-template-columns: minmax(0, 1fr);
  }
  .preset-row .row-actions {
    justify-content: flex-end;
  }
}

.extra-card .danger-action:hover:not(:disabled) {
  border-color: var(--danger);
  background: var(--danger-bg);
  color: var(--danger-text);
}

.extra-card .confirm-action,
.extra-card .confirm-action:hover:not(:disabled) {
  border-color: var(--success);
  background: var(--success-bg);
  color: var(--success-text);
}

.batch-card {
  position: relative;
}

.batch-intake {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  gap: 11px;
  align-items: center;
  border: 1px solid var(--border-light);
  border-radius: 12px;
  padding: 10px;
  background: var(--bg-page);
}

.batch-file-icon {
  display: grid;
  width: 36px;
  height: 36px;
  flex: none;
  place-items: center;
  border-radius: 10px;
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: var(--font-size-title-lg);
  font-weight: 800;
}

.batch-intake-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 3px;
}

.batch-intake-copy strong {
  color: var(--text-primary);
  font-size: var(--font-size-control);
}

.batch-intake-copy small {
  overflow: hidden;
  color: var(--text-muted);
  font-size: var(--font-size-meta);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.extra-card .choose-files-button {
  border-color: var(--accent);
  padding: 8px 11px;
  background: var(--accent);
  color: var(--accent-contrast);
  font-size: var(--font-size-small);
  font-weight: 700;
  white-space: nowrap;
}

.extra-card .choose-files-button:hover:not(:disabled) {
  border-color: var(--accent-strong);
  background: var(--accent-strong);
  color: var(--accent-contrast);
}

.file-input {
  display: none;
}

.batch-drop-overlay {
  position: absolute;
  inset: 8px;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 4px;
  border: 2px dashed var(--accent);
  border-radius: 13px;
  background: color-mix(in srgb, var(--bg-card) 90%, var(--accent-bg));
  color: var(--text-secondary);
  pointer-events: none;
  box-shadow: var(--shadow-md);
  backdrop-filter: blur(8px);
}

.batch-drop-overlay > span {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  margin-bottom: 3px;
  border-radius: 11px;
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: var(--font-size-heading);
  font-weight: 800;
}

.batch-drop-overlay strong {
  color: var(--text-primary);
  font-size: var(--font-size-body);
}

.batch-drop-overlay small {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}

.batch-progress {
  height: 3px;
  overflow: hidden;
  margin-top: 8px;
  border-radius: 999px;
  background: var(--bg-subtle);
}

.batch-progress span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--gradient-primary);
  transition: width 0.2s ease;
}

.batch-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
}

.batch-summary p {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.batch-summary p > strong:first-child {
  color: var(--success-text);
}

.download-batch {
  color: var(--accent-text);
}

.batch-result-list {
  display: flex;
  max-height: 220px;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.batch-result-list li {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  border-radius: 9px;
  padding: 7px 9px;
  background: var(--success-bg);
  color: var(--success-text);
}

.batch-result-list li.failed {
  background: var(--danger-bg);
}

.result-status {
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 50%;
  background: var(--bg-card);
  font-size: var(--font-size-meta);
  font-weight: 800;
}

.result-file {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 1px;
}

.result-file strong {
  overflow: hidden;
  color: var(--text-primary);
  font-size: var(--font-size-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-file small {
  overflow: hidden;
  color: currentColor;
  font-size: var(--font-size-caption);
  opacity: 0.82;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.extra-card .text-button {
  border: 0;
  padding: 5px 7px;
  background: transparent;
  font-size: var(--font-size-meta);
}

.history-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.history-row {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr) 32px;
  gap: 4px;
  align-items: start;
  border: 1px solid var(--border-light);
  border-radius: 11px;
  background: var(--bg-page);
  transition:
    border-color 0.16s ease,
    background 0.16s ease;
}

.history-row:hover {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border-light));
  background: var(--accent-bg);
}

.extra-card .history-main {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: stretch;
  gap: 5px;
  border: 0;
  padding: 10px 8px 10px 11px;
  background: transparent;
  text-align: left;
}

.extra-card .history-main:hover {
  background: transparent;
}

.history-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.history-meta time {
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
  font-weight: 700;
}

.history-meta small {
  color: var(--text-muted);
  font-size: var(--font-size-caption);
}

.history-main > strong,
.history-preview {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-main > strong {
  color: var(--text-primary);
  font-size: var(--font-size-small);
}

.history-preview {
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
}

.history-delete {
  margin: 6px 5px 0 0;
}

.history-list {
  grid-template-columns: 1fr;
}
@media (max-width: 480px) {
  .batch-intake {
    display: flex;
    flex-wrap: wrap;
  }
}
</style>
