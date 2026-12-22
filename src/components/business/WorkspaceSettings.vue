<script setup lang="ts">
import { computed } from 'vue'
import { Blocks, ChevronRight, Cloud, LayoutTemplate, Image, SwatchBook } from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import SettingsModal from '@/components/common/SettingsModal.vue'
import { useAuthStore } from '@/stores/auth'
import { useWorkspaceStore } from '@/stores/workspace'

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ navigate: [path: string]; customize: [scope: 'space' | 'home'] }>()
const workspace = useWorkspaceStore()
const auth = useAuthStore()
const preferences = computed(() => workspace.config.preferences)
const workspaceOptions = computed(() =>
  workspace.config.workspaces.map(({ id, name }) => ({ value: id, label: name })),
)
const densities = [
  { label: '标准', value: 'standard' },
  { label: '紧凑', value: 'compact' },
] as const
const destinations = [
  { label: '工作区模板', icon: LayoutTemplate, path: '/workspace/templates' },
  { label: '已安装应用', icon: Blocks, path: '/market/installed' },
  { label: '设备与云端', icon: Cloud, path: '/settings/account', requiresLogin: true },
]
const links = computed(() =>
  destinations.filter((link) => !link.requiresLogin || auth.isAuthenticated),
)
</script>

<template>
  <SettingsModal v-model:open="open" title="全局设置">
    <section>
      <h3>工作区</h3>
      <SettingRow v-if="workspaceOptions.length > 1" label="当前工作区">
        <CustomSelect
          :model-value="workspace.config.activeWorkspaceId"
          :options="workspaceOptions"
          size="sm"
          aria-label="当前工作区"
          width="min(170px, 44vw)"
          @change="workspace.setActiveWorkspace(String($event))"
        />
      </SettingRow>
      <SettingRow
        label="显示工作区栏"
        :model-value="preferences.showWorkspaceBar"
        @update:model-value="workspace.updatePreferences({ showWorkspaceBar: $event })"
      />
      <button class="settings-link" type="button" @click="emit('customize', 'space')">
        <SwatchBook :size="17" aria-hidden="true" />工作区个性化<ChevronRight
          :size="16"
          aria-hidden="true"
        />
      </button>
    </section>
    <section>
      <h3>首页默认外观</h3>
      <button class="settings-link" type="button" @click="emit('customize', 'home')">
        <Image :size="17" aria-hidden="true" />首页背景<ChevronRight
          :size="16"
          aria-hidden="true"
        />
      </button>
      <SettingRow
        label="显示应用描述"
        :model-value="preferences.showAppDescriptions"
        @update:model-value="workspace.updatePreferences({ showAppDescriptions: $event })"
      />
      <SettingRow label="卡片密度">
        <SettingChoices
          label="卡片密度"
          :model-value="preferences.cardDensity"
          :options="densities"
          @update:model-value="workspace.updatePreferences({ cardDensity: $event })"
        />
      </SettingRow>
    </section>
    <section>
      <h3>管理</h3>
      <button
        v-for="link in links"
        :key="link.path"
        class="settings-link"
        type="button"
        @click="emit('navigate', link.path)"
      >
        <component :is="link.icon" :size="17" aria-hidden="true" />
        {{ link.label }}
        <ChevronRight :size="16" aria-hidden="true" />
      </button>
    </section>
  </SettingsModal>
</template>

<style scoped>
.settings-link {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  border: 0;
  color: var(--text-primary);
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-body);
  font-weight: 500;
}
.settings-link svg:last-child {
  margin-left: auto;
  color: var(--text-muted);
}
.settings-link svg:first-child,
.settings-link:hover {
  color: var(--accent-text);
}
</style>
