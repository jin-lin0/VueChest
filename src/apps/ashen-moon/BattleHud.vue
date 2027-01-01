<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { Flame, Orbit, Shield, Sword, Wind, Zap } from '@lucide/vue'
import { cooldowns, followUps, isCleave, strikeStep, type Command, type Duel } from './duel'
import { ComboPractice, isPracticeKey, practiceKeys } from './practice'
import { battleViewport } from './framing'
defineOptions({name:'MoonBattleHud'})
const props=defineProps<{battle:Duel; frame:number; notice:string; hurt:boolean}>()
const emit=defineEmits<{
  use:[action:Command]
  block:[active:boolean]
  steer:[side:number,forward:number]
  viewport:[area:ReturnType<typeof battleViewport>]
}>()
const hud=useTemplateRef('hud')
const foe=useTemplateRef('foe')
const hero=useTemplateRef('hero')
const joystick=useTemplateRef('joystick')
const skillsBar=useTemplateRef('skillsBar')
let observer:ResizeObserver | undefined
let measure:(()=>void) | undefined
defineExpose({measure:()=>measure?.()})
onMounted(()=>{
  const panel=hud.value, enemy=foe.value, player=hero.value, pad=joystick.value, bar=skillsBar.value
  if(!panel||!enemy||!player||!pad||!bar)return
  // On short desktop windows the player gauges replace the stick and
  // the shortcut labels sit above the skill icons.
  const key=bar.querySelector('kbd')
  measure=()=>{
    const touch=pad.offsetWidth>0
    const left=touch ? pad : player
    const skillsTop=bar.offsetTop+(key?.offsetTop??0)
    emit('viewport',battleViewport(
      panel.clientWidth,panel.clientHeight,enemy.offsetTop+enemy.offsetHeight,
      Math.min(left.offsetTop,skillsTop),left.offsetLeft+left.offsetWidth,bar.offsetLeft,touch,
    ))
  }
  observer=new ResizeObserver(measure)
  for(const element of [panel,enemy,player,pad,bar])observer.observe(element)
  measure()
})
onUnmounted(()=>observer?.disconnect())
const actions=[
  {id:'dash',key:practiceKeys.dash,name:'流光突',icon:Zap},
  {id:'cleave',key:practiceKeys.cleave,name:'焚山斩',icon:Flame},
  {id:'storm',key:'R',name:'千刃归月',icon:Orbit},
  {id:'evade',key:'空格',name:'闪避',icon:Wind},
  {id:'guard',key:'K',name:'格挡',icon:Shield},
  {id:'strike',key:practiceKeys.strike,name:'斩击',icon:Sword},
] as const
const practice=computed(()=>props.battle instanceof ComboPractice ? props.battle : undefined)
const controls=computed(()=>practice.value ? actions.filter(a=>isPracticeKey(a.id)) : actions)
const skills=computed(()=>{
  // The simulation is intentionally not a Vue proxy.
  const d=props.battle
  void props.frame
  const move=d.player.move
  const session=practice.value
  return controls.value.map(a=>{
    const cd=session?.result||a.id==='guard'||a.id==='strike'||a.id==='storm'?0:d.cooldown[a.id]
    const cover=a.id==='storm'?1-d.energy/100:cd?cd/cooldowns[a.id as keyof typeof cooldowns]:0
    const active=a.id==='strike' ? strikeStep(move)>0 : a.id==='cleave' ? isCleave(move) : move===a.id
    const follow=a.id==='strike'||a.id==='cleave'?followUps[a.id]:undefined
    const second=a.id==='strike'?d.returnWindow:0
    const finish=a.id==='strike'?d.finishWindow:0
    const link=session ? (session.prompt===a.id?session.remaining:0)
      : second||finish||(follow&&!cd?d.dashWindow:0)
    let caption: string=a.name
    if(link&&second) caption='二式'
    else if(link&&finish) caption='终式'
    else if(follow&&((link&&d.dashWindow)||move===follow.move)) caption=follow.name
    return {...a,cd,cover,active,link,caption}
  })
})
const chainStep=computed(()=>{
  void props.frame
  const d=props.battle
  return strikeStep(d.player.move) || (d.dashWindow ? 1 : d.chainTime>0 ? d.chain+1 : 0)
})
const stick=ref({x:0,y:0})
const guarding=new Set<number>()
let pointer:number|undefined
function steer(e:PointerEvent){
  if(e.type==='pointerdown'){
    if(pointer!==undefined)return
    pointer=e.pointerId
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  if(e.pointerId!==pointer)return
  const r=(e.currentTarget as HTMLElement).getBoundingClientRect()
  const x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2
  const scale=Math.max(r.width*.32,Math.hypot(x,y))
  stick.value={x:x/scale,y:y/scale}
  emit('steer',x/scale,-y/scale)
}
function center(e:PointerEvent){
  if(e.pointerId!==pointer)return
  pointer=undefined
  stick.value={x:0,y:0}
  emit('steer',0,0)
}
function press(e:PointerEvent,id:Command){
  if(e.button!==0)return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  if(id==='guard'){
    guarding.add(e.pointerId)
    if(guarding.size>1)return
    emit('block',true)
  }
  emit('use',id)
}
function release(e:PointerEvent){
  if(guarding.delete(e.pointerId)&&!guarding.size)emit('block',false)
}
</script>

<template>
  <div ref="hud" class="battle-hud" :class="{hurt}">
    <template v-if="!practice">
    <section ref="foe" class="foe" aria-label="敌方状态">
      <div class="legend">
        <small v-if="battle.enraged" class="enraged" role="status">狂怒</small>
        <i v-else/>
        鬼将 · 赤角
        <i/>
      </div>
      <div class="gauge health"><span :style="{width:battle.rival.hp/battle.rival.maxHp*100+'%'}"/></div>
      <div class="gauge posture"><span :style="{width:battle.rival.posture+'%'}"/></div>
    </section>
    <div v-if="battle.rival.move==='crush'&&!battle.rival.beat" class="danger">危</div>
    <div v-if="notice" :key="notice" class="notice" role="status">{{ notice }}</div>
    <div v-if="battle.comboTime>0&&battle.combo>1" class="combo"><b>{{ battle.combo }}</b> 连击</div>
    <div v-if="chainStep" class="chain-meter" aria-label="三段连击">
      <i v-for="step in 3" :key="step" :class="{on:step<=chainStep}"/>
    </div>
    <section ref="hero" class="hero" aria-label="玩家状态">
      <div class="legend">行者 <small>{{battle.player.hp}} / {{battle.player.maxHp}}</small></div>
      <div class="gauge health"><span :style="{width:battle.player.hp/battle.player.maxHp*100+'%'}"/></div>
      <div class="gauge posture"><span :style="{width:battle.player.posture+'%'}"/></div>
    </section>
    <div ref="joystick" class="stick" aria-label="移动" @pointerdown.prevent="steer" @pointermove="steer"
      @pointerup="center" @pointercancel="center" @lostpointercapture="center">
      <div :style="{transform:'translate('+stick.x*85+'%,'+stick.y*85+'%)'}"/>
    </div>
    </template>
    <div ref="skillsBar" class="skills">
      <button v-for="a in skills" :key="a.id" :class="[a.id,{ready:a.cover===0,active:a.active,linked:a.link}]"
        :aria-label="a.caption===a.name?a.name:a.caption+' · '+a.name" :aria-keyshortcuts="a.id==='evade'?'Space':a.key"
        :aria-disabled="a.cover>0" @pointerdown.prevent="press($event,a.id)"
        @pointerup="release" @pointercancel="release" @lostpointercapture="release"
        @click="!$event.detail && emit('use',a.id)">
        <span class="badge">
          <component :is="a.icon" :size="23" :stroke-width="1.7"/>
          <i v-if="a.link" class="link-ring" :style="{'--remaining':a.link*360+'deg'}"/>
          <span v-if="a.cover>0" class="cd" :style="{background:'conic-gradient(#030710d9 '+a.cover*360+'deg,transparent 0)'}">
            {{ a.id==='storm'?battle.energy+'%':a.cd.toFixed(1) }}
          </span>
        </span>
        <span class="skill-caption">
          <kbd>{{ a.key }}</kbd>
          <span class="skill-name">{{a.caption}}</span>
        </span>
      </button>
    </div>
  </div>
</template>
