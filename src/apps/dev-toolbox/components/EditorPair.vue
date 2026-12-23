<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ClipboardPaste, Eraser, Download, Braces, ArrowUpFromLine } from '@lucide/vue'
import CopyButton from '@/components/common/CopyButton.vue'
import { downloadFile } from '@/utils/common'
import { useToast } from '@/composables/useToast'
import CodeEditor from './CodeEditor.vue'
import SendResult from './SendResult.vue'
import ActionMenu from '@/components/common/ActionMenu.vue'
import TextMetrics from './TextMetrics.vue'
const input = defineModel<string>({ required: true })
const props = withDefaults(
  defineProps<{
    output: string
    error?: string
    inputLabel?: string
    outputLabel?: string
    jsonInput?: boolean
    jsonOutput?: boolean
    filename?: string
    preview?: string
    stats?: boolean
    textMode?: boolean
  }>(),
  { inputLabel: '输入', outputLabel: '结果', filename: 'result.txt' },
)
const emit = defineEmits<{ run: []; reuse: [text: string] }>()
const { addToast } = useToast()
const previewing = ref(false)
const pretty = ref(false)
watch(
  () => props.output,
  () => (pretty.value = false),
)
watch(
  () => props.preview,
  (value) => {
    if (value === undefined) previewing.value = false
  },
)
watch(
  () => props.outputLabel,
  () => {
    previewing.value = false
  },
)
async function paste() {
  try {
    input.value = await navigator.clipboard.readText()
  } catch {
    addToast('warning', '无法读取剪贴板，请手动粘贴')
  }
}
function formatJson() {
  try {
    input.value = JSON.stringify(JSON.parse(input.value), null, 2)
  } catch {
    addToast('warning', '输入不是有效 JSON')
  }
}
const displayed = computed(() =>
  pretty.value ? JSON.stringify(JSON.parse(props.output), null, 2) : props.output,
)
function download() {
  downloadFile(props.filename, displayed.value, 'text/plain;charset=utf-8')
}
function togglePretty() {
  try {
    JSON.parse(props.output)
    pretty.value = !pretty.value
  } catch {
    addToast('warning', '结果不是有效 JSON')
  }
}
</script>
<template>
  <div class="grid pair">
    <section class="editor">
      <header>
        <strong>{{ inputLabel }}</strong>
        <button title="粘贴" aria-label="粘贴" @click="paste"><ClipboardPaste :size="15" /></button>
        <button
          v-if="textMode && input.trim()"
          title="格式化输入"
          aria-label="格式化输入"
          @click="formatJson"
        >
          <Braces :size="15" />
        </button>
        <button
          v-if="!textMode || input"
          title="清空输入"
          aria-label="清空输入"
          @click="input = ''"
        >
          <Eraser :size="15" />
        </button>
      </header>
      <div class="edit">
        <CodeEditor
          v-model="input"
          :language="jsonInput ? 'json' : 'plaintext'"
          placeholder="输入或粘贴文本"
          @save="emit('run')"
        />
      </div>
      <TextMetrics :text="input" :expanded="stats" />
    </section>
    <section class="editor">
      <header>
        <strong>{{ outputLabel }}</strong>
        <button v-if="preview !== undefined" :disabled="!output" @click="previewing = !previewing">
          {{ previewing ? '源码' : '预览' }}
        </button>
        <SendResult v-if="!textMode || displayed" :text="displayed" />
        <template v-if="!textMode">
          <button
            title="用结果替换输入"
            aria-label="用结果替换输入"
            :disabled="!output"
            @click="emit('reuse', displayed)"
          >
            <ArrowUpFromLine :size="15" />
          </button>
          <button title="下载结果" aria-label="下载结果" :disabled="!output" @click="download">
            <Download :size="15" />
          </button>
        </template>
        <CopyButton :text="displayed" :toast="addToast" :icon="false" variant="mini" />
        <ActionMenu v-if="textMode && displayed" label="更多结果操作">
          <button @click="emit('reuse', displayed)">
            <ArrowUpFromLine :size="15" />用结果替换输入
          </button>
          <button :aria-pressed="pretty" @click="togglePretty">
            <Braces :size="15" />{{ pretty ? '原始结果' : '格式化结果' }}
          </button>
          <button @click="download"><Download :size="15" />下载结果</button>
        </ActionMenu>
      </header>
      <p v-if="error" role="alert">{{ error }}</p>
      <iframe
        v-else-if="previewing && preview !== undefined"
        sandbox=""
        referrerpolicy="no-referrer"
        title="预览"
        :srcdoc="
          `<meta http-equiv='Content-Security-Policy' content=&quot;default-src 'none';style-src 'unsafe-inline'; img-src data:&quot;>` +
          preview
        "
      ></iframe>
      <div v-else class="edit">
        <CodeEditor
          :model-value="displayed"
          :language="jsonOutput || pretty ? 'json' : 'plaintext'"
          readonly
          placeholder="转换结果"
        />
      </div>
      <TextMetrics :text="displayed" />
    </section>
  </div>
</template>
<style scoped>
.pair {
  display: grid;
  flex: 1;
  min-height: 280px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.editor {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-xs);
}
header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--border-light);
  min-height: 49px;
  font-size: var(--font-size-control);
  color: var(--text-secondary);
}
strong {
  color: var(--text-primary);
  margin-right: auto;
}
header > button {
  color: inherit;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  background: none;
  cursor: pointer;
  font: inherit;
  padding: 6px;
  border-radius: 6px;
}
header :deep(.trigger) {
  min-height: 30px;
}
header > button:disabled {
  opacity: 0.4;
  cursor: default;
}
header > button:enabled:hover,
header > button[aria-pressed='true'] {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.edit,
iframe,
p {
  flex: 1;
  min-height: 0;
  min-width: 0;
  margin: 10px;
  border: 0;
}
iframe {
  background: white;
}
p {
  color: var(--danger-text);
  overflow: auto;
  overflow-wrap: anywhere;
  font-size: var(--font-size-body);
}
@media (max-width: 900px) {
  .pair {
    grid-template-columns: 1fr;
    grid-template-rows: repeat(2, minmax(245px, 1fr));
    min-height: 506px;
  }
}
@media (max-width: 720px) {
  .pair {
    grid-template-rows: repeat(2, minmax(178px, 1fr));
    min-height: 364px;
    gap: 8px;
  }
  header {
    min-height: 40px;
    padding: 4px 8px;
    gap: 3px;
  }
  header button {
    padding: 5px;
  }
  .edit,
  iframe,
  p {
    margin: 6px;
  }
}
</style>
