import { expect, it } from 'vitest'
import { Run } from '../course'
import { instrument } from '../instruments'
import { archFlight, feats, riskLines, streamFlight, streamLevel, streamWidth, streamX, type Direction, type Stage } from '../routes'
import { aerial, railGrab, shoulders, tubeLength, tubes } from '../surf'
import { airReplay, approachReplays, archReplay, carveReplay, dynoReplay, lockReplay, railReplay, replays, ripReplays, riskReplays, rollReplays, spinReplay, streamReplay, tubeReplay, twistReplays } from './replay'
import { skiEntry } from '../physics'

it.each([-1,1])('半周后向 %i 转体，展臂停稳再压水花，入水时只结算一次', direction => {
  const run = new Run(7)
  run.start()
  let wins = 0
  for (const [i,keys] of twistReplays[direction>0 ? 1 : 0].entries()) {
    if (i===120) expect(instrument(run)).toMatchObject({ active:true, action:'转体', prompt:'Space' })
    if (i===156) expect(instrument(run)).toMatchObject({ active:true, action:'展臂', cue:'松开 · 展臂' })
    if (i===240) expect(instrument(run)).toMatchObject({ active:true, action:'压水花' })
    const before = run.twist
    if (run.step(1/60,keys)==='finish') wins++
    if (!wins) expect(run.stylePoints).toBe(0)
    expect(direction*(run.twist-before)).toBeGreaterThanOrEqual(0)
    expect(Math.abs(run.twist-before)).toBeLessThanOrEqual(8.001)
  }
  expect(wins).toBe(1)
  expect(run).toMatchObject({phase:'won',twist:direction*360,twistSpeed:0,twistState:'complete',
    seal:1,feats:1,stylePoints:1450,bonusLabel:'转体·定点压水花'})
})

it.each(['early','short','over','held','repeat','paused','braking','late'])('转体 %s 不补发奖励，也不阻断入水', mode => {
  const run = new Run(7)
  run.start()
  for (const [i,recorded] of ripReplays[0].entries()) {
    const keys = new Set(recorded)
    const start = mode==='early' ? 94 : mode==='late' ? 159 : 120
    const duration = mode==='short' ? 30 : mode==='over' ? 44 : mode==='held' ? 160 : 36
    if (i>=start && i<start+duration && (mode!=='repeat' || i%2===0)) keys.add('Space')
    if (i>=240) keys.delete('Space')
    if (mode==='paused' && i===155 || mode==='braking' && i===160) {
      run.pause()
      run.start()
    }
    run.step(1/60,keys)
  }
  expect(run).toMatchObject({phase:'won',feats:0,stylePoints:0})
  expect(run.twistState).toBe(mode==='early'||mode==='late' ? 'idle' : 'missed')
  expect(Math.abs(run.twistSpeed)).toBeLessThan(.15)
})

it('只转体不压水花时有独立奖励，落点偏出深水区时不计分', () => {
  for (const drift of [false,true]) {
    const run = new Run(7)
    run.start()
    for (const [i,recorded] of twistReplays[1].entries()) {
      const keys = new Set(recorded)
      if (i>=240) keys.delete('Space')
      if (drift) keys.add('ArrowUp')
      run.step(1/60,keys)
    }
    expect(run.twistState).toBe('complete')
    if (drift) expect(run).toMatchObject({phase:'lost',failure:'偏离深水区',stylePoints:0})
    else expect(run).toMatchObject({phase:'won',stylePoints:600,bonusLabel:'转体一周'})
  }
})

it.each([0,1])('跳水路线 %i 可以重新收臂压水花，命中靶心只结算一次', route => {
  const run = new Run(7)
  run.start()
  let wins = 0
  for (const [i,input] of ripReplays[route].entries()) {
    if (i===240) expect(instrument(run)).toMatchObject({ active:true, action:'压水花', prompt:'Space' })
    if (run.step(1/60,input)==='finish') wins++
  }
  expect(wins).toBe(1)
  expect(run).toMatchObject({phase:'won',seal:1,feats:1,risks:route,links:route,
    bonusLabel: route ? '连招·一周半·定点压水花' : '定点压水花',
    stylePoints: route ? 450+1150*2+300 : 850})
})

it.each(['early','held','released','late','oblique','paused'])('跳水 %s 能正常过关但不奖励压水花', mode => {
  const run = new Run(7)
  run.start()
  for (const [i,recorded] of ripReplays[0].entries()) {
    const keys = new Set(recorded)
    if (mode==='early' && i>=213 || mode==='held' && i>81) keys.add('Space')
    if (mode==='released' && i>261 || mode==='late' && i>=240 && i<261 ||
      mode==='oblique' && i>=81 && i<87) keys.delete('Space')
    if (mode==='paused' && i===259) {
      run.pause()
      run.start()
    }
    run.step(1/60,keys)
  }
  expect(run).toMatchObject({phase:'won',feats:0,stylePoints:0})
})

it.each([0,1,2,3,4,5,6,7] as const)('第 %i 项可满防护穿过全部险线和常规目标', stage => {
  const run = new Run(stage)
  run.start()
  let cues = 0
  for (const keys of riskReplays[stage]) {
    for (let i=0; i<12; i++) {
      if (instrument(run).line) cues++
      const before = run.risks
      const event = run.step(1/60,keys)
      if (run.risks > before) {
        expect(event).toBe('skill')
        expect(run.bonusLabel).toBe('险线')
        expect(run.bonusValue).toBe(450*Math.min(run.streak,4) + (stage===6 ? 250 : 0))
      }
    }
  }
  expect(cues).toBeGreaterThan(0)
  expect(run).toMatchObject({
    phase: 'won', hull: 3, risks: riskLines[stage].length, passed: run.chapter.marks.length,
  })
  expect(run.risk).toBeUndefined()
  expect(run.links).toBeGreaterThan(0)
  expect(run.links).toBeLessThanOrEqual(run.risks)
})

it('撞击保护期内穿过险线不得分，也不能在越线后补领', () => {
  const run = new Run()
  run.start()
  run.meters = run.risk.at-.05
  run.x = run.risk.x
  run.immunity = .1
  for (let i=0; i<12; i++) run.step(1/60,new Set())
  expect(run.risks).toBe(0)
  expect(run.risk).toBe(riskLines[0][1])
})

it('四次蹬跃均可飞抓外侧岩台再接精准抓握，起跳和扣紧的提示对应实际按键', () => {
  const run = new Run(6)
  run.start()
  let kicks = 0, catches = 0
  for (const keys of dynoReplay) for (let i=0;i<12;i++) {
    const hud = instrument(run)
    const mark = run.risk
    const event = run.step(1/60,keys)
    if (event==='jump') {
      expect(hud).toMatchObject({prompt:'Space',active:true})
      expect(run.jumping).toBe(true)
      kicks++
    }
    if (event==='skill') {
      expect(hud).toMatchObject({prompt:'ArrowUp',action:'飞抓',active:true})
      expect(run).toMatchObject({jumping:false,anchor:mark.x,passed:mark.at,bonusLabel:'险线飞抓'})
      expect(run.bonusValue).toBe(250+700*Math.min(4,run.streak))
      catches++
    }
  }
  expect(kicks).toBe(4)
  expect(catches).toBe(4)
  expect(run).toMatchObject({phase:'won',passed:24,risks:4,links:4})
})

it('四次飞抓均能锁臂接精准抓握，按提示完成后恢复体力且只计一次连招', () => {
  const run = new Run(6)
  run.start()
  let locks = 0
  for (const keys of lockReplay) for (let i=0;i<12;i++) {
    const before = run.lockAt, stamina = run.charge, hud = instrument(run)
    run.step(1/60,keys)
    if (!before && run.lockAt > 0) {
      expect(hud).toMatchObject({prompt:'Space',action:'锁臂',active:true})
      expect(run.charge).toBeLessThan(stamina-.034)
      locks++
    } else if (before > 0 && !run.lockAt) {
      expect(hud).toMatchObject({prompt:'ArrowUp',cue:'↑ 精准抓握',active:true})
      expect(run.bonusLabel).toBe('连招·锁臂连攀')
      expect(run.charge).toBeGreaterThan(stamina+.08)
    }
  }
  expect(locks).toBe(4)
  expect(run).toMatchObject({phase:'won',passed:24,risks:4,links:4,stylePoints:29000})
})

it.each(['early','held','late','paused','expired','auto'])('锁臂 %s 不补发技巧分，也不阻断普通攀爬', mode => {
  const run = new Run(6)
  run.start()
  for (let i=0;i<240 && run.passed<5;i++) {
    const keys = new Set(dynoReplay[Math.floor(i/12)])
    if (mode==='held' && i>=120 || mode==='early' && i===150 ||
        mode==='late' && i===174 || mode!=='late' && i===168) keys.add('Space')
    if (mode==='auto' && i>=170) keys.add('ArrowUp')
    if (mode==='paused' && i===175) {
      expect(run.lockAt).toBeGreaterThan(0)
      run.pause()
      run.start()
    }
    if (mode==='expired' && i>=180) {
      keys.clear()
      if (i>=228) keys.add('ArrowUp')
    }
    run.step(1/60,keys)
  }
  expect(run).toMatchObject({phase:'running',passed:5,risks:1,lockAt:0})
  expect(run.bonusLabel).not.toContain('锁臂')
})

it.each(['early','held','late','rest'])('飞抓 %s 不得分，离壁后不能转向或靠休整悬停', mode => {
  const run = new Run(6)
  run.start()
  for (const keys of dynoReplay) {
    for (let i=0;i<12 && !run.jumping;i++) run.step(1/60,keys)
    if (run.jumping) break
  }
  const { drift, charge, stylePoints } = run
  expect(run.jumping).toBe(true)
  run.pause()
  const height = run.y
  run.step(1/60,new Set(['ArrowUp']))
  expect(run.y).toBe(height)
  run.start()
  for (let i=0;i<40;i++) {
    const keys = new Set<Direction>(['ArrowRight'])
    if (mode==='rest') keys.add('ArrowDown')
    if (mode==='held' || (mode==='early' && i===3) || (mode==='late' && i===36)) keys.add('ArrowUp')
    run.step(1/60,keys)
  }
  expect(run).toMatchObject({drift,charge,stylePoints,risks:0,phase:'lost',failure:'飞抓脱手'})
})

// 只修改按键，不写入位置、得分或物理状态。一次输入区间长 200 ms。
function recording(run: Run, tick: number) {
  const keys = new Set<Direction>(replays[run.stage][tick])
  switch (run.stage) {
    case 0:
      if (tick === 6) keys.add('ArrowUp')
      break
    case 1:
      if (tick >= 127) {
        keys.clear()
        if (run.x > 11) keys.add('ArrowLeft')
        if (run.x < 9) keys.add('ArrowRight')
        if (run.y > 13) keys.add('ArrowDown')
        if (run.y < 11) keys.add('ArrowUp')
        if (tick >= 135) keys.add('Space')
      }
      break
    case 2:
      if (tick < 55) keys.delete('Space')
      else keys.add('Space')
      break
    case 3:
      if (tick < 6) {
        keys.clear()
        keys.add(tick < 2 ? 'ArrowRight' : 'ArrowLeft')
        if (tick === 5) keys.add('ArrowUp')
      }
      break
    case 4:
      if (tick < 12) {
        keys.delete(tick < 6 ? 'ArrowUp' : 'ArrowDown')
        keys.add(tick < 6 ? 'ArrowDown' : 'ArrowUp')
      }
      break
    case 5:
      if ([78,138,184].some(t => tick > t && tick <= t+2)) keys.add('ArrowDown')
      break
    case 7:
      if (tick < 17) keys.delete('Space')
      else keys.add('Space')
      if (tick >= 7 && tick < 9) keys.delete('ArrowDown')
      break
  }
  return keys
}

for (const [index, feat] of feats.entries()) {
  it(feat + ' 可用真实按键完成并计入通关分数', () => {
    const run = new Run(index as Stage)
    run.start()
    let height = 0
    let prompted = false
    for (let i = 0; i < 5400 && run.phase === 'running'; i++) {
      if (index === 0 && instrument(run).active) prompted = true
      run.step(1/60,recording(run,Math.floor(i/12)))
      height = Math.max(height,run.y)
    }
    expect(run.phase).toBe('won')
    expect(run.feats).toBeGreaterThan(0)
    expect(run.stylePoints).toBeGreaterThanOrEqual(run.feats * 300)
    expect(run.hull).toBe(3)
    if (index === 0) {
      expect(prompted).toBe(true)
      expect(height).toBeGreaterThan(1.2)
      expect(run.y).toBe(0)
    }
    if (index === 5) expect(run.feats).toBe(3)
    if (index === 7) expect(run.rotation).toBeGreaterThan(513)
  })
}

it('抱板后未及时松手会失衡，不能取得落地奖励', () => {
  const run = new Run(5)
  run.start()
  for (let i=0; i<1100 && run.hull===3; i++) {
    const keys = recording(run,Math.floor(i/12))
    if (i > 78*12) keys.add('ArrowDown')
    run.step(1/60,keys)
  }
  expect(run.hull).toBe(2)
  expect(run.streak).toBe(0)
  expect(run.feats).toBe(0)
})

it('转体跳连过三条冰裂缝，松手角度预报与双向转体着地一致', () => {
  const run = new Run(5)
  run.start()
  const turns: number[] = []
  let estimate = 0, accurate = 0
  for (const keys of spinReplay) for (let i=0;i<12;i++) {
    const before = run.spin
    const release = before && !keys.has('ArrowDown') && run.pitch>.9 && i===0
    if (release) {
      expect(instrument(run)).toMatchObject({cue:'松手',prompt:'ArrowDown',alert:false})
      estimate = skiEntry(run)
    }
    if (keys.has('Space') && !i) expect(instrument(run).line).toContain('转体跳')
    const event = run.step(1/60,keys)
    if (event==='jump') turns.push(Math.sign(run.spin))
    if (before && !run.spin) {
      expect(event).toBe('skill')
      expect(360+Math.sign(before)*(run.rotation-run.spinTarget)).toBeCloseTo(estimate,6)
      expect(run.bonusLabel).toContain('转体 360°')
      if (run.bonusLabel.includes('精准')) accurate++
      estimate = 0
    }
  }
  expect(turns).toEqual([1,-1,1])
  expect(accurate).toBe(2)
  expect(run).toMatchObject({phase:'won',risks:6,passed:12,hull:3,feats:3})
})

it.each([0,12,48,70])('抱板 %i 帧，转体不足、过头或未展体都不能得分', frames => {
  const run = new Run(5)
  run.start()
  for (let i=0;i<1050 && run.hull===3;i++) {
    const keys = new Set(spinReplay[Math.floor(i/12)])
    if (i>=77*12 && i<77*12+frames) keys.add('ArrowDown')
    else keys.delete('ArrowDown')
    run.step(1/60,keys)
  }
  expect(run).toMatchObject({hull:2,streak:0,feats:0,spin:0})
})

it('九道旗门按提示压刃，三处裂缝仍能转体，险线只衔接一次奖励', () => {
  const run = new Run(5)
  run.start()
  let cuts = 0, jumps = 0, pressed = 0, released = 0
  const sides = new Set<number>()
  for (const keys of carveReplay) for (let i=0;i<12;i++) {
    const phase = run.carve, passed = run.passed, hud = instrument(run)
    const event = run.step(1/60,keys)
    if (phase==='idle' && run.carve==='holding') {
      expect(hud).toMatchObject({prompt:'ArrowDown',action:'压刃',active:true})
      pressed++
    }
    if (phase==='holding' && run.carve==='released') {
      expect(hud).toMatchObject({prompt:'ArrowDown',action:'松刃',active:false})
      sides.add(run.carveSide)
      released++
    }
    if (event!=='skill') continue
    if (run.bonusLabel.includes('转体')) jumps++
    if (!run.bonusLabel.includes('压刃')) continue
    expect(phase).toBe('released')
    expect(run.passed).toBe(passed+1)
    expect(run.carve).toBe('idle')
    expect(run.linkOpen).toBe(false)
    cuts++
  }
  expect([pressed,released,cuts,jumps,sides.size]).toEqual([9,9,9,3,2])
  expect(run).toMatchObject({phase:'won',passed:12,risks:6,hull:3,feats:12,links:6,stylePoints:42660})
})

it.each(['早松','晚松','长按','连点','反向','暂停','补按','直行','起跳'])('压刃%s保留普通过门分，不能补领奖励', mode => {
  const run = new Run(5)
  run.start()
  for (let i=0;i<252;i++) {
    const keys = new Set(carveReplay[Math.floor(i/12)])
    if (mode==='早松' && i>=216 || mode==='连点' && i===222) keys.delete('ArrowDown')
    if (mode==='晚松' && i>=228 || mode==='长按' && i>96 || mode==='补按' && i===230) keys.add('ArrowDown')
    if (mode==='直行' && i===204) keys.delete('ArrowRight')
    if (mode==='反向' && i===210) {
      keys.delete('ArrowRight')
      keys.add('ArrowLeft')
    }
    if (mode==='起跳' && i===230) keys.add('ArrowUp')
    if (mode==='暂停' && i===224) {
      run.pause()
      run.start()
    }
    run.step(1/60,keys)
  }
  expect(run).toMatchObject({passed:1,feats:0,stylePoints:80,bonusLabel:'穿心'})
})

it('压刃让横向速度更快跟上转向，压刃失误不改变旗门宽度', () => {
  const turn = new Run(5), cut = new Run(5)
  turn.start()
  cut.start()
  for (let i=0;i<228;i++) {
    const keys = new Set(carveReplay[Math.floor(i/12)])
    cut.step(1/60,keys)
    keys.delete('ArrowDown')
    turn.step(1/60,keys)
  }
  expect(cut.drift).toBeGreaterThan(turn.drift+.5)
  expect(cut.effort).toBeGreaterThan(.9)
  const mark = cut.chapter.marks[0]
  cut.step(1/60,new Set())
  expect(cut.carve).toBe('released')
  cut.x = mark.x+.8*mark.radius
  while (cut.meters<mark.at) cut.step(1/60,new Set())
  expect(cut).toMatchObject({passed:1,feats:0,stylePoints:0})
})

it('五处浪肩均能腾空甩尾，回正落板后只结算一次', () => {
  const run = new Run(3)
  run.start()
  let jumps = 0, awards = 0, aligned = 0
  for (let i=0; i<airReplay.length*12 && run.phase==='running'; i++) {
    const keys = airReplay[Math.floor(i/12)]
    if (keys.has('Space') && i%12===0) {
      expect(instrument(run)).toMatchObject({ active:true, prompt:'Space' })
    }
    if (run.jumping && instrument(run).active) aligned++
    const result = run.step(1/60,keys)
    if (result==='jump') {
      expect(Math.abs(run.meters-shoulders[jumps++])).toBeLessThan(.4)
      expect(instrument(run).meter).toBe('甩尾')
    }
    if (result!=='skill' || !run.bonusLabel.includes('甩尾')) continue
    expect(run.y).toBe(0)
    expect(run.spin).toBeGreaterThanOrEqual(aerial.turn)
    expect(Math.abs(run.rotation)).toBeLessThanOrEqual(aerial.tolerance)
    expect(run.bonusValue).toBe(aerial.bonus*Math.min(4,run.streak))
    awards++
  }
  expect(aligned).toBeGreaterThan(20)
  expect(awards).toBe(shoulders.length)
  expect(jumps).toBe(awards)
  expect(run).toMatchObject({phase:'won',passed:8,risks:4,links:4,feats:9})
})

it('五处浪肩上升时抓板、越过最高点后松手，回正落板只结算一次抓板甩尾', () => {
  const run = new Run(3)
  run.start()
  let grabs = 0, releases = 0, awards = 0
  for (const keys of railReplay) {
    for (let i=0;i<12 && run.phase==='running';i++) {
      if (run.jumping && run.railGrip==='idle' && keys.has('ArrowDown')) {
        expect(instrument(run)).toMatchObject({prompt:'ArrowDown',action:'抓板'})
        expect(run.vertical).toBeGreaterThan(0)
        grabs++
      }
      if (run.railGrip==='holding' && !keys.has('ArrowDown')) {
        expect(instrument(run)).toMatchObject({active:true,prompt:'ArrowDown',action:'松手'})
        expect(run.grabTime).toBeGreaterThanOrEqual(railGrab.hold)
        expect(run.vertical).toBeLessThan(0)
        releases++
      }
      const previous = run.stylePoints
      const effect = run.step(1/60,keys)
      if (run.jumping) expect(run.stylePoints).toBe(previous)
      if (effect!=='skill' || !run.bonusLabel.includes('甩尾')) continue
      expect(run).toMatchObject({bonusLabel:'抓板甩尾',railGrip:'released',crouch:0,y:0})
      expect(run.stylePoints-previous).toBe(railGrab.bonus*Math.min(4,run.streak))
      awards++
    }
  }
  expect([grabs,releases,awards]).toEqual([5,5,5])
  expect(run).toMatchObject({phase:'won',passed:8,risks:4,links:4,feats:9,stylePoints:34880})
})

it.each(['early','late','short','held','over','repeat','paused','straight','unbalanced'])('空中抓板 %s 不补分，普通甩尾仍独立生效', mode => {
  const run = new Run(3)
  run.start()
  for (let i=0;i<210 && run.landingTime<0;i++) {
    const keys = new Set(railReplay[Math.floor(i/12)])
    if (i>=123) {
      if (mode==='early') {
        if (i<145) keys.add('ArrowDown')
        else keys.delete('ArrowDown')
      }
      if (mode==='short' && i<144) keys.delete('ArrowDown')
      if (mode==='late' && i<151) keys.delete('ArrowDown')
      if (mode==='held' && i>=156 || mode==='repeat' && i===160 || mode==='over' && i>=156 && i<176) keys.add('ArrowDown')
      if (mode==='straight') keys.delete('ArrowLeft')
      if (mode==='unbalanced') keys.add('ArrowLeft')
      if (mode==='paused' && i===156) {
        expect(instrument(run).action).toBe('松手')
        run.pause()
        run.start()
      }
    }
    run.step(1/60,keys)
  }
  expect(run.landingTime).toBeGreaterThan(0)
  expect(run.stylePoints).toBe(mode==='straight' || mode==='unbalanced' ? 0 : aerial.bonus)
  expect(run.offBalance).toBe(mode==='unbalanced')
})

it.each(['early','duck','pause','straight','held'])('腾跃 %s 不发放甩尾奖励，失衡损失领先距离', mode => {
  const run = new Run(3)
  run.start()
  let jumps = 0
  for (let i=0; i<210; i++) {
    const keys = new Set(airReplay[Math.floor(i/12)])
    if (mode==='early') keys.add('Space')
    if (mode==='duck' && keys.has('Space')) keys.add('ArrowDown')
    if (run.jumping) {
      keys.clear()
      if (mode==='held') keys.add('ArrowRight')
    }
    const before = run.charge
    const result = run.step(1/60,keys)
    if (mode==='pause' && run.primed) {
      run.pause()
      run.start()
    }
    if (result==='jump') jumps++
    if (run.landingTime>=0) {
      if (mode==='held') {
        expect(result).toBe('hit')
        expect(run.charge).toBeLessThan(before)
        expect(instrument(run).cue).toBe('落板失衡')
      } else expect(run.offBalance).toBe(false)
      break
    }
  }
  expect(jumps).toBe(mode==='straight'||mode==='held' ? 1 : 0)
  expect(run.feats).toBe(0)
})

it.each([{record:tubeReplay},{record:railReplay}])('横切入筒前提示下蹲，屈膝时不催促起身', ({record}) => {
  const run = new Run(3)
  run.start()
  let entries = 0
  for (const keys of record) for (let i=0;i<12;i++) {
    if (!run.jumping && !run.downHeld && keys.has('ArrowDown')) {
      expect(instrument(run)).toMatchObject({cue:'按住 ↓ 穿筒',prompt:'ArrowDown',active:true})
      entries++
    }
    run.step(1/60,keys)
    if (!run.jumping && run.downHeld && !run.tubeMeters) expect(instrument(run).cue).toBe('保持下蹲')
  }
  expect(entries).toBe(4)
})

it('连续四次穿筒接出浪，同时通过所有险线和八组浮标', () => {
  const run = new Run(3)
  run.start()
  let count = 0
  for (const keys of tubeReplay) {
    for (let i=0; i<12; i++) {
      const release = run.canExitTube && !keys.has('ArrowDown')
      if (release) {
        const hud = instrument(run)
        expect(hud.prompt).toBe('ArrowDown')
        expect(hud.cue).toContain('松开')
        expect(run.tubeMeters).toBeGreaterThanOrEqual(tubeLength)
        expect(run.meters).toBeGreaterThanOrEqual(tubes[count].open)
        expect(run.meters).toBeLessThanOrEqual(tubes[count].end)
      }
      const speed = run.speed
      const effect = run.step(1/60,keys)
      if (!release) continue
      expect(effect).toBe('skill')
      expect(run.bonusLabel).toBe('连招·穿筒出浪')
      expect(run.bonusValue).toBe(550*Math.min(4,run.streak)+300)
      expect(run.speed).toBeGreaterThan(speed)
      expect(run.tubeMeters).toBe(0)
      count++
    }
  }
  expect(count).toBe(4)
  expect(run).toMatchObject({ phase:'won', passed:8, risks:4, links:4 })
})

it('提前起身、一直蹲伏、偏离浪壁或暂停松键都不会自动得分', () => {
  for (const attempt of ['early','held','miss','pause','short']) {
    const run = new Run(3)
    run.start()
    let attempted = false
    for (let i=0; i<600 && run.meters<tubes[0].end+2; i++) {
      const keys = new Set(tubeReplay[Math.floor(i/12)])
      if (attempt==='short' && run.meters<tubes[0].center-1) keys.delete('ArrowDown')
      if (attempt==='miss' && run.meters>=tubes[0].start) {
        keys.delete('ArrowRight')
        keys.add('ArrowLeft')
      }
      if (attempt==='early' && run.meters>tubes[0].center-.5) keys.delete('ArrowDown')
      if (attempt==='held' && run.meters>tubes[0].center && run.meters<tubes[0].end+.3) keys.add('ArrowDown')
      if (attempt==='pause' && run.canExitTube) {
        run.pause()
        run.start()
        expect(run.canExitTube).toBe(false)
        attempted = true
      }
      if (attempt!=='pause' && keys.has('ArrowDown')) attempted = true
      run.step(1/60,keys)
      expect(run.bonusLabel).not.toContain('出浪')
    }
    expect(attempted).toBe(true)
  }
})

it('连续穿心只在越线时加分，错过目标中断连击', () => {
  const run = new Run()
  run.start()
  for (const [i,mark] of run.chapter.marks.slice(0,3).entries()) {
    run.meters = mark.at
    run.x = mark.x + (i===2 ? 6 : 0)
    run.cross(mark.at-.1,run.x)
    run.cross(mark.at-.1,run.x)
  }
  expect(run.stylePoints).toBe(240)
  expect(run.bestStreak).toBe(2)
  expect(run.streak).toBe(0)
})

it('险线只接一次技巧，普通过门、漏标或受撞会丢掉机会', () => {
  for (const result of ['skill','ordinary','miss','hit']) {
    const run = new Run()
    run.start()
    for (let i=0; i<600 && run.risks===0; i++) run.step(1/60,riskReplays[0][Math.floor(i/12)])
    expect(run.linkOpen).toBe(true)
    expect(instrument(run).line).toBe('接穿心')
    if (result==='skill') {
      run.skill()
      expect(run.bonusValue).toBe(300*Math.min(4,run.streak)+300)
      expect(run.bonusLabel).toBe('连招·飞越浪脊')
    } else if (result==='hit') run.impact(-1,'碰撞')
    else {
      const gate = run.chapter.marks[run.nextGate]
      run.meters = gate.at
      run.x = gate.x+(result==='miss' ? 5 : 2)
      run.cross(run.meters-.1,run.x)
    }
    expect(run.linkOpen).toBe(false)
    run.skill()
    expect(run.bonusValue).toBe(300*Math.min(4,run.streak))
    expect(run.links).toBe(result==='skill' ? 1 : 0)
  }
})

it('飞越浪脊时可再压桨吸收横向冲量，提前出手、按住或连点不能补救', () => {
  const land = (attempt: 'timed'|'early'|'held'|'none') => {
    const run = new Run()
    run.start()
    let prompted = false
    for (let step=0; step<200 && !run.feats; step++) {
      const keys = new Set(replays[0][Math.floor(step/12)])
      if (step>=72 && (step<84 || attempt==='held')) keys.add('ArrowUp')
      if (run.y>0) {
        const hud = instrument(run)
        expect(hud.action).toBe('压桨')
        if (hud.active) prompted = true
        if (attempt==='timed' && hud.active || attempt==='early' && step%2===0) keys.add('ArrowUp')
      }
      run.step(1/60,keys)
    }
    expect(run.feats).toBe(1)
    expect(prompted).toBe(attempt==='timed' || attempt==='none')
    return run
  }
  const base = land('none')
  const press = land('timed')
  expect(press.bonusLabel).toBe('压桨稳艇')
  expect(press.stylePoints-base.stylePoints).toBe(200)
  expect(press.drift).toBeCloseTo(base.drift*.59)
  expect(land('held').stylePoints).toBe(base.stylePoints)
  expect(land('early').stylePoints).toBe(base.stylePoints)
})

it.each([1,2] as const)('第 %i 项松开开伞键后适时拉平可软着陆，过早或过晚均无加分', stage => {
  const land = (height: number) => {
    const run = new Run(stage)
    run.start()
    for (let i=0; i<4000 && run.phase==='running'; i++) {
      const keys = new Set(riskReplays[stage][Math.floor(i/12)])
      if (run.remaining < 13) {
        keys.delete('Space')
        const hud = instrument(run)
        if (height === -1 ? hud.active : run.remaining <= height && i%2===0) {
          keys.add('Space')
          if (height===-1) expect(hud.action).toBe('拉平')
        }
      }
      run.step(1/60,keys)
    }
    expect(run.phase).toBe('won')
    return run
  }
  const clean = land(-1)
  const early = land(11)
  const late = land(1)
  expect(clean.bonusLabel).toBe('软着陆')
  expect(clean.speed).toBeLessThan(3.7)
  expect(early.speed).toBeGreaterThan(5)
  expect(late.speed).toBeGreaterThan(5)
  expect(clean.stylePoints).toBeGreaterThan(early.stylePoints)
  expect(late.stylePoints).toBe(early.stylePoints)
})

it.each([1,2] as const)('跳伞 %i 加速进场可缩短用时，按窗口回正并在靶心拉平才有额外奖励', stage => {
  function land(mode: 'timed'|'normal'|'held'|'pause'|'early'|'noFlare') {
    const run = new Run(stage)
    run.start()
    let peak = 0, prompts = 0
    const route = mode==='normal' ? riskReplays[stage] : approachReplays[stage]
    for (const input of route) for (let i=0;i<12;i++) {
      const keys = new Set(input)
      if (run.diving && mode==='held') keys.add('Space')
      if (mode==='early' && run.remaining<34 && run.remaining>12) keys.delete('Space')
      if (mode==='noFlare' && run.remaining<12) keys.delete('Space')
      if (run.recoveryWindow) {
        const hud = instrument(run)
        expect(hud.active).toBe(true)
        expect(hud.cue).toContain('松开')
        prompts++
        if (mode==='pause') {
          run.pause()
          run.start()
        }
      }
      run.step(1/60,keys)
      if (run.diving) peak = Math.max(peak,run.speed)
    }
    return { run, peak, prompts }
  }
  const { run, peak, prompts } = land('timed')
  expect(run).toMatchObject({phase:'won',recovered:true,bonusLabel:'俯冲定点',risks:riskLines[stage].length})
  expect(run.passed).toBe(run.chapter.marks.length)
  expect(run.speed).toBeLessThan(3.7)
  expect(peak).toBeGreaterThan(12)
  expect(prompts).toBeGreaterThan(12)
  const normal = land('normal')
  expect(normal.peak).toBe(0)
  expect(run.seconds).toBeLessThan(normal.run.seconds-3)
  expect(land('held').run.failure).toBe('着陆速度过高')
  expect(land('early').run.recovered).toBe(false)
  expect(land('pause').run.recovered).toBe(false)
  expect(land('noFlare').run.feats).toBeLessThan(run.feats)
})

it('连续两道岩窗收翼穿心，越过出口后松开展翼，最后接掠溪拉升', () => {
  const run = new Run(4)
  run.start()
  let entries = 0, awards = 0
  for (const keys of archReplay) for (let i=0;i<12;i++) {
    if (keys.has('Space') && !run.holdingAction) {
      expect(instrument(run)).toMatchObject({ active:true, prompt:'Space', cue:'按住空格 · 收翼' })
      entries++
    }
    const release = !keys.has('Space') && run.holdingAction
    if (release) expect(instrument(run)).toMatchObject({ active:true, prompt:'Space', action:'展翼' })
    const result = run.step(1/60,keys)
    if (result!=='skill' || !run.bonusLabel.includes('穿窗')) continue
    expect(release).toBe(true)
    expect(run.bonusLabel).toBe('连招·收翼穿窗')
    expect(run.bonusValue).toBe(archFlight.bonus*Math.min(4,run.streak)+300)
    awards++
  }
  expect(entries).toBe(2)
  expect(awards).toBe(2)
  expect(run).toMatchObject({ phase:'won', passed:8, risks:4, foldAt:0, tuck:0, bonusLabel:'掠溪拉升' })
})

it.each(['early','late','short','held','miss','pause'])('收翼穿窗 %s 不授予出窗奖励', mode => {
  const run = new Run(4)
  run.start()
  let fold = 0
  for (let i=0;i<103*12;i++) {
    const tick = Math.floor(i/12)
    const keys = new Set(archReplay[tick])
    if (mode==='early' && tick>=90 || mode==='held' && tick>=96) keys.add('Space')
    if (mode==='late' && tick<98 || mode==='short' && tick>=99) keys.delete('Space')
    if (mode==='miss' && tick>=95) keys.delete('ArrowRight')
    if (mode==='pause' && i===100*12) {
      expect(run.canSpread).toBe(true)
      run.pause()
      run.start()
      expect(run.canSpread).toBe(false)
    }
    run.step(1/60,keys)
    fold = Math.max(fold,run.tuck)
  }
  expect(fold).toBe(mode==='early' || mode==='late' ? 0 : 1)
  expect(run).toMatchObject({phase:'running',foldAt:0,links:0,feats:0,risks:mode==='miss' ? 2 : 3})
})

it('收翼后同样的拉升和转向输入会损失升力与侧向机动', () => {
  const free = new Run(4), folded = new Run(4)
  free.start()
  folded.start()
  for (let i=0;i<100*12;i++) {
    const keys = archReplay[Math.floor(i/12)]
    const plain = new Set(keys)
    plain.delete('Space')
    free.step(1/60,plain)
    folded.step(1/60,keys)
  }
  expect(folded.drift).toBeLessThan(free.drift-4)
  expect(folded.vertical).toBeLessThan(free.vertical-2)
  expect(folded.y).toBeLessThan(free.y-.6)
})

it('低飞穿过溪谷后须及时拉升，保持俯冲不得分', () => {
  for (const rise of [true,false]) {
    const run = new Run(4)
    run.start()
    let prompted = false, rewards = 0
    for (const keys of streamReplay) for (let i=0; i<12; i++) {
      if (run.pullUpUntil) {
        prompted = true
        expect(instrument(run)).toMatchObject({ active:true, prompt:'ArrowUp', meter:'拉升' })
      }
      const controls = new Set(keys)
      if (prompted && !rise) {
        controls.delete('ArrowUp')
        controls.add('ArrowDown')
      }
      const event = run.step(1/60,controls)
      if (event==='skill' && run.bonusLabel.includes('掠溪')) {
        expect(run.y-streamLevel(run.meters)).toBeGreaterThanOrEqual(streamFlight.exit)
        expect(run.bonusValue).toBe(450*Math.min(run.streak,4))
        rewards++
      }
    }
    expect(prompted).toBe(true)
    expect(run).toMatchObject({phase:'won', passed:8, risks:4, hull:3})
    expect(rewards).toBe(Number(rise))
  }
})

it('越过任一溪岸或升得过高都会中断掠溪距离，超时后不能补拉升', () => {
  for (const side of [-1,0,1]) {
    const run = new Run(4)
    run.start()
    run.skimMeters = streamFlight.distance-.1
    run.y = streamLevel(0)+(side ? 8 : streamFlight.height+1)
    run.x = streamX(0)+side*(streamWidth(0)+1)
    run.step(1/60,new Set())
    expect(run.skimMeters).toBe(0)
    expect(run.pullUpUntil).toBe(0)
    run.pullUpUntil = run.seconds+.01
    run.y = streamLevel(run.meters)+streamFlight.exit+1
    run.pitch = .7
    run.step(1/60,new Set(['ArrowUp']))
    expect(run.pullUpUntil).toBe(0)
    expect(run.feats).toBe(0)
  }
})

it.each([1,2] as const)('跳伞 %i 左右侧滚连续穿环，三次险线连招后俯冲定点', stage => {
  const run = new Run(stage)
  run.start()
  const directions = new Set<number>()
  let rolls = 0, catches = 0
  for (const keys of rollReplays[stage]) for (let i=0;i<12;i++) {
    if (!run.deployed && run.nextGate<run.chapter.marks.length && keys.has('Space') && !run.holdingAction) {
      expect(instrument(run)).toMatchObject({prompt:'Space',active:true,action:'侧滚'})
    }
    if (run.roll==='turning' && !keys.has('Space')) {
      expect(instrument(run)).toMatchObject({prompt:'Space',active:true,cue:'松开 · 展臂'})
      directions.add(Math.sign(run.spin))
      catches++
    }
    const before = run.passed
    const effect = run.step(1/60,keys)
    if (run.passed>before) {
      expect(effect).toBe('skill')
      expect(run.bonusLabel).toMatch(/侧滚穿[心环]/)
      expect(run.roll).toBe('idle')
      expect(run.feats).toBe(++rolls)
    }
  }
  expect(directions).toEqual(new Set([-1,1]))
  expect(catches).toBe(run.chapter.marks.length)
  expect(rolls).toBe(catches)
  expect(run).toMatchObject({phase:'won',risks:3,links:3,feats:rolls+1,bonusLabel:'俯冲定点'})
})

it.each(['early','late','held','pause','tap','repeat'])('侧滚 %s 不补发技巧分，仍可正常穿环', mode => {
  const run = new Run(1)
  run.start()
  const start = mode==='early' ? 261 : mode==='late' ? 356 : 318
  for (let i=0; i<440 && !run.nextGate; i++) {
    const keys = new Set(replays[1][Math.floor(i/12)])
    if (i>=start && (mode==='held' || i<start+(['tap','repeat'].includes(mode) ? 5 : 26))) keys.add('Space')
    if (mode==='repeat' && i>=start+7 && i<start+33) keys.add('Space')
    if (mode==='pause' && i===start+25) {
      expect(run.canArrest).toBe(true)
      run.pause()
      const angle = run.rotation
      run.step(1/60,keys)
      expect(run.rotation).toBe(angle)
      run.start()
    }
    run.step(1/60,keys)
  }
  expect(run).toMatchObject({phase:'running',passed:1,feats:0,roll:'idle',deployed:false})
})

it('侧滚外围穿环仍算主目标，过环后重新按空格不能追分', () => {
  const run = new Run(2)
  run.start()
  for (let i=0;i<300 && !run.passed;i++) {
    const keys = new Set(rollReplays[2][Math.floor(i/12)])
    if (i>=171) {
      keys.delete('ArrowLeft')
      keys.add('ArrowRight')
    }
    run.step(1/60,keys)
  }
  expect(run).toMatchObject({passed:1,feats:0,roll:'idle'})
  const ring = run.chapter.marks[0]
  expect(Math.hypot(run.x-ring.x,run.y-ring.y)).toBeGreaterThan(.6*ring.radius)
  run.step(1/60,new Set(['Space']))
  expect(run.feats).toBe(0)
})

it.each([1,2] as const)('跳伞 %i 拉平生效后释放右跟踩靶，过早、过晚、暂停或偏靶保留原着陆分', stage => {
  function land(mode: 'spot'|'early'|'late'|'pause'|'hold'|'off'|'fast') {
    const run = new Run(stage)
    run.start()
    let wins = 0, prompts = 0
    for (const input of rollReplays[stage]) for (let j=0;j<12;j++) {
      const keys = new Set(input)
      if (run.spot==='holding') {
        if (run.canSpot) {
          expect(instrument(run)).toMatchObject({action:'踩靶',active:true,cue:'松开 · 踩靶'})
          if (mode==='pause') {
            run.pause()
            run.start()
          }
          prompts++
        }
        if (mode==='early' || (mode==='late' ? run.remaining<=1 : mode!=='hold' && run.canSpot)) keys.delete('Space')
      } else if (run.spot==='released') keys.delete('Space')
      if (run.phase==='running' && run.remaining<.06) {
        if (mode==='off') run.x+=.84
        if (mode==='fast') run.drift=2.19
      }
      if (run.step(1/60,keys)==='finish') wins++
    }
    expect(wins).toBe(1)
    return {run,prompts}
  }
  const {run} = land('spot')
  expect(run).toMatchObject({phase:'won',risks:3,links:3,bonusLabel:'俯冲踩靶',stride:1})
  expect(land('hold').prompts).toBeGreaterThan(12)
  for (const mode of ['early','late','pause','hold','off','fast'] as const) {
    const ordinary = land(mode).run
    expect(ordinary.bonusLabel).toBe('俯冲定点')
    expect(run.stylePoints-ordinary.stylePoints).toBe(2000)
  }
})
