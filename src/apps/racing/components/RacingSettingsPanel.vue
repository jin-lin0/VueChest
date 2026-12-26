<script setup lang="ts">
import { reactive, ref } from 'vue'
import { Check, Gamepad2, Keyboard, Monitor, RotateCcw, Volume2 } from '@lucide/vue'
import SettingRow from '@/components/common/SettingRow.vue'
import { DEFAULT_KEY_BINDINGS, type RacingSettings } from '../game'
import { displayKey } from '../presentation'
import RacePanel from './RacePanel.vue'

const props = defineProps<{ settings: RacingSettings; showKeys: boolean }>()
const emit = defineEmits<{ close: []; save: [value: RacingSettings] }>()

const tabs = [
  { id: 'controls', label: '操控', icon: Gamepad2 },
  { id: 'graphics', label: '画面', icon: Monitor },
  { id: 'sound', label: '声音', icon: Volume2 },
  { id: 'keys', label: '按键', icon: Keyboard },
] as const
const tab = ref<(typeof tabs)[number]['id']>(props.showKeys ? 'keys' : 'controls')
const draft = reactive({ ...props.settings, keyBindings: { ...props.settings.keyBindings } })
const quality = { low: '低', medium: '中', high: '高' }
const touch = [
  { id: 'auto', label: '自动' },
  { id: true, label: '显示' },
  { id: false, label: '隐藏' },
] as const
const volumes = { masterVolume: '总音量', engineVolume: '引擎音量', effectsVolume: '效果音' }
const graphics = {
  cameraShake: '碰撞震动',
  speedFov: '高速视野拉伸',
  largeText: '放大比赛文字',
  colorAssist: '色弱辅助标记',
}
const keys = {
  Gas: '油门',
  Brake: '刹车',
  Left: '左转',
  Right: '右转',
  Action: '氮气 / 道具',
  Reset: '重置',
}
const rebinding = ref('')
const conflict = ref('')

function listen(key = '') {
  rebinding.value = key
  conflict.value = ''
}

function selectTab(id: (typeof tabs)[number]['id']) {
  tab.value = id
  listen()
}

function captureKey(event: KeyboardEvent) {
  if (!rebinding.value) return
  if (event.key === 'Tab') {
    listen()
    return
  }
  event.preventDefault()
  event.stopPropagation()
  if (event.key === 'Escape') return listen()
  if (event.repeat || event.isComposing) return
  const value = event.key.length === 1 ? event.key.toLowerCase() : event.key
  if (
    Object.entries(draft.keyBindings).some(
      ([key, bound]) => key !== rebinding.value && bound === value,
    )
  ) {
    conflict.value = displayKey(value) + ' 已占用'
    return
  }
  draft.keyBindings[rebinding.value] = value
  listen()
}

function restoreKeys() {
  draft.keyBindings = { ...DEFAULT_KEY_BINDINGS }
  listen()
}

function save() {
  emit('save', { ...draft, keyBindings: { ...draft.keyBindings } })
  emit('close')
}
</script>

<template>
  <RacePanel
    title="赛车设置"
    close-label="关闭设置"
    class="race-settings"
    @close="emit('close')"
    @keydown.capture="captureKey"
  >
    <nav class="race-segments" aria-label="设置分类">
      <button
        v-for="item in tabs"
        :key="item.id"
        :aria-pressed="tab === item.id"
        @click="selectTab(item.id)"
      >
        <component :is="item.icon" :size="16" />{{ item.label }}
      </button>
    </nav>
    <section v-if="tab === 'controls'">
      <div class="field" role="group" aria-label="触摸按钮">
        <b>触摸按钮</b>
        <div class="race-segments">
          <button
            v-for="item in touch"
            :key="String(item.id)"
            :aria-pressed="draft.touchControls === item.id"
            @click="draft.touchControls = item.id"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
      <label
        >转向灵敏度 <b>{{ draft.steeringSensitivity.toFixed(1) }}</b>
        <input
          v-model.number="draft.steeringSensitivity"
          type="range"
          min="0.5"
          max="1.5"
          step="0.1"
        />
      </label>
      <label
        >幽灵透明度 <b>{{ Math.round(draft.ghostOpacity * 100) }}%</b>
        <input v-model.number="draft.ghostOpacity" type="range" min="0.1" max="0.7" step="0.01" />
      </label>
      <SettingRow v-model="draft.autoAccelerate" label="自动加速" />
    </section>
    <section v-else-if="tab === 'graphics'">
      <div class="field" role="group" aria-label="画质档位">
        <b>画质档位</b>
        <div class="race-segments">
          <button
            v-for="(name, id) in quality"
            :key="id"
            :aria-pressed="draft.quality === id"
            @click="draft.quality = id"
          >
            {{ name }}
          </button>
        </div>
      </div>
      <label
        >粒子数量 <b>{{ draft.particles }}%</b>
        <input v-model.number="draft.particles" type="range" min="0" max="100" />
      </label>
      <SettingRow v-for="(label, key) in graphics" :key="key" v-model="draft[key]" :label="label" />
    </section>
    <section v-else-if="tab === 'sound'">
      <label v-for="(label, key) in volumes" :key="key"
        >{{ label }}<b>{{ Math.round(draft[key] * 100) }}%</b>
        <input v-model.number="draft[key]" type="range" min="0" max="1" step="0.05" />
      </label>
    </section>
    <section v-else class="keys">
      <div class="key-row">
        <button class="restore" @click="restoreKeys"><RotateCcw :size="14" />恢复默认</button>
        <b>玩家 1</b><b>玩家 2</b>
      </div>
      <div v-for="(label, action) in keys" :key="action" class="key-row">
        <span>{{ label }}</span>
        <button
          v-for="player in [1, 2]"
          :key="player"
          :aria-label="'玩家' + player + label"
          :aria-pressed="rebinding === 'p' + player + action"
          @click="listen(rebinding === 'p' + player + action ? '' : 'p' + player + action)"
        >
          <kbd>{{
            rebinding === 'p' + player + action
              ? '请按键…'
              : displayKey(draft.keyBindings['p' + player + action])
          }}</kbd>
        </button>
      </div>
    </section>
    <template #footer>
      <span v-if="conflict" class="conflict" role="alert">{{ conflict }}</span>
      <button class="race-btn" @click="emit('close')">取消</button>
      <button class="race-primary" @click="save"><Check :size="18" />保存设置</button>
    </template>
  </RacePanel>
</template>

<style scoped>
.race-settings {
  --panel-width: 610px;
  --text-primary: var(--race-text);
  --border-color: #465266;
  --accent: var(--race-lime);
  --accent-text: var(--race-lime);
  --accent-contrast: #10151f;
  --setting-row-divider: 1px solid var(--race-line);
}
nav button {
  min-height: 40px;
}
section {
  margin-top: 20px;
  min-height: 300px;
}
.field,
label {
  display: grid;
  align-items: center;
  gap: 6px;
  grid-template-columns: 1fr auto;
  padding-block: 10px;
}
.field .race-segments {
  width: clamp(180px, 40vw, 270px);
}
label b {
  color: var(--race-lime);
}
input {
  grid-column: 1/-1;
  width: 100%;
  height: 24px;
  cursor: pointer;
  accent-color: var(--race-lime);
}
.keys {
  display: grid;
  gap: 6px;
  align-content: start;
}
.key-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: center;
  gap: 8px;
}
.key-row b {
  text-align: center;
  color: var(--race-muted);
  font-size: var(--font-size-small);
}
.key-row button:not(.restore) {
  min-height: 38px;
  background: var(--race-surface);
  border: 1px solid var(--race-line);
  border-radius: 6px;
}
.key-row button[aria-pressed='true'],
.key-row button:hover {
  border-color: var(--race-lime);
  color: var(--race-lime);
}
.restore {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  color: var(--race-blue);
  font-size: var(--font-size-small);
}
.conflict {
  margin-right: auto;
  color: #ffad8a;
  font-size: var(--font-size-small);
}
kbd {
  font: 700 var(--font-size-control) system-ui;
  overflow-wrap: anywhere;
}
@media (max-width: 500px) {
  section {
    margin-top: 12px;
  }
  nav button {
    padding: 0 2px;
  }
  .key-row {
    font-size: var(--font-size-small);
  }
}
@media (max-height: 600px) {
  section {
    min-height: 0;
  }
}
</style>
