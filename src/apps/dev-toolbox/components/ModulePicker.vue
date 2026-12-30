<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { Check, Package, Plus, Search } from '@lucide/vue'
import Popover from '@/components/common/Popover.vue'
import { availableModules, type ModuleName } from '../operationModules'

const props = defineProps<{
  locations?: ReadonlyMap<ModuleName, { start: number; end: number }>
  disabled: boolean
}>()
const emit = defineEmits<{ select: [name: ModuleName] }>()
const open = ref(false)
const trigger = ref<HTMLButtonElement>()
const search = ref<HTMLInputElement>()
const query = ref('')
const active = ref(0)
const id = useId()
const matches = computed(() => {
  const term = query.value.trim().toLowerCase()
  return availableModules.filter(({ name, label, binding }) =>
    [name, label, binding].some((value) => value.toLowerCase().includes(term)),
  )
})

watch(open, (shown) => {
  if (!shown) return
  query.value = ''
  active.value = 0
  if (!window.matchMedia('(pointer: coarse)').matches)
    nextTick(() => search.value?.focus({ preventScroll: true }))
})
watch(matches, () => {
  active.value = 0
})

function close() {
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}

function choose(name: ModuleName) {
  close()
  emit('select', name)
}

function onKey(event: KeyboardEvent) {
  if (event.isComposing) return
  const count = matches.value.length
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  } else if (event.key === 'Tab') {
    close()
  } else if (count && event.key === 'Enter') {
    event.preventDefault()
    choose(matches.value[active.value].name)
  } else if (count && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault()
    active.value = (active.value + (event.key === 'ArrowDown' ? 1 : -1) + count) % count
    document.getElementById(id + '-' + active.value)?.scrollIntoView({ block: 'nearest' })
  }
}
</script>

<template>
  <Popover v-model:open="open" class="module-picker">
    <template #trigger="{ toggle }">
      <button
        ref="trigger"
        class="module-trigger"
        :aria-expanded="open"
        aria-haspopup="dialog"
        :disabled="disabled"
        @click="toggle"
      >
        <Package :size="15" aria-hidden="true" />可用依赖
      </button>
    </template>
    <section class="modules" role="dialog" aria-label="可用依赖" @keydown="onKey">
      <div class="search">
        <Search :size="15" aria-hidden="true" />
        <input
          ref="search"
          v-model="query"
          placeholder="搜索依赖"
          aria-label="搜索依赖"
          role="combobox"
          aria-autocomplete="list"
          :aria-controls="id"
          :aria-expanded="open"
          :aria-activedescendant="matches.length ? id + '-' + active : undefined"
        />
      </div>
      <div
        :id="id"
        :key="query"
        class="choices vc-scrollbar vc-scrollbar--thin"
        role="listbox"
        aria-label="依赖"
      >
        <button
          v-for="({ name, label }, index) in matches"
          :key="name"
          :id="id + '-' + index"
          role="option"
          tabindex="-1"
          :aria-selected="active === index"
          :aria-label="(props.locations?.has(name) ? '定位导入 ' : '导入 ') + name"
          @mouseenter="active = index"
          @click="choose(name)"
        >
          <code>{{ name }}</code>
          <span>{{ label }}</span>
          <Check v-if="props.locations?.has(name)" :size="15" aria-hidden="true" />
          <Plus v-else :size="15" aria-hidden="true" />
        </button>
        <p v-if="!matches.length" role="status">未找到依赖</p>
      </div>
    </section>
  </Popover>
</template>

<style scoped>
.module-picker.vc-popover {
  position: static;
}
.module-picker :deep(.vc-popover__panel) {
  width: min(360px, 100%);
}
button,
.search {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 0 8px;
}
button {
  border: none;
  border-radius: var(--radius-sm);
  color: inherit;
  background: none;
  font: inherit;
  cursor: pointer;
}
.module-trigger {
  gap: 5px;
  color: var(--accent-text);
}
.module-trigger:enabled:hover,
.module-trigger[aria-expanded='true'] {
  background: var(--accent-bg);
}
.module-trigger:disabled {
  opacity: 0.5;
  cursor: default;
}
.modules {
  display: flex;
  flex-direction: column;
  max-height: min(310px, var(--operation-height));
  background: var(--bg-elevated);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}
.search {
  flex: none;
  padding: 0 12px;
  height: 40px;
  border-bottom: 1px solid var(--border-light);
  color: var(--text-secondary);
}
.search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  font: inherit;
  color: var(--text-primary);
  background: none;
}
.search:focus-within {
  border-color: var(--accent);
}
.choices {
  padding: 4px;
  overflow: auto;
}
.choices button {
  width: 100%;
  text-align: left;
  padding-block: 6px;
}
.choices button[aria-selected='true'] {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.choices code {
  overflow-wrap: anywhere;
  font-family: var(--font-mono, monospace);
}
.choices span {
  flex: none;
  margin-left: auto;
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
}
.choices svg {
  flex: none;
  color: var(--accent-text);
}
.choices p {
  text-align: center;
  color: var(--text-muted);
}
</style>
