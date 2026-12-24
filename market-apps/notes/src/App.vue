<script setup lang="ts">
import { Plus, ArrowLeft, PanelLeft, History, Trash2 } from '@lucide/vue'
import '@vuechest/market/notebook.css'
import { computed, ref, onMounted } from 'vue'
import { useNotesStore } from './store'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import markdown from 'highlight.js/lib/languages/markdown'
import plaintext from 'highlight.js/lib/languages/plaintext'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import 'highlight.js/styles/github-dark.css'

defineOptions({ name: 'NotesView' })

marked.setOptions({
  breaks: true,
  gfm: true,
})

hljs.registerLanguage('bash', bash)
hljs.registerLanguage('sh', bash)
hljs.registerLanguage('css', css)
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('js', javascript)
hljs.registerLanguage('json', json)
hljs.registerLanguage('markdown', markdown)
hljs.registerLanguage('md', markdown)
hljs.registerLanguage('plaintext', plaintext)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('ts', typescript)
hljs.registerLanguage('html', xml)
hljs.registerLanguage('xml', xml)

const renderer = new marked.Renderer()
renderer.code = function ({ text, lang }: { text: string; lang?: string }) {
  const language = lang && hljs.getLanguage(lang) ? lang : 'plaintext'
  const highlighted = hljs.highlight(text, { language }).value
  return `<pre><code class="hljs language-${language}">${highlighted}</code></pre>`
}

marked.use({ renderer })

const renderMarkdown = (content: string): string => {
  const rawHtml = marked.parse(content) as string
  return DOMPurify.sanitize(rawHtml, { USE_PROFILES: { html: true } }) as string
}

const book = useNotesStore()
const note = computed(() => book.selected)
const search = ref('')
const reading = ref(true)
const historyOpen = ref(false)
const deleting = ref(false)
const filtered = computed(() =>
  book.notes
    .filter((n) =>
      [n.title, n.content, ...(n.tags ?? []).map((t) => '#' + t)]
        .join('\n')
        .toLowerCase()
        .includes(search.value.toLowerCase().trim()),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
)
const date = (value: string) =>
  new Date(value).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
const title = computed({
  get: () => note.value?.title ?? '',
  set: (title: string) => book.change({ title }),
})
const content = computed({
  get: () => note.value?.content ?? '',
  set: (content: string) => book.change({ content }),
})
const tags = ref('')
function select(id: number | null) {
  book.select(id)
  tags.value = note.value?.tags?.join('，') ?? ''
  reading.value = true
  historyOpen.value = deleting.value = false
}
function create() {
  search.value = ''
  book.create()
  select(book.selected!.id)
  reading.value = false
}
function setTags() {
  book.change({ tags: [...new Set(tags.value.split(/[,，\s]+/).filter(Boolean))] })
}
function goBack() {
  history.back()
}
onMounted(() => {
  if (!window.matchMedia('(max-width:720px)').matches) select(filtered.value[0]?.id ?? null)
})
</script>
<template>
  <div class="notebook" :class="{ 'has-note': note }">
    <aside>
      <header>
        <button aria-label="返回工作台" @click="goBack"><ArrowLeft :size="17" /></button>
        <h1>笔记本</h1>
        <button class="primary" @click="create"><Plus :size="16" />新建</button>
      </header>
      <input
        type="search"
        v-model="search"
        aria-label="搜索笔记或标签"
        placeholder="搜索笔记或标签"
      />
      <div class="list">
        <small v-if="!filtered.length">{{ search ? '未找到笔记' : '暂无笔记' }}</small>
        <button
          v-for="n in filtered"
          :key="n.id"
          :class="{ current: n.id === note?.id }"
          @click="select(n.id)"
        >
          <strong>{{ n.title || '未命名' }}</strong
          ><small>{{ n.content.slice(0, 90).replace(/[#*\x60>]/g, '') || '空白笔记' }}</small>
          <small>{{ date(n.updatedAt) }} {{ n.isMarkdown ? '· MD' : '' }}</small>
        </button>
      </div>
      <small>{{ filtered.length }} 篇笔记</small>
    </aside>
    <main v-if="note">
      <div class="tools">
        <button class="mobile-only" aria-label="笔记列表" @click="select(null)">
          <PanelLeft :size="16" />
        </button>
        <button :class="{ current: reading }" @click="reading = true">阅读</button
        ><button :class="{ current: !reading }" @click="reading = false">编辑</button>
        <button
          v-if="!reading"
          :class="{ current: note.isMarkdown }"
          @click="book.change({ isMarkdown: !note.isMarkdown })"
        >
          Markdown
        </button>
        <span class="push" />
        <button
          aria-label="历史版本"
          title="历史版本"
          :disabled="!note.versions?.length"
          :class="{ current: historyOpen }"
          @click="historyOpen = !historyOpen"
        >
          <History :size="17" />
        </button>
        <button v-if="!deleting" aria-label="删除笔记" @click="deleting = true">
          <Trash2 :size="16" />
        </button>
        <template v-else
          ><button @click="deleting = false">取消</button
          ><button class="danger" @click="book.remove()">确认删除</button></template
        >
      </div>
      <div class="page">
        <div v-if="historyOpen" class="review">
          <strong>历史版本</strong>
          <details v-for="(v, i) in note.versions" :key="i">
            <summary>{{ date(v.updatedAt) }} · {{ v.title || '未命名' }}</summary>
            <pre>{{ v.content }}</pre>
            <button
              class="primary"
              @click="
                () => {
                  book.change(v, true)
                  tags = v.tags?.join('，') ?? ''
                  historyOpen = false
                }
              "
            >
              恢复此版本
            </button>
          </details>
        </div>
        <template v-if="reading">
          <strong class="title">{{ note.title || '未命名' }}</strong>
          <header>
            <button
              v-for="tag in note.tags"
              :key="tag"
              class="current"
              @click="
                () => {
                  search = '#' + tag
                  select(null)
                }
              "
            >
              #{{ tag }}
            </button>
          </header>
          <article
            v-if="note.isMarkdown"
            class="markdown-body"
            v-html="renderMarkdown(note.content)"
          ></article>
          <article v-else>{{ note.content }}</article>
        </template>
        <template v-else>
          <input class="title" v-model="title" aria-label="标题" placeholder="标题" />
          <input
            v-model="tags"
            aria-label="标签"
            placeholder="标签"
            @input="setTags"
            @change="setTags"
          />
          <textarea v-model="content" aria-label="正文" placeholder="正文" />
        </template>
      </div>
      <footer>
        {{ date(note.updatedAt) }}<span class="push">{{ note.content.length }} 字 · 已保存</span>
      </footer>
    </main>
    <main v-else>
      <div class="page"><button @click="create">新建笔记</button></div>
    </main>
  </div>
</template>
<style scoped>
.notebook article.markdown-body {
  white-space: normal;
}
.markdown-body :deep(pre) {
  padding: 14px;
  background: #171e2a;
  border-radius: 12px;
  overflow: auto;
}
.markdown-body :deep(blockquote) {
  margin-left: 0;
  border-left: 3px solid var(--accent);
  padding-left: 1em;
  color: var(--text-secondary);
}
.markdown-body :deep(img) {
  max-width: 100%;
}
.markdown-body :deep(a) {
  color: var(--accent);
}
.markdown-body :deep(td),
.markdown-body :deep(th) {
  border: 1px solid var(--border-light);
  padding: 6px 12px;
}
summary {
  padding: 8px;
  cursor: pointer;
}
</style>
