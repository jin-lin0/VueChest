<script setup lang="ts">
import { inject } from 'vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { destinations, OPEN_TOOL, useToolInput } from '../composables/useToolTab'
import { resolveEntry } from '../catalog'
defineProps<{ text: string }>()
const current = resolveEntry(useToolInput().action)?.tool.id
const options = [
  ...destinations,
  { value: 'qrcode', label: '二维码' },
  { value: 'image-base64', label: 'Base64 转图片' },
].filter((item) => item.value !== current)
const open = inject(OPEN_TOOL, null)
</script>
<template>
  <CustomSelect
    v-if="open"
    size="sm"
    :model-value="''"
    :options="options"
    placeholder="发送到"
    aria-label="发送到其他工具"
    width="105px"
    :disabled="!text"
    @change="(value) => open?.(String(value), { text })"
  />
</template>
