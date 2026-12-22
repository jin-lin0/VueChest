<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ListFilter, X } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { api } from '@/lib/request'
import { emptyFilters, type QuestionFilters } from './question-list'

const props = defineProps<{ filters: QuestionFilters }>()
const emit = defineEmits<{ close: []; apply: [filters: QuestionFilters] }>()
const draft = ref({ ...props.filters, tags: [...props.filters.tags] })
const tagInput = ref('')
const available = ref<string[]>([])
const loading = ref(false)
const failed = ref(false)
const options = computed(() =>
  available.value.filter(
    (tag) =>
      !draft.value.tags.includes(tag) &&
      tag.toLowerCase().includes(tagInput.value.trim().toLowerCase()),
  ),
)
async function loadTags() {
  loading.value = true
  failed.value = false
  try {
    available.value = await api.get<string[]>('/api/questions/tags')
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(loadTags)
function reset() {
  draft.value = emptyFilters()
  tagInput.value = ''
}
const fields = [
  {
    key: 'kind',
    label: '题目类型',
    choices: [
      ['text', '问答题'],
      ['choice', '选择题'],
    ],
  },
  {
    key: 'training',
    label: '手写练习',
    choices: [
      ['yes', '已配置'],
      ['no', '未配置'],
      ['untested', '缺少测试用例'],
    ],
  },
  {
    key: 'followUps',
    label: '面试追问',
    choices: [
      ['yes', '已关联'],
      ['no', '未关联'],
    ],
  },
  {
    key: 'sources',
    label: '题目来源',
    choices: [
      ['yes', '有来源'],
      ['no', '无来源'],
    ],
  },
] as const
</script>
<template>
  <Modal open title="更多筛选" :icon="ListFilter" :width="520" @close="emit('close')">
    <div class="fields">
      <div v-for="field in fields" :key="field.key">
        <p>{{ field.label }}</p>
        <CustomSelect
          v-model="draft[field.key]"
          :aria-label="field.label"
          block
          :options="[
            { value: '', label: '全部' },
            ...field.choices.map(([value, label]) => ({ value, label })),
          ]"
        />
      </div>
    </div>
    <div class="tag-title">
      <label for="question-tag-query">标签</label
      ><span v-if="draft.tags.length">已选 {{ draft.tags.length }}</span>
    </div>
    <input
      id="question-tag-query"
      v-model="tagInput"
      class="tag-search"
      type="search"
      placeholder="搜索标签"
    />
    <div v-if="draft.tags.length" class="tag-list selected">
      <button
        v-for="(tag, i) in draft.tags"
        :key="tag"
        type="button"
        :aria-label="'移除筛选标签 ' + tag"
        @click="draft.tags.splice(i, 1)"
      >
        {{ tag }}<X :size="13" />
      </button>
    </div>
    <div class="tag-list">
      <button v-for="tag in options" :key="tag" type="button" @click="draft.tags.push(tag)">
        {{ tag }}
      </button>
      <button v-if="failed" type="button" @click="loadTags">重新加载标签</button>
      <span v-else-if="loading || !options.length">{{ loading ? '加载中…' : '暂无可选标签' }}</span>
    </div>
    <template #footer>
      <button type="button" class="reset" @click="reset">重置</button>
      <button type="button" @click="emit('close')">取消</button>
      <button type="button" class="primary" @click="emit('apply', draft)">应用筛选</button>
    </template>
  </Modal>
</template>
<style scoped>
.fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.fields p,
.tag-title {
  margin: 0 0 7px;
  font-size: var(--font-size-control);
  font-weight: 600;
}
.tag-title {
  display: flex;
  justify-content: space-between;
  margin-top: 18px;
}
span {
  font-size: var(--font-size-small);
  color: var(--text-secondary);
}
button,
.tag-search {
  font: inherit;
  font-size: var(--font-size-control);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  background: var(--bg-card);
  padding: 8px 12px;
}
.tag-search {
  width: 100%;
  background: var(--bg-input);
}
button {
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
button:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 18vh;
  overflow: auto;
  margin-top: 12px;
}
.tag-list button {
  font-size: var(--font-size-small);
  padding: 4px 9px;
  overflow-wrap: anywhere;
}
.selected button {
  background: var(--accent-bg);
  color: var(--accent-text);
  border-color: transparent;
}
.reset {
  margin-right: auto;
  border-color: transparent;
  color: var(--text-secondary);
}
.primary {
  background: var(--accent);
  color: var(--accent-contrast);
  border-color: transparent;
}
</style>
