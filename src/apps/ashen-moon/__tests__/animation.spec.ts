import { describe, expect, it } from 'vitest'
import { Matrix4, Mesh, PerspectiveCamera, Texture, Vector3 } from 'three'
import { attacks, Duel, Fighter, type Attack } from '../duel'
import { bladeCurve, guardOffset } from '../costume'
import { FINALE_DURATION } from '../finale'
import { battleCamera } from '../framing'
import { lightRig } from '../geometry'
import { fighterView } from '../fighterView'
import { effects } from '../effects'
import { groundCue } from '../rupture'

describe('剑士动作与特效', () => {
  const rig = lightRig(new Texture())
  const player = fighterView(false, rig)
  const rival = fighterView(true, rig)
  it.each([0,30,60,120])('帧率 %i（0 为直接定位）下举刀时双手、护手和刀身绕过帽檐', fps => {
    const toHead = new Matrix4(), point = new Vector3()
    const {head,weapon,support} = player
    for (const move of ['rising','finish','plunge','cleave'] as const) {
      const f = new Fighter(false,140)
      player.animate(f,0,0,false,0)
      f.enter(move)
      let clearance = Infinity
      for (; f.time<f.span; f.time+=1/(fps||120)) {
        player.animate(f,f.time+(fps?0:.93),fps?1/fps:0,false,0)
        head.updateMatrix()
        for(const part of [weapon,support]){
          part.updateMatrix()
          toHead.copy(head.matrix).invert().multiply(part.matrix)
          const {position} = part.geometry.attributes
          for (let j=0;j<position.count;j++) {
            point.fromBufferAttribute(position,j).applyMatrix4(toHead)
            // Conservative envelope around the conical crown and its brass lip.
            const r=Math.hypot(point.x,point.z)
            clearance=Math.min(clearance,Math.max(r-.394,.097-point.y,point.y+.6*r-.355))
          }
        }
      }
      expect(clearance,move).toBeGreaterThan(.005)
    }
  })

  it.each([30,60,120])('%i 帧下格挡和重斩时副手扣住剑柄，松手时绕开主手', fps => {
    for (const move of ['guard','finish','cleave','plunge','crush'] as const) {
      const f=new Fighter(move==='crush',100)
      const actor=f.enemy?rival:player
      const {weapon,support,limbs}=actor
      const {sleeve,glove}=limbs[1]
      actor.animate(f,0,0,false,0)
      f.enter(move)
      const beat=move==='guard'?.32:attacks[move].beats[0]
      let gap=0, spacing=Infinity, stretch=0
      const anchor=new Vector3()
      for(let i=0;i<(beat+.33)*fps;i++){
        f.time=i/fps
        actor.animate(f,f.time,1/fps,false,0)
        spacing=Math.min(spacing,support.position.distanceTo(weapon.position))
        stretch=Math.max(stretch,glove.position.distanceTo(sleeve.position),glove.position.distanceTo(support.position))
        if(f.time<beat*.61 || f.time>beat+.11)continue
        // The centre and both ends of the fist must stay on the same axis.
        for(const z of [-.05,0,.05]){
          anchor.set(0,0,z).applyQuaternion(support.quaternion).add(support.position)
          anchor.sub(weapon.position).applyQuaternion(weapon.quaternion.clone().invert())
          gap=Math.max(gap,anchor.distanceTo(new Vector3(0,0,z-.126)))
        }
      }
      expect(gap,move).toBeLessThan(.0001)
      expect(spacing,move).toBeGreaterThan(.12)
      expect(stretch,move).toBeLessThan(.409)
    }
  })

  it.each(['strike', 'cleave'] as const)('突进接 %s 时脚步和刀尖连续，上挑接终式不先落刀', follow => {
    const d = new Duel()
    d.mind.update = () => {}
    d.command('dash')
    const p = d.player
    const tip = () => player.weapon.localToWorld(new Vector3(0,bladeCurve,guardOffset+1.46))
    const foot = () => player.limbs[0].foot.getWorldPosition(new Vector3())
    player.animate(p,0,0,false,0)
    const transitions = []
    for (let i=0; i<69; i++) {
      if (i===12) d.command(follow)
      if (i===36 && follow==='strike') d.command('strike')
      const before = p.move, lastTip = tip(), lastFoot = foot()
      d.tick()
      d.tick()
      player.animate(p,d.elapsed,(d.freeze?.08:1)/60,false,0)
      if (before!==p.move && (before==='dash'||before==='rising')) {
        transitions.push(p.move)
        expect(foot().distanceTo(lastFoot),p.move).toBeLessThan(.1)
        expect(tip().distanceTo(lastTip),p.move).toBeLessThan(.25)
      }
      if (p.move==='finish' && p.time<.15) expect(tip().y).toBeGreaterThan(1.6)
      if ((p.move==='finish'||p.move==='plunge') && Math.abs(p.time-attacks[p.move].beats[0])<.1) {
        const grip=player.weapon.localToWorld(new Vector3(0,0,-.126))
        expect(player.support.getWorldPosition(new Vector3()).distanceTo(grip)).toBeLessThan(.0001)
      }
    }
    expect(transitions).toEqual(follow==='strike'?['rising','finish']:['plunge'])
  })

  it.each([30, 60, 120])('%i 帧下命中停顿不拖慢刀尖到达目标的时刻', (fps) => {
    for (const move of Object.keys(attacks) as Attack[]) {
      if (move === 'storm') continue
      const enemy = ['slash','flurry','thrust','crush'].includes(move)
      const actor = enemy ? rival : player
      const f = new Fighter(enemy, 100)
      f.z = f.yaw = 0
      actor.animate(f, 0, 0, false, 0)
      f.enter(move)
      for (const beat of attacks[move].beats) {
        for (; f.time < beat; f.time += 1/fps) actor.animate(f, f.time, 1/fps, false, 0)
        f.time = beat
        actor.animate(f, beat, .08/fps, false, 0)
        const tip = actor.weapon.localToWorld(new Vector3(0,.153,enemy?1.89:1.67))
        expect(tip.z, move).toBeGreaterThan(1.73)
        expect(Math.abs(tip.x), move).toBeLessThan(.65)
        expect(tip.y, move).toBeGreaterThan(-.15)
        expect(tip.y, move).toBeLessThan(1.95)
        if (move === 'crush' || move === 'cleave' || move === 'plunge') {
          expect(tip.y).toBeGreaterThan(0)
          expect(tip.y).toBeLessThan(.08)
          const swing = { effect:'swing', move, enemy, x:0, z:0, yaw:0, beat:1, damage:0 } as const
          const point = groundCue(swing, actor.weapon)
          expect(point.x).toBeCloseTo(tip.x, 5)
          expect(point.z).toBeCloseTo(tip.z, 5)
          expect(swing.z).toBe(0)
        }
      }
    }
  })

  it.each(['won','lost'] as const)('终结 %s · 收刀入鞘，倒地不穿石台，窄屏保留头盔', outcome => {
    const d = new Duel()
    d.outcome = outcome
    d.player.z = 1
    d.rival.z = -1
    const won = outcome === 'won'
    const [winner, loser] = won ? [player,rival] : [rival,player]
    const [attacker, fallen] = won ? [d.player,d.rival] : [d.rival,d.player]
    const attack = won ? 'cleave' : 'crush'
    attacker.enter(attack)
    attacker.time = attacks[attack].beats[0]
    fallen.enter('fallen')
    const lens = new PerspectiveCamera(45,320/700,.055,125)
    const frame = battleCamera(lens)
    const point = new Vector3()
    let bottom = Infinity, edge = 0
    for (let i=0; i<=Math.ceil(FINALE_DURATION*30); i++) {
      const t = i/30
      frame(d,1/30,t,0,0,t,i===0)
      lens.updateMatrixWorld()
      for (const actor of [player,rival]) {
        actor.animate(actor===player ? d.player : d.rival,t,i===0?0:1/30,false,t)
        if(actor===winner && t>=.76){
          const grip=winner.sheath.localToWorld(new Vector3(0,0,.108))
          expect(winner.support.getWorldPosition(point).distanceTo(grip)).toBeLessThan(.0001)
        }
        actor.root.updateMatrixWorld(true)
        actor.root.traverse(obj => {
          if (!(obj instanceof Mesh)) return
          const a = obj.geometry.attributes.position
          const m = obj.matrixWorld.elements
          for (let j=0;j<a.count;j++) {
            const y = m[1]*a.getX(j)+m[5]*a.getY(j)+m[9]*a.getZ(j)+m[13]
            bottom = Math.min(bottom,y)
            if (obj===actor.head && j%12===0) {
              point.fromBufferAttribute(a,j).applyMatrix4(obj.matrixWorld).project(lens)
              edge = Math.max(edge,Math.abs(point.x),Math.abs(point.y))
            }
          }
        })
      }
    }
    expect(bottom).toBeGreaterThan(-.002)
    expect(edge).toBeLessThan(1)
    expect(loser.head.getWorldPosition(point).y).toBeLessThan(.55)
    expect(winner.head.getWorldPosition(point).y).toBeGreaterThan(1.5)
    const length = attacker.enemy ? 1.68 : 1.46
    for (const distance of [0,length]) {
      const y = distance ? bladeCurve : 0
      const blade = winner.weapon.localToWorld(new Vector3(0,y,guardOffset+distance))
      const sheath = winner.sheath.localToWorld(new Vector3(0,y,distance))
      expect(blade.distanceTo(sheath)).toBeLessThan(.001)
    }
    expect(attacker.time).toBe(attacks[attack].beats[0])
    winner.animate(new Fighter(attacker.enemy,100),3,0,true,0)
    expect(winner.weapon.position.distanceTo(winner.sheath.position)).toBeGreaterThan(.5)
  })

  it('致命一击冻结战斗时，技能光效仍能自然消散', () => {
    const fx = effects(rig, player, rival)
    const d = new Duel()
    for (const move of ['dash','cleave','storm'] as const) {
      d.player.enter(move)
      d.player.time = attacks[move].beats[0]
      d.emit('cast',d.player)
      d.emit('swing',d.player)
      for (const event of d.events.splice(0)) fx.play(event)
      fx.update(d.player,d.rival,1/60)
      expect(fx.group.children.some(child => child.visible)).toBe(true)
      for(let i=0;i<60;i++) fx.update(d.player,d.rival,1/30,true)
      expect(fx.group.children.filter(child => child.visible)).toHaveLength(0)
    }
  })

  it('打断突进、重置落斩和绝技时没有残留光效', () => {
    const fx = effects(rig, player, rival)
    const p = new Fighter(false, 100), r = new Fighter(true, 100)
    for (const move of ['dash','cleave','storm'] as const) {
      p.enter(move)
      p.time = attacks[move].beats[0]
      fx.play({effect:'cast', move, enemy:false, x:p.x, z:p.z, yaw:p.yaw, beat:0, damage:0})
      p.z = 0
      fx.play({effect:'swing', move, enemy:false, x:p.x, z:p.z, yaw:p.yaw, beat:1, damage:0})
      fx.update(p, r, 1/60)
      expect(fx.group.children.some(child => child.visible)).toBe(true)
      p.enter('stagger', .23)
      fx.clear(p,r)
      expect(fx.group.children.filter(child => child.visible)).toHaveLength(0)
    }
  })
})
