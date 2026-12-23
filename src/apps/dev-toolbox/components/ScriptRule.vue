<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { AlignLeft, CodeXml } from '@lucide/vue'
import type { Plugin } from 'prettier'
import { useToast } from '@/composables/useToast'
import Modal from '@/components/common/Modal.vue'
import CodeEditor from './CodeEditor.vue'
import RuleSelect from './RuleSelect.vue'
import { RULES_KEY, type ScriptRule } from '../scriptRules'
import { rules } from '../textLibrary'
const selected = defineModel<string>()
const codeId = useId()
const { addToast } = useToast()
const editing = ref(false)
const editingId = ref('')
const name = ref('')
const code = ref('')
const current = computed(() => rules.value.find((r) => r.id === selected.value))
watch(
  () => current.value?.name,
  (name) => {
    if (name) localStorage.setItem('dev-toolbox:tt:current', name)
  },
)
const selection = computed({
  get: () => current.value?.name || '',
  set: (name: string) => {
    selected.value = rules.value.find((r) => r.name === name)?.id
  },
})
function update(next: ScriptRule[]) {
  try {
    localStorage.setItem(RULES_KEY, JSON.stringify(next))
    rules.value = next
    return true
  } catch {
    addToast('error', '规则保存失败')
    return false
  }
}
function rename(oldName: string, name: string) {
  if (!name.trim() || rules.value.some((r) => r.name === name))
    return addToast('error', '规则名称无效或重复')
  update(rules.value.map((r) => (r.name === oldName ? { ...r, name } : r)))
}
function remove(name: string) {
  if (update(rules.value.filter((r) => r.name !== name)) && !current.value)
    selected.value = undefined
}
function open(rule?: ScriptRule) {
  editingId.value = rule?.id || ''
  name.value = rule?.name || ''
  code.value =
    rule?.code ??
    (rules.value.length ? '' : localStorage.getItem('dev-toolbox:tt:code')) ??
    'return input'
  editing.value = true
}
function save() {
  const title = name.value.trim()
  if (!title || !code.value.trim()) return
  if (rules.value.some((r) => r.name === title && r.id !== editingId.value))
    return addToast('error', '规则名称重复')
  const rule = { id: editingId.value || crypto.randomUUID(), name: title, code: code.value }
  if (
    !update(
      editingId.value
        ? rules.value.map((r) => (r.id === rule.id ? rule : r))
        : [...rules.value, rule],
    )
  )
    return
  selected.value = rule.id
  editing.value = false
}
function splitImports(code: string): { imports: string; body: string } {
  const lines = code.split('\n')
  let start = -1
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    if (/^import\s+(?:\*|\{|[A-Za-z$_])/.test(t) && !t.startsWith('import(')) {
      start = i
      break
    }
  }
  if (start === -1) return { imports: '', body: code }
  const importLines: string[] = []
  let inImport = true
  let i = start
  for (; i < lines.length && inImport; i++) {
    const t = lines[i].trim()
    importLines.push(lines[i])
    const closed = t.includes('}') && t.includes('from')
    const endsSemi = t.endsWith(';')
    const endsParen = t.trimEnd().endsWith(')')
    inImport = !(closed || endsSemi || endsParen)
  }
  const imports = importLines.join('\n')
  const body = lines.filter((_, idx) => idx < start || idx >= i).join('\n')
  return { imports, body }
}

const PRETTIER_OPTS = {
  parser: 'babel',
  semi: false,
  singleQuote: true,
  printWidth: 100,
} as const

async function formatRuleCode(raw: string): Promise<string | null> {
  if (!raw.trim()) return null
  try {
    const prettier = await import('prettier/standalone')
    const babel = await import('prettier/plugins/babel')
    const estree = await import('prettier/plugins/estree')
    const { imports, body } = splitImports(raw)
    let formattedBody = body
    if (body.trim()) {
      const wrapped = `async function __wrap(){\n${body}\n}`
      const fmt = await prettier.format(wrapped, {
        ...PRETTIER_OPTS,
        plugins: [babel, estree] as unknown as Plugin[],
      })
      const open = fmt.indexOf('{')
      const close = fmt.lastIndexOf('}')
      formattedBody = fmt
        .slice(open + 1, close)
        .replace(/^\n+/, '')
        .replace(/\n+$/, '')
    }
    return (imports ? imports + '\n\n' : '') + formattedBody
  } catch {
    return null
  }
}

async function formatEditRule() {
  const formatted = await formatRuleCode(code.value)
  if (formatted !== null) {
    code.value = formatted
    addToast('success', '已格式化代码')
  } else {
    addToast('error', '格式化失败：代码存在语法错误')
  }
}
</script>
<template>
  <RuleSelect v-model="selection" :rules="rules" @delete="remove" @rename="rename" />
  <button :disabled="!current" @click="open(current)">编辑规则</button>
  <button @click="open()">新增规则</button>
  <Modal v-model:open="editing" title="JavaScript 规则" :icon="CodeXml" :width="840">
    <div class="rule">
      <label class="name-field">
        规则名称
        <input
          v-model="name"
          maxlength="60"
          autofocus
          @keydown.ctrl.s.prevent="formatEditRule"
          @keydown.meta.s.prevent="formatEditRule"
        />
      </label>
      <div class="code-heading">
        <label :for="codeId">规则代码</label>
        <button class="format" :disabled="!code.trim()" @click="formatEditRule">
          <AlignLeft :size="15" aria-hidden="true" />格式化
        </button>
      </div>
      <CodeEditor
        :input-id="codeId"
        v-model="code"
        class="rule-code"
        language="javascript"
        placeholder="return input"
        @save="formatEditRule"
      />
    </div>
    <template #footer>
      <button class="vc-modal-action" @click="editing = false">取消</button>
      <button
        class="vc-modal-action primary"
        :disabled="!name.trim() || !code.trim()"
        @click="save"
      >
        保存规则
      </button>
    </template>
  </Modal>
</template>
<style scoped>
.rule,
.name-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
.rule {
  color: var(--text-primary);
  font-size: var(--font-size-control);
}
.rule label {
  font-weight: 550;
}
.code-heading,
.format {
  display: flex;
  align-items: center;
}
.code-heading {
  justify-content: space-between;
  margin-top: 6px;
}
.format {
  gap: 5px;
  padding: 5px 8px;
  margin-right: -8px;
  background: transparent;
  color: var(--accent-text);
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  cursor: pointer;
}
.format:enabled:hover {
  background: var(--accent-bg);
}
.format:disabled {
  opacity: 0.5;
  cursor: default;
}
.name-field input,
.rule-code {
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.name-field input {
  background: var(--bg-input);
  height: 40px;
  color: inherit;
  font: inherit;
  font-weight: 400;
  padding: 0 14px;
  outline: none;
}
.rule-code {
  height: clamp(168px, min(46dvh, 92dvh - 284px), 440px);
}
.name-field input:focus,
.rule-code:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg);
}
</style>
