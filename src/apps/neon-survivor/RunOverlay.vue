<script setup lang="ts">
import { computed } from 'vue'
import {
  Volume2,
  VolumeX,
  Shuffle,
  Play,
  RotateCcw,
  House,
  Star,
  Diamond,
  Link2,
  Heart,
} from '@lucide/vue'
import { cores } from './arena'
import { formatTime, icons } from './display'
import type { GameHud } from './types'
import { forge, isWeapon, prices, resonances, type Blueprint, type Upgrade } from './upgrades'

const props = defineProps<{ hud: GameHud; sound: boolean; best: number; discoveries: string[] }>()
defineEmits<{
  choose: [id: Upgrade]
  buy: [item: 'repair' | Blueprint]
  reroll: []
  resume: []
  launch: []
  leave: []
  soundToggle: []
}>()
const titles = { level: '选择强化', beacon: '补给回收', boss: '首领遗物', rift: '裂隙异变' }
const equipped = computed(() => props.hud.inventory.filter((card) => isWeapon(card.id)))
const paused = computed(() => props.hud.phase === 'paused')
const purchased = computed(() => props.hud.inventory.some((card) => card.id === props.hud.stock))
</script>

<template>
  <section class="overlay">
    <main v-if="hud.phase === 'levelup'" class="draft">
      <div class="kicker">LV. {{ hud.level }}</div>
      <h2>{{ titles[hud.reward] }}</h2>
      <div class="equipped" aria-label="已装备武器">
        <span v-for="card in equipped" :key="card.id" :style="{ color: card.color }"
          ><component :is="icons[card.id]" :size="15" />{{ card.title }}
          {{ card.category === '进化' ? '★' : 'Lv.' + card.level }}</span
        >
        <span v-for="index in 3 - equipped.length" :key="index" class="empty">＋</span>
        <span v-for="link in hud.links" :key="link" class="linked" :title="resonances[link].effect">
          <Link2 :size="15" />{{ resonances[link].title }}
        </span>
      </div>
      <div class="choices">
        <button
          v-for="(card, index) in hud.choices"
          :key="card.id"
          class="choice"
          :style="{ '--ink': card.color }"
          @click="$emit('choose', card.id)"
        >
          <span class="meta"
            >{{ card.category
            }}<template v-if="card.category === '模块' || card.category === '武器'">
              · Lv.{{ card.level }}</template
            ><kbd>{{ index + 1 }}</kbd></span
          >
          <span class="icon"
            ><component :is="icons[card.id]" :size="43" :stroke-width="1.65"
          /></span>
          <strong>{{ card.title }}</strong>
          <span class="desc">{{ card.description }}</span>
          <span v-for="link in card.links" :key="link" class="link-preview">
            <b>共鸣 · {{ resonances[link].title }}</b> {{ resonances[link].effect }}
          </span>
          <small v-if="card.synergy">{{ card.synergy }}</small>
        </button>
      </div>
      <div class="market" aria-label="星砂交易">
        <div class="wallet">
          <div class="balance"><Diamond :size="16" />星砂 {{ hud.sand }}</div>
          <div class="health"><Heart :size="13" />{{ Math.ceil(hud.hp) }} / {{ hud.maxHp }}</div>
        </div>
        <button :disabled="!hud.canReroll" @click="$emit('reroll')">
          <Shuffle :size="16" />重抽
          <template v-if="hud.rerolls">×{{ hud.rerolls }}</template>
          <span v-else class="price"><Diamond :size="13" />{{ prices.reroll }}</span>
          <kbd>R</kbd>
        </button>
        <button
          :disabled="hud.sand < prices.repair || hud.hp >= hud.maxHp"
          @click="$emit('buy', 'repair')"
        >
          <Heart :size="16" />修复 +25
          <span class="price"><Diamond :size="13" />{{ prices.repair }}</span>
        </button>
        <button
          v-if="hud.stock"
          class="offer"
          :disabled="purchased || hud.sand < hud.forgePrice"
          @click="$emit('buy', hud.stock)"
        >
          <component :is="icons[hud.stock]" :size="22" />
          <span
            >星铸 · {{ forge[hud.stock].title
            }}<small>{{ forge[hud.stock].description }}</small></span
          >
          <span v-if="purchased" class="price">已装配</span>
          <span v-else class="price"><Diamond :size="13" />{{ hud.forgePrice }}</span>
        </button>
      </div>
    </main>
    <main v-else class="stats">
      <button
        v-if="paused"
        class="sound"
        :aria-label="sound ? '关闭音效' : '开启音效'"
        @click="$emit('soundToggle')"
      >
        <Volume2 v-if="sound" :size="20" /><VolumeX v-else :size="20" />
      </button>
      <div class="kicker">
        {{ paused ? 'PAUSED' : hud.phase === 'victory' ? 'VICTORY' : 'GAME OVER' }}
      </div>
      <h2>{{ paused ? '远征暂停' : hud.phase === 'victory' ? '星渊已平息' : '战机坠毁' }}</h2>
      <div class="numbers">
        <div>
          得分<b>{{ hud.score.toLocaleString() }}</b>
        </div>
        <div>
          击杀<b>{{ hud.kills }}</b>
        </div>
        <div>
          等级<b>{{ hud.level }}</b>
        </div>
        <div>
          存活<b>{{ formatTime(hud.elapsed) }}</b>
        </div>
      </div>
      <div v-if="!paused" class="record">
        <Star :size="14" />最高分 {{ best.toLocaleString() }}
        <span v-if="discoveries.length">新发现 · {{ discoveries.join('、') }}</span>
      </div>
      <div class="summary">
        <b :style="{ color: cores[hud.core].color }">{{ cores[hud.core].title }}核心</b>
        <span>反弹 {{ hud.parries }}</span
        ><span>悬赏 {{ hud.completed }}</span
        ><span>星砂 {{ hud.sand }}</span>
      </div>
      <div class="inventory">
        <div v-for="link in hud.links" :key="link" class="item linked">
          <Link2 :size="20" />
          <div>
            <b>{{ resonances[link].title }} <small>共鸣</small></b>
            <p>{{ resonances[link].effect }}</p>
          </div>
        </div>
        <div
          v-for="card in hud.inventory"
          :key="card.id"
          class="item"
          :style="{ '--ink': card.color }"
        >
          <component :is="icons[card.id]" :size="20" />
          <div>
            <b
              >{{ card.title }}
              <small>{{
                card.id === 'rebirth' && hud.revived
                  ? '已消耗'
                  : card.category === '武器' || card.category === '模块'
                    ? 'Lv.' + card.level
                    : card.category
              }}</small></b
            >
            <p>{{ card.synergy && card.category === '武器' ? card.synergy : card.description }}</p>
          </div>
        </div>
      </div>
      <div v-if="paused" class="keys">
        <span>自动射击</span><span>按住瞄准</span><span>冲刺反弹 <kbd>SPACE</kbd></span
        ><span>过载 <kbd>E</kbd></span>
      </div>
      <div class="actions">
        <button v-if="paused" class="primary" @click="$emit('resume')">
          <Play :size="16" />继续
        </button>
        <button :class="{ primary: !paused }" @click="$emit('launch')">
          <RotateCcw :size="16" />{{ paused ? '重开' : '再来一局' }}
        </button>
        <button @click="$emit('leave')"><House :size="16" />主菜单</button>
      </div>
    </main>
  </section>
</template>

<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  display: flex;
  overflow: auto;
  padding: 24px;
  background: #030916b8;
  backdrop-filter: blur(7px);
  overscroll-behavior: contain;
}
main {
  margin: auto;
  width: min(880px, 100%);
  position: relative;
  text-align: center;
}
.kicker {
  font: 800 var(--font-size-body) var(--digits);
  letter-spacing: 0.2em;
  color: var(--cyan);
}
h2 {
  display: inline-block;
  font-size: clamp(27px, 3.2vw, 44px);
  font-weight: 900;
  letter-spacing: 0.07em;
  transform: skew(-7deg);
  margin: 4px 0 26px;
}
.equipped,
.equipped span {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
}
.equipped {
  flex-wrap: wrap;
  margin: -10px auto 20px;
}
.equipped span {
  min-height: 26px;
  padding: 3px 9px;
  border: 1px solid #b8deff29;
  background: #10203982;
  border-radius: 4px;
  font-size: var(--font-size-meta);
}
.equipped .empty {
  border-style: dashed;
  color: #9baeca;
}
@media (max-height: 540px) {
  .equipped {
    margin: 0 auto 8px;
  }
}
@media (max-width: 520px) {
  .equipped span {
    font-size: var(--font-size-caption);
    padding: 3px 4px;
  }
}
.choices {
  display: flex;
  justify-content: center;
  gap: 16px;
}
.choice {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  overflow: hidden;
  flex: 1;
  max-width: 290px;
  min-height: 314px;
  padding: 20px 20px 24px;
  border-radius: 12px;
  background:
    radial-gradient(
      ellipse at 50% 25%,
      color-mix(in srgb, var(--ink) 15%, transparent),
      transparent 65%
    ),
    linear-gradient(#102039, #091222);
  border: 1px solid color-mix(in srgb, var(--ink) 50%, transparent);
  transition:
    transform 0.15s,
    border-color 0.15s;
}
.choice:hover,
.choice:focus-visible {
  transform: translateY(-5px);
  border-color: var(--ink);
  box-shadow: 0 0 24px color-mix(in srgb, var(--ink) 15%, transparent);
}
.meta {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--font-size-meta);
  color: var(--ink);
  font-weight: 700;
}
.icon {
  width: 82px;
  height: 82px;
  display: grid;
  place-items: center;
  color: var(--ink);
  border: 1px solid color-mix(in srgb, var(--ink) 45%, transparent);
  background: color-mix(in srgb, var(--ink) 8%, transparent);
  border-radius: 50%;
  filter: drop-shadow(0 0 12px color-mix(in srgb, var(--ink) 65%, transparent));
}
.choice strong {
  font-size: var(--font-size-title-lg);
}
.desc {
  font-size: var(--font-size-body);
  color: #d2e1f4;
  line-height: 1.6;
}
.choice small {
  font-size: var(--font-size-meta);
  color: var(--ink);
  margin-top: auto;
}
.linked,
.link-preview {
  --ink: #74ffe4;
  color: var(--ink);
}
.link-preview {
  font-size: var(--font-size-meta);
  padding: 5px 8px;
  border-radius: 5px;
  background: #1f706f47;
}
.summary,
.market,
.balance,
.market button,
.price,
.health {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.summary,
.health {
  font-size: var(--font-size-meta);
}
.summary {
  gap: 16px;
  color: #bed1e9;
  margin-bottom: 12px;
}
.health {
  color: #ff98a5;
  margin-top: 3px;
}
.market {
  margin: 16px auto 0;
  font-size: var(--font-size-control);
  font-weight: 650;
  gap: 10px;
  flex-wrap: wrap;
}
.market button {
  padding: 9px 12px;
  min-height: 46px;
  border-radius: 7px;
  border: 1px solid #526884;
  background: #102039ed;
  white-space: nowrap;
}
.market .offer {
  color: #74ffe4;
  background: #09262beb;
  border-color: #4fcdb598;
  text-align: left;
  white-space: normal;
  gap: 10px;
}
.offer svg {
  flex-shrink: 0;
}
.offer small {
  display: block;
  font-size: var(--font-size-meta);
  font-weight: 500;
  color: #c2dfe5;
}
.market button:disabled {
  cursor: default;
  opacity: 0.68;
}
.market button:enabled:hover {
  border-color: var(--gold);
}
.balance,
.price {
  color: var(--gold);
  gap: 3px;
}
.price {
  margin-left: auto;
  white-space: nowrap;
}
.actions,
.actions button,
.keys,
.record {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}
.actions {
  margin-top: 26px;
}
.actions button,
.sound {
  background: #16243bea;
  border: 1px solid #536681;
  border-radius: 7px;
  padding: 12px 18px;
  font-size: var(--font-size-control);
  font-weight: 650;
}
.actions button:enabled:hover,
.sound:hover {
  border-color: var(--cyan);
  filter: brightness(1.17);
}
.actions button:disabled {
  opacity: 0.5;
  cursor: default;
}
.actions .primary {
  background: var(--gold);
  color: #17130e;
  border-color: var(--gold);
}
.stats {
  width: min(650px, 100%);
  border-top: 2px solid var(--cyan);
  border-radius: 10px;
  background: linear-gradient(#0d223bf5, #081223ed);
  padding: 30px;
}
.stats h2 {
  font-size: var(--font-size-6xl);
  margin-bottom: 20px;
}
.sound {
  position: absolute;
  top: 20px;
  right: 20px;
  padding: 9px;
  line-height: 1;
}
.numbers {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 7px;
  margin-bottom: 15px;
  font-size: var(--font-size-meta);
  color: #a5b8cf;
}
.numbers b {
  display: block;
  color: #fff;
  font-weight: 750;
  font-size: clamp(18px, 2.3vw, 26px);
  line-height: 1.5;
  font-family: var(--digits);
}
.item {
  display: flex;
  align-items: center;
  text-align: left;
  gap: 10px;
  font-size: var(--font-size-body);
}
.inventory {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
  max-height: 34vh;
  overflow: auto;
  padding: 18px 0;
  border-block: 1px solid #89bbf122;
}
.item svg,
.item small {
  color: var(--ink);
  flex-shrink: 0;
}
.item p,
.keys,
.record {
  color: #a1b8d4;
  font-size: var(--font-size-meta);
}
.record {
  color: var(--gold);
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.keys {
  margin-top: 13px;
  gap: 16px;
}
@media (pointer: coarse) {
  kbd,
  .keys {
    display: none;
  }
}
@media (max-width: 670px) {
  .overlay {
    padding: 14px;
  }
  .choices {
    flex-direction: column;
    gap: 11px;
  }
  h2 {
    margin-bottom: 16px;
  }
  .choice {
    display: grid;
    grid-template-columns: 50px 1fr;
    gap: 3px 14px;
    text-align: left;
    padding: 10px 13px;
    width: 100%;
    max-width: none;
    min-height: 106px;
  }
  .icon {
    grid-column: 1;
    grid-row: 1/5;
    width: 50px;
    height: 50px;
  }
  .icon svg {
    width: 27px;
  }
  .meta,
  .choice small,
  .link-preview,
  .desc {
    font-size: var(--font-size-meta);
    grid-column: 2;
  }
  .market {
    gap: 6px;
    margin-top: 12px;
    font-size: var(--font-size-meta);
  }
  .market button {
    padding: 8px;
    min-height: 38px;
    gap: 4px;
    font-size: var(--font-size-meta);
  }
  .market kbd,
  .market button:not(.offer) > svg {
    display: none;
  }
  .market .offer {
    width: 100%;
  }
  .summary {
    gap: 9px;
  }
  .choice strong {
    font-size: var(--font-size-title);
  }
  .stats {
    padding: 20px 12px;
  }
  .stats h2 {
    font-size: var(--font-size-4xl);
  }
  .actions {
    margin-top: 16px;
    gap: 7px;
  }
  .actions button {
    padding: 11px;
    font-size: var(--font-size-body);
    gap: 5px;
  }
  .inventory {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .keys {
    display: none;
  }
  .sound {
    top: 14px;
    right: 14px;
  }
}
@media (max-height: 510px) and (orientation: landscape) {
  .overlay {
    padding: 10px 18px;
  }
  h2,
  .stats h2 {
    margin: 0 0 10px;
    font-size: var(--font-size-title-lg);
  }
  .choice {
    min-height: 185px;
    padding: 10px;
    gap: 4px;
  }
  .choice strong {
    font-size: var(--font-size-title);
  }
  .icon {
    height: 44px;
    width: 44px;
  }
  .icon svg {
    width: 28px;
  }
  .desc,
  .choice small {
    font-size: var(--font-size-meta);
  }
  .actions {
    margin-top: 12px;
  }
  .actions button {
    padding: 9px 14px;
  }
  .stats {
    padding: 10px;
  }
  .inventory {
    max-height: 30vh;
  }
  .keys {
    display: none;
  }
}
</style>
