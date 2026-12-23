<script setup lang="ts">
import { ArrowLeft, ChevronRight, Moon, Sun, Zap } from '@lucide/vue'
import { useTheme } from '@/composables/useTheme'
import '@/styles/platform.css'

withDefaults(
  defineProps<{ title: string; back?: string; backLabel?: string; narrow?: boolean }>(),
  {
    back: '/',
    backLabel: '工作台',
  },
)
const { isDark, toggleTheme } = useTheme()
</script>

<template>
  <div class="pf-page">
    <div class="pf-wrap" :class="{ narrow }">
      <header class="pf-header">
        <div class="pf-inline pf-brand">
          <RouterLink to="/" aria-label="VueChest 首页" class="pf-logo"
            ><span><Zap :size="22" fill="currentColor" /></span><b>VueChest</b></RouterLink
          >
          <ChevronRight class="pf-muted" :size="17" />
          <h1>{{ title }}</h1>
        </div>
        <div class="pf-inline">
          <button
            type="button"
            class="pf-icon"
            :aria-label="isDark ? '切换浅色模式' : '切换深色模式'"
            @click="toggleTheme"
          >
            <component :is="isDark ? Sun : Moon" :size="18" />
          </button>
          <RouterLink
            class="pf-btn pf-back"
            :to="back"
            :aria-label="backLabel === '返回' ? backLabel : '返回' + backLabel"
            ><ArrowLeft :size="16" /><span>{{ backLabel }}</span></RouterLink
          >
        </div>
      </header>
      <slot />
    </div>
  </div>
</template>
