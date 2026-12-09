<template>
  <Modal
    class="question-category-dialog"
    :open="open"
    :title="dialogTitle"
    :width="560"
    :close-on-overlay="!saving"
    :show-close="!saving"
    @close="close"
  >
    <template #header>
      <div class="category-header">
        <h2>{{ dialogTitle }}</h2>
        <QuestionIconButton
          v-if="!showForm"
          label="新建分类"
          variant="primary"
          :disabled="loading || loadFailed || saving"
          @click="showEditor()"
        >
          <FolderPlus :size="19" aria-hidden="true" />
        </QuestionIconButton>
      </div>
    </template>

    <form v-if="showForm" :id="formId" class="category-form" novalidate @submit.prevent="save">
      <label>
        分类名称
        <input
          ref="nameInput"
          v-model="form.name"
          maxlength="255"
          required
          :disabled="saving"
          :aria-invalid="!!nameError"
          :aria-describedby="nameError ? formId + '-error' : undefined"
          @input="nameError = ''"
        />
        <span v-if="nameError" :id="formId + '-error'" class="field-error" role="alert">
          {{ nameError }}
        </span>
      </label>
      <label>
        分类描述（选填）
        <textarea v-model="form.description" rows="3" :disabled="saving"></textarea>
      </label>
    </form>

    <p v-else-if="loading" class="category-state" role="status">正在加载分类…</p>
    <div v-else-if="loadFailed" class="category-state">
      <p>分类加载失败</p>
      <QuestionIconButton label="重新加载分类" @click="emit('refresh')">
        <RotateCw :size="18" aria-hidden="true" />
      </QuestionIconButton>
    </div>
    <EmptyState v-else-if="!categories.length" :icon="FolderOpen" title="暂无分类" />
    <ul v-else class="category-list">
      <li v-for="category in categories" :key="category.id" class="category-row">
        <button
          type="button"
          class="category-link"
          :disabled="saving"
          :aria-label="`查看「${category.name}」的 ${questionCount(category)} 道题目`"
          @click="emit('view', category.id)"
        >
          <span class="folder-mark"><Folder :size="17" aria-hidden="true" /></span>
          <span class="category-details">
            <strong>{{ category.name }}</strong>
            <span v-if="category.description" class="category-description">
              {{ category.description }}
            </span>
          </span>
          <span class="category-count">
            {{ questionCount(category) }} 道题
            <ChevronRight :size="13" aria-hidden="true" />
          </span>
        </button>
        <div class="category-actions">
          <QuestionIconButton
            :disabled="saving"
            :label="`编辑分类「${category.name}」`"
            hint="编辑分类"
            variant="quiet"
            @click="showEditor(category)"
          >
            <Pencil :size="16" aria-hidden="true" />
          </QuestionIconButton>
          <QuestionIconButton
            :disabled="saving || questionCount(category) > 0"
            :label="`删除分类「${category.name}」`"
            :hint="questionCount(category) > 0 ? '仅可删除空分类' : '删除分类'"
            variant="danger"
            @click="deleteCategory(category)"
          >
            <Trash2 :size="16" aria-hidden="true" />
          </QuestionIconButton>
        </div>
      </li>
    </ul>

    <template v-if="showForm" #footer>
      <QuestionIconButton label="返回分类列表" :disabled="saving" @click="showForm = false">
        <ArrowLeft :size="18" aria-hidden="true" />
      </QuestionIconButton>
      <QuestionIconButton
        type="submit"
        :label="saving ? '正在保存分类' : '保存分类'"
        variant="primary"
        :form="formId"
        :disabled="saving"
        :busy="saving"
      >
        <Check :size="19" aria-hidden="true" />
      </QuestionIconButton>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, useId } from 'vue'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  RotateCw,
  Trash2,
} from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import QuestionIconButton from './QuestionIconButton.vue'
import { useConfirm } from '@/composables/useConfirm'
import { api } from '@/lib/request'
import type { Category } from '@/types/interview'

defineProps<{ categories: Category[]; loading: boolean; loadFailed: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  refresh: []
  view: [id: number]
  notice: [type: 'success' | 'error', message: string]
}>()

const { confirm } = useConfirm()
const formId = useId()
const showForm = ref(false)
const editingId = ref<number | null>(null)
const dialogTitle = computed(() =>
  showForm.value ? (editingId.value === null ? '新建分类' : '编辑分类') : '管理分类',
)
const form = reactive({ name: '', description: '' })
const nameInput = ref<HTMLInputElement | null>(null)
const nameError = ref('')
const saving = ref(false)

function questionCount(category: Category) {
  return category.Questions?.length ?? 0
}

function close() {
  if (saving.value) return
  open.value = false
  showForm.value = false
}

function showEditor(category?: Category) {
  editingId.value = category?.id ?? null
  form.name = category?.name ?? ''
  form.description = category?.description ?? ''
  nameError.value = ''
  showForm.value = true
  void nextTick(() => nameInput.value?.focus())
}

async function save() {
  if (saving.value) return
  const name = form.name.trim()
  if (!name) {
    nameError.value = '请输入分类名称'
    nameInput.value?.focus()
    return
  }

  const id = editingId.value
  const data = { name, description: form.description }
  saving.value = true
  try {
    if (id === null) {
      await api.post('/api/questions/categories', data)
    } else {
      await api.put(`/api/questions/categories/${id}`, data)
    }
    showForm.value = false
    emit('notice', 'success', id === null ? '分类已创建' : '分类已更新')
    emit('refresh')
  } catch (error) {
    emit('notice', 'error', error instanceof Error ? error.message : '保存分类失败')
  } finally {
    saving.value = false
  }
}

async function deleteCategory(category: Category) {
  if (saving.value || questionCount(category) > 0) return
  if (!(await confirm(`确定要删除空分类「${category.name}」吗？`))) return

  saving.value = true
  try {
    await api.delete(`/api/questions/categories/${category.id}`)
    emit('notice', 'success', '分类已删除')
  } catch (error) {
    emit('notice', 'error', error instanceof Error ? error.message : '删除分类失败')
  } finally {
    emit('refresh')
    saving.value = false
  }
}
</script>

<style scoped>
:global(.question-category-dialog) {
  --vc-modal-header-pad: 15px 22px;
  --vc-modal-body-pad: 12px 22px;
  --vc-modal-footer-pad: 12px 22px;
}

.category-header {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.category-header h2 {
  margin: 0;
  color: var(--text-primary);
  font-size: var(--font-size-heading);
}

.category-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.category-row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 0;
}

.category-row + .category-row {
  border-top: 1px solid var(--border-light);
}

.category-link {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 48px;
  padding: 7px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.category-link:not(:disabled):hover {
  background: var(--bg-hover);
}

.category-link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.folder-mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 33px;
  height: 33px;
  border-radius: var(--radius-sm);
  background: var(--accent-bg);
  color: var(--accent-text);
}

.category-details {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.category-description {
  display: block;
  margin-top: 3px;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}

.category-count {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 2px;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  white-space: nowrap;
}

.category-link:is(:hover, :focus-visible) .category-count {
  color: var(--accent-text);
}

.category-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  --question-icon-size: 34px;
}

.category-state {
  margin: 0;
  padding: 18px 0;
  text-align: center;
  color: var(--text-secondary);
}

.category-state p {
  margin: 0 0 8px;
}

.category-form,
.category-form label {
  display: grid;
  gap: 8px;
}

.category-form {
  gap: 16px;
  color: var(--text-primary);
}

.category-form input,
.category-form textarea {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  color: inherit;
  font: inherit;
}

.category-form textarea {
  resize: vertical;
}

.field-error {
  color: var(--danger-text);
  font-size: var(--font-size-small);
}

@media (max-width: 420px) {
  :global(.question-category-dialog) {
    --vc-modal-overlay-pad: 16px;
    --vc-modal-header-pad: 12px 14px;
    --vc-modal-body-pad: 12px 14px;
    --vc-modal-footer-pad: 12px 14px;
  }

  .category-link {
    gap: 6px;
    padding-inline: 4px;
  }

  .folder-mark {
    width: 28px;
    height: 28px;
  }
}
</style>
