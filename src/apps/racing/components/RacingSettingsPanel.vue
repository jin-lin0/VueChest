<script setup lang="ts">
import { onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import SettingsModal from '@/components/common/SettingsModal.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import { DEFAULT_KEY_BINDINGS, type RacingSettings } from '../game'

const props = defineProps<{ open: boolean; settings: RacingSettings }>()
const emit = defineEmits<{
  'update:open': [value: boolean]
  save: [value: RacingSettings]
}>()

function cloneSettings(settings: RacingSettings): RacingSettings {
  return { ...settings, keyBindings: { ...settings.keyBindings } }
}

const draft = reactive<RacingSettings>(cloneSettings(props.settings))
watch(
  () => props.open,
  (open) => {
    if (open) Object.assign(draft, cloneSettings(props.settings))
  },
)

const qualityOptions: SelectOption[] = [
  { value: 'low', label: '低画质' },
  { value: 'medium', label: '中画质' },
  { value: 'high', label: '高画质' },
]
const touchOptions: SelectOption[] = [
  { value: 'auto', label: '自动识别' },
  { value: 'on', label: '始终显示' },
  { value: 'off', label: '始终隐藏' },
]
const ghostOptions: SelectOption[] = [
  { value: 'personal', label: '个人最佳' },
  { value: 'gold', label: '金牌目标' },
  { value: 'off', label: '关闭' },
]

const rebinding = ref<string | null>(null)
const keyRows = [
  ['p1Gas', 'P1 油门'],
  ['p1Brake', 'P1 刹车'],
  ['p1Left', 'P1 左转'],
  ['p1Right', 'P1 右转'],
  ['p1Action', 'P1 氮气/道具'],
  ['p1Reset', 'P1 重置'],
  ['p2Gas', 'P2 油门'],
  ['p2Brake', 'P2 刹车'],
  ['p2Left', 'P2 左转'],
  ['p2Right', 'P2 右转'],
  ['p2Action', 'P2 氮气/道具'],
  ['p2Reset', 'P2 重置'],
] as const

function displayKey(key: string): string {
  if (key === ' ') return 'Space'
  if (key === 'Shift') return 'Right Shift'
  return key.replace('Arrow', '方向')
}

function captureKey(event: KeyboardEvent) {
  if (!props.open || !rebinding.value) return
  event.preventDefault()
  event.stopPropagation()
  draft.keyBindings[rebinding.value] = event.key
  rebinding.value = null
}

function restoreKeys() {
  draft.keyBindings = { ...DEFAULT_KEY_BINDINGS }
  rebinding.value = null
}

onMounted(() => window.addEventListener('keydown', captureKey, true))
onUnmounted(() => window.removeEventListener('keydown', captureKey, true))

function save() {
  emit('save', cloneSettings(draft))
  emit('update:open', false)
}
</script>

<template>
  <SettingsModal
    two-columns
    :open="open"
    title="赛车设置"
    width="min(92vw, 680px)"
    dark
    @update:open="emit('update:open', $event)"
  >
    <section>
      <h3>画面与舒适度</h3>
      <label class="field">
        <span>画质档位</span>
        <CustomSelect v-model="draft.quality" :options="qualityOptions" block />
      </label>
      <label class="range-field">
        <span
          >粒子数量 <b>{{ draft.particles }}%</b></span
        >
        <input v-model.number="draft.particles" type="range" min="0" max="100" />
      </label>
      <SettingRow v-model="draft.cameraShake" label="相机碰撞震动" />
      <SettingRow v-model="draft.speedFov" label="高速视野拉伸" />
      <SettingRow v-model="draft.largeText" label="放大比赛文字" />
      <SettingRow v-model="draft.colorAssist" label="色弱辅助标记" />
    </section>

    <section>
      <h3>操控与幽灵</h3>
      <label class="range-field">
        <span
          >转向灵敏度 <b>{{ draft.steeringSensitivity.toFixed(1) }}</b></span
        >
        <input
          v-model.number="draft.steeringSensitivity"
          type="range"
          min="0.5"
          max="1.5"
          step="0.1"
        />
      </label>
      <SettingRow v-model="draft.autoAccelerate" label="自动加速" />
      <label class="field">
        <span>触摸按钮</span>
        <CustomSelect
          :model-value="
            draft.touchControls === true ? 'on' : draft.touchControls === false ? 'off' : 'auto'
          "
          :options="touchOptions"
          block
          @update:model-value="
            draft.touchControls = $event === 'on' ? true : $event === 'off' ? false : 'auto'
          "
        />
      </label>
      <label class="field">
        <span>计时赛幽灵</span>
        <CustomSelect v-model="draft.ghostMode" :options="ghostOptions" block />
      </label>
      <label class="range-field">
        <span
          >幽灵透明度 <b>{{ Math.round(draft.ghostOpacity * 100) }}%</b></span
        >
        <input v-model.number="draft.ghostOpacity" type="range" min="0.1" max="0.7" step="0.05" />
      </label>
    </section>

    <section class="audio-section">
      <h3>声音</h3>
      <label class="range-field"
        ><span
          >总音量 <b>{{ Math.round(draft.masterVolume * 100) }}%</b></span
        ><input v-model.number="draft.masterVolume" type="range" min="0" max="1" step="0.05"
      /></label>
      <label class="range-field"
        ><span
          >引擎音量 <b>{{ Math.round(draft.engineVolume * 100) }}%</b></span
        ><input v-model.number="draft.engineVolume" type="range" min="0" max="1" step="0.05"
      /></label>
      <label class="range-field"
        ><span
          >效果音 <b>{{ Math.round(draft.effectsVolume * 100) }}%</b></span
        ><input v-model.number="draft.effectsVolume" type="range" min="0" max="1" step="0.05"
      /></label>
    </section>

    <section class="keys-section">
      <h3 class="section-heading">
        按键映射
        <button type="button" class="text-btn" @click="restoreKeys">恢复默认</button>
      </h3>
      <div class="key-grid">
        <button
          v-for="[key, label] in keyRows"
          :key="key"
          type="button"
          :class="['key-row', { listening: rebinding === key }]"
          @click="rebinding = key"
        >
          <span>{{ label }}</span>
          <kbd>{{ rebinding === key ? '请按键…' : displayKey(draft.keyBindings[key]) }}</kbd>
        </button>
      </div>
    </section>
    <template #footer>
      <button type="button" class="vc-modal-action" @click="emit('update:open', false)">
        取消
      </button>
      <button type="button" class="vc-modal-action primary" @click="save">保存设置</button>
    </template>
  </SettingsModal>
</template>

<style scoped>
.audio-section,
.keys-section {
  grid-column: 1/-1;
}
.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.text-btn {
  border: 0;
  color: var(--accent-text);
  background: transparent;
  cursor: pointer;
}
.key-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-block: 12px;
}
.key-row {
  min-height: 40px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 10px;
  color: var(--text-primary);
  background: rgba(255, 255, 255, 0.04);
  cursor: pointer;
}
.key-row.listening {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-light);
}
.key-row kbd {
  color: var(--text-primary);
  font: 700 var(--font-size-small) / 1 system-ui;
}
.field,
.range-field {
  display: block;
  margin-block: 12px;
}
.field > span,
.range-field > span {
  display: flex;
  justify-content: space-between;
  margin-bottom: 7px;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}
.range-field b {
  color: var(--accent-text);
}
input[type='range'] {
  width: 100%;
  accent-color: var(--accent);
}
@media (max-width: 640px) {
  .key-grid {
    grid-template-columns: 1fr;
  }
}
</style>
