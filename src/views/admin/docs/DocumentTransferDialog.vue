<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { FolderInput } from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Modal from '@/components/common/Modal.vue'
import { useConfirm } from '@/composables/useConfirm'
import { visibilityLabels, type DocEntry } from '@/docs/access'
import { fetchDocCatalog, type DocCatalog } from '@/docs/api'
import { notifyDocsChanged } from '@/docs/changes'
import {
  transfer,
  transferCommand,
  transferLocations,
  transferScope,
  type TransferSource,
} from './documentTransfer'

const props = defineProps<{ source: TransferSource; catalog: DocCatalog; entries: DocEntry[] }>()
const emit = defineEmits<{ close: []; moved: [entry: DocEntry] }>()
const { confirm } = useConfirm()
const { catalog, source } = props
const scope = transferScope(source, catalog)
const movingFolder = source.kind === 'folder'
const options = props.entries
  .filter((entry) => entry.id !== catalog.entry.id)
  .map((entry) => ({ value: entry.id, label: entry.name }))
const collection = ref(options.length === 1 ? options[0].value : null)
const target = shallowRef<DocCatalog>()
const selected = ref<string | null>(null)
const locations = computed(() =>
  target.value ? transferLocations(source, scope, target.value) : [],
)
const error = ref('')
const loading = ref(false)
const pending = ref(false)
const retry = ref(0)
let closed = false
onScopeDispose(() => {
  closed = true
})

watch(
  [collection, retry],
  async ([id], _, onCleanup) => {
    selected.value = null
    target.value = undefined
    error.value = ''
    loading.value = !!id
    if (!id) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      const result = await fetchDocCatalog(id, controller.signal)
      if (controller.signal.aborted) return
      if (result.entry.id !== id) throw new Error('目标入口已变化，请重新选择')
      target.value = result
      const first = locations.value[0]
      if (first && (locations.value.length === 1 || first.value === ''))
        selected.value = first.value
    } catch (cause) {
      if (!controller.signal.aborted)
        error.value = cause instanceof Error ? cause.message : '目标目录加载失败'
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)

async function move() {
  const destination = target.value
  if (
    pending.value ||
    !destination ||
    !locations.value.some(({ value }) => value === selected.value)
  )
    return
  const folder = destination.folders.find((item) => item.id === selected.value) ?? null
  const command = transferCommand(source, catalog, destination, folder)
  pending.value = true
  error.value = ''
  try {
    const result = await transfer(catalog.entry.id, command)
    if (result.status === 'confirm') {
      if (closed) return
      const impact = result.changes
        .map(
          ({ visibility, count }) => count + ' 篇将扩大至「' + visibilityLabels[visibility] + '」',
        )
        .join('，')
      if (!(await confirm('移动后，' + impact + '。确定继续吗？')) || closed) return
      await transfer(catalog.entry.id, command, true)
    }
    notifyDocsChanged(catalog.entry.id)
    notifyDocsChanged(destination.entry.id)
    if (!closed) emit('moved', destination.entry)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '移动失败，请刷新核对'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Modal
    open
    :title="movingFolder ? '移动目录' : '移动文档'"
    :icon="FolderInput"
    :width="420"
    :show-close="!pending"
    :close-on-overlay="!pending"
    @close="!pending && emit('close')"
  >
    <div class="dialog-form">
      <div class="source">
        <strong>{{ source.item.title }}</strong>
        <small
          >{{ catalog.entry.name
          }}<template v-if="movingFolder">
            · {{ scope.children.length }} 个子目录 · {{ scope.documents.length }} 篇文档</template
          ></small
        >
      </div>
      <div class="dialog-field">
        <div class="target-label">
          目标入口
          <small v-if="target">最低权限 · {{ visibilityLabels[target.entry.visibility] }}</small>
        </div>
        <CustomSelect
          v-model="collection"
          aria-label="目标入口"
          :options="options"
          block
          :disabled="pending || options.length === 1"
          :searchable="options.length > 6"
          placeholder="选择入口"
        />
      </div>
      <div class="dialog-field">
        {{ movingFolder ? '上级目录' : '目标目录' }}
        <CustomSelect
          v-model="selected"
          :aria-label="movingFolder ? '上级目录' : '目标目录'"
          :options="locations"
          block
          :disabled="pending || locations.length < 2"
          :searchable="locations.length > 6"
          :placeholder="loading ? '正在加载目录…' : '选择目录'"
          @change="error = ''"
        />
      </div>
      <p v-if="error" role="alert">
        {{ error }}
        <button v-if="collection && !target" type="button" class="vc-doc-button" @click="retry++">
          重试
        </button>
      </p>
      <p v-else-if="target && !locations.length" role="alert">
        {{
          movingFolder && scope.children.length
            ? '知识库一级目录不能直接存放文档，请先整理目录结构'
            : '此入口暂无可用目录，请先新建目录'
        }}
      </p>
    </div>
    <template #footer>
      <button type="button" class="vc-modal-action" :disabled="pending" @click="emit('close')">
        取消
      </button>
      <button
        type="button"
        class="vc-modal-action primary"
        :disabled="pending || selected === null"
        @click="move"
      >
        {{ pending ? '移动中…' : '移到这里' }}
      </button>
    </template>
  </Modal>
</template>

<style scoped src="./document-dialog.css"></style>
<style scoped>
.source {
  display: grid;
  gap: 5px;
  padding: 12px;
  border-radius: var(--radius-sm);
  background: var(--bg-hover);
  overflow-wrap: anywhere;
}
.target-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
small {
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
</style>
