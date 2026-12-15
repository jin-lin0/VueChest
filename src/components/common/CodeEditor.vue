<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, keymap, placeholder as cmPlaceholder } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { languages } from '@codemirror/language-data'
import { oneDark } from '@codemirror/theme-one-dark'
import { useTheme } from '@/composables/useTheme'

const props = withDefaults(
  defineProps<{
    modelValue: string
    language?: string
    placeholder?: string
    label?: string
    id?: string
    disabled?: boolean
    wrap?: boolean
  }>(),
  {
    language: 'plaintext',
    placeholder: '',
    label: '代码编辑区',
    id: undefined,
    disabled: false,
    wrap: false,
  },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { isDark } = useTheme()

const host = ref<HTMLElement | null>(null)
const keyboardHintId = useId()
let view: EditorView | null = null
let languageToken = 0

const themeCompartment = new Compartment()
const languageCompartment = new Compartment()
const editableCompartment = new Compartment()

/** 语言包按需加载，用 token 丢弃过期结果，避免快速切换语言时旧包覆盖新包。 */
function applyLanguage(target: EditorView, language: string) {
  const token = ++languageToken
  const name = language.toLowerCase()
  const description =
    !name || name === 'plaintext' || name === 'text'
      ? undefined
      : languages.find(
          (item) =>
            item.name.toLowerCase() === name ||
            item.alias.some((alias) => alias.toLowerCase() === name),
        )
  if (!description) {
    target.dispatch({ effects: languageCompartment.reconfigure([]) })
    return
  }
  description.load().then(
    (support) => {
      if (token === languageToken && target === view) {
        target.dispatch({ effects: languageCompartment.reconfigure(support) })
      }
    },
    () => {
      // 语言包加载失败退回纯文本，不影响编辑
      if (token === languageToken && target === view) {
        target.dispatch({ effects: languageCompartment.reconfigure([]) })
      }
    },
  )
}

function editableExtensions() {
  return [EditorState.readOnly.of(props.disabled), EditorView.editable.of(!props.disabled)]
}

// 用项目 token 覆盖编辑器表面色，语法高亮仍交给语言包 / oneDark。
const surfaceTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--bg-input)',
    color: 'var(--text-primary)',
  },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
    lineHeight: '1.6',
  },
  '.cm-content': {
    padding: '12px 14px',
    caretColor: 'var(--accent)',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--bg-input)',
    border: 'none',
    color: 'var(--text-muted)',
  },
  '.cm-panels': {
    backgroundColor: 'var(--bg-elevated)',
    color: 'var(--text-primary)',
  },
  '&.cm-focused': { outline: 'none' },
})

onMounted(() => {
  if (!host.value) return
  const editor = new EditorView({
    parent: host.value,
    state: EditorState.create({
      doc: props.modelValue,
      extensions: [
        basicSetup,
        props.wrap ? EditorView.lineWrapping : [],
        keymap.of([indentWithTab]),
        cmPlaceholder(props.placeholder),
        languageCompartment.of([]),
        themeCompartment.of(isDark.value ? oneDark : []),
        editableCompartment.of(editableExtensions()),
        EditorView.contentAttributes.of({
          'aria-label': props.label,
          'aria-describedby': keyboardHintId,
          role: 'textbox',
          'aria-multiline': 'true',
        }),
        surfaceTheme,
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return
          const value = update.state.doc.toString()
          if (value !== props.modelValue) emit('update:modelValue', value)
        }),
      ],
    }),
  })
  view = editor
  applyLanguage(editor, props.language)
})

onBeforeUnmount(() => {
  view?.destroy()
  view = null
})

watch(
  () => props.modelValue,
  (value) => {
    if (!view || value === view.state.doc.toString()) return
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
  },
)

watch(
  () => props.language,
  (language) => {
    if (view) applyLanguage(view, language)
  },
)

watch([() => props.disabled, isDark], () => {
  if (!view) return
  view.dispatch({
    effects: [
      editableCompartment.reconfigure(editableExtensions()),
      themeCompartment.reconfigure(isDark.value ? oneDark : []),
    ],
  })
})

defineExpose({
  focus(offset?: number) {
    if (!view) return
    if (offset !== undefined) {
      view.dispatch({
        selection: { anchor: Math.max(0, Math.min(offset, view.state.doc.length)) },
        scrollIntoView: true,
      })
    }
    view.focus()
  },
})
</script>

<template>
  <div class="code-editor-field" :data-code-language="language">
    <div :id="id" ref="host" class="code-editor" :class="{ 'is-disabled': disabled }"></div>
    <p :id="keyboardHintId" class="code-editor-hint">
      <kbd>Tab</kbd> 缩进。先按 <kbd>Esc</kbd>，再按 <kbd>Tab</kbd> 可移出编辑区。
    </p>
  </div>
</template>

<style scoped>
.code-editor-field {
  min-width: 0;
}

.code-editor-hint {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.code-editor {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--border-color);
  border-radius: 9px;
  background: var(--bg-input);
  overflow: hidden;
}

.code-editor:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-light);
}

.code-editor.is-disabled {
  opacity: 0.65;
}

.code-editor :deep(.cm-editor) {
  height: auto;
}

.code-editor :deep(.cm-scroller) {
  min-height: 110px;
  max-height: 320px;
  overflow: auto;
}
</style>
