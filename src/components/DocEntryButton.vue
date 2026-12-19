<script setup lang="ts">
import { computed, onScopeDispose } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { useDocEntries } from '@/docs/access'
import { docLocation, fetchDocCatalog, type DocCollection } from '@/docs/api'

const props = defineProps<{ collection?: DocCollection; preferredDocument?: string }>()
const router = useRouter()
const { addToast } = useToast()
const { entries } = useDocEntries(useAuthStore())
const target = computed(() =>
  entries.value?.collections.find(({ id }) => !props.collection || id === props.collection),
)
let controller: AbortController | undefined
onScopeDispose(() => controller?.abort())

async function open() {
  const entry = target.value
  if (!entry) return
  if (!props.preferredDocument) return router.push(docLocation(entry.id))
  // 快捷入口的目标文章也可能被单独收紧。此时仍可打开该入口的可读目录。
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  try {
    const { documents } = await fetchDocCatalog(entry.id, signal)
    if (signal.aborted || target.value !== entry) return
    const preferred = documents.find(({ id }) => id === props.preferredDocument)
    await router.push(docLocation(entry.id, preferred?.id))
  } catch (error) {
    if (!signal.aborted)
      addToast('error', error instanceof Error ? error.message : '文档目录加载失败')
  }
}
</script>

<template>
  <button v-if="target" type="button" @click="open"><slot /></button>
</template>
