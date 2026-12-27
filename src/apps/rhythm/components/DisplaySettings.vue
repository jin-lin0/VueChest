<script setup lang="ts">
import SettingChoices from '@/components/common/SettingChoices.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import { FRAME_LIMITS, type FrameLimit, type Quality } from '../core/display'

const quality = defineModel<Quality>('quality', { required: true })
const frameLimit = defineModel<FrameLimit>('frameLimit', { required: true })
const showFps = defineModel<boolean>('showFps', { required: true })
const qualities = [
  { value: 'low', label: '流畅' },
  { value: 'balanced', label: '均衡' },
  { value: 'high', label: '高清' },
] as const
const limits = FRAME_LIMITS.map((value) => ({ value, label: value ? String(value) : '自动' }))
</script>
<template>
  <section class="display-settings">
    <SettingRow label="画质"
      ><SettingChoices v-model="quality" label="画质" :options="qualities"
    /></SettingRow>
    <SettingRow label="帧率上限">
      <SettingChoices v-model="frameLimit" label="帧率上限" :options="limits" />
    </SettingRow>
    <SettingRow label="显示 FPS" v-model="showFps" />
  </section>
</template>
<style scoped>
.display-settings {
  container-type: inline-size;
  width: 100%;
}
.choices {
  width: min(100%, 320px);
}
.choices :deep(button) {
  min-width: 0;
  padding-inline: 2px;
  min-height: 32px;
  font-variant-numeric: tabular-nums;
}
@container (max-width:400px) {
  .choices {
    width: 100%;
  }
}
</style>
