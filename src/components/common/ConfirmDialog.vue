<script setup lang="ts">
import { useId } from 'vue'
import { CircleAlert } from '@lucide/vue'
import { useConfirmController } from '@/composables/useConfirm'
import Modal from './Modal.vue'

const { state, handleConfirm, handleCancel } = useConfirmController()
const messageId = useId()
</script>

<template>
  <Modal
    :open="state.visible"
    title="确认操作"
    :icon="CircleAlert"
    role="alertdialog"
    :described-by="messageId"
    :width="420"
    :style="{ '--vc-modal-z': 'var(--z-confirm, 3000)' }"
    @close="handleCancel"
  >
    <p :id="messageId" class="confirm-message">{{ state.message }}</p>
    <template #footer>
      <button class="vc-modal-action" type="button" autofocus @click="handleCancel">取消</button>
      <button class="vc-modal-action danger" type="button" @click="handleConfirm">确定</button>
    </template>
  </Modal>
</template>

<style scoped>
.confirm-message {
  margin: 0;
  font-size: var(--font-size-body-lg);
  line-height: 1.6;
  color: var(--text-primary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
