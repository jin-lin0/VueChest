<script setup lang="ts">
import { computed, onMounted, defineAsyncComponent } from 'vue'
import {
  ArrowLeft,
  ChevronRight,
  Compass,
  Download,
  LayoutGrid,
  Moon,
  Search,
  Sun,
  X,
  Zap,
} from '@lucide/vue'
import { useTheme } from '@/composables/useTheme'
import { useMarketStore } from '@/stores/market'
import { provideMarket } from './market'
import './market.css'

const MarketDialogs = defineAsyncComponent(() => import('./MarketDialogs.vue'))
const { root, source, tabs, isDetail, search, typeSearch, applyFilters, dialog } = provideMarket()
const store = useMarketStore()
const { isDark, toggleTheme } = useTheme()
const showSearch = computed(() => !isDetail.value && source.value !== 'updates')
const icons = [Compass, LayoutGrid, Download]
onMounted(() => {
  if (source.value !== 'updates') void store.checkForUpdates()
})
</script>

<template>
  <div class="mk-page" ref="root">
    <div class="mk-wrap">
      <header class="mk-head">
        <div class="mk-brand">
          <RouterLink to="/" class="mk-logo" aria-label="VueChest 首页"
            ><span><Zap :size="22" fill="currentColor" /></span>VueChest</RouterLink
          >
          <ChevronRight class="mk-chevron" :size="17" />
          <h1>应用市场</h1>
        </div>
        <form v-if="showSearch" class="mk-search" role="search" @submit.prevent="applyFilters()">
          <Search :size="18" />
          <input
            class="search-input"
            type="search"
            :value="search"
            autocomplete="off"
            :placeholder="source === 'installed' ? '搜索已安装应用' : '搜索市场应用'"
            aria-label="搜索应用"
            @input="
              !($event as InputEvent).isComposing &&
              typeSearch(($event.target as HTMLInputElement).value)
            "
            @compositionend="typeSearch(($event.target as HTMLInputElement).value)"
            @keydown.esc="!$event.isComposing && typeSearch('')"
          />
          <button
            v-if="search"
            type="button"
            class="mk-icon search-clear"
            aria-label="清空搜索"
            @click="typeSearch('')"
          >
            <X :size="16" />
          </button>
        </form>
        <div class="mk-inline mk-head-actions">
          <button
            class="mk-icon"
            :aria-label="isDark ? '切换亮色模式' : '切换暗色模式'"
            @click="toggleTheme"
          >
            <component :is="isDark ? Sun : Moon" :size="18" />
          </button>
          <RouterLink to="/" class="mk-btn"><ArrowLeft :size="16" />工作台</RouterLink>
        </div>
      </header>
      <nav class="mk-tabs" aria-label="应用市场">
        <RouterLink
          v-for="(tab, i) in tabs"
          :key="tab.id"
          :to="tab.to"
          :class="{ active: source === tab.id }"
        >
          <component :is="icons[i]" :size="17" aria-hidden="true" />{{ tab.title }}
          <span v-if="tab.count" :class="{ badge: tab.id === 'updates' }">{{ tab.count }}</span>
        </RouterLink>
      </nav>
      <RouterView />
    </div>
    <MarketDialogs v-if="dialog" :key="dialog.kind + dialog.app.id" />
  </div>
</template>
