<script setup lang="ts">
import { WandSparkles } from '@lucide/vue'
import { onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { MdEditor, NormalToolbar, type ExposeParam, type ToolbarNames } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import { useTheme } from '@/composables/useTheme'
import { useToast } from '@/composables/useToast'

defineOptions({ name: 'QuestionMarkdownEditor' })

const model = defineModel<string>({ required: true })
const { isDark } = useTheme()
const { addToast } = useToast()
const editor = useTemplateRef<ExposeParam>('editor')

const viewModes = [
  { value: 'edit', label: '编辑' },
  { value: 'split', label: '分屏' },
  { value: 'preview', label: '仅预览' },
] as const
type ViewMode = (typeof viewModes)[number]['value']
const viewMode = ref<ViewMode>('split')
const formatting = ref(false)
let mounted = true

onBeforeUnmount(() => {
  mounted = false
})

function setViewMode(mode: ViewMode) {
  if (!editor.value || mode === viewMode.value) return
  editor.value.togglePreview(mode !== 'edit')
  if (mode === 'preview') editor.value.togglePreviewOnly(true)
  viewMode.value = mode
}

async function formatMarkdown() {
  const source = model.value
  if (!source.trim() || formatting.value || viewMode.value === 'preview') return
  formatting.value = true
  try {
    const [prettier, { default: markdown }] = await Promise.all([
      import('prettier/standalone'),
      import('prettier/plugins/markdown'),
    ])
    const formatted = await prettier.format(source, { parser: 'markdown', plugins: [markdown] })
    if (mounted && model.value === source) model.value = formatted
  } catch {
    if (mounted) addToast('error', 'Markdown 格式化失败')
  } finally {
    formatting.value = false
  }
}

const toolbars: ToolbarNames[] = [
  'bold',
  'italic',
  'strikeThrough',
  'title',
  'quote',
  '-',
  'codeRow',
  'code',
  '-',
  'unorderedList',
  'orderedList',
  'table',
  'link',
  'image',
  '-',
  'revoke',
  'next',
  0,
  '=',
  1,
  'fullscreen',
]
</script>

<template>
  <MdEditor
    ref="editor"
    v-model="model"
    :class="`answer-markdown view-${viewMode}`"
    :toolbars="toolbars"
    :theme="isDark ? 'dark' : 'light'"
    :read-only="viewMode === 'preview'"
    placeholder="输入参考答案，支持 Markdown 和代码块"
    no-prettier
    no-upload-img
    language="zh-CN"
  >
    <template #defToolbars>
      <NormalToolbar
        title="美化"
        :disabled="formatting || viewMode === 'preview' || !model.trim()"
        @on-click="formatMarkdown"
      >
        <WandSparkles :size="16" aria-hidden="true" />
      </NormalToolbar>
      <div class="view-modes" role="group" aria-label="Markdown 显示模式">
        <button
          v-for="mode in viewModes"
          :key="mode.value"
          type="button"
          :aria-pressed="viewMode === mode.value"
          @click="setViewMode(mode.value)"
        >
          {{ mode.label }}
        </button>
      </div>
    </template>
  </MdEditor>
</template>

<style scoped>
.answer-markdown.md-editor {
  --md-color: var(--text-primary);
  --md-bk-color: var(--bg-card);
  --md-bk-color-outstand: var(--bg-subtle);
  --md-border-color: var(--border-light);
  flex: 1;
  min-height: 400px;
  overflow: hidden;
  border-color: var(--border-light);
  border-radius: 12px;
}

.answer-markdown :deep(.md-editor-toolbar-wrapper) {
  padding: 6px 8px;
}

.answer-markdown :deep(.md-editor-toolbar),
.answer-markdown :deep(.md-editor-toolbar-left) {
  flex-wrap: wrap;
  gap: 4px 1px;
}

.answer-markdown :deep(.md-editor-toolbar-right) {
  gap: 8px;
  margin-inline-start: auto;
}

.answer-markdown :deep(.md-editor-toolbar-item) {
  margin-inline: 1px;
}

.answer-markdown :deep(.md-editor-toolbar-item[title='块级代码']) {
  flex-direction: row;
  gap: 4px;
  min-height: 28px;
  padding-inline: 6px;
  border-radius: 6px;
}

.answer-markdown :deep(.md-editor-toolbar-item[title='块级代码']::after) {
  font-size: var(--font-size-meta);
  white-space: nowrap;
  content: '代码块';
}

.answer-markdown.view-preview :deep(.md-editor-input-wrapper),
.answer-markdown.view-edit :deep(.md-editor-preview-wrapper) {
  visibility: hidden;
}

.view-modes {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: var(--bg-subtle);
}

.view-modes button {
  min-height: 26px;
  padding: 0 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-meta);
  white-space: nowrap;
}

.view-modes button:hover {
  color: var(--text-primary);
}

.view-modes button[aria-pressed='true'] {
  background: var(--bg-card);
  color: var(--accent-text);
  box-shadow: var(--shadow-xs);
}
</style>
