<script setup lang="ts">
import { Bell, CircleCheck, CircleX, Flag, MessageCircle, ShieldCheck } from '@lucide/vue'
import { describeNotificationType } from '@/lib/notification-format'
defineProps<{ type: string; compact?: boolean }>()
const icons = {
  success: CircleCheck,
  danger: CircleX,
  warning: Flag,
  info: MessageCircle,
  neutral: Bell,
}
</script>
<template>
  <span
    class="notice-symbol"
    :class="[describeNotificationType(type).tone, { compact }]"
    aria-hidden="true"
  >
    <component
      :is="
        type === 'market.report.resolved' ? ShieldCheck : icons[describeNotificationType(type).tone]
      "
      :size="compact ? 16 : 19"
    />
  </span>
</template>
<style scoped>
.notice-symbol {
  display: grid;
  place-items: center;
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  color: var(--accent-text);
  background: var(--accent-bg);
}
.compact {
  width: 30px;
  height: 30px;
  border-radius: 9px;
}
.success {
  color: var(--success-text);
  background: var(--success-bg);
}
.danger {
  color: var(--danger-text);
  background: var(--danger-bg);
}
.warning {
  color: var(--warning-text);
  background: var(--warning-bg);
}
.neutral {
  color: var(--text-secondary);
  background: var(--bg-subtle);
}
</style>
