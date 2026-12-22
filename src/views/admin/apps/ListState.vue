<script setup lang="ts">
import type { LucideIcon } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Skeleton from '@/components/common/Skeleton.vue'
defineProps<{ loading: boolean; error: string; empty: boolean; title: string; icon: LucideIcon }>()
defineEmits<{ retry: [] }>()
</script>
<template>
  <div v-if="error" role="alert" class="admin-inline-state error">
    {{ error }}
    <button class="admin-button small" type="button" @click="$emit('retry')">重试</button>
  </div>
  <div v-else-if="loading && empty" role="status" aria-label="加载中">
    <div v-for="n in 4" :key="n" class="admin-identity">
      <Skeleton :height="36" :width="36" /><Skeleton width="28%" :height="14" /><Skeleton
        width="50%"
        :height="12"
      />
    </div>
  </div>
  <EmptyState v-else-if="empty" :icon="icon" :title="title"><slot name="empty" /></EmptyState>
  <div v-else :aria-busy="loading" :inert="loading"><slot /></div>
</template>
<style scoped>
.admin-identity {
  padding: 15px 16px;
  border-top: 1px solid var(--border-light);
}
</style>
