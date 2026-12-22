<script setup lang="ts">
import AppIcon from '@/components/business/AppIcon.vue'
defineProps<{ icon?: string | null; appId?: number }>()
</script>
<template>
  <AppIcon :icon="icon" :app-key="appId ? `market:${appId}` : undefined" :size="40" />
</template>
