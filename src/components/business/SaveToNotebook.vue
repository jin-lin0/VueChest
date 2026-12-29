<script setup lang="ts">
import { ref, computed } from 'vue'
import { NotebookPen } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import { useMarketStore } from '@/stores/market'
import { applyStoragePatch, getStorageAsync } from '@/lib/storage'
import { downloadFile } from '@/utils/common'
import { useToast } from '@/composables/useToast'
const props = defineProps<{ title: string; text: string }>()
const open = ref(false)
const saving = ref(false)
const name = ref('')
const body = ref('')
const { addToast } = useToast()
const targets = computed(() =>
  useMarketStore().installedApps.filter((app) => app.name === '笔记本'),
)
function start() {
  name.value = props.title.slice(0, 100)
  body.value = props.text
  open.value = true
}
function download() {
  downloadFile(
    (name.value || '笔记').replace(/[\\/:*?"<>|]/g, '_') + '.md',
    body.value,
    'text/markdown;charset=utf-8',
  )
  open.value = false
}
async function save(appId: number) {
  if (saving.value) return
  saving.value = true
  try {
    const key = 'sandbox:' + appId + ':notes'
    const notes = await getStorageAsync<unknown>(key, [])
    if (!Array.isArray(notes)) throw Error('笔记格式异常')
    const stamp = new Date().toISOString()
    await applyStoragePatch({
      [key]: [
        {
          id: Date.now(),
          title: name.value.trim() || '未命名',
          content: body.value,
          isMarkdown: true,
          createdAt: stamp,
          updatedAt: stamp,
        },
        ...notes,
      ],
    })
    open.value = false
    addToast('success', '已保存到笔记本')
  } catch {
    addToast('error', '保存失败，请下载 Markdown 备份')
  } finally {
    saving.value = false
  }
}
</script>
<template>
  <button
    class="note-action"
    title="保存到笔记本"
    aria-label="保存到笔记本"
    :disabled="!text"
    @click="start"
  >
    <NotebookPen :size="15" /><slot />
  </button>
  <Modal v-model:open="open" title="保存到笔记本" :icon="NotebookPen" :width="540">
    <div class="note-form">
      <input v-model="name" aria-label="笔记标题" placeholder="标题" />
      <textarea v-model="body" aria-label="笔记正文" rows="9" />
      <span v-if="!targets.length">尚未安装笔记本</span>
      <footer>
        <button @click="download">下载 Markdown</button>
        <RouterLink v-if="!targets.length" to="/market">应用市场</RouterLink>
        <button
          v-for="app in targets"
          :key="app.id"
          class="submit"
          :disabled="saving || !body.trim()"
          @click="save(app.id)"
        >
          保存到 {{ app.name }} #{{ app.id }}
        </button>
      </footer>
    </div>
  </Modal>
</template>
<style scoped>
.note-action,
.note-form button,
.note-form a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  background: transparent;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  cursor: pointer;
  color: var(--text-secondary);
  padding: 6px 10px;
  font-size: var(--font-size-body);
}
.note-action:hover,
.note-form button:hover {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.note-form {
  display: grid;
  gap: 12px;
  color: var(--text-secondary);
}
.note-form :is(input, textarea) {
  padding: 10px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-subtle);
  color: var(--text-primary);
  font: inherit;
  min-width: 0;
}
.note-form footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
}
.note-form .submit {
  background: var(--accent);
  color: var(--accent-contrast);
}
</style>
