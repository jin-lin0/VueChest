<script setup lang="ts">
import { inject } from 'vue'
import JsonExplorer from '@/components/business/JsonExplorer.vue'
import { OPEN_TOOL, useSharedInput } from '../composables/useToolTab'
import EditorPair from './EditorPair.vue'

const input = useSharedInput()
const open = inject(OPEN_TOOL, null)
</script>

<template>
  <EditorPair
    v-model="input"
    class="json-app"
    input-label="JSON"
    json-input
    :output="input"
    output-label="树形"
    filename="data.json"
  >
    <template #output>
      <JsonExplorer
        v-if="input.trim()"
        :text="input"
        extractable
        @extract="(text) => open?.('json', { text })"
      />
    </template>
  </EditorPair>
</template>

<style scoped>
.json-app {
  padding: 14px;
  background: var(--bg-page);
}
@media (max-width: 720px) {
  .json-app {
    padding: 9px;
  }
}
</style>
