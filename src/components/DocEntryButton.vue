<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import { useRouter, type RouteLocationRaw } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useDocEntries } from '@/docs/access'
import { docEntryLocation, docLocation, locateDoc, type DocCollection } from '@/docs/api'

const props = defineProps<{ collection?: DocCollection; preferredDocument?: string }>()
const router = useRouter()
const { entries } = useDocEntries(useAuthStore())
const target = shallowRef<RouteLocationRaw>()

// 优先文档可能已迁往别处。文档不可读时，仍可打开原入口的可读目录。
watch(
  [entries, () => props.collection, () => props.preferredDocument],
  async ([list, collection, id], _, onCleanup) => {
    target.value = undefined
    if (!list?.collections.length) return
    const fallback = list.collections.find((item) => !collection || item.id === collection)
    if (id) {
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      const current = await locateDoc(id, controller.signal).catch(() => undefined)
      if (controller.signal.aborted) return
      if (current && list.collections.some((item) => item.id === current)) {
        target.value = docLocation(id)
        return
      }
    }
    if (fallback) target.value = docEntryLocation(fallback.id)
  },
  { immediate: true },
)
</script>

<template>
  <button v-if="target" type="button" @click="router.push(target)"><slot /></button>
</template>
