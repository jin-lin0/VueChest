<script setup lang="ts">
import { computed } from 'vue'
import {
  Pause,
  Heart,
  Crosshair,
  ChevronsRight,
  Zap,
  RadioTower,
  Diamond,
  Shield,
} from '@lucide/vue'
import { BOSS_NAMES, BOUNTY, CAPTURE_TIME, COMBO_WINDOW, cores, GATE_COUNT } from './arena'
import { waves } from './encounters'
import { formatTime, icons } from './display'
import { isWeapon } from './upgrades'
import type { GameHud } from './types'

const props = defineProps<{ hud: GameHud }>()
defineEmits<{ pause: []; dash: []; overdrive: [] }>()
const slots = computed(() => props.hud.inventory.filter((card) => isWeapon(card.id)))
const percent = (n: number) => `${Math.min(100, n * 100)}%`
</script>

<template>
  <section class="hud">
    <div class="gauge">
      <div class="row">
        <Heart :size="15" fill="currentColor" />{{ Math.ceil(hud.hp) }} / {{ hud.maxHp }}
        <b>LV.{{ hud.level }}</b>
      </div>
      <div class="bar"><i :style="{ width: percent(hud.hp / hud.maxHp) }"></i></div>
      <div class="bar xp"><i :style="{ width: percent(hud.xp / hud.nextXp) }"></i></div>
      <div class="loadout">
        <span
          v-for="card in slots"
          :key="card.id"
          :style="{ color: card.color }"
          :title="card.title"
        >
          <component :is="icons[card.id]" :size="15" />{{
            card.category === '进化' ? '★' : card.level
          }}
        </span>
        <span v-for="i in 3 - slots.length" :key="i" class="empty"></span>
      </div>
      <div class="core" :style="{ color: cores[hud.core].color }">
        {{ cores[hud.core].title }}
        <template v-if="hud.core === 'aegis'"
          ><Shield :size="12" />{{ Math.ceil(hud.shield) }}</template
        >
        <template v-if="hud.core === 'blaze' && hud.combo >= 10">↑</template>
        <span><Diamond :size="12" />{{ hud.sand }}</span>
      </div>
    </div>
    <div class="clock">
      <strong>{{ formatTime(hud.elapsed) }}</strong>
      <template v-if="hud.bossMaxHp">
        <div class="boss">{{ BOSS_NAMES[hud.bossStage - 1] }}</div>
        <div class="bar bossbar">
          <i :style="{ width: percent(hud.bossHp / hud.bossMaxHp) }"></i>
        </div>
      </template>
      <template v-else>
        <div class="wave">第 {{ hud.wave }} 波 · {{ waves[hud.wave - 1].name }}</div>
        <small>首领 {{ formatTime(Math.ceil(hud.remaining)) }}</small>
      </template>
      <div v-if="!hud.bossMaxHp && hud.remaining <= 5" class="warning">
        {{ BOSS_NAMES[hud.bossStage - 1] }} 接近
      </div>
      <div v-if="hud.beacons.length" class="event">
        <RadioTower :size="15" />
        <template v-if="hud.capture"
          >{{ hud.capture.kind === 'beacon' ? '补给' : '裂隙' }}
          {{ Math.floor((hud.capture.progress / CAPTURE_TIME) * 100) }}%</template
        >
        <template v-else>补给 / 裂隙 · 二选一</template>
        <b>{{ Math.ceil(hud.beacons[0].time) }}s</b>
      </div>
      <div v-else-if="hud.mission" class="event">
        <template v-if="hud.mission.kind === 'hunt'">击毁运金舰</template>
        <template v-else>穿越星门 {{ hud.mission.progress }}/{{ GATE_COUNT }}</template>
        <b>{{ Math.ceil(hud.mission.time) }}s</b>
        <Diamond :size="13" />+{{ BOUNTY }}
      </div>
    </div>
    <div class="right">
      <div>
        <strong>{{ hud.score.toLocaleString() }}</strong
        ><span><Crosshair :size="14" />{{ hud.kills }}</span>
      </div>
      <button class="pause" aria-label="暂停游戏" @click="$emit('pause')">
        <Pause :size="18" fill="currentColor" />
      </button>
    </div>
    <div v-if="hud.combo >= 5" class="combo">
      ×{{ hud.combo }}<small>连击</small>
      <i :style="{ width: percent(hud.comboTimer / COMBO_WINDOW) }"></i>
    </div>
    <div class="skills">
      <button
        :disabled="hud.dashRatio < 1"
        :class="{ ready: hud.dashRatio >= 1 }"
        @click="$emit('dash')"
      >
        <ChevronsRight :size="22" />冲刺反弹 <kbd>SPACE</kbd
        ><i :style="{ width: percent(hud.dashRatio) }"></i>
      </button>
      <button
        class="ult"
        :disabled="hud.energy < 100"
        :class="{ ready: hud.energy >= 100 || hud.overdrive > 0 }"
        @click="$emit('overdrive')"
      >
        <Zap :size="19" />{{ hud.overdrive > 0 ? Math.ceil(hud.overdrive) + 's' : '过载' }}
        <kbd>E</kbd><i :style="{ width: percent(hud.energy / 100) }"></i>
      </button>
    </div>
  </section>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  font-family: var(--digits);
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
  --inset: clamp(16px, 2.4vw, 40px);
  background: linear-gradient(#030814d4, transparent 16%);
}
button {
  pointer-events: auto;
}
.gauge,
.clock,
.right,
.combo,
.skills {
  position: absolute;
}
.gauge,
.clock,
.right {
  top: max(20px, env(safe-area-inset-top));
}
.gauge {
  left: var(--inset);
  width: clamp(166px, 19vw, 302px);
}
.row,
.loadout,
.loadout span,
.right,
.right span,
.skills,
.skills button,
.event,
.pause {
  display: flex;
  align-items: center;
  gap: 7px;
}
.row {
  color: #ff8f98;
  font-size: var(--font-size-body);
  font-weight: 750;
}
.row b {
  margin-left: auto;
  color: var(--cyan);
}
.bar {
  height: 9px;
  margin-top: 6px;
  background: #364155;
  border-radius: 2px;
  overflow: hidden;
  transform: skewX(-12deg);
}
i {
  display: block;
  height: 100%;
  background: currentColor;
  transition: width 0.1s linear;
}
.bar i {
  background: linear-gradient(90deg, #ed3358, #ff8675);
}
.xp {
  height: 4px;
  margin-top: 4px;
}
.xp i {
  background: var(--cyan);
}
.loadout {
  margin-top: 10px;
}
.loadout span {
  justify-content: center;
  width: 46px;
  height: 27px;
  background: #051223bd;
  border: 1px solid #44547799;
  border-radius: 5px;
  font-weight: 700;
  font-size: var(--font-size-meta);
}
.loadout .empty {
  border-style: dashed;
  background: transparent;
}
.core,
.core span {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: var(--font-size-meta);
  font-weight: 700;
  text-shadow: 0 1px 4px #000;
}
.core {
  margin-top: 5px;
}
.core span {
  color: var(--gold);
  margin-left: 5px;
}
.clock {
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
  white-space: nowrap;
  text-shadow: 0 2px 7px #000;
}
.clock strong {
  font-size: var(--font-size-5xl);
  letter-spacing: 0.04em;
}
.wave,
.boss {
  font-weight: 700;
  font-size: var(--font-size-body);
  margin-top: 2px;
}
.clock small {
  font-size: var(--font-size-meta);
  color: #aecbe7;
}
.boss {
  color: #ff729f;
}
.bossbar {
  width: min(36vw, 420px);
  height: 7px;
}
.bossbar i {
  background: #ff5489;
}
.warning {
  color: #ff8695;
  font-size: var(--font-size-meta);
  margin-top: 4px;
}
.event {
  font-size: var(--font-size-meta);
  color: var(--gold);
  padding: 6px 10px;
  background: #1e170fd9;
  border: 1px solid #ffc17a73;
  border-radius: 5px;
  margin-top: 6px;
}
.right {
  right: var(--inset);
  gap: 18px;
  text-align: right;
}
.right strong {
  font-size: var(--font-size-title-lg);
}
.right span {
  justify-content: flex-end;
  color: #acc3da;
  font-size: var(--font-size-meta);
  font-weight: 700;
}
.pause,
.skills button {
  justify-content: center;
  background: #0a192bd9;
  border: 1px solid #c7e2ff45;
  border-radius: 8px;
}
.pause {
  width: 42px;
  height: 42px;
}
.pause:hover,
.skills button:hover:enabled {
  background: #345069;
}
.combo {
  top: 100px;
  right: var(--inset);
  font-size: var(--font-size-5xl);
  font-style: italic;
  font-weight: 900;
  color: var(--gold);
}
.combo small {
  font-size: var(--font-size-meta);
  margin-left: 6px;
}
.combo i {
  height: 2px;
}
.skills {
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  gap: 10px;
}
.skills button {
  --tint: var(--cyan);
  position: relative;
  overflow: hidden;
  min-width: 120px;
  height: 48px;
  padding: 0 14px;
  font-weight: 700;
  font-size: var(--font-size-body);
  color: #b5bfd3;
}
.skills button:disabled {
  cursor: default;
}
.skills .ready {
  border-color: var(--tint);
  color: var(--tint);
  background: color-mix(in srgb, var(--tint) 12%, #081322);
}
.skills .ult {
  --tint: var(--gold);
}
.ult.ready {
  box-shadow: 0 0 20px #ffb12e55;
}
.skills i {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 3px;
  color: var(--tint);
}
@media (max-width: 700px), (max-height: 530px) {
  .hud {
    --inset: 12px;
  }
  .gauge,
  .clock,
  .right {
    top: max(12px, env(safe-area-inset-top));
  }
  .gauge {
    width: min(31vw, 205px);
  }
  .row {
    font-size: var(--font-size-caption);
    gap: 3px;
  }
  .core,
  .core span {
    font-size: var(--font-size-caption);
    gap: 1px;
  }
  .row svg {
    width: 12px;
  }
  .loadout {
    gap: 3px;
    margin-top: 6px;
  }
  .loadout span {
    gap: 3px;
    font-size: var(--font-size-caption);
    height: 22px;
  }
  .loadout svg {
    width: 13px;
  }
  .clock strong {
    font-size: var(--font-size-heading);
  }
  .wave,
  .boss,
  .clock small {
    font-size: var(--font-size-caption);
  }
  .event {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    top: 72px;
    font-size: var(--font-size-caption);
    padding: 4px 6px;
    gap: 4px;
  }
  .right {
    gap: 6px;
  }
  .right strong {
    font-size: var(--font-size-body);
  }
  .right span {
    font-size: var(--font-size-caption);
  }
  .pause {
    width: 34px;
    height: 36px;
  }
  .combo {
    top: 70px;
    font-size: var(--font-size-title-lg);
  }
  .combo small {
    font-size: var(--font-size-caption);
  }
  .bar {
    height: 6px;
    margin-top: 3px;
  }
  .xp {
    height: 3px;
  }
}
@media (pointer: coarse), (max-width: 700px) {
  .skills {
    bottom: max(30px, env(safe-area-inset-bottom));
    gap: 8px;
  }
  .skills kbd {
    display: none;
  }
  .skills button {
    min-width: 0;
    width: clamp(46px, 14vw, 66px);
    height: clamp(52px, 15vw, 68px);
    padding: 0;
    font-size: var(--font-size-caption);
    flex-direction: column;
    gap: 2px;
    touch-action: none;
  }
}
@media (pointer: coarse) and (orientation: landscape) {
  .skills {
    left: auto;
    right: 146px;
    bottom: 18px;
    transform: none;
  }
}
</style>
