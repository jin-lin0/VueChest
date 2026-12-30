<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Plus, X } from '@lucide/vue'
import type { ApiItem } from '../defaults'
import { hasParameter, queryFields, withQueryFields, type QueryField } from '../request-address'

const props = defineProps<{ api: ApiItem }>()
const emit = defineEmits<{ updateAddress: [value: string] }>()
const rows = ref<QueryField[]>([])
const editor = ref<HTMLElement>()
let lastAddress = ''

// 包含目录占位符的项由上方的参数表编辑，不重复展示。
function isTemplate(row: QueryField) {
  return props.api.params.some((param) => hasParameter(row.original ?? '', param.name))
}
const editable = computed(() => rows.value.filter((row) => !isTemplate(row)))
watch(
  () => props.api.url,
  (url) => {
    if (lastAddress === url && rows.value.length) return
    rows.value = queryFields(url)
    if (!rows.value.length && !props.api.params.length) rows.value.push({ name: '', value: '' })
    lastAddress = url
  },
  { immediate: true },
)

function update() {
  lastAddress = withQueryFields(props.api.url, rows.value)
  emit('updateAddress', lastAddress)
}
function remove(row: QueryField) {
  rows.value = rows.value.filter((item) => item !== row)
  update()
}
function add() {
  rows.value.push({ name: '', value: '' })
  void nextTick(() =>
    editor.value
      ?.querySelectorAll<HTMLInputElement>('.query-name')
      [editable.value.length - 1]?.focus(),
  )
}
</script>

<template>
  <div ref="editor" class="query-editor">
    <div v-for="(row, index) in editable" :key="index" class="query-row">
      <input
        class="query-name"
        v-model="row.name"
        :aria-label="'查询参数名 ' + (index + 1)"
        placeholder="参数名"
        spellcheck="false"
        @input="update"
      />
      <input
        v-model="row.value"
        :aria-label="'查询参数值 ' + (index + 1)"
        placeholder="参数值"
        spellcheck="false"
        @input="update"
      />
      <button type="button" :aria-label="'删除查询参数 ' + (index + 1)" @click="remove(row)">
        <X :size="15" />
      </button>
    </div>
    <button class="add-table-row" type="button" @click="add">
      <Plus :size="14" /> 添加查询参数
    </button>
  </div>
</template>
