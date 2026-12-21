<script setup lang="ts">
import { BookOpenText, WandSparkles } from '@lucide/vue'
import { onBeforeUnmount, onMounted, ref, useId, useTemplateRef } from 'vue'
import { MdEditor, NormalToolbar, type ExposeParam, type ToolbarNames } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import { useTheme } from '@/composables/useTheme'
import { useToast } from '@/composables/useToast'
import { insertSourceDocumentLink, type PickDocument } from '@/lib/markdown-document-link'

const props = withDefaults(
  defineProps<{
    heading?: string
    placeholder?: string
    sanitize?: (html: string) => string
    hideHeading?: boolean
    pickDocument?: PickDocument
    readonly?: boolean
  }>(),
  {
    heading: 'Markdown 正文',
    placeholder: '输入 Markdown 正文',
  },
)

const model = defineModel<string>({ required: true })
const { isDark } = useTheme()
const { addToast } = useToast()
const editor = useTemplateRef<ExposeParam>('editor')
const modeTarget = `markdown-modes-${useId()}`

const viewModes = [
  { value: 'edit', label: '编辑' },
  { value: 'split', label: '分屏' },
  { value: 'preview', label: '仅预览' },
] as const
type ViewMode = (typeof viewModes)[number]['value']
const viewMode = ref<ViewMode>(window.matchMedia('(max-width: 740px)').matches ? 'edit' : 'split')
const fullscreen = ref(false)
const formatting = ref(false)
let mounted = true

onMounted(() => {
  editor.value?.on('fullscreen', (active) => {
    fullscreen.value = active
  })
})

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

async function referenceDocument() {
  const view = editor.value?.getEditorView()
  if (!view || !props.pickDocument || props.readonly || viewMode.value === 'preview') return
  if (!(await insertSourceDocumentLink(view, props.pickDocument))) {
    addToast('info', '请在同一行引用文档')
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
  ...(props.pickDocument ? [2] : []),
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
  <section class="markdown-source" :aria-label="heading">
    <div class="source-heading">
      <h2 v-if="!hideHeading">{{ heading }}</h2>
      <div :id="modeTarget"></div>
    </div>
    <MdEditor
      ref="editor"
      v-model="model"
      :class="`source-input view-${viewMode}`"
      :toolbars="toolbars"
      :theme="isDark ? 'dark' : 'light'"
      :read-only="readonly || viewMode === 'preview'"
      :preview="viewMode !== 'edit'"
      :code-style-reverse="false"
      :placeholder="placeholder"
      :sanitize="sanitize"
      no-prettier
      no-upload-img
      language="zh-CN"
    >
      <template #defToolbars>
        <NormalToolbar
          title="美化"
          :disabled="readonly || formatting || viewMode === 'preview' || !model.trim()"
          @on-click="formatMarkdown"
        >
          <WandSparkles :size="16" aria-hidden="true" />
        </NormalToolbar>
        <div v-show="fullscreen">
          <Teleport :to="'#' + modeTarget" :disabled="fullscreen" defer>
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
          </Teleport>
        </div>
        <NormalToolbar
          v-if="pickDocument"
          title="引用文档"
          :disabled="readonly || viewMode === 'preview'"
          @on-click="referenceDocument"
        >
          <BookOpenText :size="16" aria-hidden="true" />
        </NormalToolbar>
      </template>
    </MdEditor>
  </section>
</template>

<style scoped>
.markdown-source {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 14px;
}

.source-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.source-heading h2 {
  margin: 0;
  font-size: var(--font-size-heading);
  font-weight: 700;
}
.source-heading > div {
  margin-inline-start: auto;
}

.source-input.md-editor {
  --md-color: var(--text-primary);
  --md-bk-color: var(--bg-card);
  --md-bk-color-outstand: var(--bg-subtle);
  --md-border-color: var(--border-light);
  --md-scrollbar-bg-color: transparent;
  flex: 1;
  min-height: 430px;
  overflow: hidden;
  border-color: var(--border-light);
  border-radius: 12px;
}

.source-input :deep(.md-editor-toolbar-wrapper) {
  padding: 7px 10px;
}

.source-input :deep(.md-editor-toolbar),
.source-input :deep(.md-editor-toolbar-left) {
  flex-wrap: wrap;
  gap: 4px 1px;
}

.source-input :deep(.md-editor-toolbar-right) {
  gap: 8px;
  margin-inline-start: auto;
}

.source-input :deep(.md-editor-toolbar-item) {
  margin-inline: 1px;
}

.source-input :deep(.md-editor-toolbar-item[title='块级代码']) {
  flex-direction: row;
  gap: 4px;
  min-height: 28px;
  padding-inline: 6px;
  border-radius: 6px;
}

.source-input :deep(.md-editor-toolbar-item[title='块级代码']::after) {
  font-size: var(--font-size-meta);
  white-space: nowrap;
  content: '代码块';
}

.source-input.view-preview :deep(.md-editor-input-wrapper),
.source-input.view-edit :deep(.md-editor-preview-wrapper) {
  visibility: hidden;
}

.view-split :deep(.md-editor-content-wrapper > .md-editor-custom-scrollbar) {
  display: flex;
  flex-direction: column;
}

.view-split :deep(.md-editor-content-wrapper > .md-editor-custom-scrollbar)::before {
  flex-shrink: 0;
  padding: 7px 16px;
  border-bottom: 1px solid var(--border-light);
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  line-height: 1.5;
}

.view-split :deep(.md-editor-content-wrapper > .md-editor-custom-scrollbar:first-child)::before {
  content: 'Markdown';
}

.view-split :deep(.md-editor-content-wrapper > .md-editor-custom-scrollbar:last-child)::before {
  content: '预览';
}

.view-split :deep(.md-editor-input-wrapper),
.view-split :deep(.md-editor-preview-wrapper) {
  flex: 1;
  min-height: 0;
  height: auto;
}

.source-input :deep(.md-editor-resize-operate) {
  background: var(--border-light);
}

.source-input[data-theme='light'] :deep(.md-editor-preview) {
  --md-theme-code-block-bg-color: var(--bg-subtle);
  --md-theme-code-before-bg-color: var(--bg-subtle);
  --md-theme-code-block-color: var(--text-primary);
  --md-theme-code-line-number-color: var(--text-muted);
  --md-theme-code-block-radius: 8px;
}

.source-input :deep(.md-editor-code-flag) {
  display: none;
}

.source-input :deep(.md-editor-code-action) {
  width: 100%;
  padding-inline: 12px;
}

.source-input :deep(.md-editor-code-lang) {
  margin-inline-end: auto;
}

.view-modes {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-color);
  border-radius: 9px;
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
}

.view-modes button {
  min-height: 30px;
  min-width: 64px;
  padding: 0 12px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-control);
  white-space: nowrap;
}

.view-modes button:hover {
  color: var(--text-primary);
}

.view-modes button[aria-pressed='true'] {
  background: var(--accent-bg);
  color: var(--accent-text);
  font-weight: 600;
}
</style>
