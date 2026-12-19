<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { Folder, Trash2 } from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Modal from '@/components/common/Modal.vue'
import { useConfirm } from '@/composables/useConfirm'
import { api } from '@/lib/request'
import { canStoreDocuments, type DocCatalog, type DocFolder } from '@/docs/api'

const props = defineProps<{ catalog: DocCatalog; folder?: DocFolder }>()
const emit = defineEmits<{ close: []; saved: [id: string]; deleted: [id: string] }>()
const { confirm } = useConfirm()
const formId = useId()
const { folder, catalog } = props
const path = '/api/docs/admin/folders/' + catalog.entry.id
const title = ref(folder?.title ?? '')
const parent = ref(folder?.parentId ?? '')
const pending = ref<'save' | 'delete'>()
const error = ref('')
const hasChildren = catalog.folders.some(({ parentId }) => parentId === folder?.id)
const options = [
  {
    value: '',
    label: '一级目录',
    disabled:
      !!folder?.parentId &&
      !folder.canDelete &&
      !canStoreDocuments(catalog.entry.id, { parentId: null }),
  },
  ...catalog.folders
    .filter((item) => item.parentId === null && item.id !== folder?.id)
    .map((item) => ({ value: item.id, label: item.title })),
]
const changed = computed(
  () =>
    !folder || title.value.trim() !== folder.title || (parent.value || null) !== folder.parentId,
)

async function save() {
  if (pending.value || !changed.value) return
  const values = {
    title: title.value.trim(),
    parentId: parent.value || null,
    entryVersion: catalog.entry.version,
  }
  if (!values.title) {
    error.value = '请输入目录名称'
    return
  }
  error.value = ''
  pending.value = 'save'
  try {
    const { data } = folder
      ? await api.put<{ data: DocFolder }>(path + '/' + encodeURIComponent(folder.id), {
          ...values,
          version: folder.version,
        })
      : await api.post<{ data: DocFolder }>(path, values)
    if (
      !data.id ||
      (folder && data.id !== folder.id) ||
      data.title !== values.title ||
      data.parentId !== values.parentId
    ) {
      error.value = '返回的目录与设置不一致，请刷新核对'
      return
    }
    emit('saved', data.id)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '目录保存失败'
  } finally {
    pending.value = undefined
  }
}

async function removeFolder() {
  if (!folder?.canDelete || pending.value) return
  error.value = ''
  pending.value = 'delete'
  try {
    if (!(await confirm(`确定删除空目录「${folder.title}」吗？删除后无法恢复。`))) return
    await api.delete(path + '/' + encodeURIComponent(folder.id), {
      body: { entryVersion: catalog.entry.version, version: folder.version },
    })
    emit('deleted', folder.id)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '目录删除失败'
  } finally {
    pending.value = undefined
  }
}
</script>

<template>
  <Modal
    open
    :title="folder ? '编辑目录' : '新建目录'"
    :icon="Folder"
    :width="408"
    :show-close="!pending"
    :close-on-overlay="!pending"
    @close="!pending && emit('close')"
  >
    <form :id="formId" class="dialog-form" @submit.prevent="save" @input="error = ''">
      <label
        >目录名称
        <input
          v-model="title"
          autofocus
          type="text"
          maxlength="200"
          autocomplete="off"
          :disabled="!!pending"
        />
      </label>
      <div class="dialog-field">
        上级目录
        <CustomSelect
          v-model="parent"
          aria-label="上级目录"
          :options="options"
          block
          :disabled="!!pending || hasChildren || options.length === 1"
          @change="error = ''"
        />
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <small v-else-if="folder && !folder.canDelete" class="delete-hint"
        >仅可删除没有文档和子目录的空目录。</small
      >
    </form>
    <template #footer>
      <button
        v-if="folder"
        type="button"
        class="vc-modal-action delete-action"
        :disabled="!!pending || !folder.canDelete"
        @click="removeFolder"
      >
        <Trash2 :size="15" aria-hidden="true" />删除目录
      </button>
      <button type="button" class="vc-modal-action" :disabled="!!pending" @click="emit('close')">
        取消
      </button>
      <button
        type="submit"
        :form="formId"
        class="vc-modal-action primary"
        :disabled="!!pending || !changed"
      >
        {{ pending === 'save' ? '保存中…' : folder ? '保存' : '创建' }}
      </button>
    </template>
  </Modal>
</template>

<style scoped src="./document-dialog.css"></style>
