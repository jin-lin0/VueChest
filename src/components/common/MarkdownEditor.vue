<script lang="ts">
export type MarkdownEditorMode = 'visual' | 'source'

export interface MarkdownEditorPreferences {
  defaultMode: MarkdownEditorMode
  hideModeSwitcher: boolean
}
</script>

<script setup lang="ts">
import type { PickDocument } from '@/lib/markdown-document-link'
import DOMPurify from 'dompurify'
import { defineAsyncComponent, defineComponent, ref, useTemplateRef, watch } from 'vue'
import '@/styles/markdown-editor-typography.css'

const props = withDefaults(
  defineProps<{
    heading?: string
    label: string
    placeholder?: string
    error?: string
    preferredMode?: MarkdownEditorMode
    hideModeSwitcher?: boolean
    modeTarget?: string
    pickDocument?: PickDocument
    readonly?: boolean
  }>(),
  { preferredMode: 'visual' },
)
const model = defineModel<string>({ required: true })

const MarkdownSourceEditor = defineAsyncComponent(() => import('./MarkdownSourceEditor.vue'))
const VisualMarkdownEditor = defineAsyncComponent({
  loader: () => import('./VisualMarkdownEditor.vue'),
  errorComponent: defineComponent({ render: () => null }),
  onError(_error, _retry, fail) {
    useSource('可视化编辑器加载失败，已打开 Markdown。')
    fail()
  },
})
const visual = useTemplateRef<{ flush: () => void }>('visual')
const mode = ref<MarkdownEditorMode>('source')
const sourceNotice = ref('')

function flush() {
  visual.value?.flush()
}
defineExpose({ flush })

function useSource(notice = '') {
  flush()
  mode.value = 'source'
  sourceNotice.value = notice
}

function useVisual() {
  mode.value = 'visual'
  sourceNotice.value = ''
}

watch(
  [() => props.preferredMode, () => props.hideModeSwitcher],
  ([preferred, hidden], [previousMode]) => {
    if (!hidden && preferred === previousMode) return
    if (preferred === 'visual') useVisual()
    else useSource()
  },
  { immediate: true },
)

function sanitizePreview(html: string) {
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true, svg: true } })
}
</script>

<template>
  <section class="markdown-editor" :aria-label="heading || label">
    <div v-if="heading || !hideModeSwitcher" :class="{ 'editor-header': heading || !modeTarget }">
      <h2 v-if="heading">{{ heading }}</h2>
      <Teleport v-if="!hideModeSwitcher" defer :disabled="!modeTarget" :to="modeTarget || 'body'">
        <div
          class="editor-modes"
          :class="{ compact: modeTarget }"
          role="group"
          aria-label="编辑模式"
        >
          <button
            type="button"
            :aria-pressed="mode === 'visual'"
            :disabled="readonly"
            @click="useVisual"
          >
            可视化
          </button>
          <button
            type="button"
            :aria-pressed="mode === 'source'"
            :disabled="readonly"
            @click="useSource()"
          >
            Markdown
          </button>
        </div>
      </Teleport>
    </div>
    <p v-if="error" class="editor-error" role="alert">{{ error }}</p>
    <p v-if="sourceNotice" class="editor-status" role="status">{{ sourceNotice }}</p>
    <Suspense v-if="mode === 'visual'">
      <VisualMarkdownEditor
        ref="visual"
        v-model="model"
        :label="label"
        :readonly="readonly"
        :pick-document="pickDocument"
        @unavailable="useSource"
      />
      <template #fallback><p class="editor-status" role="status">正在加载编辑器</p></template>
    </Suspense>
    <Suspense v-else>
      <MarkdownSourceEditor
        v-model="model"
        class="markdown-source-preview"
        :heading="heading || 'Markdown 正文'"
        :hide-heading="Boolean(heading || modeTarget)"
        :placeholder="placeholder"
        :readonly="readonly"
        :pick-document="pickDocument"
        :sanitize="sanitizePreview"
      />
      <template #fallback
        ><p class="editor-status" role="status">正在加载 Markdown 编辑器</p></template
      >
    </Suspense>
  </section>
</template>

<style scoped>
.markdown-editor {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.editor-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--border-light);
}
.editor-header h2 {
  flex: 1;
  margin: 0;
  font-size: var(--font-size-heading);
  font-weight: 700;
}
.editor-modes {
  display: flex;
  gap: 16px;
}
.editor-modes button {
  padding: 8px 2px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-small);
  cursor: pointer;
}
.editor-modes button[aria-pressed='true'] {
  border-color: var(--accent);
  color: var(--accent-text);
  font-weight: 600;
}
.editor-modes.compact {
  gap: 2px;
  padding: 3px;
  background: var(--bg-subtle);
  border-radius: 9px;
}
.compact button {
  padding: 0 10px;
  min-height: 28px;
  white-space: nowrap;
  border: 0;
  border-radius: 6px;
}
.compact button[aria-pressed='true'] {
  background: var(--bg-card);
  box-shadow: var(--shadow-sm);
}
.editor-modes button:disabled {
  opacity: 0.5;
  cursor: default;
}
.editor-error,
.editor-status {
  margin: 12px 0;
  font-size: var(--font-size-small);
}
.editor-error {
  color: var(--danger-text);
}
.editor-status {
  color: var(--text-muted);
}
</style>
