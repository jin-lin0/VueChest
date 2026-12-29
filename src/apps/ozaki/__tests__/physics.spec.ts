import { describe, expect, it } from 'vitest'
import { arches, archX, archY } from '../arches'
import { rocks, Run, type Direction } from '../course'
import { instrument } from '../instruments'
import { barrelWidth, foamLine, skiFloor, skiRocks, stages, wingCenter, wingGrade, type Stage } from '../routes'
import { replays } from './replay'

describe('连续征程 · 物理步进', () => {
  const dt = 1 / 60
  const none = new Set<Direction>()
  for (const [index, chapter] of stages.entries()) {
    it(chapter.sport + ' 可用键盘完成，放任不管会失败', () => {
      const run = new Run(index as Stage)
      const idle = new Run(index as Stage)
      run.start()
      idle.start()
      let finishes = 0
      for (let i = 0; i < 5400; i++) {
        const effect = run.step(dt, replays[index][Math.floor(i / 12)] ?? none)
        if (effect === 'finish') finishes++
        idle.step(dt, none)
      }
      expect(run.phase).toBe('won')
      expect(run.meters).toBe(chapter.length)
      expect(run.passed).toBeGreaterThanOrEqual(chapter.quota)
      expect(finishes).toBe(1)
      expect(idle.phase).toBe('lost')
      expect(idle.failure).toBeTruthy()
    })
  }

  it.each([0,3,5] as const)('第 %i 项提前提示左右避险，预演不改变本局，延迟转向仍能避开', stage => {
    for (const side of [-1,1]) {
      const run = new Run(stage)
      run.start()
      if (stage===0) Object.assign(run,{meters:33,x:rocks[0].x+(side<0 ? -.8 : 1.8),speed:19})
      if (stage===5) Object.assign(run,{meters:78,x:skiRocks[0].x+side*.85,y:skiFloor(78),speed:25})
      if (stage===3) {
        const d = side<0 ? 5 : 17
        Object.assign(run,{meters:d,x:foamLine(d)-side*(barrelWidth(d)-1.5),drift:-side*4.5,lean:-side*.72,speed:14})
      }
      const idle = Object.assign(new Run(stage),run)
      const hud = instrument(run)
      expect(hud.line+hud.cue).toContain(side<0 ? '←' : '→')
      expect(run.predictHazard()?.side).toBe(side)
      expect(run).toEqual(idle)
      const steer = new Set<Direction>([side<0 ? 'ArrowLeft' : 'ArrowRight'])
      for (let i=0;i<100;i++) {
        idle.step(dt,none)
        run.step(dt,i>=10 && i<(stage===5 ? 33 : 44) ? steer : none)
      }
      expect(run).toMatchObject({phase:'running',hull:3})
      expect(idle.phase==='lost' || idle.hull<3).toBe(true)
    }
  })

  it.each([8, 12, 16, 20])('攀岩每隔 %i 帧只按仪表方向和抓握、休整提示就能登顶', interval => {
    const run = new Run(6)
    run.start()
    const keys = new Set<Direction>()
    let rest = false
    for (let i = 0; i < 65 * 60 && run.phase === 'running'; i++) {
      if (i % interval === 0) {
        const { prompt, active, cue, fill } = instrument(run)
        if (prompt === 'ArrowDown') rest = true
        if (fill >= .74) rest = false
        keys.clear()
        if (rest) keys.add('ArrowDown')
        else if (active && prompt === 'ArrowUp') keys.add('ArrowUp')
        else if (cue.startsWith('←')) keys.add('ArrowLeft')
        else if (cue.startsWith('→')) keys.add('ArrowRight')
      }
      run.step(dt, keys)
    }
    expect(run).toMatchObject({ phase: 'won', passed: 24, risks: 0 })
  })

  it('打开伞衣需要充气时间，末段才开伞来不及制动', () => {
    for (const stage of [1, 2] as const) {
      const run = new Run(stage)
      run.start()
      run.meters = run.chapter.length - 7
      run.speed = 45
      run.step(dt, new Set(['Space']))
      expect(run.deployed).toBe(true)
      expect(run.speed).toBeGreaterThan(44)
      for (let i = 0; i < 15; i++) run.step(dt, none)
      expect(run.failure).toBe('着陆速度过高')
    }
  })
  it('翼装持续拉升会损失动能，俯冲反之', () => {
    const a = new Run(4)
    const b = new Run(4)
    a.start()
    b.start()
    for (let i = 0; i < 90; i++) {
      a.step(dt, new Set(['ArrowUp']))
      b.step(dt, new Set(['ArrowDown']))
    }
    expect(a.y).toBeGreaterThan(b.y + 4)
    expect(Math.hypot(a.speed, a.vertical)).toBeLessThan(Math.hypot(b.speed, b.vertical))
  })
  it('翼装按预计航迹提示岩窗，正穿和从谷心绕行都可行，撞击拱顶会失败', () => {
    for (const arch of arches) for (const path of ['through','bypass','roof']) {
      const run = new Run(4)
      run.start()
      run.meters = arch.at-11
      run.nextGate = stages[4].marks.findIndex(mark => mark.at > run.meters)
      run.x = path==='bypass' ? wingCenter(run.meters) : archX(arch,run.meters)
      run.y = archY(arch,run.meters) + (path==='roof' ? 15 : 0)
      run.drift = (wingCenter(arch.at+1)-wingCenter(arch.at-1))*run.speed*.5
      run.vertical = -wingGrade*run.speed
      // 先消费此前的险线，再检查预警是否与碰撞一致。
      for (let i=0; i<4; i++) run.step(dt,none)
      expect(instrument(run).alert).toBe(path==='roof')
      for (let i=0; i<36; i++) run.step(dt,none)
      if (path==='roof') expect(run.failure).toBe('撞上岩窗')
      else {
        expect(run.phase).toBe('running')
        expect(run.risks).toBe(path==='through' ? 1 : 0)
      }
    }
  })
  it('沿坡度飞向下一个主环时仪表对准环心，侧滑或拉升会显示修正方向', () => {
    const run = new Run(4)
    const mark = run.chapter.marks[0]
    run.start()
    run.meters = mark.at-40
    run.x = mark.x
    run.y = mark.y+wingGrade*40
    run.vertical = -wingGrade*run.speed
    expect(instrument(run).dial!.dy).toBeCloseTo(0)
    run.drift = 9
    run.vertical = 0
    expect(instrument(run).dial!.dx).toBeLessThan(0)
    expect(instrument(run).dial!.dy).toBeGreaterThan(0)
  })
  it('没有达到最低旗门数不能过关', () => {
    const run = new Run()
    run.start()
    run.meters = 1199.99
    run.step(dt, none)
    expect(run.phase).toBe('lost')
  })
})
