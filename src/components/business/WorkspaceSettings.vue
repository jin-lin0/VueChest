<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ArrowUpCircle,
  Blocks,
  Check,
  ChevronRight,
  Cloud,
  LayoutGrid,
  LayoutTemplate,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Settings,
  Store,
  SwatchBook,
} from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Drawer from '@/components/common/Drawer.vue'
import Modal from '@/components/common/Modal.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import { useAuthStore } from '@/stores/auth'
import { useMarketStore } from '@/stores/market'
import { MAX_WORKSPACES, useWorkspaceStore } from '@/stores/workspace'
import type { AppearancePreview } from '@/lib/workspace-appearance'
import { marks, accentStyle } from '@/views/workspace/appearance'
import WorkspacePersonalization from '@/views/workspace/WorkspacePersonalization.vue'

const props = defineProps<{ scope: 'space' | 'home'; syncLabel: string; commandShortcut: string }>()
const emit = defineEmits<{
  navigate: [path: string]
  close: []
  preview: [preview: AppearancePreview | undefined]
  personalize: []
  newWorkspace: []
  sync: []
}>()
const workspace = useWorkspaceStore()
const market = useMarketStore()
const auth = useAuthStore()
const home = props.scope === 'home'
const tabs = [
  { id: 'general', name: '通用', icon: Monitor },
  { id: 'appearance', name: '外观', icon: Palette },
  { id: 'spaces', name: '工作区', icon: LayoutGrid },
  { id: 'apps', name: '应用管理', icon: Blocks },
  { id: 'sync', name: '数据同步', icon: Cloud },
] as const
const current = ref<(typeof tabs)[number]['id']>('appearance')
const editing = computed(() => current.value === 'appearance')
const editor = ref<InstanceType<typeof WorkspacePersonalization>>()
const busy = computed(() => editor.value?.saving || editor.value?.processing)
const panel = ref<HTMLElement>()
watch(
  current,
  () => {
    if (panel.value) panel.value.scrollTop = 0
  },
  { flush: 'post' },
)
const workspaceOptions = computed(() =>
  workspace.config.workspaces.map(({ id, name }) => ({ value: id, label: name })),
)
const destinations = [
  { label: '已安装应用', icon: Blocks, path: '/market/installed' },
  { label: '应用更新', icon: ArrowUpCircle, path: '/market/updates' },
  { label: '应用市场', icon: Store, path: '/market' },
]
function close() {
  if (!editor.value?.saving) emit('close')
}
</script>

<template>
  <component
    :is="home ? Modal : Drawer"
    open
    :class="home ? 'home-settings' : 'customize-panel'"
    :title="home ? '全局设置' : workspace.activeWorkspace.name + ' · 个性化'"
    v-bind="home ? { icon: Settings, width: 816 } : { side: 'right', width: 408 }"
    :close-on-overlay="!editor?.saving"
    :show-close="!editor?.saving"
    @close="close"
  >
    <div :class="{ 'settings-shell': home }">
      <nav v-if="home" class="categories" aria-label="设置分类">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          :aria-current="current === tab.id ? 'page' : undefined"
          :disabled="busy"
          @click="current = tab.id"
        >
          <component :is="tab.icon" :size="18" aria-hidden="true" />{{ tab.name }}
        </button>
      </nav>
      <div ref="panel" :class="{ 'settings-content': home }">
        <WorkspacePersonalization
          v-show="editing"
          ref="editor"
          :scope="scope"
          :visible="editing"
          @preview="emit('preview', $event)"
          @close="emit('close')"
        />
        <template v-if="current === 'general'">
          <section>
            <h3>首页</h3>
            <SettingRow v-if="workspaceOptions.length > 1" label="当前工作区">
              <CustomSelect
                :model-value="workspace.config.activeWorkspaceId"
                :options="workspaceOptions"
                size="sm"
                aria-label="当前工作区"
                width="min(195px, 43vw)"
                @change="workspace.setActiveWorkspace(String($event))"
              />
            </SettingRow>
            <SettingRow
              label="显示工作区栏"
              :model-value="workspace.config.preferences.showWorkspaceBar"
              @update:model-value="workspace.updatePreferences({ showWorkspaceBar: $event })"
            />
          </section>
          <section>
            <h3>快捷键</h3>
            <SettingRow label="全局搜索"
              ><kbd>{{ commandShortcut }}</kbd></SettingRow
            >
            <SettingRow label="调整应用顺序"><kbd>Alt ↑ / ↓</kbd></SettingRow>
          </section>
        </template>
        <template v-if="current === 'spaces'">
          <section>
            <h3>我的工作区</h3>
            <div class="space-row" v-for="space in workspace.config.workspaces" :key="space.id">
              <button
                class="row-link"
                :aria-pressed="workspace.activeWorkspace.id === space.id"
                @click="workspace.setActiveWorkspace(space.id)"
              >
                <component
                  :is="marks[space.appearance.icon][1]"
                  :size="18"
                  class="space-mark"
                  :style="accentStyle(space.appearance.color)"
                  aria-hidden="true"
                />
                <span>{{ space.name }}</span>
                <Check
                  v-if="workspace.activeWorkspace.id === space.id"
                  :size="16"
                  aria-hidden="true"
                />
              </button>
              <button
                v-if="workspace.activeWorkspace.id === space.id"
                class="edit-space"
                :aria-label="space.name + ' · 个性化'"
                @click="emit('personalize')"
              >
                <SwatchBook :size="16" aria-hidden="true" />个性化
              </button>
            </div>
          </section>
          <section>
            <button
              class="row-link"
              :disabled="workspaceOptions.length >= MAX_WORKSPACES"
              @click="emit('newWorkspace')"
            >
              <Plus :size="18" />新建工作区
            </button>
            <button class="row-link" @click="emit('navigate', '/workspace/templates')">
              <LayoutTemplate :size="18" />工作区模板<ChevronRight class="arrow" :size="16" />
            </button>
          </section>
        </template>
        <section v-if="current === 'apps'">
          <h3>应用管理</h3>
          <button
            v-for="link in destinations"
            :key="link.path"
            class="row-link"
            @click="emit('navigate', link.path)"
          >
            <component :is="link.icon" :size="18" aria-hidden="true" />{{ link.label }}
            <small v-if="link.path === '/market/installed'" aria-hidden="true">{{
              market.installedApps.length
            }}</small>
            <ChevronRight class="arrow" :size="16" />
          </button>
        </section>
        <section v-if="current === 'sync'">
          <h3>数据同步</h3>
          <SettingRow label="同步状态"
            ><span>{{ syncLabel }}</span></SettingRow
          >
          <button class="row-link" @click="emit('sync')">
            <Cloud :size="18" aria-hidden="true" />
            {{ auth.isAuthenticated ? '设备与云端' : '登录后同步' }}
            <ChevronRight class="arrow" :size="16" />
          </button>
        </section>
      </div>
    </div>
    <template #footer>
      <template v-if="editing">
        <button class="reset" :disabled="busy" @click="editor?.reset()">
          <RotateCcw :size="15" />恢复默认
        </button>
        <button class="vc-modal-action" :disabled="editor?.saving" @click="close">取消</button>
        <button class="vc-modal-action primary" :disabled="busy" @click="editor?.save()">
          {{ editor?.saving ? '保存中' : '保存' }}
        </button>
      </template>
      <button v-else class="vc-modal-action" @click="close">完成</button>
    </template>
  </component>
</template>

<style scoped>
:global(.home-settings) {
  --vc-modal-body-pad: 0;
  --vc-modal-overlay-blur: none;
  --vc-modal-title-size: var(--font-size-body-lg);
}
:global(.customize-panel) {
  --vc-drawer-overlay: rgba(15, 23, 42, 0.1);
  --vc-drawer-body-pad: 18px 22px 24px;
  --vc-drawer-header-pad: 16px 22px;
  --vc-drawer-footer-pad: 14px 22px;
  --vc-drawer-footer-gap: 10px;
}
:global(.dark .customize-panel),
:global(.dark .home-settings) {
  color-scheme: dark;
}
:global(.customize-panel .vc-drawer__title) {
  overflow-wrap: anywhere;
}
:global(.customize-panel .vc-drawer__close) {
  flex-shrink: 0;
}
.settings-shell {
  display: grid;
  grid-template-columns: 174px minmax(0, 1fr);
  height: min(554px, calc(92dvh - 135px));
  color: var(--text-primary);
  font-size: var(--font-size-body);
}
.categories {
  background: var(--bg-subtle);
  padding: 16px 10px;
  border-right: 1px solid var(--border-light);
  overflow: auto;
}
.categories button,
.row-link,
.edit-space,
.reset {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  color: var(--text-secondary);
  border: 0;
  background: transparent;
  font: inherit;
  min-height: 42px;
  border-radius: 10px;
  padding: 0 12px;
}
.categories button {
  width: 100%;
  margin-bottom: 4px;
  white-space: nowrap;
  font-weight: 500;
}
.categories button:hover,
.row-link:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}
.categories button[aria-current],
.edit-space {
  color: var(--accent-text);
  background: var(--accent-bg);
  font-weight: 600;
}
.settings-content {
  min-width: 0;
  padding: 22px 26px 24px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
.settings-content > section + section {
  margin-top: 20px;
  border-top: 1px solid var(--border-light);
  padding-top: 20px;
}
h3 {
  font-size: var(--font-size-body);
  font-weight: 600;
  margin: 0 0 12px;
}
kbd,
small {
  font-size: var(--font-size-small);
  color: var(--text-muted);
  background: var(--bg-subtle);
  padding: 4px 8px;
  border-radius: 6px;
}
.row-link {
  width: 100%;
  color: var(--text-primary);
  min-height: 48px;
  text-align: left;
  padding-inline: 6px;
}
.row-link svg,
.edit-space svg {
  flex: none;
}
.row-link .arrow {
  margin-left: auto;
  color: var(--text-muted);
}
.space-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.space-row .row-link {
  min-width: 0;
  flex: 1;
}
.space-row .row-link span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.space-row .row-link[aria-pressed='true'] {
  color: var(--accent-text);
  font-weight: 600;
}
.space-mark {
  color: light-dark(var(--space-light), var(--space-dark));
}
.edit-space {
  min-height: 34px;
  flex: none;
  gap: 6px;
  font-size: var(--font-size-control);
}
.reset {
  margin-right: auto;
  min-height: 32px;
  padding: 0;
  gap: 6px;
  font-size: var(--font-size-control);
}
.edit-space:hover,
.reset:hover {
  color: var(--accent-text);
}
.row-link:disabled,
.reset:disabled {
  opacity: 0.5;
  cursor: default;
}
@media (max-width: 640px) {
  .settings-shell {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    height: min(654px, calc(94dvh - 126px));
  }
  :global(.home-settings) {
    --vc-modal-max-h: 94dvh;
    --vc-modal-footer-pad: 12px 16px;
    --vc-modal-header-pad: 12px 16px;
    --vc-modal-footer-gap: 8px;
  }
  .categories {
    display: flex;
    gap: 3px;
    padding: 8px;
    border-right: none;
    border-bottom: 1px solid var(--border-light);
    scrollbar-width: none;
  }
  .categories button {
    flex: 1;
    justify-content: center;
    font-size: var(--font-size-small);
    margin: 0;
    padding: 4px 5px;
    min-height: 38px;
  }
  .categories button svg {
    display: none;
  }
  .settings-content {
    padding: 16px;
  }
}
@media (max-width: 450px) {
  :global(.customize-panel) {
    --vc-drawer-body-pad: 16px;
    --vc-drawer-header-pad: 12px 16px;
    --vc-drawer-footer-pad: 12px 16px;
    --vc-drawer-footer-gap: 8px;
  }
}
</style>
