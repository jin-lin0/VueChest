<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { CircleCheck, CircleX, CodeXml, ListChecks, Play, RotateCcw, Square } from '@lucide/vue'
import CodeEditor from '@/components/common/CodeEditor.vue'
import { useConfirm } from '@/composables/useConfirm'
import { getStorage, removeStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import type { CodePractice } from '@/types/interview'
import type { RunResult } from '../runner/execute'
import { starterCursor } from '../practice-preview'
import { handleEditorShortcut } from '../editor-shortcut'
import PracticeFailure from './PracticeFailure.vue'

const props = defineProps<{ questionId: number; practice: CodePractice }>()
const config = props.practice
const initial = config.starter
const editor = ref<InstanceType<typeof CodeEditor> | null>(null)
const { confirm } = useConfirm()
const storageKey = STORAGE_KEYS.INTERVIEW_PRACTICE_PREFIX + props.questionId + ':' + config.mode
const saved = getStorage<{ draft: string }>(storageKey)
const draft = ref(saved?.draft?.trim() ? saved.draft : initial)
const running = ref(false)
const result = ref<RunResult>()
let worker: Worker | undefined
let timeout: number | undefined
let saveTimer: number | undefined

function saveDraft() {
  clearTimeout(saveTimer)
  saveTimer = undefined
  if (draft.value === initial || !draft.value.trim()) removeStorage(storageKey)
  else setStorage(storageKey, { draft: draft.value })
}

if (saved && ('history' in saved || draft.value === initial)) saveDraft()

watch(draft, () => {
  result.value = undefined
  clearTimeout(saveTimer)
  saveTimer = window.setTimeout(saveDraft, 400)
})

async function reset() {
  if (running.value || draft.value === initial) return
  if (!(await confirm(initial ? '恢复初始代码？当前修改将丢失。' : '清空当前代码？'))) return
  draft.value = initial
  await nextTick()
  saveDraft()
  editor.value?.focus(starterCursor(initial))
}

function stop() {
  clearTimeout(timeout)
  worker?.terminate()
  worker = undefined
  running.value = false
}

onBeforeUnmount(() => {
  stop()
  if (saveTimer !== undefined) saveDraft()
})

function run(testAll = false) {
  if (running.value) return
  running.value = true
  result.value = undefined
  function finish(data: RunResult) {
    stop()
    result.value = data
  }
  function fail(error: string) {
    finish({ status: 'error', error })
  }
  try {
    worker = new Worker(new URL('../runner/practice.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = (event: MessageEvent<RunResult>) => finish(event.data)
    worker.onerror = () => fail('无法启动运行环境，请刷新后重试')
    timeout = window.setTimeout(() => fail('运行超时，已停止执行'), 6000)
    worker.postMessage({
      code: draft.value,
      tests: testAll
        ? config.tests.map(({ expression, expected }) => ({ expression, expected }))
        : [],
    })
  } catch {
    fail('当前浏览器无法启动运行环境')
  }
}
</script>

<template>
  <section class="practice" aria-label="手写练习">
    <div class="workspace">
      <div class="bar">
        <h2><CodeXml :size="17" />JavaScript</h2>
        <button class="reset" type="button" :disabled="running || draft === initial" @click="reset">
          <RotateCcw :size="14" />重置
        </button>
        <div class="actions">
          <button v-if="running" type="button" @click="stop"><Square :size="14" />停止运行</button>
          <template v-else>
            <button
              type="button"
              :class="{ primary: !config.tests.length }"
              :disabled="!draft.trim()"
              @click="run()"
            >
              <Play :size="14" />运行
            </button>
            <button
              v-if="config.tests.length"
              class="primary"
              type="button"
              :disabled="!draft.trim()"
              @click="run(true)"
            >
              <ListChecks :size="16" />运行测试
            </button>
          </template>
        </div>
      </div>
      <CodeEditor
        ref="editor"
        v-model="draft"
        label="手写练习代码"
        language="javascript"
        wrap
        :disabled="running"
        @keydown.capture="handleEditorShortcut($event)"
      />
    </div>
    <div v-if="running || result" class="output" role="status">
      <b v-if="running">正在运行…</b>
      <b v-else-if="result?.status === 'passed'" class="pass">
        <CircleCheck :size="17" />测试全部通过
      </b>
      <template v-else-if="result?.status === 'failed'">
        <b class="fail"><CircleX :size="17" />测试未通过</b>
        <PracticeFailure :test="result.test" :actual="result.actual" />
      </template>
      <template v-else-if="result?.status === 'error'">
        <b class="fail"><CircleX :size="17" />运行出错</b>
        <pre>{{ result.error }}</pre>
      </template>
      <template v-else-if="result?.status === 'output'">
        <b>运行结果</b>
        <pre>{{ result.output || '没有控制台输出' }}</pre>
      </template>
    </div>
  </section>
</template>

<style scoped>
.practice {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
  margin-top: 18px;
  font-size: var(--font-size-control);
  color: var(--text-primary);
  container-type: inline-size;
}
.bar,
.actions,
h2,
button {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bar {
  flex-wrap: wrap;
  justify-content: space-between;
}
h2 {
  font-size: var(--font-size-control);
  font-weight: 650;
  margin: 0;
}
h2 svg {
  color: var(--accent-text);
}
.workspace {
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--bg-input);
}
.workspace:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-bg);
}
.workspace .bar {
  padding: 9px 12px 9px 16px;
  background: var(--bg-page);
  border-bottom: 1px solid var(--border-light);
}
.actions {
  margin-left: auto;
}
button {
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  background: var(--bg-card);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  padding: 0 12px;
  min-height: 34px;
  gap: 6px;
}
button:hover:not(:disabled) {
  color: var(--accent-text);
  border-color: var(--accent-light);
}
button.primary {
  border-color: transparent;
  background: color-mix(in srgb, var(--accent) 80%, black);
  color: var(--accent-contrast);
}
button.primary:hover:not(:disabled) {
  color: var(--accent-contrast);
  filter: brightness(0.92);
}
button.reset {
  border-color: transparent;
  background: none;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  padding: 0 8px;
}
button:disabled {
  cursor: not-allowed;
  opacity: 0.52;
}
button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.workspace :deep(.code-editor) {
  border: 0;
  box-shadow: none;
  border-radius: 0;
}
.workspace :deep(.cm-scroller) {
  min-height: clamp(184px, 26vh, 300px);
  max-height: 52vh;
  font-size: calc(var(--font-size-control) * var(--quiz-scale, 1));
}
.output b {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
.output pre {
  margin: 8px 0 0;
  padding: 12px 16px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  font: calc(var(--font-size-control) * var(--quiz-scale, 1)) / 1.6 var(--font-mono, monospace);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 260px;
  overflow: auto;
}
.pass {
  color: var(--success-text);
}
.fail {
  color: var(--danger-text);
}
@container (max-width:430px) {
  .workspace :deep(.cm-content) {
    padding-inline: 6px;
  }
  .workspace .bar {
    padding: 8px 10px;
    gap: 4px;
  }
  .workspace h2 {
    font-size: var(--font-size-small);
    gap: 4px;
  }
  .workspace h2 svg,
  .actions svg {
    display: none;
  }
  button {
    font-size: var(--font-size-small);
    padding: 0 8px;
    gap: 4px;
  }
  button.reset {
    padding: 0 4px;
  }
  .actions {
    gap: 4px;
  }
}
</style>
