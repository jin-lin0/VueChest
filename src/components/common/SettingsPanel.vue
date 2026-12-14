<script setup lang="ts">
defineProps<{ twoColumns?: boolean; cards?: boolean }>()
</script>

<template>
  <div class="settings-content" :class="{ 'two-columns': twoColumns, cards }">
    <slot />
  </div>
</template>

<style scoped>
.settings-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px 32px;
}
.settings-content :deep(> section) {
  min-width: 0;
}
.settings-content :deep(> section > h3) {
  margin: 0 0 4px;
  color: var(--text-muted);
  font-size: var(--font-size-small);
  font-weight: 600;
  line-height: 1.6;
}
.settings-content:not(.cards) :deep(> section + section) {
  padding-top: 16px;
  border-top: 1px solid var(--border-light);
}
.cards {
  --setting-row-divider: 1px solid var(--border-light);
  gap: 14px;
}
.cards :deep(> section) {
  padding: 0 14px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 12px;
}
.cards :deep(> section > h3) {
  margin: 0 -14px;
  padding: 6px 14px;
  border-radius: 11px 11px 0 0;
  color: var(--text-secondary);
  background: var(--bg-subtle);
}
@media (min-width: 641px) {
  .two-columns {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .two-columns:not(.cards) :deep(> section:nth-child(2)) {
    padding-top: 0;
    border-top: 0;
  }
}
</style>
