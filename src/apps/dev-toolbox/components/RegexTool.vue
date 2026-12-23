<script setup lang="ts">
import { ref, computed } from 'vue'
import { useToolInput } from '../composables/useToolTab'
import SendResult from './SendResult.vue'
import { debounce } from '@/utils/common'
import CopyButton from '@/components/common/CopyButton.vue'
import { useToast } from '@/composables/useToast'
import { useRealtime } from '../composables/useRealtime'

defineOptions({ name: 'RegexTool' })

const seed = useToolInput()
const replacement = ref('')
const replaced = ref('')
const outputMode = ref<'match' | 'replace' | 'extract'>('match')

const text = ref(seed.transient ? seed.text : 'foo bar foo baz foo123\nemail: test@example.com')
const pattern = ref('foo(\\w*)')
const flags = ref('g')
const error = ref('')
interface MatchItem {
  index: number
  value: string
  groups: string[]
}
const matches = ref<MatchItem[]>([])

const matchedText = computed(() => matches.value.map((m) => m.value).join('\n'))
const output = computed(() => (outputMode.value === 'replace' ? replaced.value : matchedText.value))

const { addToast } = useToast()

function test() {
  error.value = ''
  matches.value = []
  replaced.value = ''
  const p = pattern.value
  const f = flags.value
  if (!p) {
    error.value = '请输入正则 pattern'
    return
  }
  let regex: RegExp
  try {
    regex = new RegExp(p, f)
  } catch (e) {
    error.value = '非法正则：' + (e instanceof Error ? e.message : String(e))
    return
  }
  // 收集全部匹配需要全局标志；用户未给 g 时迭代副本补上
  const iterFlags = f.includes('g') ? f : f + 'g'
  const result: MatchItem[] = []
  for (const m of text.value.matchAll(new RegExp(p, iterFlags))) {
    result.push({ index: m.index!, value: m[0], groups: m.slice(1).map((v) => v ?? '') })
    if (result.length >= 10000) break
  }
  matches.value = result
  replaced.value = text.value.replace(regex, replacement.value)
}

const run = debounce(() => test(), 150)
useRealtime(run, { watch: [text, pattern, flags, replacement], immediate: true })
</script>

<template>
  <div class="regex-app">
    <section class="card">
      <div class="card-title">待测文本</div>
      <textarea
        v-model="text"
        class="plain"
        rows="6"
        placeholder="在此粘贴待匹配文本…"
        spellcheck="false"
      ></textarea>
    </section>

    <section class="card">
      <div class="card-title">
        正则
        <CopyButton
          :text="matchedText"
          variant="mini"
          label="复制全部匹配"
          :disabled="!matches.length"
          :toast="addToast"
          success-text="已复制全部匹配"
        />
      </div>
      <div class="regex-row">
        <span class="slash">/</span>
        <input v-model="pattern" class="inp" placeholder="pattern" spellcheck="false" />
        <span class="slash">/</span>
        <input v-model="flags" class="inp flags" placeholder="g" spellcheck="false" />
      </div>
      <p v-if="error" class="err">{{ error }}</p>
      <p v-else class="hint">共匹配 {{ matches.length }} 处</p>
    </section>

    <section class="card">
      <div class="card-title results">
        <button
          v-for="m in ['match', 'extract', 'replace'] as const"
          :key="m"
          :aria-pressed="outputMode === m"
          @click="outputMode = m"
        >
          {{ { match: '匹配结果', replace: '替换', extract: '提取' }[m] }}
        </button>
      </div>
      <template v-if="outputMode !== 'match'">
        <input
          v-if="outputMode === 'replace'"
          class="inp"
          v-model="replacement"
          aria-label="替换为"
          placeholder="替换为"
        />
        <textarea class="plain" readonly :value="output" rows="5" aria-label="正则结果" />
        <div class="results">
          <SendResult :text="output" /><CopyButton :text="output" :toast="addToast" :icon="false" />
        </div>
      </template>
      <template v-else>
        <div v-if="matches.length">
          <div v-for="(mm, i) in matches" :key="i" class="match">
            <div class="match-head">
              <span class="k">#{{ i + 1 }} · 索引 {{ mm.index }}</span>
              <code class="mono match-val">{{ mm.value }}</code>
            </div>
            <div v-if="mm.groups.length" class="groups">
              <span class="k">捕获组：</span>
              <code v-for="(g, gi) in mm.groups" :key="gi" class="mono group"
                >{{ gi + 1 }}: {{ g }}</code
              >
            </div>
          </div>
        </div>
        <p v-else class="hint">暂无匹配</p></template
      >
    </section>
  </div>
</template>

<style scoped>
.regex-app {
  max-width: 1320px;
  margin: 0 auto;
  width: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 1.5rem 1rem;
  color: var(--text-body);
  gap: 1rem;
}
.card {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: 1rem 1.1rem 1.15rem;
}
.card-title {
  font-weight: 600;
  color: var(--text-primary);
  font-size: var(--font-size-title);
  margin-bottom: 0.7rem;
  display: flex;
  align-items: center;
  gap: 0.6rem;
}
.plain {
  background: var(--bg-input);
  color: var(--text-body);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 0.5rem 0.7rem;
  font-size: var(--font-size-body);
  outline: none;
  width: 100%;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  resize: vertical;
}
.plain:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.15);
}
.inp {
  background: var(--bg-input);
  color: var(--text-body);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 0.5rem 0.7rem;
  font-size: var(--font-size-body);
  outline: none;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
}
.inp:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.15);
}
.flags {
  width: 80px;
}
.regex-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.slash {
  color: var(--text-muted);
  font-size: var(--font-size-title);
}
.hint {
  color: var(--text-muted);
  font-size: var(--font-size-control);
  margin: 0.5rem 0 0;
}
.err {
  color: var(--danger-text);
  font-size: var(--font-size-control);
  margin: 0.5rem 0 0;
}
.mini {
  background: var(--bg-card);
  color: var(--text-secondary);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-xs);
  padding: 0.25rem 0.55rem;
  font-size: var(--font-size-small);
  cursor: pointer;
  white-space: nowrap;
}
.mini:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-text);
}
.mini:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.push {
  margin-left: auto;
}
.match {
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 0.55rem 0.7rem;
  margin-bottom: 0.5rem;
  background: var(--bg-input);
}
.match-head {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}
.k {
  color: var(--text-muted);
  font-size: var(--font-size-control);
}
.match-val {
  font-size: var(--font-size-body);
  color: var(--accent-text);
  word-break: break-all;
}
.groups {
  margin-top: 0.4rem;
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}
.group {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-xs);
  padding: 0.2rem 0.45rem;
  font-size: var(--font-size-small);
  color: var(--text-body);
  word-break: break-all;
}
.mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
}
.regex-app .results {
  display: flex;
  justify-content: flex-start;
  gap: 6px;
  align-items: center;
}
.results button {
  background: none;
  cursor: pointer;
  color: var(--text-secondary);
  border: 0;
  border-radius: 8px;
  font: inherit;
  padding: 6px 10px;
}
.results button[aria-pressed='true'] {
  background: var(--accent-bg);
  color: var(--accent-text);
}
</style>
