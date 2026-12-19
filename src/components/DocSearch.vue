<script setup lang="ts">
import { computed, ref } from 'vue'
import { Search, X } from '@lucide/vue'
import type { DocItem, DocSection } from '@/docs/types'
import { visibilityLabels } from '@/docs/access'
import { titleColor, type VisibilityColors } from '@/docs/visibilityColors'

const props = defineProps<{
  sections: DocSection[]
  visibilityColors?: VisibilityColors
  headings: { id: string; text: string }[]
}>()
const emit = defineEmits<{ select: [id: string]; heading: [id: string] }>()
const query = ref('')
const input = ref<HTMLInputElement>()
const keyword = computed(() => query.value.trim().toLowerCase())

type SearchDoc = Pick<DocItem, 'id' | 'title' | 'visibility'> & { path: string }

// 只用已有的目录和当前页大纲，不预加载其他文档。
const documents = computed(() => {
  function visit(items: DocItem[], path: string): SearchDoc[] {
    return items.flatMap(({ id, title, children, visibility }) =>
      children ? visit(children, path + ' / ' + title) : [{ id, title, path, visibility }],
    )
  }
  return props.sections.flatMap((section) => visit(section.items, section.title))
})

const results = computed(() => {
  const words = keyword.value.split(/\s+/)
  const matches = (text: string) => words.every((word) => text.toLowerCase().includes(word))
  return [
    ...documents.value
      .filter(({ title, path }) => matches(title + ' ' + path))
      .map((doc) => ({ ...doc, heading: false as const })),
    ...props.headings
      .filter(({ text }) => matches(text))
      .map(({ id, text }) => ({ id, title: text, path: '本页', heading: true as const })),
  ]
})

function select(result: (typeof results.value)[number] | undefined) {
  if (!result) return
  query.value = ''
  input.value?.blur()
  if (result.heading) emit('heading', result.id)
  else emit('select', result.id)
}

function clear() {
  query.value = ''
  input.value?.focus()
}
</script>

<template>
  <div class="directory-search">
    <Search :size="16" aria-hidden="true" />
    <input
      ref="input"
      v-model="query"
      type="search"
      aria-label="搜索文档、目录或本页小节"
      placeholder="搜索文档或本页小节"
      @keydown.esc.stop="clear"
      @keydown.enter="!$event.isComposing && keyword && select(results[0])"
    />
    <button v-if="query" type="button" aria-label="清空搜索" @click="clear">
      <X :size="15" aria-hidden="true" />
    </button>
  </div>
  <slot v-if="!keyword" />
  <nav v-else-if="results.length" class="matches" aria-label="文档搜索结果">
    <button
      v-for="item in results"
      :key="item.heading + ':' + item.id"
      type="button"
      @click="select(item)"
    >
      <span
        :style="{
          color: !item.heading ? titleColor(item.visibility, visibilityColors) : undefined,
        }"
        :title="!item.heading && item.visibility ? visibilityLabels[item.visibility] : undefined"
        >{{ item.title }}</span
      >
      <small class="match-path">{{ item.path }}</small>
    </button>
  </nav>
  <p v-else role="status">未找到匹配项</p>
</template>

<style scoped>
.directory-search {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0 var(--space-2);
  margin-bottom: var(--space-3);
  min-height: 36px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  background: var(--bg-card);
}
.directory-search:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
}
input {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text-primary);
  font-size: var(--font-size-small);
}
input::-webkit-search-cancel-button {
  display: none;
}
button {
  display: flex;
  padding: 4px;
  cursor: pointer;
  border: none;
  background: transparent;
  color: inherit;
  border-radius: var(--radius-sm);
}
button:hover,
button:focus-visible {
  background: var(--bg-hover);
  color: var(--accent-text);
}
.matches {
  overflow-y: auto;
}
.matches button {
  width: 100%;
  flex-direction: column;
  gap: 3px;
  padding: var(--space-2);
  text-align: left;
  font-size: var(--font-size-control);
  overflow-wrap: anywhere;
}
.match-path,
p {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}
</style>
