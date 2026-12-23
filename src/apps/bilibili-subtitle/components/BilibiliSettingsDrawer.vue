<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { RotateCcw, Settings, Trash2 } from '@lucide/vue'
import Drawer from '@/components/common/Drawer.vue'
import SettingsPanel from '@/components/common/SettingsPanel.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { DEFAULT_BILIBILI_SUBTITLE_SETTINGS, type BilibiliSubtitleSettings } from '../settings'

defineOptions({ name: 'BilibiliSettingsDrawer' })

const props = defineProps<{
  open: boolean
  settings: BilibiliSubtitleSettings
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  save: [settings: BilibiliSubtitleSettings]
  clearCache: []
}>()

const draft = reactive<BilibiliSubtitleSettings>({ ...props.settings })
const cacheCleared = ref(false)
const pageModes = [
  { value: 'first', label: '第一P' },
  { value: 'all', label: '全部分P' },
] as const

watch(
  () => props.open,
  (open) => {
    if (!open) return
    Object.assign(draft, props.settings)
    cacheCleared.value = false
  },
)

function save() {
  emit('save', { ...draft })
  emit('update:open', false)
}

function reset() {
  Object.assign(draft, DEFAULT_BILIBILI_SUBTITLE_SETTINGS)
}

function clearCache() {
  emit('clearCache')
  cacheCleared.value = true
}
</script>

<template>
  <Drawer
    :open="open"
    side="right"
    title="字幕工作台设置"
    width="min(400px, 92vw)"
    @update:open="emit('update:open', $event)"
  >
    <template #header>
      <h2><Settings :size="20" aria-hidden="true" />字幕工作台设置</h2>
    </template>
    <SettingsPanel
      ><slot />
      <section>
        <h3>提取流程</h3>
        <SettingRow v-model="draft.autoExtractAfterParse" label="自动生成字幕" />
        <SettingRow label="默认分P范围">
          <SettingChoices
            v-model="draft.defaultPageMode"
            label="默认分P范围"
            :options="pageModes"
          />
        </SettingRow>
        <SettingRow v-model="draft.collapseSetupAfterExtract" label="字幕生成后收起来源与凭证" />
      </section>
      <section>
        <h3>AI 分析</h3>
        <SettingRow v-model="draft.autoAnalyzeOverview" label="字幕生成后自动分析内容概览" />
        <p v-if="draft.autoAnalyzeOverview" class="setting-warning">
          {{
            draft.defaultPageMode === 'all'
              ? '全部分P自动分析可能消耗更多模型额度。'
              : '自动分析会消耗模型额度。'
          }}
        </p>
        <SettingRow
          v-model="draft.collapseAnalysisConfigAfterStart"
          label="分析开始后收起模型设置"
        />
        <SettingRow v-model="draft.useAnalysisCache" label="优先使用本地分析缓存" />
      </section>
      <section>
        <h3>字幕显示</h3>
        <SettingRow v-model="draft.showTimestampsByDefault" label="默认显示时间戳" />
      </section>
      <section>
        <h3>本地数据</h3>
        <button class="vc-modal-action danger clear-cache" type="button" @click="clearCache">
          <Trash2 :size="14" /> {{ cacheCleared ? '分析缓存已清空' : '清空分析缓存' }}
        </button>
      </section>
    </SettingsPanel>
    <template #footer>
      <button class="vc-modal-action" type="button" @click="reset">
        <RotateCcw :size="14" /> 恢复默认
      </button>
      <button class="vc-modal-action primary" type="button" @click="save">保存设置</button>
    </template>
  </Drawer>
</template>

<style scoped>
h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--text-primary);
  font-size: var(--font-size-heading);
  font-weight: 650;
}
h2 svg {
  color: var(--accent-text);
}
.setting-warning {
  margin: 0;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border-light);
  color: var(--warning-text);
  font-size: var(--font-size-small);
}
.clear-cache {
  margin-block: 10px;
}
</style>
