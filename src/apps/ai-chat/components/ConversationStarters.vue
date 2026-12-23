<script setup lang="ts">
import { ref } from 'vue'
import { suggestionPool } from '../suggestions'
const emit = defineEmits<{ select: [value: string] }>()
const getRandomSuggestions = (count: number = 4) => {
  const shuffled = [...suggestionPool].sort(() => Math.random() - 0.5)
  return shuffled.slice(0, count)
}

const randomSuggestions = ref(getRandomSuggestions())

const refreshSuggestions = () => {
  randomSuggestions.value = getRandomSuggestions()
}
</script>
<template>
  <div class="welcome-suggestions">
    <button
      v-for="(suggestion, index) in randomSuggestions"
      :key="index"
      class="suggestion-btn"
      @click="emit('select', suggestion.message)"
    >
      {{ suggestion.text }}
    </button>
  </div>
  <button class="refresh-btn" @click="refreshSuggestions" title="换一批">
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
    >
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
    <span>换一批</span>
  </button>
</template>
<style scoped>
.welcome-suggestions {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  max-width: 480px;
  width: 100%;
}

.suggestion-btn {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  padding: 14px 16px;
  font-size: var(--font-size-control);
  color: var(--text-primary);
  cursor: pointer;
  text-align: left;
  transition: all 0.2s;
}

.suggestion-btn:hover {
  border-color: var(--accent);
  background: var(--accent-bg);
  color: var(--accent-text);
}

.refresh-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 16px;
  padding: 8px 16px;
  background: transparent;
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
  cursor: pointer;
  transition: all 0.2s;
}

.refresh-btn:hover {
  border-color: var(--accent);
  color: var(--accent-text);
  background: var(--accent-bg);
}

@media (max-width: 768px) {
  .welcome-suggestions {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .suggestion-btn {
    padding: 12px 14px;
    font-size: var(--font-size-control);
  }
}
</style>
