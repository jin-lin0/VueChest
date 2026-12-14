<script setup lang="ts">
import { Settings } from '@lucide/vue'
import Modal from './Modal.vue'
import SettingsPanel from './SettingsPanel.vue'

defineProps<{ title: string; twoColumns?: boolean }>()
const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <Modal v-model:open="open" :title="title" :icon="Settings" :width="520">
    <SettingsPanel :two-columns="twoColumns" :cards="!!$slots.mode">
      <slot name="mode" />
      <slot />
    </SettingsPanel>
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
  </Modal>
</template>
