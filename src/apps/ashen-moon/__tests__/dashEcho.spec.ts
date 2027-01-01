import { Points, Texture } from 'three'
import { describe, expect, it } from 'vitest'
import { attacks, Duel, STEP, type Effect } from '../duel'
import { effects } from '../effects'
import { fighterView } from '../fighterView'
import { lightRig } from '../geometry'

function dash(gap: number) {
  const rig = lightRig(new Texture())
  const player = fighterView(false,rig)
  const fx = effects(rig,player,fighterView(true,rig))
  const echo = fx.group.children.find(m => m instanceof Points) as Points
  const d = new Duel(1,()=>.99)
  d.mind.update = () => {}
  d.player.z = gap/2
  d.rival.z = -gap/2
  player.animate(d.player,0,0,false,0)
  d.command('dash')
  const events: Effect[] = []
  function advance(ticks: number) {
    for (let i=0;i<ticks;i++) d.tick()
    const dt = ticks*STEP
    player.animate(d.player,d.elapsed,dt,false,0)
    for (const e of d.events.splice(0)) {
      events.push(e.effect)
      fx.play(e)
    }
    fx.update(d.player,d.rival,dt)
  }
  return { fx, d, rig, echo, advance, events }
}

describe('流光突', () => {
  it.each([2,4,8])('每帧推进 %i 个模拟步，命中前按位移留下三道原地消散的身影', ticks => {
    const { advance, echo, d } = dash(6.4)
    const { position } = echo.geometry.attributes
    const count = position.count/3
    const first: number[] = []
    for (let i=0;i<32;i+=ticks) {
      advance(ticks)
      if (echo.visible) {
        const a = position.getZ(0)
        if (!first.length) first.push(a)
        expect(a).toBe(first[0])
      }
    }
    expect(echo.visible).toBe(true)
    expect(echo.geometry.drawRange.count).toBe(position.count)
    expect(d.rival.hp).toBe(d.rival.maxHp-attacks.dash.damage)
    for (let i=0;i<3;i++) {
      let centre = 0
      for (let j=0;j<count;j++) centre+=position.getZ(i*count+j)
      expect(centre/count).toBeCloseTo(3.2-1.5*i,0)
    }
    advance(40)
    expect(echo.visible).toBe(false)
  })

  it('近身原地不生成残影，远处挥空仍有轨迹，不产生命中光', () => {
    const short = dash(1.5), long = dash(12)
    for (let i=0;i<10;i++) {
      short.advance(4)
      long.advance(4)
      expect(short.echo.visible).toBe(false)
    }
    expect(short.events).toContain('hit')
    expect(long.events).toContain('swing')
    expect(long.events).not.toContain('hit')
    expect(long.rig.uniforms.impactCount.value).toBe(0)
    expect(long.echo.visible).toBe(true)
    expect(long.d.rival.hp).toBe(long.d.rival.maxHp)
  })

  it('受击打断后不会补发残影或命中事件', () => {
    const { advance, d, echo, events } = dash(2.5)
    d.rival.enter('slash')
    d.rival.time = attacks.slash.beats[0]-STEP/2
    advance(1)
    expect(d.player.move).toBe('stagger')
    advance(38)
    expect(events.filter(e => e==='swing')).toHaveLength(1)
    expect(d.rival.hp).toBe(d.rival.maxHp)
    expect(echo.visible).toBe(false)
  })

  it.each(['降档','重开','终结'])('%s 时清空全部残影，恢复后不从旧起点补画', mode => {
    const { advance, d, fx, echo, rig } = dash(6.4)
    advance(10)
    expect(echo.visible).toBe(true)
    if (mode==='降档') {
      rig.uniforms.fineDetail.value = false
      advance(2)
      rig.uniforms.fineDetail.value = true
    } else if (mode==='重开') fx.clear(d.player,d.rival)
    else fx.update(d.player,d.rival,STEP,true)
    advance(6)
    expect(echo.visible).toBe(false)
    expect(echo.geometry.drawRange.count).toBe(0)
  })
})
