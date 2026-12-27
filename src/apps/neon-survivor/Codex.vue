<script setup lang="ts">
import { computed, ref } from 'vue'
import { BookOpen, Check, CircleDashed } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { icons } from './display'
import { weaponIds, weapons, modules, relics, mutations, type Upgrade } from './upgrades'

defineOptions({ name: 'SurvivorCodex' })

const open = defineModel<boolean>({ required: true })
const props = defineProps<{ discoveries: string[] }>()
const groups = [
  { value: 'evolution', label: '武器进化' },
  { value: 'mutation', label: '裂隙异变' },
  { value: 'relic', label: '首领遗物' },
] as const
const page = ref<(typeof groups)[number]['value']>('evolution')
interface Entry {
  id: Upgrade
  title: string
  description: string
  recipe: string
  color: string
}
const entries = computed<Entry[]>(() => {
  if (page.value === 'evolution')
    return weaponIds.map((id) => {
      const w = weapons[id]
      return {
        id,
        title: w.evolution,
        description: w.effect,
        recipe: `${w.title} Lv.3 + ${modules[w.partner].title}`,
        color: w.color,
      }
    })
  const risk = page.value === 'mutation'
  return Object.entries<{ title: string; description: string }>(risk ? mutations : relics).map(
    ([id, item]) => ({
      id: id as Upgrade,
      ...item,
      recipe: '',
      color: risk ? '#ef9aff' : '#ffc663',
    }),
  )
})
const found = computed(() => entries.value.filter((e) => props.discoveries.includes(e.id)).length)
</script>

<template>
  <Modal v-model:open="open" title="远征图鉴" :icon="BookOpen" dark :width="625">
    <SettingChoices v-model="page" :options="groups" label="图鉴分类" />
    <div class="count">已发现 {{ found }} / {{ entries.length }}</div>
    <article
      v-for="entry in entries"
      :key="entry.id"
      :class="{ known: discoveries.includes(entry.id) }"
      :style="{ '--ink': entry.color }"
    >
      <component :is="icons[entry.id]" :size="28" />
      <div>
        <strong>{{ entry.title }}</strong>
        <small v-if="entry.recipe">{{ entry.recipe }}</small>
        <p>{{ entry.description }}</p>
      </div>
      <Check v-if="discoveries.includes(entry.id)" :size="18" aria-label="已发现" />
      <CircleDashed v-else :size="17" aria-label="未发现" />
    </article>
  </Modal>
</template>

<style scoped>
.count {
  margin: 16px 0 4px;
  text-align: right;
  font-size: var(--font-size-meta);
  color: var(--text-secondary);
}
article {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 13px 4px;
  border-top: 1px solid var(--border-light);
  color: var(--text-secondary);
}
article div {
  flex: 1;
}
article svg {
  flex: none;
}
.known svg,
.known strong {
  color: var(--ink);
}
strong {
  color: var(--text-primary);
  font-size: var(--font-size-body);
}
small {
  display: inline-block;
  margin-left: 12px;
  color: var(--ink);
  font-size: var(--font-size-meta);
}
p {
  font-size: var(--font-size-meta);
}
@media (max-width: 520px) {
  small {
    display: block;
    margin-left: 0;
  }
}
</style>
