<script setup lang="ts">
import { ref, type Component } from 'vue'
import { PanelTop, X } from '@lucide/vue'
import { useOverlay } from '../../composables/useOverlay'
defineOptions({ name: 'VcModal', inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** 是否打开（支持 v-model:open） */
    open: boolean
    returnFocus?: HTMLElement | null
    /** 标题，留空则不显示标题栏（除非提供了 #header 插槽） */
    title?: string
    icon?: Component
    role?: 'dialog' | 'alertdialog'
    describedBy?: string
    /** 宽度：数字按 px，字符串原样（如 'min(90vw, 720px)'） */
    width?: string | number
    /** 强制暗色作用域 */
    dark?: boolean
    /** 点击遮罩是否关闭 */
    closeOnOverlay?: boolean
    /** 是否显示关闭按钮 */
    showClose?: boolean
    /** 关闭按钮无障碍标签 */
    closeLabel?: string
  }>(),
  {
    role: 'dialog',
    width: 480,
    dark: false,
    closeOnOverlay: true,
    showClose: true,
    closeLabel: '关闭',
  },
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  close: []
}>()

const panel = ref<HTMLElement | null>(null)
const { close } = useOverlay({
  element: () => panel.value,
  returnFocus: () => props.returnFocus || null,
  isOpen: () => props.open,
  onClose: () => {
    emit('update:open', false)
    emit('close')
  },
})
</script>

<template>
  <Teleport to="body">
    <Transition name="vc-modal">
      <div
        v-if="open"
        class="vc-modal-overlay vc-dialog-backdrop"
        :class="{ 'vc-dark': dark }"
        v-bind="$attrs"
        @click.self="closeOnOverlay && close()"
      >
        <div
          class="vc-modal vc-dialog-surface"
          :style="{ width: typeof width === 'number' ? width + 'px' : width }"
          ref="panel"
          tabindex="-1"
          :aria-label="title || '对话框'"
          :role="role"
          :aria-describedby="describedBy"
          aria-modal="true"
        >
          <header v-if="title || $slots.header" class="vc-modal__header">
            <slot name="header">
              <h2 class="vc-modal__title">
                <component :is="icon ?? PanelTop" :size="20" aria-hidden="true" />
                <span>{{ title }}</span>
              </h2>
              <slot name="header-actions" />
            </slot>
            <button
              v-if="showClose"
              class="vc-modal__close"
              type="button"
              :aria-label="closeLabel"
              @click="close"
            >
              <X :size="19" aria-hidden="true" />
            </button>
          </header>
          <div class="vc-modal__body">
            <slot />
          </div>
          <footer v-if="$slots.footer" class="vc-modal__footer">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.vc-modal-overlay {
  --vc-modal-inset: clamp(16px, 4vw, 24px);
  position: fixed;
  inset: 0;
  z-index: var(--vc-modal-z, var(--z-modal, 1100));
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--vc-modal-overlay-pad, 12px);
}
.vc-modal {
  max-width: 100%;
  max-height: var(--vc-modal-max-h, 92dvh);
  display: flex;
  flex-direction: column;
}
.vc-modal__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: var(--vc-modal-header-pad, 14px var(--vc-modal-inset));
  border-bottom: 1px solid var(--border-light);
  flex-shrink: 0;
}
.vc-modal__title {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 10px;
  margin: 0;
  line-height: 1.4;
  overflow-wrap: anywhere;
  font-size: var(--vc-modal-title-size, var(--font-size-heading));
  font-weight: 650;
  color: var(--text-primary);
}
.vc-modal__title svg {
  flex: none;
  color: var(--accent-text);
}
.vc-modal__close {
  display: grid;
  place-items: center;
  flex: none;
  border: none;
  padding: 0;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  width: var(--vc-modal-close-size, 32px);
  height: var(--vc-modal-close-size, 32px);
  border-radius: var(--radius-sm);
  transition: var(--transition-fast);
}
.vc-modal__close:focus-visible {
  outline: 2px solid var(--accent-text);
  outline-offset: 2px;
}
.vc-modal__close:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}
.vc-modal__body {
  color: var(--text-body);
  padding: var(--vc-modal-body-pad, 18px var(--vc-modal-inset) 20px);
  overscroll-behavior: contain;
  overflow: auto;
}
.vc-modal__footer {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--vc-modal-footer-gap, 10px);
  padding: var(--vc-modal-footer-pad, 14px var(--vc-modal-inset));
  border-top: 1px solid var(--border-light);
  flex-shrink: 0;
}

/* 遮罩淡入 + 面板缩放上浮 */
.vc-modal-enter-active,
.vc-modal-leave-active {
  transition: opacity 0.2s ease;
}
.vc-modal-enter-active .vc-modal,
.vc-modal-leave-active .vc-modal {
  transition:
    transform 0.2s ease,
    opacity 0.2s ease;
}
.vc-modal-enter-from,
.vc-modal-leave-to {
  opacity: 0;
}
.vc-modal-enter-from .vc-modal,
.vc-modal-leave-to .vc-modal {
  transform: translateY(-12px) scale(0.98);
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .vc-modal-enter-active,
  .vc-modal-leave-active,
  .vc-modal-enter-active .vc-modal,
  .vc-modal-leave-active .vc-modal {
    transition: none;
  }
}
</style>
