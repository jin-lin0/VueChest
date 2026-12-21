<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { languages } from '@codemirror/language-data'
import { oneDark } from '@codemirror/theme-one-dark'
import { CrepeBuilder } from '@milkdown/crepe/builder'
import { blockEdit } from '@milkdown/crepe/feature/block-edit'
import { codeMirror, setCodeMirrorTheme } from '@milkdown/crepe/feature/code-mirror'
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip'
import { listItem } from '@milkdown/crepe/feature/list-item'
import { placeholder } from '@milkdown/crepe/feature/placeholder'
import { table } from '@milkdown/crepe/feature/table'
import { topBar } from '@milkdown/crepe/feature/top-bar'
import { editorViewCtx, editorViewOptionsCtx } from '@milkdown/kit/core'
import { uploadConfig } from '@milkdown/kit/plugin/upload'
import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/classic.css'
import { useTheme } from '@/composables/useTheme'
import type { PickDocument } from '@/lib/markdown-document-link'
import { useToast } from '@/composables/useToast'
import { insertVisualDocumentLink, visualMarkdownEditing } from '@/lib/visual-markdown-editing'

const props = defineProps<{ label: string; readonly?: boolean; pickDocument?: PickDocument }>()
const model = defineModel<string>({ required: true })
const emit = defineEmits<{ unavailable: [message: string] }>()
const root = useTemplateRef<HTMLElement>('root')
const { isDark } = useTheme()
const { addToast } = useToast()
const ready = ref(false)
let editor: CrepeBuilder | undefined
let disposed = false
let created = false

const toolNames: Record<string, string> = {
  bold: '加粗',
  italic: '斜体',
  strikethrough: '删除线',
  code: '行内代码',
  'bullet-list': '无序列表',
  'ordered-list': '有序列表',
  'task-list': '任务列表',
  link: '链接',
  'document-link': '引用文档',
  table: '表格',
  'code-block': '代码块',
  quote: '引用',
  hr: '分隔线',
}
let toolKeys: string[] = []

// Crepe 切换只读时会销毁工具按钮，重新可编辑后按实际启用的命令补回名称。
function labelTools() {
  root.value
    ?.querySelectorAll<HTMLButtonElement>('.milkdown-top-bar .top-bar-item')
    .forEach((button, index) => {
      const name = toolNames[toolKeys[index]]
      if (!name) return
      // Crepe 的工具按钮原生只响应 pointerdown，保留键盘激活能力。
      if (toolKeys[index] === 'document-link')
        button.onclick = (event) => {
          if (event.detail === 0) void referenceDocument()
        }
      button.title = name
      button.setAttribute('aria-label', name)
    })
}

async function referenceDocument() {
  if (!props.pickDocument || !editor || props.readonly || !ready.value) return
  const view = editor.editor.ctx.get(editorViewCtx)
  if (!(await insertVisualDocumentLink(view, props.pickDocument))) {
    addToast('info', '请在同一段正文中引用文档')
  }
}

function flush() {
  if (!disposed && editor && ready.value) model.value = editor.getMarkdown()
}
defineExpose({ flush })

onMounted(async () => {
  const initial = model.value
  try {
    const instance = new CrepeBuilder({
      root: root.value,
      defaultValue: initial,
      preserveSource: true,
    })
      .addFeature(topBar, {
        buildTopBar(builder) {
          if (props.pickDocument) {
            builder.getGroup('insert').addItem('document-link', {
              icon: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M5 9h4m-4 4h4m6-4h4m-4 4h4"/></svg>',
              active: () => false,
              onRun: () => {
                void referenceDocument()
              },
            })
          }
          toolKeys = builder
            .build()
            .flatMap((group) => group.items.filter((item) => item.onRun).map((item) => item.key))
        },
        headingOptions: [
          { label: '正文', level: null },
          ...[1, 2, 3, 4, 5, 6].map((level) => ({ label: `标题 ${level}`, level })),
        ],
      })
      .addFeature(blockEdit, {
        textGroup: {
          label: '文本',
          text: { label: '正文' },
          h1: { label: '标题 1' },
          h2: { label: '标题 2' },
          h3: { label: '标题 3' },
          h4: { label: '标题 4' },
          h5: { label: '标题 5' },
          h6: { label: '标题 6' },
          quote: { label: '引用' },
          divider: { label: '分隔线' },
        },
        listGroup: {
          label: '列表',
          bulletList: { label: '无序列表' },
          orderedList: { label: '有序列表' },
          taskList: { label: '任务列表' },
        },
        advancedGroup: { label: '插入', codeBlock: { label: '代码块' }, table: { label: '表格' } },
      })
      .addFeature(placeholder, { text: '输入正文，键入 / 插入内容', mode: 'block' })
      .addFeature(listItem)
      .addFeature(table)
      .addFeature(codeMirror, {
        languages: [...languages],
        searchPlaceholder: '搜索语言',
        noResultText: '未找到匹配的语言',
        copyText: '复制',
      })
      .addFeature(linkTooltip, { inputPlaceholder: '输入链接' })

    instance.editor.use(visualMarkdownEditing()).config((ctx) => {
      ctx.update(editorViewOptionsCtx, (options) => ({
        ...options,
        attributes: { role: 'textbox', 'aria-label': props.label, 'aria-multiline': 'true' },
      }))
      // 文档图片用持久 URL，避免将浏览器的临时 blob 地址写入 Markdown。
      ctx.update(uploadConfig.key, (options) => ({ ...options, uploader: async () => [] }))
    })
    editor = instance
    instance.on((listener) => listener.markdownUpdated(flush))
    await instance.create()
    created = true
    if (disposed) {
      await instance.destroy()
      return
    }

    instance.setReadonly(Boolean(props.readonly))
    ready.value = true
    void nextTick(labelTools)
  } catch {
    if (!disposed) emit('unavailable', '可视化编辑器加载失败，已打开 Markdown。')
    if (!created && editor) void editor.destroy().catch(() => {})
  }
})

watch(
  () => props.readonly,
  (readonly) => {
    if (!ready.value) return
    editor?.setReadonly(Boolean(readonly))
    if (!readonly) void nextTick(labelTools)
  },
)

watch([isDark, ready], ([dark, active]) => {
  if (active) editor?.editor.action(setCodeMirrorTheme(dark ? oneDark : []))
})

onUnmounted(() => {
  disposed = true
  if (created && editor) void editor.destroy().catch(() => {})
})
</script>

<template>
  <p v-if="!ready" class="editor-status" role="status">正在加载编辑器</p>
  <div ref="root" class="visual-editor" :class="{ pending: !ready }"></div>
</template>

<style scoped>
.pending {
  visibility: hidden;
}
.editor-status {
  margin: 16px 0;
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.visual-editor :deep(.milkdown) {
  --crepe-color-background: var(--bg-card);
  --crepe-color-on-background: var(--text-primary);
  --crepe-color-surface: var(--bg-card);
  --crepe-color-surface-low: var(--bg-subtle);
  --crepe-color-on-surface: var(--text-primary);
  --crepe-color-on-surface-variant: var(--text-secondary);
  --crepe-color-outline: var(--text-muted);
  --crepe-color-primary: var(--accent-text);
  --crepe-color-secondary: var(--accent-bg);
  --crepe-color-on-secondary: var(--accent-text);
  --crepe-color-inline-code: var(--accent-text);
  --crepe-color-error: var(--danger-text);
  --crepe-color-hover: var(--bg-hover);
  --crepe-color-selected: var(--accent-bg);
  --crepe-color-inline-area: var(--bg-subtle);
  --crepe-color-inverse: var(--text-primary);
  --crepe-color-on-inverse: var(--bg-card);
  --crepe-font-default: inherit;
  --crepe-font-title: inherit;
  --crepe-shadow-1: var(--shadow-sm);
  --crepe-shadow-2: var(--shadow-md);
}
.visual-editor :deep(.ProseMirror) {
  min-height: 350px;
  padding-block: 24px 100px;
  padding-inline: var(--visual-editor-padding-inline, 4px);
  overflow-wrap: anywhere;
}
/* Crepe 默认把选中底设成 --crepe-color-selected（即引用块底色），引用里选字看不清 */
.visual-editor :deep(.milkdown .ProseMirror)::selection,
.visual-editor :deep(.milkdown .ProseMirror *)::selection {
  background: var(--selection-bg);
}
.visual-editor :deep(.milkdown-top-bar) {
  padding-inline: var(--visual-editor-toolbar-padding-inline, 0px);
}
.visual-editor :deep(.milkdown-top-bar .top-bar-item) {
  margin: 3px 2px;
  border-radius: 6px;
}
.visual-editor :deep(.milkdown-top-bar .top-bar-item svg) {
  width: 20px;
  height: 20px;
  color: var(--text-secondary);
  fill: currentColor;
}
.visual-editor :deep(.milkdown-top-bar .top-bar-item.active) {
  background: var(--accent-bg);
}
.visual-editor :deep(.milkdown-top-bar .top-bar-item.active svg) {
  color: var(--accent-text);
}
.visual-editor :deep(.milkdown-top-bar .top-bar-divider) {
  height: 18px;
  margin: 0 7px;
}
.visual-editor :deep(.milkdown-code-block) {
  --crepe-color-surface: var(--bg-subtle);
  margin-block: var(--space-4);
  padding: var(--space-2) var(--space-3) var(--space-3);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
}
.visual-editor :deep(.milkdown-code-block .tools) {
  gap: var(--space-2);
  padding-bottom: var(--space-2);
}
.visual-editor :deep(.milkdown-code-block .tools .language-button),
.visual-editor :deep(.milkdown-code-block .tools-button-group > button) {
  margin: 0;
  background: var(--bg-card);
  opacity: 1;
}
.visual-editor :deep(.milkdown-code-block :is(.cm-activeLine, .cm-activeLineGutter)) {
  background-color: rgba(var(--accent-rgb), 0.1);
}
.visual-editor :deep(.milkdown-code-block .list-wrapper) {
  overflow: hidden;
  width: min(240px, calc(100vw - 64px));
  border: 1px solid var(--border-light);
  background: var(--bg-elevated);
  box-shadow: var(--shadow-md);
}
.visual-editor :deep(.milkdown-code-block .language-list) {
  height: auto;
  max-height: min(216px, 35vh);
  padding-bottom: var(--space-2);
}
@media (max-width: 540px) {
  .visual-editor :deep(.milkdown-top-bar .top-bar-divider) {
    display: none;
  }
  .visual-editor :deep(.milkdown-top-bar .top-bar-heading-label) {
    min-width: 42px;
  }
}
</style>
