<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { Library, Trash2 } from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Modal from '@/components/common/Modal.vue'
import { useConfirm } from '@/composables/useConfirm'
import { api } from '@/lib/request'
import { visibilityLabels, visibilityOptions, type DocEntry, type Visibility } from '@/docs/access'
import { isDocCollection } from '@/docs/api'

const props = defineProps<{ entry?: DocEntry; choices: Visibility[]; canDelete: boolean }>()
const emit = defineEmits<{ close: []; saved: [entry: DocEntry]; deleted: [id: string] }>()
const { confirm } = useConfirm()
const formId = useId()
const name = ref(props.entry?.name ?? '')
const visibility = ref<Visibility>(props.entry?.visibility ?? 'admin')
const options = computed(() => visibilityOptions(props.choices))
const pending = ref<'save' | 'delete'>()
const path = '/api/docs/admin/entries'
const error = ref('')
const changed = computed(
  () => name.value.trim() !== props.entry?.name || visibility.value !== props.entry?.visibility,
)

async function save() {
  if (pending.value || !changed.value) return
  const entry = props.entry
  const values = { name: name.value.trim(), visibility: visibility.value }
  if (!values.name) {
    error.value = '请输入入口名称'
    return
  }
  if (!props.choices.includes(values.visibility)) {
    error.value = '无权设置此入口级别'
    return
  }
  error.value = ''
  pending.value = 'save'
  try {
    if (entry && values.visibility !== entry.visibility) {
      const lower =
        props.choices.indexOf(values.visibility) < props.choices.indexOf(entry.visibility)
      const impact = lower
        ? '原来允许访问的读者可能重新看到部分文档。'
        : '部分读者将无法访问此入口。'
      if (
        !(await confirm(
          `将「${entry.name}」的最低权限改为「${visibilityLabels[values.visibility]}」吗？${impact}单篇权限设置会保留。`,
        ))
      )
        return
    }
    const { data } = entry
      ? await api.put<{ data: DocEntry }>(path + '/' + entry.id, {
          ...values,
          version: entry.version,
        })
      : await api.post<{ data: DocEntry }>(path, values)
    if (
      !isDocCollection(data.id) ||
      (entry && data.id !== entry.id) ||
      data.name !== values.name ||
      data.visibility !== values.visibility
    ) {
      error.value = '返回的入口与设置不一致，请刷新核对'
      return
    }
    emit('saved', data)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '入口保存失败'
  } finally {
    pending.value = undefined
  }
}

async function removeEntry() {
  const entry = props.entry
  if (!entry || !props.canDelete || pending.value) return
  pending.value = 'delete'
  error.value = ''
  try {
    if (!(await confirm(`确定删除入口「${entry.name}」和其中的所有空目录吗？删除后无法恢复。`)))
      return
    await api.delete(path + '/' + entry.id, { body: { version: entry.version } })
    emit('deleted', entry.id)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '入口删除失败'
  } finally {
    pending.value = undefined
  }
}
</script>

<template>
  <Modal
    open
    :title="entry ? '编辑入口' : '新建入口'"
    :icon="Library"
    :width="408"
    :show-close="!pending"
    :close-on-overlay="!pending"
    @close="!pending && emit('close')"
  >
    <form :id="formId" class="dialog-form" @submit.prevent="save">
      <label>
        入口名称
        <input
          v-model="name"
          autofocus
          type="text"
          maxlength="40"
          autocomplete="off"
          :disabled="!!pending"
          @input="error = ''"
        />
      </label>
      <div class="dialog-field">
        入口最低权限
        <CustomSelect
          v-model="visibility"
          aria-label="入口最低权限"
          :options="options"
          block
          :disabled="!!pending"
          @change="error = ''"
        />
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <button
        v-if="entry"
        type="button"
        class="vc-modal-action delete-action"
        :disabled="!!pending || !canDelete"
        :title="canDelete ? '删除入口' : '仅空入口可删除'"
        @click="removeEntry"
      >
        <Trash2 :size="15" aria-hidden="true" />删除入口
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
        {{ pending === 'save' ? '保存中…' : entry ? '保存' : '创建' }}
      </button>
    </template>
  </Modal>
</template>

<style scoped src="./document-dialog.css"></style>
