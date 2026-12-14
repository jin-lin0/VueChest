<script setup lang="ts">
import { BookOpenText, ListChecks } from '@lucide/vue'
import SettingsModal from '@/components/common/SettingsModal.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import type { useInterviewSettings } from '../settings'

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  preferences: ReturnType<typeof useInterviewSettings>
}>()
const { settings, readOnly, contentWidth, showAnswerByDefault, fontOptions, widthOptions } =
  props.preferences
const modeOptions = [
  { value: 'standard', label: '标准模式', icon: ListChecks },
  { value: 'readonly', label: '只读模式', icon: BookOpenText },
]
</script>

<template>
  <SettingsModal v-model:open="open" title="题库设置">
    <template #mode>
      <SettingChoices v-model="settings.mode" label="浏览模式" :options="modeOptions" prominent />
    </template>
    <section>
      <h3>阅读偏好</h3>
      <SettingRow label="字体大小">
        <SettingChoices v-model="settings.fontSize" label="字体大小" :options="fontOptions" />
      </SettingRow>
      <SettingRow label="展示内容宽度">
        <SettingChoices v-model="contentWidth" label="展示内容宽度" :options="widthOptions" />
      </SettingRow>
      <SettingRow v-if="!readOnly" v-model="showAnswerByDefault" label="默认显示参考答案" />
    </section>
    <section>
      <h3>学习记录</h3>
      <SettingRow v-model="settings.rememberProgress" label="记住上次进度" />
      <SettingRow v-model="settings.rememberFilters" label="记住筛选条件" />
    </section>
    <section v-if="!readOnly">
      <h3>内容显示</h3>
      <SettingRow v-model="settings.showFollowUps" label="显示追问" />
      <SettingRow v-model="settings.showSources" label="显示原始链接" />
      <SettingRow v-model="settings.showAnalysis" label="显示题目解析" />
      <SettingRow v-model="settings.showMeta" label="显示题目元信息" />
    </section>
  </SettingsModal>
</template>
