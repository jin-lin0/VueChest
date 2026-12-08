<script setup lang="ts">
import { ref, watch } from 'vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Modal from '@/components/common/Modal.vue'
import type { DocEditorPreferences } from '@/docs/types'

defineProps<{ returnFocus?: HTMLElement | null }>()
const open = defineModel<boolean>('open', { required: true })
const preferences = defineModel<DocEditorPreferences>({ required: true })
const draft = ref({ ...preferences.value })
const modes = [
  { value: 'visual', label: '可视化' },
  { value: 'source', label: 'Markdown' },
]

watch(open, (active) => {
  if (active) draft.value = { ...preferences.value }
})

function applyPreferences() {
  preferences.value = { ...draft.value }
  open.value = false
}
</script>

<template>
  <Modal
    v-model:open="open"
    :return-focus="returnFocus"
    title="文档编辑设置"
    width="min(440px, 94vw)"
  >
    <div class="editor-settings">
      <div class="editor-setting">
        <strong>默认编辑模式</strong>
        <CustomSelect
          :model-value="draft.defaultMode"
          :options="modes"
          aria-label="默认编辑模式"
          width="130px"
          size="sm"
          @change="draft.defaultMode = $event === 'source' ? 'source' : 'visual'"
        />
      </div>
      <div class="editor-setting">
        <div>
          <strong>隐藏文档标题栏</strong>
          <small>新建文档时仍会显示标题输入框。</small>
        </div>
        <button
          class="setting-switch"
          type="button"
          role="switch"
          aria-label="隐藏文档标题栏"
          :aria-checked="draft.hideTitle"
          @click="draft.hideTitle = !draft.hideTitle"
        >
          <span aria-hidden="true"></span>
        </button>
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
          :aria-checked="draft.hideModeSwitcher"
          @click="draft.hideModeSwitcher = !draft.hideModeSwitcher"
        >
          <span aria-hidden="true"></span>
        </button>
      </div>
    </div>
    <template #footer>
      <button class="vc-doc-button" type="button" @click="open = false">取消</button>
      <button class="vc-doc-button primary" type="button" @click="applyPreferences">应用</button>
    </template>
  </Modal>
</template>

<style scoped>
.editor-settings {
  display: grid;
}
.editor-setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-height: 54px;
  padding-block: 10px;
}
.editor-setting + .editor-setting {
  border-top: 1px solid var(--border-light);
}
.editor-setting strong,
.editor-setting small {
  display: block;
}
.editor-setting strong {
  color: var(--text-primary);
  font-size: var(--font-size-body);
  font-weight: 600;
}
.editor-setting small {
  margin-top: 4px;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}
.setting-switch {
  flex: none;
  width: 38px;
  height: 23px;
  padding: 2px;
  border: 1px solid var(--border-color);
  border-radius: 999px;
  background: var(--bg-hover);
  cursor: pointer;
}
.setting-switch span {
  display: block;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
}
.setting-switch[aria-checked='true'] {
  border-color: var(--accent);
  background: var(--accent);
}
.setting-switch[aria-checked='true'] span {
  margin-inline-start: auto;
}
</style>
