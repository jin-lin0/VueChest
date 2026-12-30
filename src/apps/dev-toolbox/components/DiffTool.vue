<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowLeftRight, ChevronDown, ChevronUp, Eraser } from '@lucide/vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import CopyButton from '@/components/common/CopyButton.vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import { useToast } from '@/composables/useToast'
import { useToolInput } from '../composables/useToolTab'
import { useAnalysis } from '../composables/useAnalysis'
import { copyDifferences, signs, type Comparison } from '../compare'
import CodeEditor from './CodeEditor.vue'

defineOptions({ name: 'DiffTool' })

const seed = useToolInput()
const { addToast } = useToast()
const before = ref(seed.text)
const after = ref(seed.compare ?? '')
const modes = [
  { value: 'line', label: '按行' },
  { value: 'word', label: '按词' },
  { value: 'char', label: '按字符' },
] as const
const mode = ref<Comparison['mode']>('line')
const lineMode = computed(() => mode.value === 'line')
const ignoreCase = ref(false)
const trim = ref(false)
const onlyChanges = ref(false)
const { result, busy, error, run } = useAnalysis(
  'diff',
  computed(() => ({
    before: before.value,
    after: after.value,
    mode: mode.value,
    ignoreCase: ignoreCase.value,
    trim: lineMode.value && trim.value,
  })),
)
const items = computed(() => {
  const rows = result.value?.items ?? []
  return lineMode.value && onlyChanges.value ? rows.filter((row) => row.block) : rows
})
const copyText = computed(() =>
  result.value?.blocks ? copyDifferences(items.value, lineMode.value) : '',
)
const pageSize = 250
const page = ref(1)
const pageCount = computed(() => Math.ceil(items.value.length / pageSize))
const pageItems = computed(() =>
  items.value.slice((page.value - 1) * pageSize, page.value * pageSize),
)
const current = ref(0)
const output = ref<HTMLElement>()
const blockStarts = computed(() => {
  const indexes: number[] = []
  items.value.forEach(({ block }, index) => {
    if (block && block > indexes.length) indexes.push(index)
  })
  return indexes
})
watch(items, () => {
  current.value = 0
  page.value = 1
  if (output.value) output.value.scrollTop = 0
})

async function move(direction: number) {
  const total = blockStarts.value.length
  if (!total) return
  const index = current.value
    ? (current.value - 1 + direction + total) % total
    : direction > 0
      ? 0
      : total - 1
  current.value = index + 1
  page.value = Math.floor(blockStarts.value[index] / pageSize) + 1
  await nextTick()
  output.value?.querySelector('.active')?.scrollIntoView?.({ block: 'nearest' })
}

function changePage(next: number) {
  page.value = next
  current.value = 0
  if (output.value) output.value.scrollTop = 0
}

function swap() {
  const old = before.value
  before.value = after.value
  after.value = old
}
</script>

<template>
  <div class="analysis-tool df-app">
    <div class="controls">
      <SettingChoices v-model="mode" :options="modes" label="对比方式" outlined />
      <label><input v-model="ignoreCase" type="checkbox" />忽略大小写</label>
      <label v-if="lineMode"><input v-model="trim" type="checkbox" />忽略行首尾空白</label>
      <button class="control push" aria-label="交换文本" @click="swap">
        <ArrowLeftRight :size="15" />交换
      </button>
    </div>
    <div class="grid inputs">
      <section class="panel">
        <header>
          <strong>原始文本</strong>
          <button
            class="push control icon"
            aria-label="清空原始文本"
            title="清空"
            :disabled="!before"
            @click="before = ''"
          >
            <Eraser :size="15" />
          </button>
        </header>
        <CodeEditor v-model="before" aria-label="原始文本" language="plaintext" @save="run" />
      </section>
      <section class="panel">
        <header>
          <strong>对比文本</strong>
          <button
            class="push control icon"
            aria-label="清空对比文本"
            title="清空"
            :disabled="!after"
            @click="after = ''"
          >
            <Eraser :size="15" />
          </button>
        </header>
        <CodeEditor v-model="after" aria-label="对比文本" language="plaintext" @save="run" />
      </section>
    </div>
    <section class="panel results" :aria-busy="busy">
      <header class="controls">
        <strong>差异结果</strong>
        <template v-if="result?.blocks">
          <span class="added">+{{ result.added }}</span>
          <span class="removed">−{{ result.removed }}</span>
          <div class="nav">
            <button
              class="control icon"
              aria-label="上一处差异"
              title="上一处差异"
              @click="move(-1)"
            >
              <ChevronUp :size="16" />
            </button>
            <span>{{ current ? current + ' / ' : '' }}{{ result.blocks }} 处</span>
            <button
              class="control icon"
              aria-label="下一处差异"
              title="下一处差异"
              @click="move(1)"
            >
              <ChevronDown :size="16" />
            </button>
          </div>
        </template>
        <label v-if="lineMode" class="push"
          ><input v-model="onlyChanges" type="checkbox" />仅变化行</label
        >
        <span v-if="!lineMode" class="push" /><CopyButton
          :text="copyText"
          label="复制差异"
          variant="mini"
          :toast="addToast"
          :icon="false"
        />
      </header>
      <p v-if="error" class="status" role="alert">{{ error }}</p>
      <p v-else-if="!result?.blocks" class="status" role="status">
        {{ busy ? '对比中…' : result && (before || after) ? '文本一致' : '暂无差异' }}
      </p>
      <div v-else ref="output" class="diff-out" :class="{ inline: !lineMode }">
        <template v-if="lineMode">
          <div
            v-for="(item, i) in pageItems"
            :key="i"
            class="dline"
            :class="[item.type, { active: item.block === current }]"
          >
            <span class="number">{{ item.before }}</span
            ><span class="number">{{ item.after }}</span>
            <span class="sign">{{ signs[item.type] }}</span>
            <span class="txt"
              >{{ item.text
              }}<small v-if="item.noNewline && before.endsWith('\n') !== after.endsWith('\n')"
                >末尾无换行</small
              ></span
            >
          </div>
        </template>
        <template v-else
          ><span
            v-for="(item, i) in pageItems"
            :key="i"
            class="seg"
            :class="[item.type, { active: item.block === current }]"
            >{{ item.text }}</span
          ></template
        >
      </div>
      <CustomPagination
        v-if="pageCount > 1"
        class="pager"
        compact
        :current-page="page"
        :page-count="pageCount"
        @update:current-page="changePage"
      />
    </section>
  </div>
</template>
<style scoped src="./analysis.css"></style>
<style scoped>
.inputs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.inputs .panel {
  display: flex;
  flex-direction: column;
}
.inputs .code-editor {
  flex: 1 0 auto;
}
.nav {
  display: inline-flex;
  align-items: center;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.diff-out {
  overflow: auto;
  max-height: 52dvh;
  font: var(--font-size-control) / 1.7 var(--font-mono, monospace);
  tab-size: 2;
}
.inline,
.txt {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.inline {
  padding: 10px 12px;
}
.dline {
  display: grid;
  grid-template-columns: 5ch 5ch 3ch minmax(0, 1fr);
  padding: 2px 10px;
  min-height: 1.7em;
}
.number,
.sign {
  user-select: none;
  text-align: center;
  color: var(--text-muted);
}
.number {
  font-size: var(--font-size-meta);
  text-align: right;
  padding-right: 1ch;
  align-self: start;
}
.added,
.added .sign {
  color: var(--success-text);
}
.removed,
.removed .sign {
  color: var(--danger-text);
}
.diff-out .added {
  background: color-mix(in srgb, var(--success) 12%, transparent);
}
.diff-out .removed {
  background: color-mix(in srgb, var(--danger) 12%, transparent);
}
.seg.removed {
  text-decoration: line-through;
}
.seg.active {
  outline: 1px solid var(--accent);
}
.dline.active {
  box-shadow: inset 3px 0 var(--accent);
}
small {
  font-size: var(--font-size-meta);
  color: var(--text-muted);
  margin-left: 1ch;
}
@media (max-width: 850px) {
  .inputs {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .dline {
    padding: 2px 5px;
  }
}
</style>
