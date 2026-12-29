<script setup lang="ts">
import { computed, ref } from 'vue'
import { BookOpen, Check, CircleDashed } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { icons } from './display'
import {
  weaponIds,
  starters,
  weapons,
  modules,
  relics,
  mutations,
  forge,
  resonances,
  resonanceIds,
  type Upgrade,
} from './upgrades'

defineOptions({ name: 'SurvivorCodex' })

const open = defineModel<boolean>({ required: true })
const props = defineProps<{ discoveries: string[] }>()
const groups = [
  { value: 'evolution', label: '进化' },
  { value: 'link', label: '共鸣' },
  { value: 'mutation', label: '异变' },
  { value: 'relic', label: '遗物' },
  { value: 'forge', label: '星铸' },
] as const
const page = ref<(typeof groups)[number]['value']>('evolution')
interface Entry {
  id: string
  icon: Upgrade
  title: string
  description: string
  recipe: string
  unlock?: boolean
  color: string
}
const entries = computed<Entry[]>(() => {
  if (page.value === 'link')
    return resonanceIds.map((id) => {
      const { title, effect, pair } = resonances[id]
      return {
        id,
        icon: pair[0],
        title,
        description: effect,
        recipe: pair.map((key) => weapons[key].title).join(' + '),
        color: '#74ffe4',
      }
    })
  if (page.value === 'evolution')
    return weaponIds.map((id) => {
      const w = weapons[id]
      return {
        id,
        icon: id,
        title: w.evolution,
        description: w.effect,
        recipe: `${w.title} Lv.3 + ${modules[w.partner].title}`,
        unlock: !starters.includes(id),
        color: w.color,
      }
    })
  const data = { mutation: mutations, relic: relics, forge }[page.value]
  const color = { mutation: '#ef9aff', relic: '#ffc663', forge: '#6dffcf' }[page.value]
  return Object.entries<{ title: string; description: string }>(data).map(([id, item]) => ({
    id,
    icon: id as Upgrade,
    ...item,
    recipe: '',
    color,
  }))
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
      <component :is="icons[entry.icon]" :size="28" />
      <div>
        <strong>{{ entry.title }}</strong>
        <small v-if="entry.recipe">{{ entry.recipe }}</small>
        <small v-if="entry.unlock">{{
          discoveries.includes(entry.id) ? '已解锁初始武器' : '进化解锁初始武器'
        }}</small>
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
