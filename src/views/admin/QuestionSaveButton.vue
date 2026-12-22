<script setup lang="ts">
import { nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { ArrowRight, ChevronRight, Plus } from '@lucide/vue'
import Popover from '@/components/common/Popover.vue'

const props = defineProps<{ disabled: boolean; hasNext: boolean }>()
const emit = defineEmits<{ save: [action: 'save' | 'next' | 'new'] }>()
const open = ref(false)
const menuId = useId()
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const menu = useTemplateRef<HTMLElement>('menu')

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) open.value = false
  },
)

async function showMenu(last = false) {
  if (props.disabled) return
  open.value = true
  await nextTick()
  menu.value
    ?.querySelector<HTMLButtonElement>(last ? 'button:last-child' : 'button:first-child')
    ?.focus()
}

function closeMenu() {
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}

function onMenuKey(event: KeyboardEvent) {
  if (event.isComposing || !menu.value) return
  const items = Array.from(menu.value.querySelectorAll('button'))
  const index = items.indexOf(document.activeElement as HTMLButtonElement)
  switch (event.key) {
    case 'ArrowUp':
      items[(index + items.length - 1) % items.length]?.focus()
      break
    case 'ArrowDown':
      items[(index + 1) % items.length]?.focus()
      break
    case 'Home':
      items[0]?.focus()
      break
    case 'End':
      items.at(-1)?.focus()
      break
    case 'Escape':
      closeMenu()
      break
    case 'Tab':
      closeMenu()
      return
    default:
      return
  }
  event.preventDefault()
}

function save(action: 'save' | 'next' | 'new') {
  if (props.disabled) return
  if (open.value) closeMenu()
  emit('save', action)
}
</script>

<template>
  <div class="split-save" role="group" aria-label="保存操作" :class="{ disabled }">
    <button
      class="save"
      type="button"
      title="保存（⌘S / Ctrl+S）"
      aria-keyshortcuts="Meta+S Control+S"
      :disabled="disabled"
      @click="save('save')"
    >
      保存
    </button>
    <Popover v-model:open="open">
      <template #trigger>
        <button
          ref="trigger"
          type="button"
          class="toggle"
          aria-label="更多保存方式"
          title="更多保存方式"
          aria-haspopup="menu"
          :aria-expanded="open"
          :aria-controls="open ? menuId : undefined"
          :disabled="disabled"
          @click="open ? closeMenu() : showMenu()"
          @keydown.down.prevent="showMenu()"
          @keydown.up.prevent="showMenu(true)"
        >
          <ChevronRight :size="16" aria-hidden="true" />
        </button>
      </template>
      <div
        :id="menuId"
        ref="menu"
        class="save-menu"
        role="menu"
        aria-label="更多保存方式"
        @keydown="onMenuKey"
      >
        <button v-if="hasNext" type="button" role="menuitem" tabindex="-1" @click="save('next')">
          <ArrowRight :size="16" aria-hidden="true" />保存并下一道
        </button>
        <button type="button" role="menuitem" tabindex="-1" @click="save('new')">
          <Plus :size="16" aria-hidden="true" />保存并新建
        </button>
      </div>
    </Popover>
  </div>
</template>

<style scoped>
.split-save {
  display: inline-flex;
  flex: none;
  border-radius: var(--radius-sm);
  color: var(--accent-contrast);
  background: var(--gradient-primary);
  box-shadow: var(--shadow-xs);
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 0;
  border: 0;
  color: inherit;
  background: transparent;
  font: inherit;
  font-size: var(--font-size-control);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.disabled {
  opacity: 0.55;
}
button:disabled {
  cursor: not-allowed;
}
.save {
  padding: 0 17px;
  border-radius: var(--radius-sm) 0 0 var(--radius-sm);
}
.toggle {
  display: flex;
  width: 34px;
  border-left: 1px solid rgb(255 255 255 / 32%);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
:is(.save, .toggle):hover:not(:disabled),
.toggle[aria-expanded='true'] {
  background: rgb(0 0 0 / 12%);
}
.toggle svg {
  transform: rotate(90deg);
}
.toggle[aria-expanded='true'] svg {
  transform: rotate(-90deg);
}
button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.save-menu {
  min-width: 166px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  color: var(--text-primary);
  box-shadow: var(--shadow-lg);
  padding: 5px;
}
.save-menu button {
  display: flex;
  width: 100%;
  justify-content: flex-start;
  min-height: 38px;
  padding: 0 12px;
  gap: 10px;
  border-radius: var(--radius-sm);
  font-weight: 500;
}
.save-menu button:is(:hover, :focus-visible) {
  background: var(--accent-bg);
  color: var(--accent-text);
  outline: none;
}
@media (max-width: 480px) {
  .save {
    padding-inline: 12px;
  }
  .toggle {
    width: 32px;
  }
}
</style>
