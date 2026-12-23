<script setup lang="ts">
import { computed, ref } from 'vue'
import CopyButton from '@/components/common/CopyButton.vue'
import { ChevronUp } from '@lucide/vue'
const props = defineProps<{ text: string; expanded?: boolean }>()
const more = ref(!!props.expanded)
const basic = computed(() => {
  let chars = 0
  for (const ch of props.text) if (ch) chars++
  return [
    chars + ' 字符',
    (chars ? props.text.split(/\r\n?|\n/).length : 0) + ' 行',
    new TextEncoder().encode(props.text).length + ' 字节',
  ].join(' · ')
})
const extra = computed(() =>
  [
    Array.from(props.text.replace(/\s/g, '')).length + ' 非空白字符',
    (props.text.match(/\p{Script=Han}/gu) || []).length + ' 汉字',
    (props.text.match(/\S+/g) || []).length + ' 单词',
  ].join(' · '),
)
</script>
<template>
  <footer>
    <button :aria-expanded="more" @click="more = !more">
      {{ basic }}<ChevronUp :size="13" :style="{ transform: more ? 'rotate(180deg)' : '' }" />
    </button>
    <div v-if="more">
      {{ extra
      }}<CopyButton :text="basic + '\n' + extra" variant="mini" label="复制统计" :icon="false" />
    </div>
  </footer>
</template>
<style scoped>
footer {
  font-size: var(--font-size-caption);
  color: var(--text-muted);
  border-top: 1px solid var(--border-light);
  padding: 7px 12px;
}
button,
div {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
button {
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
button:hover {
  color: var(--accent-text);
}
div {
  margin-top: 6px;
}
</style>
