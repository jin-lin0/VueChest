<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  CodeXml,
  Copy,
  CornerDownRight,
  Plus,
  Trash2,
} from '@lucide/vue'
import CodeEditor from '@/components/common/CodeEditor.vue'
import type { CodePractice } from '@/types/interview'
import AdminIconButton from './AdminIconButton.vue'
import { checkPractice, MAX_TESTS } from './question-practice'

const draft = defineModel<CodePractice>({ required: true })
const tests = computed(() => draft.value.tests)
const active = ref(-1)
const current = computed(() => tests.value[active.value])
const full = computed(() => tests.value.length >= MAX_TESTS)
const submitted = ref(false)
const issue = computed(() => (submitted.value ? checkPractice(draft.value) : null))
const error = computed(() => (issue.value?.index === active.value ? issue.value : null))
const navigation = useTemplateRef<HTMLElement>('navigation')
const starter = useTemplateRef<InstanceType<typeof CodeEditor>>('starter')
const expression = useTemplateRef<InstanceType<typeof CodeEditor>>('expression')
const expected = useTemplateRef<InstanceType<typeof CodeEditor>>('expected')
const textMode = ref(false)
const caseKey = ref(0)

function stringValue(raw: string) {
  try {
    const value = JSON.parse(raw)
    if (typeof value === 'string') return value
  } catch {
    // 正在录入的内容可能还不是完整的 JSON。
  }
  return undefined
}

watch(
  current,
  (test) => {
    // 删除后下一条可能占用相同下标，编辑器的撤销记录不能复用。
    caseKey.value++
    textMode.value = !!test && stringValue(test.expected) !== undefined
  },
  { immediate: true },
)

const expectedValue = computed({
  get() {
    const raw = current.value.expected
    return textMode.value ? (stringValue(raw) ?? raw) : raw
  },
  set(value: string) {
    current.value.expected = textMode.value ? JSON.stringify(value) : value
  },
})

function changeFormat(text: boolean) {
  if (text && stringValue(current.value.expected) === undefined)
    current.value.expected = JSON.stringify(current.value.expected)
  textMode.value = text
}

function select(index: number) {
  active.value = index
  nextTick(() =>
    navigation.value
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }),
  )
}

function add(duplicate = false) {
  if (full.value) return
  const index = duplicate ? active.value + 1 : tests.value.length
  const test = duplicate ? { ...current.value } : { expression: '', expected: '' }
  tests.value.splice(index, 0, test)
  select(index)
  nextTick(() => expression.value?.focus())
}

function move(step: number) {
  const index = active.value + step
  const [test] = tests.value.splice(active.value, 1)
  tests.value.splice(index, 0, test)
  select(index)
}

function remove() {
  tests.value.splice(active.value, 1)
  select(Math.min(active.value, tests.value.length - 1))
}

function validate() {
  submitted.value = true
  const problem = issue.value
  if (!problem) return true
  select(problem.index)
  nextTick(() => ({ starter, expression, expected })[problem.field].value?.focus())
  return false
}

defineExpose({ validate })
</script>

<template>
  <div class="practice-layout">
    <nav ref="navigation" aria-label="练习内容">
      <button class="starter-link" type="button" :aria-pressed="active === -1" @click="select(-1)">
        <CodeXml :size="17" />初始代码
        <CircleAlert v-if="issue?.index === -1" class="invalid" :size="15" />
      </button>
      <div class="case-heading">
        测试用例 <span>{{ tests.length }} / {{ MAX_TESTS }}</span>
        <AdminIconButton label="添加用例" variant="primary" :disabled="full" @click="add()">
          <Plus :size="17" />
        </AdminIconButton>
      </div>
      <div class="case-list">
        <button
          v-for="(test, index) in tests"
          :key="index"
          type="button"
          class="case-link"
          :aria-label="'用例 ' + (index + 1)"
          :aria-pressed="active === index"
          @click="select(index)"
        >
          <span class="number">{{ index + 1 }}</span>
          <span class="preview">
            <span>{{ test.expression.trim() || '新用例' }}</span>
            <span v-if="test.expected" class="preview-result">
              <CornerDownRight :size="12" />{{ test.expected }}
            </span>
          </span>
          <CircleAlert v-if="issue?.index === index" class="invalid" :size="15" />
        </button>
      </div>
    </nav>
    <section v-if="!current" class="content">
      <div class="heading">
        <h3>初始代码</h3>
        <span class="language">JavaScript</span>
      </div>
      <CodeEditor
        ref="starter"
        v-model="draft.starter"
        class="starter"
        label="初始代码"
        language="javascript"
        wrap
      />
      <span v-if="error" class="invalid" role="alert">{{ error.message }}</span>
    </section>
    <section v-else :key="caseKey" class="content">
      <div class="heading">
        <h3>用例 {{ active + 1 }}</h3>
        <AdminIconButton label="上移用例" variant="quiet" :disabled="!active" @click="move(-1)">
          <ArrowUp :size="16" />
        </AdminIconButton>
        <AdminIconButton
          label="下移用例"
          variant="quiet"
          :disabled="active === tests.length - 1"
          @click="move(1)"
        >
          <ArrowDown :size="16" />
        </AdminIconButton>
        <AdminIconButton label="复制用例" variant="quiet" :disabled="full" @click="add(true)">
          <Copy :size="16" />
        </AdminIconButton>
        <AdminIconButton label="删除用例" variant="danger" @click="remove">
          <Trash2 :size="16" />
        </AdminIconButton>
      </div>
      <div class="field">
        <div class="field-label">调用表达式 <span class="language">JavaScript</span></div>
        <CodeEditor
          ref="expression"
          v-model="current.expression"
          label="调用表达式"
          class="expression"
          language="javascript"
          data-code-expression
          wrap
        />
        <span v-if="error?.field === 'expression'" class="invalid" role="alert">{{
          error.message
        }}</span>
      </div>
      <div class="field">
        <div class="field-label">
          期望结果
          <div role="group" aria-label="结果格式" class="format">
            <button type="button" :aria-pressed="!textMode" @click="changeFormat(false)">
              JSON
            </button>
            <button type="button" :aria-pressed="textMode" @click="changeFormat(true)">文本</button>
          </div>
        </div>
        <CodeEditor
          ref="expected"
          v-model="expectedValue"
          label="期望结果"
          class="expected"
          :language="textMode ? 'plaintext' : 'json'"
          wrap
        />
        <span v-if="error?.field === 'expected'" class="invalid" role="alert">{{
          error.message
        }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.practice-layout {
  --admin-icon-size: 32px;
  display: grid;
  grid-template-columns: clamp(234px, 24%, 280px) minmax(0, 1fr);
  height: 100%;
  font-size: var(--font-size-control);
  color: var(--text-primary);
}
nav,
.content,
.field,
.case-list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}
nav {
  background: var(--bg-page);
  border-right: 1px solid var(--border-light);
  padding: 16px 12px;
}
button {
  font: inherit;
  color: var(--text-secondary);
  cursor: pointer;
  border: 0;
  background: transparent;
}
button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.starter-link,
.case-link,
.heading,
.field-label,
.case-heading,
.format {
  display: flex;
  align-items: center;
}
.starter-link,
.case-link {
  min-width: 0;
  min-height: 40px;
  gap: 10px;
  text-align: left;
  padding: 8px 10px;
  border-radius: 8px;
}
.starter-link,
.case-heading,
.field-label {
  font-weight: 600;
}
.case-heading {
  margin: 14px 0 6px;
  border-top: 1px solid var(--border-color);
  padding: 12px 6px 0 10px;
  gap: 8px;
}
.case-heading span,
.language {
  font-size: var(--font-size-small);
  font-weight: 450;
  color: var(--text-secondary);
}
.case-heading span,
.heading h3 {
  margin-right: auto;
}
.case-list {
  overflow-y: auto;
  gap: 3px;
}
.case-link {
  flex-shrink: 0;
}
.starter-link:hover,
.case-link:hover {
  background: var(--bg-hover);
}
.starter-link[aria-pressed='true'],
.case-link[aria-pressed='true'] {
  background: var(--accent-bg);
  color: var(--accent-text);
  box-shadow: inset 0 0 0 1px var(--accent-light);
}
.number {
  display: grid;
  place-items: center;
  min-width: 22px;
  min-height: 22px;
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  font-variant-numeric: tabular-nums;
  font-size: var(--font-size-small);
  font-weight: 600;
  border-radius: 6px;
}
.preview {
  min-width: 0;
  flex: 1;
  font:
    var(--font-size-small) / 1.6 ui-monospace,
    SFMono-Regular,
    Consolas,
    monospace;
}
.preview > span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.preview-result {
  color: var(--text-secondary);
}
.preview-result svg {
  vertical-align: -2px;
  margin-right: 5px;
}
.content {
  padding: 16px 24px 24px;
  gap: 14px;
  overflow-y: auto;
}
.heading {
  flex-shrink: 0;
  min-height: 32px;
  gap: 4px;
}
.heading h3 {
  margin-block: 0;
  font-size: var(--font-size-body-lg);
  font-weight: 650;
}
.field {
  gap: 8px;
  flex: 2 0 184px;
}
.field:last-child {
  flex: 1 0 126px;
}
.field-label {
  min-height: 22px;
  justify-content: space-between;
}
.content :deep(.code-editor-field) {
  flex: 1;
  min-height: 80px;
}
.content :deep(.code-editor),
.content :deep(.cm-editor) {
  height: 100%;
}
.content :deep(.cm-scroller) {
  min-height: 0;
  max-height: none;
}
.format {
  padding: 3px;
  background: var(--bg-subtle);
  border-radius: 8px;
  gap: 2px;
}
.format button {
  height: 24px;
  font-size: var(--font-size-small);
  padding-inline: 10px;
  border-radius: 6px;
}
.format button[aria-pressed='true'] {
  background: var(--bg-card);
  color: var(--accent-text);
  font-weight: 600;
  box-shadow: var(--shadow-xs);
}
.invalid {
  color: var(--danger-text);
  flex-shrink: 0;
  font-size: var(--font-size-small);
}
@media (max-width: 700px) {
  .practice-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    min-height: 375px;
  }
  nav {
    display: grid;
    grid-template-columns: auto 1fr;
    padding: 10px 12px;
    gap: 6px 10px;
    border-right: none;
    border-bottom: 1px solid var(--border-light);
  }
  .case-heading {
    margin: 0;
    padding: 0;
    border: 0;
  }
  .case-list {
    grid-column: 1/-1;
    flex-direction: row;
    overflow-x: auto;
  }
  .preview .preview-result,
  .case-list:empty {
    display: none;
  }
  .case-link {
    min-height: 36px;
    padding: 6px 8px;
    max-width: 112px;
  }
  .content {
    padding: 12px;
    gap: 10px;
  }
  .starter-link {
    gap: 6px;
    padding-inline: 6px;
  }
}
</style>
