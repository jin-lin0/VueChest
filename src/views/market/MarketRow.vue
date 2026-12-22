<script setup lang="ts">
import AppIcon from '@/components/business/AppIcon.vue'
import type { InstalledApp } from '@/stores/market'
import { useMarket } from './market'
import MarketActions from './MarketActions.vue'
defineProps<{ app: InstalledApp }>()
const { detailLink } = useMarket()
</script>
<template>
  <article class="mk-row">
    <AppIcon :app-key="'market:' + app.id" :icon="app.icon" :size="46" />
    <div class="mk-copy">
      <h3 class="mk-title">
        <RouterLink :to="detailLink(app.id)">{{ app.name }}</RouterLink>
      </h3>
      <div class="mk-meta"><slot name="meta" /></div>
    </div>
    <MarketActions :app="app" />
    <div v-if="$slots.default" class="mk-row-details"><slot /></div>
  </article>
</template>
<style scoped>
.mk-row {
  flex-wrap: wrap;
}
.mk-row-details {
  width: 100%;
  padding-left: 62px;
  overflow-wrap: anywhere;
}
.mk-row-details:empty {
  display: none;
}
@media (max-width: 600px) {
  .mk-row-details {
    padding-left: 0;
  }
}
</style>
