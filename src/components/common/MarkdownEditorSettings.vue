<script setup lang="ts" generic="Preferences extends MarkdownEditorPreferences">
import { shallowReactive, watch } from 'vue'
import CustomSelect from './CustomSelect.vue'
import type { MarkdownEditorPreferences } from './MarkdownEditor.vue'
import SettingsModal from './SettingsModal.vue'
import SettingRow from './SettingRow.vue'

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
  <SettingsModal
    v-model:open="open"
    :return-focus="returnFocus"
    :title="title"
    width="min(440px, 94vw)"
  >
    <section>
      <slot name="before" :draft="state.draft" />
      <SettingRow label="默认编辑模式">
        <CustomSelect
          :model-value="state.draft.defaultMode"
          :options="modes"
          aria-label="默认编辑模式"
          width="130px"
          size="sm"
          @change="state.draft.defaultMode = $event === 'source' ? 'source' : 'visual'"
        />
      </SettingRow>
      <SettingRow v-model="state.draft.hideModeSwitcher" label="隐藏模式切换栏" />
    </section>
    <template #footer>
      <button class="vc-modal-action" type="button" @click="open = false">取消</button>
      <button class="vc-modal-action primary" type="button" @click="applyPreferences">应用</button>
    </template>
  </SettingsModal>
</template>
