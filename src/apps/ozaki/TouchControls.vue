<script setup lang="ts">
import { computed, type Component } from 'vue'
import {
  ArrowUpFromLine, ChevronsDown, HandGrab, HeartPulse, Kayak, PersonStanding, RotateCw, Umbrella, WavesArrowDown,
  WavesArrowUp, Wind,
} from '@lucide/vue'
import DirectionStick from './DirectionStick.vue'
import type { ActionKey, Direction, Stick } from './controls'
import { stages, type Stage } from './routes'

const props = defineProps<{
  stage: Stage
  pressed: ReadonlySet<Direction>
  prompt: ActionKey | ''
  action: string
  active: boolean
}>()
const emit = defineEmits<{
  steer: [event: PointerEvent, stick: Stick]
  action: [event: PointerEvent, key?: ActionKey]
}>()
const controls = computed(() => stages[props.stage].controls)
const icons: Record<Stage, [Component] | [Component, Component, Component]> = [
  [Kayak], [Umbrella], [Umbrella], [WavesArrowDown, ChevronsDown, WavesArrowUp],
  [Wind], [ArrowUpFromLine, HandGrab, RotateCw], [HandGrab, HeartPulse, ArrowUpFromLine], [PersonStanding],
]
const buttons = computed(() => controls.value.actions.map((key, index) => ({
  key,
  slot: ['primary', 'stance', 'trick'][index],
  label: props.prompt === key && props.action ? props.action : controls.value.labels[key],
  icon: icons[props.stage][index],
})))

function press(event: PointerEvent, key: ActionKey) {
  if (event.button !== 0) return
  const control = event.currentTarget as HTMLButtonElement
  control.setPointerCapture(event.pointerId)
  emit('action', event, key)
}
</script>

<template>
  <div class="mobile-controls" role="group" aria-label="触控操作">
    <DirectionStick
      :controls="controls" :prompt="active ? prompt : ''"
      @steer="(event, stick) => emit('steer', event, stick)"
    />
    <div class="actions" :class="{ multiple: buttons.length > 1 }">
      <button
        v-for="button in buttons" :key="button.key" type="button"
        class="mobile-action" :aria-label="button.label" :aria-pressed="pressed.has(button.key)"
        :class="[button.slot, { active: pressed.has(button.key), prompt: active && prompt === button.key }]"
        @pointerdown.prevent="press($event, button.key)"
        @pointerup="emit('action', $event)" @pointercancel="emit('action', $event)"
        @lostpointercapture="emit('action', $event)" @contextmenu.prevent
      >
        <component :is="button.icon" aria-hidden="true" :stroke-width="2.3" />
        <span>{{ button.label }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.mobile-controls {
  --inset: clamp(16px, 5.5vmin, 44px);
  --main: clamp(68px, 20vmin, 90px);
  --aux: clamp(56px, 15.6vmin, 68px);
  position: absolute;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  left: max(var(--inset), env(safe-area-inset-left));
  right: max(var(--inset), env(safe-area-inset-right));
  bottom: calc(env(safe-area-inset-bottom) + clamp(22px, 7vmin, 46px));
  pointer-events: none;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
}
.actions {
  display: grid;
  justify-items: center;
  align-items: center;
  margin: 0 2vmin 1vmin 0;
}
.multiple {
  grid-template-areas: ". trick" "stance primary";
  gap: clamp(9px, 2.6vmin, 14px);
  margin-right: 0;
}
.multiple .primary { grid-area: primary; }
.stance { grid-area: stance; transform: translateY(-12%); }
.trick { grid-area: trick; transform: translateX(-15%); }
.mobile-action {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: var(--aux);
  aspect-ratio: 1;
  padding: 0;
  border-radius: 50%;
  border: 1px solid #dcfcff9c;
  background: linear-gradient(155deg, #16475bdf, #062130eb);
  color: #fff;
  box-shadow: inset 0 0 0 3px #e7ffff12, 0 3px 8px #02141d5c;
  font-size: var(--font-size-control);
  font-weight: 800;
  line-height: 1.1;
  white-space: nowrap;
  pointer-events: auto;
  touch-action: none;
  cursor: pointer;
}
.mobile-action svg { width: 33%; height: 33%; }
.primary {
  width: var(--main);
  gap: 4px;
  font-weight: 900;
  letter-spacing: .04em;
  background: linear-gradient(145deg, #ffea9a, var(--gold) 55%, #ffac44);
  border-color: #fff2cc;
  color: #132f3d;
  box-shadow: inset 0 -3px 1px #a14a1142, 0 0 0 4px #09233399, 0 4px 12px #02141d70;
}
.mobile-action:focus-visible { outline: 3px solid white; outline-offset: 4px; }
.mobile-action.prompt::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: 0 0 0 4px #082333bd, 0 0 0 6px var(--gold), 0 0 14px #ffbd43ab;
  pointer-events: none;
}
.mobile-action.active {
  scale: .92;
  color: #082637;
  background: #9ef9df;
  border-color: #f4fffd;
  box-shadow: 0 0 0 4px #60e8cf47, inset 0 3px 4px #0642544d;
}
@media (prefers-reduced-motion: no-preference) {
  .mobile-action { transition: scale 80ms ease-out; }
}
@media (orientation: landscape) {
  .mobile-controls { bottom: max(var(--inset), env(safe-area-inset-bottom)); }
}
@media (max-width: 310px) {
  .mobile-controls { --inset: 12px; --main: 64px; --aux: 52px; }
}
</style>
