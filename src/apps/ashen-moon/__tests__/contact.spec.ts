import { describe, expect, it } from 'vitest'
import { Mesh, Texture, Vector3 } from 'three'
import { bladeTrace } from '../bladeTrace'
import { bladeCurve, bladeLength, guardOffset } from '../costume'
import { attacks, Duel, Fighter, STEP, type Attack, type DuelEvent } from '../duel'
import { effects } from '../effects'
import { fighterView } from '../fighterView'
import { lightRig } from '../geometry'

// Sample the actual curved centreline, independently of the rig's IK.
function separation(weapon: Mesh, enemy: boolean, point: Vector3) {
  const p = new Vector3()
  let nearest = Infinity
  weapon.updateWorldMatrix(true,false)
  for (let i=0;i<=400;i++) {
    const t=i/400
    p.set(0,bladeCurve*t*t,guardOffset+bladeLength(enemy)*t).applyMatrix4(weapon.matrixWorld)
    nearest = Math.min(nearest,p.distanceTo(point))
  }
  return nearest
}

describe('交刃与步法', () => {
  const rig = lightRig(new Texture())
  const player = fighterView(false,rig)
  const rival = fighterView(true,rig)
  const moves: Attack[] = ['slash','flurry','thrust','cut','return','finish','dash','rising']
  it.each(moves)('%s 弹反或格挡时两把刀停在火星中心，停顿结束后脱离', move => {
    for (const gap of [1.22,attacks[move].reach-.01]) {
      const d = new Duel(1,()=>.99)
      d.mind.wait = d.mind.think = 20
      const incoming = ['slash','flurry','thrust'].includes(move)
      const a = incoming ? d.rival : d.player
      const b = incoming ? d.player : d.rival
      const heading = 2.13
      a.x = -.47
      a.z = .09
      a.yaw = heading
      b.x = a.x+Math.sin(heading)*gap
      b.z = a.z+Math.cos(heading)*gap
      b.yaw = heading-Math.PI
      player.animate(d.player,0,0,false,0)
      rival.animate(d.rival,0,0,false,0)
      a.enter(move)
      a.time = attacks[move].beats[0]-STEP*.5
      b.enter('guard',.39)
      d.tick()
      const event = d.events.find(e=>e.effect===(incoming?'parry':'block'))!
      expect(event).toBeDefined()
      const point = new Vector3(event.x,event.y,event.z)
      for (let frame=0;frame<3;frame++) {
        player.animate(d.player,frame/60,.08/60,false,0)
        rival.animate(d.rival,frame/60,.08/60,false,0)
        expect(separation(player.weapon,false,point)).toBeLessThan(.004)
        expect(separation(rival.weapon,true,point)).toBeLessThan(.004)
        const defender=incoming?player:rival
        const grip=defender.weapon.localToWorld(new Vector3(0,0,-.126))
        expect(defender.support.getWorldPosition(new Vector3()).distanceTo(grip)).toBeLessThan(.0001)
        d.tick()
      }
      expect(b.hp).toBe(b.maxHp)
      for(let i=0;i<42;i++)d.tick()
      expect(a.clash).toBeUndefined()
      expect(b.clash).toBeUndefined()
    }
  })

  it.each([[1,0,false],[0,1,false],[1,0,true],[1,1,false]] as const)(
    '前进 %i 横移 %i 防御 %s 时支撑脚不滑行', (forward,side,guard) => {
      const d = new Duel()
      d.player.z=4
      d.rival.z=-7
      d.rival.enter('guard',5)
      d.mind.wait=10
      d.input={forward,side,guard}
      const previous=[new Vector3(),new Vector3()]
      let samples=0,worst=0,highest=0
      const point = new Vector3()
      for (let i=0;i<85;i++) {
        d.tick()
        d.tick()
        player.animate(d.player,i/60,i?1/60:0,false,0)
        let lowest=Infinity
        player.limbs.forEach(({foot},j)=>{
          foot.getWorldPosition(point)
          lowest=Math.min(lowest,point.y)
          highest=Math.max(highest,point.y)
          if(i>10 && point.y<.0941 && previous[j].y<.0941) {
            samples++
            worst=Math.max(worst,point.distanceTo(previous[j]))
          }
          previous[j].copy(point)
        })
        expect(lowest).toBeCloseTo(.094,4)
      }
      expect(samples).toBeGreaterThan(45)
      expect(worst).toBeLessThan(.009)
      expect(highest).toBeGreaterThan(.19)
    },
  )

  it.each([30,60,120,144])('%i 帧下刀光按经过时间采样，冻结不缩短轨迹', fps => {
    const sword = new Mesh()
    const trail = bladeTrace(sword,false)
    const f = new Fighter(false,100)
    f.enter('cut')
    const { position } = trail.mesh.geometry.attributes
    for (let i=0;i<=fps*.25;i++) {
      sword.position.x = f.time = i/fps
      trail.update(f,1/fps,false)
    }
    const head=position.getX(0)
    const tail=position.getX(position.count-3)
    expect(head).toBeCloseTo(f.time,5)
    expect(head-tail).toBeGreaterThanOrEqual(.1624)
    expect(head-tail).toBeLessThan(.1751)
    trail.update(f,0,false)
    expect(position.getX(position.count-3)).toBe(tail)
    f.enter('idle')
    trail.update(f,.16,false)
    expect(trail.mesh.visible).toBe(false)
  })

  it('开局无闪光，连续碰撞与重开后清空全部效果',()=>{
    const fx=effects(rig, player, rival)
    const d=new Duel()
    const visible=()=>fx.group.children.some(child=>child.visible)
    fx.update(d.player,d.rival,1/60)
    expect(visible()).toBe(false)
    const event:DuelEvent={effect:'parry',enemy:false,move:'guard',beat:0,x:1,y:1.4,z:2,yaw:0,damage:0}
    for(let i=0;i<20;i++){
      fx.play(event)
      fx.update(d.player,d.rival,1/60)
      expect(visible()).toBe(true)
    }
    fx.clear(d.player,d.rival)
    fx.update(d.player,d.rival,1/60)
    expect(visible()).toBe(false)
  })
})
