// @vitest-environment happy-dom
import { createApp, h, nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import BattleHud from '../BattleHud.vue'
import { attacks, Duel, STEP, type Command } from '../duel'
import { battleViewport } from '../framing'
import { ComboPractice, lessons, practiceKeys } from '../practice'

function mountHud(battle: Duel = new Duel()) {
  // Keep the rival stationary so each test can choose its range and timing.
  battle.mind.update = () => {}
  const frame = ref(0)
  const use = vi.fn((id:Command) => battle.command(id))
  const block = vi.fn((held:boolean) => { battle.input.guard=held })
  const steer = vi.fn((side:number,forward:number) => { Object.assign(battle.input,{side,forward}) })
  const viewport = vi.fn()
  const app = createApp(() => h(BattleHud, {
    battle,frame:frame.value,notice:'',hurt:false,onUse:use,onSteer:steer,onBlock:block,onViewport:viewport,
  }))
  const root = document.createElement('div')
  app.mount(root)
  const button = (name:string) => root.querySelector<HTMLElement>('.'+name)!
  function touch(target:string,id:number,type='pointerdown',x=50,y=50) {
    const element = button(target)
    element.setPointerCapture = vi.fn()
    element.dispatchEvent(new PointerEvent(type, {
      pointerType:'touch',pointerId:id,clientX:x,clientY:y,button:0,bubbles:true,cancelable:true,
    }))
  }
  async function advance(steps:number) {
    for(let i=0;i<steps;i++)battle.tick()
    frame.value++
    await nextTick()
  }
  return {app,battle,advance,use,block,steer,button,touch,viewport}
}

it('短横屏隐藏摇杆时改用玩家血条与键位边界，普通桌面恢复原镜头', async () => {
  let resize!: () => void
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver',class {
    constructor(measure: () => void) { resize = measure }
    observe() {}
    disconnect = disconnect
  })
  const {app,button,viewport,advance} = mountHud()
  function layout(selector:string, values:Record<string,number>) {
    for(const [key,value] of Object.entries(values)) {
      Object.defineProperty(button(selector),key,{configurable:true,value})
    }
  }
  try {
    layout('battle-hud',{clientWidth:861,clientHeight:390})
    layout('foe',{offsetTop:18,offsetHeight:67})
    layout('hero',{offsetLeft:37,offsetWidth:207,offsetTop:300})
    layout('skills',{offsetTop:311,offsetLeft:536})
    layout('dash kbd',{offsetTop:-22})
    resize()
    expect(viewport).toHaveBeenLastCalledWith(battleViewport(861,390,85,289,244,536))
    viewport.mockClear()
    await advance(18)
    expect(viewport).not.toHaveBeenCalled()
    layout('battle-hud',{clientWidth:1280,clientHeight:720})
    layout('foe',{offsetTop:27})
    resize()
    expect(viewport).toHaveBeenLastCalledWith(undefined)
  } finally {
    app.unmount()
    vi.unstubAllGlobals()
  }
  expect(disconnect).toHaveBeenCalledOnce()
})

it('千刃归月首击触发狂怒时，状态与敌名同排，架势条仍是取景区上方的最后一行', async () => {
  const {app,battle,advance,button} = mountHud()
  try {
    const foe = button('foe')
    const legend = button('foe .legend')
    const posture = button('foe .posture')
    expect(foe.querySelector('[role="status"]')).toBeNull()
    battle.rival.hp = battle.rival.maxHp / 2 + 1
    battle.energy = 100
    battle.command('storm')
    await advance(Math.ceil(attacks.storm.beats[0] / STEP) + 1)
    expect(battle.enraged).toBe(true)
    expect(legend.textContent).toContain('鬼将 · 赤角')
    expect(legend.querySelector('[role="status"]')?.textContent).toBe('狂怒')
    expect(foe.lastElementChild).toBe(posture)
  } finally {
    app.unmount()
  }
})

it('摇杆与格挡各自跟踪触点，移出、抬起或系统取消不会卡住移动或提前松开格挡', () => {
  const {app,battle,touch,block,use,button} = mountHud()
  try {
    button('stick').getBoundingClientRect = () => new DOMRect(0,0,100,100)
    touch('stick',1,'pointerdown',50,10)
    touch('guard',2)
    touch('stick',3,'pointerdown',98,50)
    touch('stick',3,'lostpointercapture')
    expect(battle.input).toMatchObject({side:0,forward:1,guard:true})
    touch('guard',4)
    touch('guard',2,'lostpointercapture')
    expect(battle.input.guard).toBe(true)
    expect(use).toHaveBeenCalledExactlyOnceWith('guard')
    touch('stick',1,'pointermove',80,10)
    expect(battle.input).toMatchObject({side:.6,forward:.8})
    touch('stick',1,'pointercancel')
    expect(battle.input).toEqual({side:0,forward:0,guard:true})
    touch('guard',4,'pointerup')
    touch('guard',4,'lostpointercapture')
    expect(battle.input.guard).toBe(false)
    expect(block.mock.calls).toEqual([[true],[false]])
  } finally {
    app.unmount()
  }
})

it.each(lessons)('$name · 演练每一步的键位与招式名成组，倒计时环独立显示', async lesson => {
  const session = new ComboPractice(lesson)
  const {app,touch,button,advance} = mountHud(session)
  try {
    for (const [index, step] of lesson.steps.entries()) {
      const key = practiceKeys[step.action]
      const target = button('linked')
      expect(target).toBe(button(step.action))
      expect(target.getAttribute('aria-keyshortcuts')).toBe(key)
      expect(button('linked .skill-caption kbd').textContent).toBe(key)
      expect(button('linked .skill-caption .skill-name').textContent).toBe(step.move==='cut'?'斩击':step.name)
      expect(button('linked .badge .link-ring')).toBeTruthy()
      expect(button('linked .badge kbd')).toBeNull()
      touch(step.action,index+1)
      for(let i=0;i<120 && session.hits===index;i++) session.tick()
      await advance(0)
      expect(session.hits).toBe(index+1)
    }
    expect(session.result).toBe('连招完成')
    expect(button('link-ring')).toBeNull()
  } finally {
    app.unmount()
  }
})

it('普通三连斩按衔接窗口依次提示二式、终式，倒计时环随窗口收缩', async () => {
  const {app,battle,touch,button,advance} = mountHud()
  const strike = button('strike')
  const angle = () => parseFloat(button('strike .link-ring').style.getPropertyValue('--remaining'))
  try {
    battle.rival.z = battle.player.z-2
    touch('strike',1)
    await advance(15)
    expect(button('linked')).toBeNull()
    await advance(10)
    expect(battle.combo).toBe(1)
    expect(battle.returnWindow).toBeGreaterThan(.99)
    expect(button('strike.linked')).toBe(strike)
    expect(strike.getAttribute('aria-label')).toBe('二式 · 斩击')
    expect(strike.getAttribute('aria-keyshortcuts')).toBe('J')
    expect(button('evade').getAttribute('aria-keyshortcuts')).toBe('Space')
    expect(button('strike .skill-name').textContent).toBe('二式')
    const initial = angle()
    expect(initial).toBeCloseTo(battle.returnWindow*360)
    await advance(40)
    expect(battle.player.move).toBe('idle')
    expect(angle()).toBeLessThan(initial)
    expect(angle()).toBeCloseTo(battle.returnWindow*360)

    touch('strike',2)
    await advance(1)
    expect(battle.player.move).toBe('return')
    expect(button('link-ring')).toBeNull()
    await advance(24)
    expect(battle.combo).toBe(2)
    expect(button('strike.linked .skill-name').textContent).toBe('终式')
    expect(angle()).toBeCloseTo(battle.finishWindow*360)
    touch('strike',3)
    await advance(20)
    expect(battle.player.move).toBe('finish')
    expect(button('linked')).toBeNull()
    expect(strike.getAttribute('aria-label')).toBe('斩击')
    await advance(40)
    expect(battle.bestCombo).toBe(3)
  } finally {
    app.unmount()
  }
})

it.each(['超时','受击','切换焚山斩'])('%s后立即撤下二式提示和倒计时环', async reason => {
  const {app,battle,touch,button,advance} = mountHud()
  try {
    battle.rival.z = battle.player.z-2
    touch('strike',1)
    await advance(65)
    expect(button('strike.linked .link-ring')).toBeTruthy()
    if(reason==='超时'){
      await advance(Math.floor(battle.chainTime/STEP))
      expect(button('strike.linked .link-ring')).toBeTruthy()
    }else if(reason==='受击'){
      battle.rival.enter('slash')
      battle.rival.time=attacks.slash.beats[0]-STEP
    }else touch('cleave',2)
    await advance(1)
    expect(battle.returnWindow).toBe(0)
    expect(button('linked')).toBeNull()
    expect(button('link-ring')).toBeNull()
    expect(button('strike .skill-name').textContent).toBe('斩击')
  } finally {
    app.unmount()
  }
})

it.each(['挥空','被挡'])('普通斩击%s后仍可接二式，不触发流光突派生', async result => {
  const {app,battle,touch,button,advance} = mountHud()
  try {
    if(result==='被挡'){
      battle.rival.z=battle.player.z-2
      battle.rival.enter('guard',2)
    }
    touch('strike',1)
    await advance(25)
    expect(battle.combo).toBe(0)
    expect(button('strike.linked .skill-name').textContent).toBe('二式')
    expect(button('cleave.linked')).toBeNull()
    touch('strike',2)
    await advance(20)
    expect(battle.player.move).toBe('return')
  } finally {
    app.unmount()
  }
})

it.each(['strike', 'cleave'] as const)('触屏派生 %s · 命中亮键、切招后同步键名和冷却', async action => {
  const {app,touch,button,advance} = mountHud()
  try {
    touch('dash',1)
    await advance(25)
    expect(button('linked')).toBeNull()
    await advance(6)
    expect(button('strike.linked .skill-name').textContent).toBe('回风斩')
    expect(button('cleave.linked .skill-name').textContent).toBe('流火坠')
    expect(button('chain-meter').querySelectorAll('.on')).toHaveLength(1)
    const target=button(action)
    touch(action,2)
    await advance(22)
    expect(button('linked')).toBeNull()
    expect(button(action+'.active')).toBe(target)
    expect(button(action+' .skill-name').textContent).toBe(action==='strike'?'回风斩':'流火坠')
    expect(button('cleave').getAttribute('aria-disabled')).toBe(String(action==='cleave'))
    if(action==='strike'){
      expect(button('chain-meter').querySelectorAll('.on')).toHaveLength(2)
      await advance(25)
      expect(button('strike.linked .skill-name').textContent).toBe('终式')
    }else{
      expect(button('chain-meter')).toBeNull()
    }
    await advance(130)
    expect(button('strike .skill-name').textContent).toBe('斩击')
    expect(button('cleave .skill-name').textContent).toBe('焚山斩')
  } finally {
    app.unmount()
  }
})

it('焚山斩冷却时只显示可接的回风斩，窗口关闭后恢复键名', async () => {
  const {app,battle,touch,button,advance} = mountHud()
  try {
    battle.cooldown.cleave=2
    touch('dash',1)
    await advance(55)
    expect(button('strike .link-ring')).toBeTruthy()
    expect(button('cleave .link-ring')).toBeNull()
    expect(button('cleave .skill-name').textContent).toBe('焚山斩')
    await advance(80)
    expect(button('linked')).toBeNull()
    expect(button('strike .skill-name').textContent).toBe('斩击')
  } finally {
    app.unmount()
  }
})

it('按下只出招一次，斩击键同步三连段，切换技能后高亮和冷却跟随实际招式', async () => {
  const {app,battle,touch,button,advance,use} = mountHud()
  try {
    touch('strike',1)
    button('strike').dispatchEvent(new MouseEvent('click',{detail:1}))
    expect(use).toHaveBeenCalledExactlyOnceWith('strike')
    for (const move of ['cut','return','finish','dash'] as const) {
      if(move!=='cut')touch(move==='dash'?'dash':'strike',2)
      await advance(1)
      expect(battle.player.move).toBe(move)
      expect(button('strike').classList.contains('active')).toBe(move!=='dash')
      if(move==='dash') {
        expect(button('dash').classList.contains('active')).toBe(true)
        expect(button('dash').getAttribute('aria-disabled')).toBe('true')
      }
      for(let i=0;i<(move==='finish'?82:38);i++)battle.tick()
    }
  } finally {
    app.unmount()
  }
})
