<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  ArrowUpCircle,
  Ellipsis,
  Info,
  LayoutGrid,
  LoaderCircle,
  Plus,
  RotateCw,
  Settings,
  Trash2,
} from '@lucide/vue'
import Popover from '@/components/common/Popover.vue'
import { useMarketStore } from '@/stores/market'
import { useMarket, type MarketEntry } from './market'
const props = defineProps<{ app: MarketEntry }>()
const store = useMarketStore()
const { install, errors, openDialog, detailLink, isDetail } = useMarket()
const open = ref(false)
const installed = computed(() => store.installedApps.find((item) => item.id === props.app.id))
const busy = computed(() => store.isUpdating(props.app.id))
const update = computed(() => store.hasUpdate(props.app.id))
const retry = computed(() => errors.value[props.app.id] || store.updateErrors[props.app.id])
const action = computed(() => {
  if (busy.value) return installed.value ? '处理中' : '安装中'
  if (retry.value) return '重试'
  return installed.value ? '更新' : '安装'
})
</script>
<template>
  <div class="mk-inline mk-actions">
    <RouterLink
      v-if="installed && !update && !busy"
      class="mk-btn mk-soft"
      :aria-label="'打开 ' + app.name"
      :to="installed.route"
      >打开</RouterLink
    >
    <button
      v-else
      class="mk-btn mk-soft"
      :disabled="busy"
      :aria-label="action + ' ' + app.name"
      @click="install(app)"
    >
      <component
        :is="busy ? LoaderCircle : retry ? RotateCw : update ? ArrowUpCircle : Plus"
        :class="{ 'mk-spin': busy }"
        :size="15"
        aria-hidden="true"
      />{{ action }}
    </button>
    <Popover v-if="installed" v-model:open="open">
      <template #trigger="{ toggle }">
        <button
          class="mk-icon"
          :aria-label="app.name + '更多操作'"
          :aria-expanded="open"
          @click="toggle"
        >
          <Ellipsis :size="19" />
        </button>
      </template>
      <div class="mk-pop mk-menu" @click="open = false">
        <RouterLink v-if="update" :to="installed.route"
          ><LayoutGrid :size="16" />打开当前版本</RouterLink
        >
        <RouterLink v-if="!isDetail" :to="detailLink(app.id)"
          ><Info :size="16" />版本与详情</RouterLink
        >
        <button @click="openDialog('workspaces', app.id)">
          <LayoutGrid :size="16" />添加到工作区
        </button>
        <button @click="openDialog('manage', app.id)"><Settings :size="16" />管理应用</button>
        <button class="mk-danger" :disabled="busy" @click="openDialog('uninstall', app.id)">
          <Trash2 :size="16" />卸载
        </button>
      </div>
    </Popover>
  </div>
</template>
