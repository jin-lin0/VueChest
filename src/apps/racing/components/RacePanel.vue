<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import LandscapeButton from './LandscapeButton.vue'
import { X } from '@lucide/vue'

defineProps<{ title: string; closeLabel?: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()

function moveSelection(event: KeyboardEvent) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  const target = event.target
  if (!(target instanceof HTMLButtonElement) || !target.hasAttribute('aria-pressed')) return
  const row = target.closest('.race-segments, [role="group"]')
  if (!row) return
  const buttons = Array.from(
    row.querySelectorAll<HTMLButtonElement>('button[aria-pressed]:not([disabled])'),
  )
  const index = buttons.indexOf(target)
  if (index < 0) return
  event.preventDefault()
  const next =
    buttons[(index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length]
  next.focus()
  next.click()
}

onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())
</script>

<template>
  <dialog
    ref="dialog"
    :aria-label="title"
    @keydown="moveSelection"
    @cancel.prevent="emit('close')"
    @click.self="emit('close')"
  >
    <section class="panel">
      <header>
        <h2><i class="race-mark"></i>{{ title }}</h2>
        <slot name="tools" />
        <LandscapeButton />
        <button class="race-icon" :aria-label="closeLabel || '关闭'" @click="emit('close')">
          <X :size="20" />
        </button>
      </header>
      <div class="panel-body"><slot /></div>
      <footer v-if="$slots.footer"><slot name="footer" /></footer>
    </section>
  </dialog>
</template>

<style scoped>
dialog {
  --gutter: clamp(16px, 3cqw, 30px);
  position: fixed;
  inset: 0;
  --clearance: 12px;
  padding: max(var(--clearance), var(--safe-top, 0px)) max(var(--clearance), var(--safe-right, 0px))
    max(var(--clearance), var(--safe-bottom, 0px)) max(var(--clearance), var(--safe-left, 0px));
  margin: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  border: 0;
  background: none;
  color: var(--race-text);
  font: inherit;
}
dialog[open] {
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
}
dialog::backdrop {
  background: #030712b8;
  backdrop-filter: blur(10px);
}
.panel {
  display: flex;
  flex-direction: column;
  width: min(100%, var(--panel-width, 800px));
  max-height: 100%;
  min-height: 0;
  min-width: 0;
  background: linear-gradient(135deg, #1b2333, #111722 68%);
  border: 1px solid #ffffff25;
  border-radius: 18px;
  box-shadow: 0 28px 96px #0008;
  overflow: hidden;
}
header,
footer {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px var(--gutter);
}
header {
  background: repeating-linear-gradient(112deg, transparent 0 7px, #ffffff04 7px 9px);
  border-bottom: 1px solid var(--race-line);
}
h2 {
  display: flex;
  align-items: center;
  margin: 0 auto 0 0;
  font-size: var(--font-size-4xl);
  font-weight: 900;
  letter-spacing: 0.05em;
  transform: skewX(-7deg);
}
.panel-body {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: #ffffff40 transparent;
  padding: 22px var(--gutter);
}
footer {
  justify-content: flex-end;
  border-top: 1px solid var(--race-line);
  background: #070c1759;
}
@media (prefers-reduced-motion: no-preference) {
  .panel {
    animation: enter 0.18s ease-out;
  }
  @keyframes enter {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }
}
@container race (max-width: 540px) or (max-height: 600px) {
  dialog {
    --clearance: 8px;
    --gutter: 14px;
  }
  header,
  footer {
    padding-block: 10px;
    gap: 6px;
  }
  h2 {
    font-size: var(--font-size-heading);
  }
  .panel-body {
    padding-block: 14px;
  }
  .panel {
    border-radius: 13px;
  }
}
@container race (max-height: 440px) {
  header,
  footer,
  .panel-body {
    padding-block: 7px;
  }
}
</style>
