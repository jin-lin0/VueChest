<script setup lang="ts">
import { SlidersHorizontal } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import SettingsPanel from '@/components/common/SettingsPanel.vue'
import DisplaySettings from './DisplaySettings.vue'
import type { RhythmSettings } from '../core/settings'

defineProps<{ imported: boolean; bpm?: number }>()
const open = defineModel<boolean>('open', { required: true })
const scale = defineModel<number>('scale', { required: true })
const settings = defineModel<RhythmSettings>({ required: true })
const emit = defineEmits<{ reset: [] }>()
const scales = [
  { label: '½×', value: 0.5 },
  { label: '1×', value: 1 },
  { label: '2×', value: 2 },
]
const controls = [
  { key: 'targetDensity', label: '目标密度', min: 0.8, max: 6, step: 0.1, unit: ' /s' },
  { key: 'minIntervalMs', label: '最短间隔', min: 80, max: 320, step: 10, unit: ' ms' },
  { key: 'chordRatio', label: '双押比例', min: 0, max: 0.4, step: 0.01, unit: '%' },
  { key: 'beatBias', label: '主拍权重', min: 1, max: 4, step: 0.1, unit: '×' },
  { key: 'holdRmsPercentile', label: '长按门槛', min: 0.1, max: 0.6, step: 0.05, unit: '%' },
] as const
</script>

<template>
  <Modal v-model:open="open" title="演奏设置" :icon="SlidersHorizontal" dark :width="510">
    <SettingsPanel>
      <DisplaySettings
        v-model:quality="settings.quality"
        v-model:frame-limit="settings.frameLimit"
        v-model:show-fps="settings.showFps"
      />
      <section>
        <SettingRow label="下落时间">
          <input
            v-model.number="settings.noteSpeed"
            type="range"
            min="0.4"
            max="2.2"
            step="0.05"
            aria-label="下落时间"
          />
          <output>{{ settings.noteSpeed.toFixed(2) }} s</output>
        </SettingRow>
        <SettingRow label="判定延迟">
          <input
            v-model.number="settings.userOffset"
            type="range"
            min="-150"
            max="150"
            step="1"
            aria-label="判定延迟"
          />
          <output>{{ settings.userOffset > 0 ? '+' : '' }}{{ settings.userOffset }} ms</output>
        </SettingRow>
      </section>
      <section v-if="!imported">
        <h3>自动制谱</h3>
        <SettingRow v-if="bpm" :label="`主拍 · ${(bpm * scale).toFixed(1)} BPM`">
          <SettingChoices v-model="scale" label="主拍倍频" :options="scales" />
        </SettingRow>
        <SettingRow v-model="settings.holdEnabled" label="长按音符" />
        <SettingRow v-for="c in controls" :key="c.key" :label="c.label">
          <input
            v-model.number="settings[c.key]"
            type="range"
            :min="c.min"
            :max="c.max"
            :step="c.step"
            :aria-label="c.label"
            :disabled="c.key === 'holdRmsPercentile' && !settings.holdEnabled"
            @input="settings.preset = 'custom'"
          />
          <output
            >{{ c.unit === '%' ? Math.round(settings[c.key] * 100) : settings[c.key]
            }}{{ c.unit }}</output
          >
        </SettingRow>
      </section>
    </SettingsPanel>
    <template #footer>
      <button class="reset" @click="emit('reset')">恢复默认</button>
      <button class="done" @click="open = false">完成</button>
    </template>
  </Modal>
</template>

<style scoped>
input {
  flex: 1;
  min-width: 60px;
  accent-color: #6ae4db;
  margin-left: 8px;
}
output {
  width: 60px;
  text-align: right;
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
  font-variant-numeric: tabular-nums;
}
button {
  font: inherit;
  font-size: var(--font-size-control);
  padding: 9px 20px;
  cursor: pointer;
  border-radius: 10px;
  border: 0;
  font-weight: 600;
}
.done {
  background: #6ae4db;
  color: #071919;
}
.reset {
  background: transparent;
  color: var(--text-secondary);
  margin-right: auto;
}
</style>
