<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Search } from '@lucide/vue'
import { sendToApp } from '@/lib/app-transfer'
import { cues, timeLabel } from '../transcript'
import type { ExtractResult } from '../types'
const props = defineProps<{ result: ExtractResult; timed: boolean }>()
const router = useRouter()
const query = ref('')
const quote = ref('')
const limit = ref(250)
const all = computed(() => cues(props.result))
const charCount = computed(() => {
  const pages = props.result.all ? props.result.pages : [props.result]
  return pages.reduce((sum, page) => sum + (page.text?.length || 0), 0)
})
const search = computed(() => query.value.trim().toLocaleLowerCase())
const matches = computed(() =>
  all.value.filter((cue) => !search.value || cue.text.toLocaleLowerCase().includes(search.value)),
)
const visible = computed(() =>
  matches.value.slice(0, limit.value).map((cue) => {
    const parts = [] as Array<{ text: string; match: boolean }>
    let rest = cue.text
    if (search.value) {
      let i = rest.toLocaleLowerCase().indexOf(search.value)
      while (i !== -1) {
        parts.push(
          { text: rest.slice(0, i), match: false },
          { text: rest.slice(i, i + search.value.length), match: true },
        )
        rest = rest.slice(i + search.value.length)
        i = rest.toLocaleLowerCase().indexOf(search.value)
      }
    }
    parts.push({ text: rest, match: false })
    return { ...cue, parts }
  }),
)
const list = ref<HTMLElement>()
watch([query, () => props.result], () => {
  limit.value = 250
  quote.value = ''
  list.value?.scrollTo?.(0, 0)
})
function capture() {
  const range = window.getSelection()
  quote.value =
    range && list.value?.contains(range.anchorNode) && list.value.contains(range.focusNode)
      ? range.toString().trim().slice(0, 6000)
      : ''
}
function askSelection() {
  void sendToApp(router, {
    tool: 'chat',
    text: '《' + props.result.title + '》\n\n' + quote.value + '\n\n请结合这段字幕解释其中的要点。',
  })
}
</script>
<template>
  <div class="reader">
    <div class="search">
      <Search :size="16" /><input
        type="search"
        v-model="query"
        placeholder="搜索字幕"
        aria-label="搜索字幕"
      />
      <button v-if="quote" type="button" @click="askSelection">追问选段</button>
      <small v-else-if="search">{{ matches.length }} 句匹配</small>
      <small v-else>{{ matches.length }} 句 · {{ charCount }} 字</small>
    </div>
    <div ref="list" class="cues" @mouseup="capture" @keyup="capture" @touchend="capture">
      <template v-for="(cue, i) in visible" :key="cue.page + '-' + cue.index">
        <h3 v-if="result.all && cue.page !== visible[i - 1]?.page">
          P{{ cue.page }} · {{ cue.part }}
        </h3>
        <div class="cue" :class="{ failed: cue.error }">
          <a v-if="timed && cue.url" :href="cue.url" target="_blank" rel="noreferrer">{{
            timeLabel(cue.seconds!)
          }}</a>
          <span
            ><template v-for="(part, k) in cue.parts" :key="k"
              ><mark v-if="part.match">{{ part.text }}</mark
              ><template v-else>{{ part.text }}</template></template
            ></span
          >
        </div>
      </template>
      <button v-if="limit < matches.length" type="button" class="load-more" @click="limit += 250">
        加载更多
      </button>
      <small v-if="!matches.length">没有匹配的字幕</small>
    </div>
  </div>
</template>
<style scoped>
.reader {
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 10px;
}
.cues {
  flex: 1;
  overflow: auto;
  line-height: 1.85;
  overscroll-behavior: contain;
}
.search,
.cue {
  display: flex;
  gap: 12px;
  align-items: center;
  font-size: var(--font-size-body);
}
.search {
  min-height: 36px;
  background: var(--bg-subtle);
  color: var(--text-muted);
  padding-inline: 12px;
  border: 1px solid transparent;
  border-radius: 10px;
}
.search:focus-within {
  border-color: var(--accent);
}
.search input {
  background: none;
  color: var(--text-body);
  border: none;
  outline: none;
  flex: 1;
  min-width: 0;
  font-size: var(--font-size-body);
}
.search small {
  font-size: var(--font-size-meta);
  white-space: nowrap;
}
.cue {
  align-items: baseline;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
}
.cue span {
  flex: 1;
  overflow-wrap: anywhere;
}
.cue mark {
  background: var(--selection-bg);
  color: var(--text-primary);
}
.cue a,
.reader button {
  font-size: var(--font-size-small);
  color: var(--accent-text);
  background: none;
  border: none;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.cue a {
  text-decoration: none;
}
.cue a:hover {
  text-decoration: underline;
}
.load-more {
  display: block;
  margin: 12px auto;
  padding: 8px 16px;
}
.failed {
  color: var(--danger-text);
}
.cues h3 {
  font-size: var(--font-size-body);
  margin: 14px 8px 5px;
  overflow-wrap: anywhere;
}
.cues h3:first-child {
  margin-top: 0;
}
</style>
