<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { Eraser, Workflow } from '@lucide/vue'
import CopyButton from '@/components/common/CopyButton.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import { useToast } from '@/composables/useToast'
import { OPEN_TOOL, useToolInput } from '../composables/useToolTab'
import { useAnalysis } from '../composables/useAnalysis'
import { newStep } from '../operations'
import { extractGroup, type MatchItem } from '../regex'
import SendResult from './SendResult.vue'
import CodeEditor from './CodeEditor.vue'

defineOptions({ name: 'RegexTool' })

const seed = useToolInput()
const open = inject(OPEN_TOOL, null)
const { addToast } = useToast()
const text = ref(seed.transient ? seed.text : 'foo bar foo baz foo123\nemail: test@example.com')
const pattern = ref('foo(\\w*)')
const flags = ref('g')
const replacement = ref('')
const capture = ref('0')
const editor = ref<InstanceType<typeof CodeEditor>>()
const mode = ref<'match' | 'extract' | 'replace'>('match')
const modes = [
  { value: 'match', label: '匹配结果' },
  { value: 'extract', label: '提取' },
  { value: 'replace', label: '替换' },
] as const
const flagChoices = [
  ['g', '全局匹配'],
  ['i', '忽略大小写'],
  ['m', '多行模式'],
  ['s', '点号匹配换行'],
  ['u', 'Unicode 模式'],
  ['y', '粘连匹配'],
] as const
const request = computed(() => ({
  text: text.value,
  options: { pattern: pattern.value, flags: flags.value, replacement: replacement.value },
}))
const { result, error, busy, run } = useAnalysis('regex', request)
const matches = computed(() => result.value?.matches ?? [])
const groupChoices = computed(() => {
  const first = matches.value[0]
  return [
    { value: '0', label: '完整匹配' },
    ...(first?.groups.map((_, i) => ({ value: String(i + 1), label: '捕获组 ' + (i + 1) })) ?? []),
    ...Object.keys(first?.named ?? {}).map((name) => ({ value: name, label: name })),
  ]
})
const page = ref(1)
const pageSize = 40
const offset = computed(() => (page.value - 1) * pageSize)
const pageMatches = computed(() => matches.value.slice(offset.value, offset.value + pageSize))
const selectedGroup = computed(() => (mode.value === 'extract' ? capture.value : '0'))
const output = computed(() =>
  mode.value === 'replace'
    ? (result.value?.replaced ?? '')
    : extractGroup(matches.value, selectedGroup.value),
)
watch(pattern, () => (capture.value = '0'))
watch(result, () => (page.value = 1))

function toggle(flag: string) {
  flags.value = flags.value.includes(flag) ? flags.value.split(flag).join('') : flags.value + flag
}

function showMatch(item: MatchItem) {
  editor.value?.selectRange(item.index, item.index + item.value.length)
}

function createStep() {
  const replacing = mode.value === 'replace'
  const step = newStep(replacing ? 'regex-replace' : 'matches')
  step.pattern = pattern.value
  step.flags = flags.value
  if (replacing) step.replacement = replacement.value
  else if (selectedGroup.value !== '0') step.capture = selectedGroup.value
  open?.('text-transform', { text: text.value, plan: { steps: [step] } })
}
</script>

<template>
  <div class="analysis-tool regex-app">
    <section class="panel expression">
      <div class="regex-row">
        <span>/</span>
        <input
          v-model="pattern"
          aria-label="正则表达式"
          placeholder="正则表达式"
          spellcheck="false"
          autocapitalize="off"
        />
        <span>/</span>
        <input
          v-model="flags"
          aria-label="正则标志"
          class="flags"
          spellcheck="false"
          autocapitalize="off"
        />
      </div>
      <div class="controls flags-bar">
        <button
          v-for="[key, label] in flagChoices"
          :key="key"
          class="control icon"
          :aria-label="label"
          :title="label"
          :aria-pressed="flags.includes(key)"
          @click="toggle(key)"
        >
          {{ key }}
        </button>
        <span v-if="result" class="muted push" role="status">匹配 {{ matches.length }} 处</span>
        <span v-else-if="busy" class="muted push">匹配中…</span>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
    </section>

    <section class="panel">
      <header>
        <strong>待测文本</strong>
        <button
          class="control icon push"
          aria-label="清空待测文本"
          title="清空"
          :disabled="!text"
          @click="text = ''"
        >
          <Eraser :size="15" />
        </button>
      </header>
      <CodeEditor
        ref="editor"
        v-model="text"
        aria-label="待测文本"
        language="plaintext"
        @save="run"
      />
    </section>
    <section class="panel results" :aria-busy="busy">
      <header>
        <SettingChoices v-model="mode" label="正则结果" :options="modes" outlined />
        <div class="controls push">
          <button
            class="control"
            :disabled="!result"
            @click="createStep"
            title="在文本转换中打开"
            aria-label="在文本转换中打开"
          >
            <Workflow :size="15" />转为步骤
          </button>
          <SendResult v-if="mode !== 'match'" :text="output" />
          <CopyButton
            :text="output"
            variant="mini"
            :icon="false"
            :toast="addToast"
            :label="mode === 'match' ? '复制全部匹配' : '复制'"
          />
        </div>
      </header>
      <template v-if="mode === 'match'">
        <p v-if="result && !matches.length" class="status">暂无匹配</p>
        <div v-for="(item, i) in pageMatches" :key="offset + i" class="match">
          <button
            class="control"
            :aria-label="'定位第 ' + (offset + i + 1) + ' 处匹配'"
            @click="showMatch(item)"
          >
            #{{ offset + i + 1 }} · 索引 {{ item.index }}
          </button>
          <div class="values">
            <code>{{ item.value || '空匹配' }}</code>
            <div v-if="item.groups.length" class="groups">
              <span v-for="(value, j) in item.groups" :key="j">
                ${{ j + 1 }} <code>{{ value === undefined ? '未匹配' : value || '空串' }}</code>
              </span>
              <span v-for="(value, name) in item.named" :key="name">
                {{ name }} <code>{{ value === undefined ? '未匹配' : value || '空串' }}</code>
              </span>
            </div>
          </div>
        </div>
        <CustomPagination
          v-if="matches.length > pageSize"
          v-model:current-page="page"
          compact
          class="pager"
          :page-count="Math.ceil(matches.length / pageSize)"
        />
      </template>
      <template v-else>
        <div class="options">
          <CustomSelect
            v-if="mode === 'extract'"
            v-model="capture"
            aria-label="提取内容"
            width="185px"
            size="sm"
            :options="groupChoices"
          />
          <input
            v-else
            v-model="replacement"
            aria-label="替换为"
            placeholder="替换为"
            spellcheck="false"
          />
        </div>
        <CodeEditor :model-value="output" aria-label="正则输出" language="plaintext" readonly />
      </template>
    </section>
  </div>
</template>

<style scoped src="./analysis.css"></style>
<style scoped>
.expression {
  padding: 12px;
}
.expression p {
  margin: 8px 0 0;
}
.regex-row {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--text-muted);
}
input,
code,
.flags-bar button {
  font-family: var(--font-mono, monospace);
}
input {
  background: var(--bg-input);
  color: var(--text-primary);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  font-size: var(--font-size-control);
  width: 100%;
  min-width: 0;
}
input:focus {
  outline: 2px solid var(--accent);
}
.flags {
  width: 9ch;
  flex: none;
}
.flags-bar {
  margin-top: 8px;
  gap: 4px;
}
.options {
  padding: 10px 12px;
}
.match {
  display: flex;
  gap: 12px;
  padding: 10px 12px;
  align-items: flex-start;
  border-bottom: 1px solid var(--border-light);
}
.match .control {
  font-size: var(--font-size-meta);
  min-width: 100px;
  border-color: transparent;
  background: var(--bg-subtle);
}
.match .control:hover {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.values {
  min-width: 0;
  padding-top: 4px;
  overflow-wrap: anywhere;
}
code {
  white-space: pre-wrap;
  color: var(--text-primary);
}
.groups {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 5px;
}
.groups span {
  font-size: var(--font-size-meta);
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border-radius: var(--radius-xs);
  padding: 3px 6px;
  max-width: 100%;
}
.groups code {
  color: var(--accent-text);
}
@media (max-width: 720px) {
  .match {
    gap: 6px;
    padding: 8px;
  }
  .match .control {
    min-width: auto;
    padding-inline: 5px;
  }
  .expression {
    padding: 9px;
  }
  .results .controls {
    margin-left: 0;
  }
}
</style>
