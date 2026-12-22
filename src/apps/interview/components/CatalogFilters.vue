<script setup lang="ts">
import { reactive } from 'vue'
import Drawer from '@/components/common/Drawer.vue'
import CustomSelect, { type SelectOption } from '@/components/common/CustomSelect.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { QUESTION_SEARCH_SCOPE_OPTIONS } from '../utils'
import type { CatalogSelection } from '../settings'

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  selection: CatalogSelection
  categories: SelectOption[]
  difficulties: { value: string; label: string }[]
}>()
const emit = defineEmits<{ apply: [filters: CatalogSelection] }>()
const mobile = useMediaQuery('(max-width: 760px)')
const draft = reactive({ ...props.selection })
const answers = [
  { value: '', label: '全部' },
  { value: 'yes', label: '已有答案' },
  { value: 'no', label: '暂无答案' },
]
const orders = [
  { value: '', label: '默认排序' },
  { value: 'heat', label: '按热度' },
]
function clear() {
  draft.answered = ''
  draft.selectedSort = ''
  draft.searchScope = ''
  draft.selectedCategory = ''
  draft.selectedDifficulty = ''
}
function apply() {
  emit('apply', draft)
  open.value = false
}
</script>

<template>
  <Drawer v-model:open="open" :side="mobile ? 'bottom' : 'right'" title="筛选题目" :width="360">
    <div class="criteria">
      <div>
        分类<CustomSelect
          v-model="draft.selectedCategory"
          aria-label="分类"
          :options="categories"
          block
        />
      </div>
      <div>
        难度<SettingChoices
          v-model="draft.selectedDifficulty"
          label="难度"
          :options="difficulties"
        />
      </div>
      <div>
        答案状态<SettingChoices v-model="draft.answered" label="答案状态" :options="answers" />
      </div>
      <div>
        搜索范围<SettingChoices
          v-model="draft.searchScope"
          label="搜索范围"
          :options="QUESTION_SEARCH_SCOPE_OPTIONS"
        />
      </div>
      <div>排序<SettingChoices v-model="draft.selectedSort" label="排序" :options="orders" /></div>
    </div>
    <template #footer>
      <div class="actions">
        <button type="button" @click="clear">重置</button>
        <button type="button" @click="apply">应用筛选</button>
      </div>
    </template>
  </Drawer>
</template>

<style scoped>
.criteria,
.criteria > div,
.actions {
  display: grid;
  gap: 10px;
  color: var(--text-primary);
  font-size: var(--font-size-body);
  font-weight: 600;
}
.criteria {
  gap: 22px;
}
.criteria :deep(.choices button) {
  min-height: 36px;
  padding: 0 3px;
  min-width: 0;
  font-size: var(--font-size-control);
}
.actions {
  width: 100%;
  grid-template-columns: 1fr 2fr;
}
.actions button {
  border: none;
  border-radius: var(--radius-sm);
  min-height: 42px;
  color: var(--text-primary);
  background: var(--bg-subtle);
  cursor: pointer;
  font: inherit;
}
.actions button:last-child {
  background: var(--gradient-primary);
  color: var(--accent-contrast);
}
.actions button:hover {
  filter: brightness(0.95);
}
</style>
