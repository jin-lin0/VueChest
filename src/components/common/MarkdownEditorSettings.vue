<script setup lang="ts" generic="Preferences extends MarkdownEditorPreferences">
import { shallowReactive, watch } from 'vue'
import CustomSelect from './CustomSelect.vue'
import type { MarkdownEditorPreferences } from './MarkdownEditor.vue'
import Modal from './Modal.vue'

defineProps<{ title: string; returnFocus?: HTMLElement | null }>()
defineSlots<{ before?: (props: { draft: Preferences }) => unknown }>()
const open = defineModel<boolean>('open', { required: true })
const preferences = defineModel<Preferences>({ required: true })
const state = { draft: shallowReactive({ ...preferences.value }) }
const modes = [
  { value: 'visual', label: '可视化' },
  { value: 'source', label: 'Markdown' },
]
watch(open, (active) => {
  if (active) Object.assign(state.draft, preferences.value)
})

function applyPreferences() {
  preferences.value = { ...state.draft }
  open.value = false
}
</script>

<template>
  <Modal v-model:open="open" :return-focus="returnFocus" :title="title" width="min(440px, 94vw)">
    <div class="editor-settings">
      <slot name="before" :draft="state.draft" />
      <div class="editor-setting">
        <strong>默认编辑模式</strong>
        <CustomSelect
          :model-value="state.draft.defaultMode"
          :options="modes"
          aria-label="默认编辑模式"
          width="130px"
          size="sm"
          @change="state.draft.defaultMode = $event === 'source' ? 'source' : 'visual'"
        />
      </div>
      <div class="editor-setting">
        <div>
          <strong>隐藏模式切换栏</strong>
          <small>可在设置里重新选择默认模式。</small>
        </div>
        <button
          class="setting-switch"
          type="button"
          role="switch"
          aria-label="隐藏模式切换栏"
          :aria-checked="state.draft.hideModeSwitcher"
          @click="state.draft.hideModeSwitcher = !state.draft.hideModeSwitcher"
        >
          <span aria-hidden="true"></span>
        </button>
      </div>
    </div>
    <template #footer>
      <button class="settings-button" type="button" @click="open = false">取消</button>
      <button class="settings-button primary" type="button" @click="applyPreferences">应用</button>
    </template>
  </Modal>
</template>

<style scoped>
.editor-settings {
  display: grid;
}
.editor-settings :deep(.editor-setting) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-height: 54px;
  padding-block: 10px;
}
.editor-settings :deep(.editor-setting + .editor-setting) {
  border-top: 1px solid var(--border-light);
}
.editor-settings :deep(.editor-setting :is(strong, small)) {
  display: block;
}
.editor-settings :deep(.editor-setting strong) {
  color: var(--text-primary);
  font-size: var(--font-size-body);
  font-weight: 600;
}
.editor-settings :deep(.editor-setting small) {
  margin-top: 4px;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}
.editor-settings :deep(.setting-switch) {
  flex: none;
  width: 38px;
  height: 23px;
  padding: 2px;
  border: 1px solid var(--border-color);
  border-radius: 999px;
  background: var(--bg-hover);
  cursor: pointer;
}
.editor-settings :deep(.setting-switch span) {
  display: block;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
}
.editor-settings :deep(.setting-switch[aria-checked='true']) {
  border-color: var(--accent);
  background: var(--accent);
}
.editor-settings :deep(.setting-switch[aria-checked='true'] span) {
  margin-inline-start: auto;
}
.settings-button {
  min-height: 34px;
  padding-inline: 11px;
  border: 1px solid var(--border-color);
  border-radius: 7px;
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--font-size-small);
  font-weight: 600;
  cursor: pointer;
}
.settings-button:hover {
  background: var(--bg-hover);
}
.settings-button.primary {
  border-color: transparent;
  background: var(--accent-bg);
  color: var(--accent-text);
}
.settings-button.primary:hover {
  border-color: var(--accent);
}
</style>
