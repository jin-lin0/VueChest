<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, useTemplateRef } from 'vue'
import {
  BookOpen, ChevronLeft, ChevronRight, Maximize, Minimize, Pause, Play,
  RotateCcw, Sword, Swords, Volume2, VolumeX,
} from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import { useToast } from '@/composables/useToast'
import { recordGameResult } from '../game-center/profile'
import { useGameBack } from '../game-center/useGameBack'
import { difficulties, Duel, followUps, STEP, type Command, type Difficulty, type DuelEvent } from './duel'
import { FINALE_DURATION } from './finale'
import { ComboPractice, isPracticeKey, lessons, type Lesson } from './practice'
import PracticePanel from './PracticePanel.vue'
import { createStage } from './stage'
import { soundEffects } from './sound'
import BattleHud from './BattleHud.vue'
import './moon.css'

defineOptions({name:'AshenMoon'})
type Screen='menu'|'battle'|'pause'|'finish'|'result'
const screen=ref<Screen>('menu')
const canvas=ref<HTMLCanvasElement>()
const hud=useTemplateRef('hud')
const level=ref<Difficulty>(1)
const battle=shallowRef(new Duel())
const practice=computed(()=>battle.value instanceof ComboPractice ? battle.value : undefined)
const frame=ref(0)
const notice=ref('')
const hurt=ref(false)
const sound=ref(true)
const full=ref(false)
const canFull=document.fullscreenEnabled
const manual=ref(false)
const failure=ref(false)
const ready=ref(false)
const saveFailed=ref(false)
const inBattle=computed(()=>screen.value==='battle')
const goBack=useGameBack()
const { addToast }=useToast()
const audio=soundEffects()
const keys=new Set<string>()
const bindings:Record<string,Command>={
  KeyJ:'strike',KeyK:'guard',KeyQ:'dash',KeyE:'cleave',KeyR:'storm',Space:'evade',
}
const moves=[
  ['W A S D','移动','绕敌走位'],
  ['J · 左键','斩击','J 连按三段'],
  ['K · 右键','格挡','受击前格挡可弹反'],
  ['空格','闪避','避开红色危招'],
  ['Q','流光突','突进穿袭'],
  ['E','焚山斩','跃斩破势'],
  ['R','千刃归月','满气释放五段斩'],
]
const combos=[
  ['Q → J',followUps.strike.name,'斩击 · 再按接终式'],
  ['Q → E',followUps.cleave.name,'焚山斩 · 快速破势'],
]
let stage:ReturnType<typeof createStage>|undefined
let handle=0,previous=0,accumulator=0,ending=0,noticeTime=0,hurtTime=0
let stickX=0,stickY=0,holding=false,snap=true

function clearInput(){
  keys.clear()
  stickX=stickY=0
  holding=false
  battle.value.release()
}
function reset(next = new Duel(level.value)){
  clearInput()
  stage?.clear()
  battle.value=next
  notice.value=''
  hurt.value=false
  saveFailed.value=false
  ending=noticeTime=hurtTime=accumulator=0
  snap=true
}
function start(session?:ComboPractice){
  if(!ready.value)return
  reset(session)
  screen.value='battle'
  audio.enable(sound.value)
  canvas.value?.focus({preventScroll:true})
}
function train(lesson:Lesson=lessons[0],demo=false){
  start(new ComboPractice(lesson,demo))
}
function switchLesson(delta:number){
  if(!practice.value)return
  const i=lessons.indexOf(practice.value.lesson)
  train(lessons[(i+delta+lessons.length)%lessons.length])
}
function menu(){
  reset()
  screen.value='menu'
}
function pause(){
  if(!inBattle.value)return
  clearInput()
  screen.value='pause'
  audio.enable(false)
}
function resume(){
  screen.value='battle'
  audio.enable(sound.value)
  canvas.value?.focus({preventScroll:true})
}
function cycle(delta:number){
  level.value=((level.value+delta+3)%3) as Difficulty
}
function toggleSound(){
  sound.value=!sound.value
  audio.enable(sound.value&&screen.value!=='pause')
}
async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{
    addToast('warning','浏览器未允许切换全屏')
  }
}
function changeFull(){full.value=!!document.fullscreenElement}
function announce(text:string,duration=.8){
  notice.value=text
  noticeTime=duration
}
function respond(e:DuelEvent){
  stage?.play(e)
  if(sound.value)audio.play(e)
  if(e.effect==='parry')announce('弹反')
  else if(e.effect==='dodge')announce('绝闪')
  else if(e.effect==='break')announce(e.enemy?'破势':'失衡')
  else if(e.effect==='cast'&&e.move==='cut')announce('一式',.42)
  else if(e.effect==='cast'&&e.move==='return')announce('二式',.42)
  else if(e.effect==='cast'&&e.move==='finish')announce('终式',.52)
  else if(e.effect==='cast'&&e.move===followUps.strike.move)announce(followUps.strike.name,.55)
  else if(e.effect==='cast'&&e.move===followUps.cleave.move)announce(followUps.cleave.name,.75)
  else if(e.effect==='cast'&&e.move==='storm')announce('千刃归月')
  else if(e.effect==='hit'&&e.enemy){hurt.value=true;hurtTime=.2}
}
function settle(d:Duel){
  clearInput()
  screen.value='finish'
  try{
    recordGameResult('ashen-moon',{
      won:d.outcome==='won',score:d.score,duration:Math.round(d.elapsed*10)/10,
      metadata:{difficulty:d.level.name,parries:d.parries,combo:d.bestCombo,dodges:d.dodges},
    })
  }catch{saveFailed.value=true}
}

function use(action:Command){
  if(!inBattle.value)return
  const session=practice.value
  if(session){
    if(!isPracticeKey(action))return
    if(session.demo||session.result)train(session.lesson)
  }
  if(!battle.value.command(action)&&action==='storm')announce('气未满',.55)
}
function keydown(e:KeyboardEvent){
  if(manual.value||e.altKey||e.ctrlKey||e.metaKey)return
  const key=e.code
  if(key==='Escape'){
    if(e.repeat)return
    if(inBattle.value)pause()
    else if(screen.value==='pause')resume()
    return
  }
  if(!inBattle.value){
    if(screen.value==='menu'&&key==='ArrowLeft')cycle(-1)
    if(screen.value==='menu'&&key==='ArrowRight')cycle(1)
    if(key==='Enter'&&!e.repeat&&!(e.target instanceof HTMLButtonElement)){
      if(screen.value==='menu'||screen.value==='result')start()
      else if(screen.value==='pause')resume()
    }
    return
  }
  if(practice.value&&(key==='ArrowLeft'||key==='ArrowRight')){
    e.preventDefault()
    if(!e.repeat)switchLesson(key==='ArrowLeft'?-1:1)
    return
  }
  if(!(key in bindings)&&!['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight'].includes(key))return
  e.preventDefault()
  keys.add(key)
  if(!e.repeat&&bindings[key])use(bindings[key])
}
function keyup(e:KeyboardEvent){keys.delete(e.code)}
function pointer(e:PointerEvent){
  if(!inBattle.value||e.pointerType==='touch')return
  if(practice.value&&e.button!==0)return
  canvas.value?.setPointerCapture(e.pointerId)
  if(e.button===2){ holding=true;use('guard') }
  if(e.button===0)use('strike')
}
function visibility(){if(document.hidden)pause()}
function lost(e:Event){
  e.preventDefault()
  pause()
  failure.value=true
  ready.value=false
}
function redraw(){
  if(!stage||!ready.value||document.hidden)return
  // The canvas observer may fire before the HUD's own layout observer.
  hud.value?.measure()
  stage.render(battle.value,screen.value==='menu',0,ending,snap)
  snap=false
}
function init(){
  stage?.dispose()
  try{
    stage=createStage(canvas.value!,redraw)
    snap=true
    stage.render(battle.value,screen.value==='menu',0,ending,true)
    ready.value=true
    failure.value=false
  }catch{
    ready.value=false
    failure.value=true
  }
}
const down=(a:string,b:string)=>Number(keys.has(a)||keys.has(b))
function loop(now:number){
  handle=requestAnimationFrame(loop)
  const dt=Math.min((now-previous)/1000,.1)
  previous=now
  if(!stage||!ready.value||document.hidden)return
  const stopped=manual.value||screen.value==='pause'||screen.value==='result'
  if(stopped&&!snap&&!stage.needsResize())return
  const d=battle.value
  if(inBattle.value){
    if(!practice.value){
      d.input.forward=stickY+down('KeyW','ArrowUp')-down('KeyS','ArrowDown')
      d.input.side=stickX+down('KeyD','ArrowRight')-down('KeyA','ArrowLeft')
      d.input.guard=holding||keys.has('KeyK')
    }
    accumulator+=dt*(practice.value?.speed??1)
    while(accumulator>=STEP&&!d.outcome){
      d.tick()
      accumulator-=STEP
    }
    for(const event of d.events)respond(event)
    d.events.length=0
    frame.value++
    if((noticeTime-=dt)<=0)notice.value=''
    if((hurtTime-=dt)<=0)hurt.value=false
    if(d.outcome&&!practice.value)settle(d)
  }else if(screen.value==='finish'){
    ending+=dt
    if(ending>=FINALE_DURATION)screen.value='result'
  }
  stage.render(d,screen.value==='menu',stopped?0:dt,ending,snap)
  snap=false
}
onMounted(()=>{
  init()
  handle=requestAnimationFrame(loop)
  window.addEventListener('keydown',keydown)
  window.addEventListener('keyup',keyup)
  window.addEventListener('blur',pause)
  document.addEventListener('visibilitychange',visibility)
  document.addEventListener('fullscreenchange',changeFull)
})
onUnmounted(()=>{
  cancelAnimationFrame(handle)
  stage?.dispose()
  audio.dispose()
  window.removeEventListener('keydown',keydown)
  window.removeEventListener('keyup',keyup)
  window.removeEventListener('blur',pause)
  document.removeEventListener('visibilitychange',visibility)
  document.removeEventListener('fullscreenchange',changeFull)
})
</script>

<template>
  <div class="ashen" :class="[screen,{practice:practice&&inBattle}]" @contextmenu.prevent>
    <canvas ref="canvas" tabindex="-1" aria-label="烬月 · 望月台" @pointerdown="pointer"
      @lostpointercapture="holding=false" @webglcontextlost="lost" @webglcontextrestored="init"/>
    <div class="shade"/>
    <header v-if="screen!=='finish'">
      <button v-if="screen==='menu'||failure" class="back" @click="goBack"><ChevronLeft :size="20"/>返回</button>
      <button v-else-if="practice&&inBattle" class="back" @click="menu"><ChevronLeft :size="20"/>返回</button>
      <div class="tools">
        <button :aria-label="sound?'关闭音效':'开启音效'" :title="sound?'关闭音效':'开启音效'" @click="toggleSound">
          <component :is="sound?Volume2:VolumeX"/>
        </button>
        <button v-if="canFull" :aria-label="full?'退出全屏':'全屏'" :title="full?'退出全屏':'全屏'" @click="fullscreen">
          <component :is="full?Minimize:Maximize"/>
        </button>
        <button v-if="inBattle" aria-label="暂停" title="暂停" @click="pause"><Pause/></button>
      </div>
    </header>
    <div v-if="failure" class="interlude">
      <h2>无法启动 WebGL 2</h2>
      <button class="primary" @click="init">重试</button>
    </div>
    <template v-else-if="screen==='menu'">
      <div class="opening">
        <h1 class="title" aria-label="烬月">烬月</h1>
        <div class="english"><i/>ASHEN MOON<i/></div>
        <div class="choices">
          <div class="difficulty" aria-label="对手难度">
            <button aria-label="降低难度" @click="cycle(-1)"><ChevronLeft/></button>
            <span><small>难度</small>{{difficulties[level].name}}</span>
            <button aria-label="提高难度" @click="cycle(1)"><ChevronRight/></button>
          </div>
          <button class="primary" :disabled="!ready" @click="start()"><Swords :size="22"/>{{ready?'开始对决':'入场中'}}</button>
          <div class="study">
            <button class="book train" :disabled="!ready" @click="train()"><Sword :size="17"/>连招演练</button>
            <button class="book" @click="manual=true"><BookOpen :size="17"/>招式谱</button>
          </div>
        </div>
      </div>
      <div class="location"><i/>寒山 · 望月台</div>
    </template>
    <template v-else-if="inBattle||screen==='pause'">
      <!-- Measure the new layout on paused rotations. Remount to drop captured touches. -->
      <BattleHud v-if="inBattle||!practice" :key="screen" ref="hud" :inert="!inBattle"
        :battle="battle" :frame="frame" :notice="notice" :hurt="hurt"
        @viewport="stage?.setViewport($event)"
        @use="use" @block="holding=$event" @steer="(x,y)=>{stickX=x;stickY=y}"/>
      <PracticePanel v-if="practice&&inBattle" :session="practice" :frame="frame" @switch="switchLesson"
        @restart="train(practice.lesson,$event)"/>
      <div v-if="screen==='pause'" class="interlude">
        <div class="english"><i/>ASHEN MOON<i/></div>
        <h2>暂 歇</h2>
        <button class="primary" @click="resume"><Play :size="20"/>继续对决</button>
        <button class="book" @click="manual=true"><BookOpen :size="17"/>招式谱</button>
        <button class="book" @click="menu">返回主界面</button>
      </div>
    </template>
    <div v-else-if="screen==='result'" class="interlude">
      <div class="english"><i/>{{battle.level.name}}<i/></div>
      <h2 :class="{lost:battle.outcome==='lost'}">{{battle.outcome==='won'?'胜 利':'惜 败'}}</h2>
      <div class="tally">
        <span>得分<b>{{battle.score}}</b></span>
        <span>用时<b>{{battle.elapsed.toFixed(1)}}s</b></span>
        <span>弹反<b>{{battle.parries}}</b></span>
        <span>最高连击<b>{{battle.bestCombo}}</b></span>
      </div>
      <small v-if="saveFailed">本局战绩未保存</small>
      <button class="primary" @click="start()"><RotateCcw :size="20"/>再战一场</button>
      <button class="book" @click="menu">返回主界面</button>
    </div>
    <Modal v-model:open="manual" title="招式谱" :icon="BookOpen" dark class="moon-manual" :width="440">
      <div v-for="([key,name,detail]) in moves" :key="name" class="move-row">
        <kbd>{{key}}</kbd><strong>{{name}}</strong><span>{{detail}}</span>
      </div>
      <h3>连招 · 流光突命中后</h3>
      <div v-for="([key,name,detail]) in combos" :key="name" class="move-row">
        <kbd>{{key}}</kbd><strong>{{name}}</strong><span>{{detail}}</span>
      </div>
    </Modal>
  </div>
</template>
