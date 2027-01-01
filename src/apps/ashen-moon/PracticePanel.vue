<script setup lang="ts">
import { computed } from 'vue'
import { Check, ChevronLeft, ChevronRight, Play, RotateCcw, Sword } from '@lucide/vue'
import { practiceKeys, type ComboPractice } from './practice'

const props=defineProps<{session:ComboPractice; frame:number}>()
defineEmits<{switch:[delta:number]; restart:[demo:boolean]}>()

const steps=computed(()=>{
  void props.frame
  const d=props.session
  return d.lesson.steps.map(({name,action},i)=>{
    const current=!d.result&&i===d.hits
    return {
      name,key:practiceKeys[action],done:i<d.hits,current,
      pressed:current&&(d.attacking||d.bufferedCommand===action),
    }
  })
})
</script>

<template>
  <section class="lesson" aria-label="连招演练">
    <div class="lesson-title">
      <button aria-label="上一组连招" @click="$emit('switch',-1)"><ChevronLeft :size="19"/></button>
      <h2>{{session.lesson.name}}</h2>
      <button aria-label="下一组连招" @click="$emit('switch',1)"><ChevronRight :size="19"/></button>
    </div>
    <ol class="lesson-steps" aria-label="连招顺序">
      <li v-for="step in steps" :key="step.name" :class="{done:step.done,pressed:step.pressed}"
        :aria-current="step.current?'step':undefined">
        <kbd>{{step.key}}</kbd>{{step.name}}
        <Check v-if="step.done" :size="13" aria-label="已命中"/>
      </li>
    </ol>
    <div class="lesson-status" role="status" :class="{success:session.result&&session.hits===steps.length}">
      <template v-if="session.result">{{session.result}}
        <span v-if="session.hits===steps.length">{{session.hits}} 连击 · {{session.rival.maxHp-session.rival.hp}} 伤害</span>
      </template>
      <template v-else-if="session.demo">演示中 · 0.5×</template>
    </div>
  </section>
  <div class="lesson-tools">
    <button class="demo" @click="$emit('restart',true)"><Play :size="16"/>慢放演示</button>
    <button class="retry" @click="$emit('restart',false)">
      <component :is="session.demo?Sword:RotateCcw" :size="16"/>{{session.demo?'亲自练习':'重练'}}
    </button>
  </div>
</template>
