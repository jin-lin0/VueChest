<script setup lang="ts">
import { ref, watch } from 'vue'
import { ChevronDown } from '@lucide/vue'
import Popover from '@/components/common/Popover.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'

const props = defineProps<{ activeKey: string; name: string; count: number; dirty?: boolean }>()
const compact = useMediaQuery('(max-width: 640px)')
const bar = ref<HTMLElement>()
const open = ref(false)
const trigger = ref<HTMLButtonElement>()

function dismiss() {
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}

watch(
  [() => props.activeKey, compact, bar],
  () => {
    open.value = false
    if (bar.value && bar.value.scrollWidth > bar.value.clientWidth) {
      bar.value.querySelector('.selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  },
  { flush: 'post' },
)
</script>

<template>
  <Popover v-if="compact" v-model:open="open" align="start" class="request-switcher">
    <template #trigger="{ toggle }">
      <button
        ref="trigger"
        type="button"
        :aria-expanded="open"
        aria-label="切换请求"
        @click="toggle"
      >
        <span v-if="dirty" class="draft-indicator" role="img" aria-label="未保存"></span>
        <strong>{{ name }}</strong>
        <small>{{ count }}</small>
        <ChevronDown :size="14" />
      </button>
    </template>
    <div
      class="lab-opened"
      role="group"
      aria-label="打开的请求"
      @click="dismiss"
      @keydown.esc.prevent.stop="dismiss"
    >
      <slot />
    </div>
  </Popover>
  <div
    v-else
    ref="bar"
    class="lab-opened vc-scrollbar vc-scrollbar--thin"
    role="group"
    aria-label="打开的请求"
  >
    <slot />
  </div>
</template>
