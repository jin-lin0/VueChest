<script setup lang="ts">
import { computed } from 'vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { useListDrag } from '@/composables/useListDrag'

const props = defineProps<{
  options: { value: string; label: string }[]
  reorderable: boolean
}>()
const model = defineModel<string | number | null>({ required: true })
const emit = defineEmits<{ reorder: [from: number, to: number] }>()

const { drag, start, cancel } = useListDrag({
  rows: computed(() => props.options),
  enabled: computed(() => props.reorderable),
  scope: () => props.options,
  key: (option) => option.value,
  hint(from, line, after) {
    // 插入位置在移除原条目之后计算。
    const to = line + Number(after) - Number(from < line)
    if (from === line || from === to) return
    return { from, to, line, edge: after ? ('after' as const) : ('before' as const) }
  },
  submit: ({ from, to }) => emit('reorder', from, to),
})

const optionDrag = computed(() =>
  props.reorderable
    ? {
        start,
        cancel,
        source: drag.value?.source.value,
        line: drag.value?.hint?.line,
        edge: drag.value?.hint?.edge,
      }
    : undefined,
)
</script>

<template>
  <CustomSelect
    v-model="model"
    :options="options"
    :disabled="options.length === 1 && model !== null"
    :searchable="options.length > 6"
    :option-drag="optionDrag"
    aria-label="文档入口"
    placeholder="选择文档入口"
    block
    @reorder="(from, to) => emit('reorder', from, to)"
  />
  <Teleport to="body">
    <div
      v-if="drag"
      class="option-preview"
      aria-hidden="true"
      :style="{ left: drag.x + 'px', top: drag.y + 'px' }"
    >
      {{ drag.source.label }}
    </div>
  </Teleport>
</template>
<style scoped>
.option-preview {
  position: fixed;
  z-index: calc(var(--z-custom-select, 2000) + 1);
  pointer-events: none;
  transform: translate(10px, 12px);
  max-width: min(220px, 65vw);
  padding: 7px 10px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  border: 1px solid var(--accent);
  border-radius: 7px;
  background: var(--bg-card);
  color: var(--accent-text);
  box-shadow: var(--shadow-md);
  font-size: var(--font-size-small);
}
</style>
