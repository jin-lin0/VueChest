<script setup lang="ts">
import { shallowRef } from 'vue'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from '@lucide/vue'
import { center, stickInput, type Controls, type Stick } from './controls'

const props = defineProps<{ controls: Controls; prompt: string }>()
const emit = defineEmits<{ steer: [event: PointerEvent, stick: Stick] }>()
const rest = { left: 0, top: 0, input: center }
const offset = shallowRef(rest)
let grip: { id: number; centerX: number; centerY: number; radius: number } | undefined

function move(event: PointerEvent) {
  if (!grip || event.pointerId !== grip.id) return
  const x = (event.clientX - grip.centerX) / grip.radius
  const y = props.controls.axes === 'xy' ? (grip.centerY - event.clientY) / grip.radius : 0
  const input = stickInput(x, y, props.controls.axes)
  const travel = grip.radius / Math.max(1, Math.hypot(x, y))
  offset.value = { left: x * travel, top: -y * travel, input }
  emit('steer', event, input)
}

function start(event: PointerEvent) {
  if (grip || event.button !== 0) return
  const surface = event.currentTarget as HTMLButtonElement
  const bounds = surface.getBoundingClientRect()
  surface.setPointerCapture(event.pointerId)
  grip = {
    id: event.pointerId,
    centerX: bounds.left + bounds.width / 2,
    centerY: bounds.top + bounds.height / 2,
    radius: Math.max(1, bounds.width * .3),
  }
  move(event)
}

function end(event: PointerEvent) {
  if (event.pointerId !== grip?.id) return
  grip = undefined
  offset.value = rest
  emit('steer', event, center)
}
</script>

<template>
  <button
    type="button" class="joystick" :class="{ rail: controls.axes === 'x', dragging: offset !== rest }"
    :aria-label="controls.axes === 'x' ? '左右摇杆' : '方向摇杆，' + controls.labels.ArrowUp + '、' + controls.labels.ArrowDown"
    @pointerdown.prevent="start" @pointermove.prevent="move"
    @pointerup="end" @pointercancel="end" @lostpointercapture="end" @contextmenu.prevent
  >
    <span class="base" aria-hidden="true">
      <span v-if="controls.axes === 'x'" class="ticks" />
      <template v-else>
        <svg class="compass" viewBox="0 0 100 100" fill="none">
          <circle cx="50" cy="50" r="31" stroke="currentColor" stroke-dasharray="1 4" pathLength="100" />
          <path v-for="i in 4" :key="i" :transform="'rotate(' + i * 90 + ' 50 50)'"
            d="M64 7 A45 45 0 0 1 93 36" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        </svg>
        <ChevronUp class="joystick-up" :class="{ prompt: prompt === 'ArrowUp', active: offset.input.y > 0 }" />
        <ChevronDown class="joystick-down" :class="{ prompt: prompt === 'ArrowDown', active: offset.input.y < 0 }" />
      </template>
      <ChevronLeft class="joystick-left" :class="{ active: offset.input.x < 0 }" />
      <ChevronRight class="joystick-right" :class="{ active: offset.input.x > 0 }" />
    </span>
    <span class="joystick-knob" :style="{ transform: `translate(${offset.left}px, ${offset.top}px)` }" />
  </button>
</template>

<style scoped>
.joystick {
  position: relative;
  display: grid;
  place-items: center;
  width: clamp(122px, 35vmin, 158px);
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #e0f6f6;
  cursor: grab;
  pointer-events: auto;
  touch-action: none;
}
.rail {
  width: clamp(128px, 39vmin, 178px);
  aspect-ratio: 1.72;
  border-radius: 999px;
}
.joystick:focus-visible { outline: 3px solid white; outline-offset: 3px; }
.base, .joystick-knob {
  grid-area: 1 / 1;
  display: grid;
  place-items: center;
  border-radius: inherit;
  pointer-events: none;
}
.base {
  position: relative;
  width: 100%;
  height: 100%;
  background: radial-gradient(circle, #06202ec7, #08273691 70%);
  border: 1px solid #ddffff80;
  box-shadow: 0 3px 12px #02131d52, inset 0 0 0 3px #03192547;
}
.rail .base {
  height: 71%;
  background: linear-gradient(#0c3142bc, #051d2ad4);
}
.ticks {
  width: 53%;
  height: 18%;
  background: repeating-linear-gradient(90deg, #d8ffff85 0 2px, transparent 2px 10%);
  mask-image: linear-gradient(90deg, transparent, black 15% 85%, transparent);
}
.compass {
  position: absolute;
  width: 100%;
  opacity: .52;
}
.base .lucide {
  position: absolute;
  width: 16%;
  height: auto;
  stroke-width: 2.8;
}
.joystick-left { left: 4%; }
.joystick-right { right: 4%; }
.joystick-up { top: 4%; }
.joystick-down { bottom: 4%; }
.base .prompt { color: var(--gold); }
.base .active { color: #81ffdc; filter: drop-shadow(0 0 4px #2ad5c6); }
.joystick-knob {
  width: 34%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 1px solid #f3ffff;
  background: linear-gradient(155deg, #fff, #c0e2e6);
  box-shadow: inset 0 -3px 1px #477b8c54, 0 0 0 4px #b2edf52b, 0 4px 9px #031420ad;
}
.rail .joystick-knob { width: 31%; }
.joystick-knob::after {
  content: '';
  width: 3px;
  height: 32%;
  border-radius: 2px;
  background: #315669;
  box-shadow: -6px 0 #315669, 6px 0 #315669;
}
.dragging { cursor: grabbing; }
.dragging .base { border-color: #acffed; }
.dragging .joystick-knob {
  background: linear-gradient(145deg, #e3fff7, #71f1d5);
  box-shadow: 0 0 0 4px #78ffdf55, 0 3px 9px #071b24a1;
}
@media (prefers-reduced-motion: no-preference) {
  .joystick:not(.dragging) .joystick-knob { transition: transform 100ms ease-out; }
}
</style>
