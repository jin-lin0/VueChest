<script setup lang="ts">
import { defineAsyncComponent } from 'vue'

defineOptions({ name: 'AshenMoonRoute' })

const AshenMoon = defineAsyncComponent(() => import('./App.vue'))
</script>

<template>
  <AshenMoon />
</template>
