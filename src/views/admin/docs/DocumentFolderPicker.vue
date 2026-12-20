<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Modal from '@/components/common/Modal.vue'
import type { DocCatalog, DocCollection } from '@/docs/api'
import DocumentTree from './DocumentTree.vue'

const props = defineProps<{
  catalog: DocCatalog
  collection: DocCollection
  current?: string
  moving?: boolean
  canTransfer?: boolean
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ select: [folder: string]; transfer: [] }>()
const selected = ref('')
const search = ref('')

watch(open, (active) => {
  if (!active) return
  selected.value = props.current ?? ''
  search.value = ''
})

const action = computed(() => (props.moving ? '移到这里' : '在此新建'))
function transfer() {
  open.value = false
  emit('transfer')
}
function pick() {
  if (!selected.value) return
  open.value = false
  emit('select', selected.value)
}
</script>

<template>
  <Modal v-model:open="open" :title="moving ? '移动文档' : '选择存放目录'" width="min(440px, 92vw)">
    <input
      v-model="search"
      class="folder-search"
      type="search"
      placeholder="搜索目录"
      aria-label="搜索目录"
    />
    <div class="folder-results">
      <DocumentTree
        v-if="open"
        :catalog="catalog"
        :collection="collection"
        :active-folder="selected"
        :search="search"
        pick-folder
        @pick="selected = $event"
      />
    </div>
    <template #footer>
      <button v-if="canTransfer" class="vc-doc-button transfer" type="button" @click="transfer">
        移到其他入口
      </button>
      <button class="vc-doc-button" type="button" @click="open = false">取消</button>
      <button
        class="vc-doc-button primary"
        type="button"
        :disabled="!selected || selected === current"
        @click="pick"
      >
        {{ action }}
      </button>
    </template>
  </Modal>
</template>

<style scoped>
.transfer {
  margin-right: auto;
}
.folder-search {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--border-color);
  border-radius: 7px;
  color: var(--text-primary);
  background: var(--bg-card);
  font: inherit;
}
.folder-results {
  margin-top: 12px;
  max-height: min(45vh, 360px);
  overflow-y: auto;
}
</style>
