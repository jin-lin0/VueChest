<script setup lang="ts">
import { ref } from 'vue'
import { Plus, X } from '@lucide/vue'
import { api } from '@/lib/request'

const urls = defineModel<string[]>({ required: true })
const busy = defineModel<boolean>('busy', { required: true })
const error = ref('')
const picker = ref<HTMLInputElement>()

async function selectFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length || busy.value) return
  if (urls.value.length + files.length > 3) {
    error.value = '最多上传 3 张截图'
    return
  }
  error.value = ''
  busy.value = true
  try {
    for (const file of files) {
      if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024)
        throw new Error('请选择 5 MB 以内的图片')
      const { data } = await api.post<{
        data: { uploadUrl: string; key: string; publicUrl: string }
      }>('/api/uploads/presign', {
        kind: 'screenshot',
        contentType: file.type,
        size: file.size,
        name: file.name,
      })
      const uploaded = await fetch(data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      })
      if (!uploaded.ok) throw new Error('截图上传失败')
      await api.post('/api/uploads/complete', { kind: 'screenshot', key: data.key })
      urls.value = [...urls.value, data.publicUrl]
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '截图上传失败'
  } finally {
    busy.value = false
  }
}
function remove(index: number) {
  urls.value = urls.value.filter((_, i) => i !== index)
  error.value = ''
}
</script>

<template>
  <div class="shots" role="group" aria-label="应用截图" :aria-busy="busy">
    <div v-for="(url, index) in urls" :key="index" class="shot">
      <img :src="url" :alt="`应用截图 ${index + 1}`" referrerpolicy="no-referrer" />
      <button
        type="button"
        :aria-label="`移除截图 ${index + 1}`"
        :disabled="busy"
        @click="remove(index)"
      >
        <X :size="15" aria-hidden="true" />
      </button>
    </div>
    <input
      ref="picker"
      type="file"
      hidden
      multiple
      accept="image/jpeg,image/png,image/webp,image/gif"
      @change="selectFiles"
    />
    <button
      v-if="urls.length < 3"
      type="button"
      class="add"
      :disabled="busy"
      @click="picker?.click()"
    >
      <Plus :size="19" aria-hidden="true" />{{ busy ? '上传中…' : '添加截图' }}
    </button>
  </div>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
</template>

<style scoped>
.shots {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 9px;
}
.shot,
.add {
  position: relative;
  height: 84px;
  border-radius: var(--radius-sm);
  overflow: hidden;
}
.shot img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
button {
  display: grid;
  place-items: center;
  cursor: pointer;
  border: 0;
  font: inherit;
}
button:disabled {
  opacity: 0.6;
  cursor: default;
}
.shot button {
  position: absolute;
  top: 4px;
  right: 4px;
  background: var(--bg-card);
  color: var(--danger-text);
  width: 24px;
  height: 24px;
  border-radius: 50%;
}
.add {
  align-content: center;
  gap: 4px;
  background: var(--bg-subtle);
  color: var(--text-secondary);
  border: 1px dashed var(--border-color);
  font-size: var(--font-size-small);
}
.add:hover {
  color: var(--accent-text);
  border-color: var(--accent);
}
.error {
  color: var(--danger-text);
  font-size: var(--font-size-small);
}
</style>
