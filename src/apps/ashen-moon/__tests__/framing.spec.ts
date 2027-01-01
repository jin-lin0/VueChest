import { describe, expect, it } from 'vitest'
import { Group, PerspectiveCamera, Texture, Vector3 } from 'three'
import { attacks, Duel, LIMIT, STEP } from '../duel'
import { fighterView } from '../fighterView'
import { battleCamera, frameBattleHud, jumpHeight, practiceCamera, battleViewport } from '../framing'
import { lightRig } from '../geometry'
import { ComboPractice, lessons } from '../practice'
import { techniques } from '../techniques'

describe('望月台双人取景', () => {
  it('千刃归月连续拉远，展翼及飞剑落下时两人头部不突然横移或下跳', () => {
    const rig = lightRig(new Texture())
    const actors = [fighterView(false,rig),fighterView(true,rig)]
    const fx = techniques(new Group(),new Texture())
    const dt = STEP * 2
    try {
      // Measure the helmet centres at 60 Hz without intentional hit shake.
      // Follow the descending blades too on the short desktop layout.
      for (const [w,h,top,bottom,left,right,gap] of [
        [640,480,68,302,142,436,4.35], [640,480,68,302,142,436,9],
        [480,320,68,186,118,317,4.35], [861,390,85,289,244,536,2.5],
        [320,480,126,321,110,133,4.35], [375,667,126,500,113,186,6.4],
        [861,390,85,289,244,536,4.35],
      ]) {
        const lens = new PerspectiveCamera(45,w/h,.055,125)
        const frame = battleCamera(lens)
        const fit = frameBattleHud(lens,actors,fx.blades)
        const area = battleViewport(w,h,top,bottom,left,right,w<=860)
        const duel = new Duel(1,()=>.95,'target')
        duel.player.z = gap/2
        duel.rival.z = -gap/2
        const previous = actors.map(()=>new Vector3())
        const point = new Vector3()
        const duration = w>860 ? attacks.storm.span : attacks.storm.beats[0]-dt
        let zoom = 0, dx = 0, dy = 0, blades = 0
        for (let i=-1; i*dt<duration; i++) {
          if (i===0) {
            duel.energy=100
            duel.command('storm')
          }
          duel.tick()
          duel.tick()
          const {player,rival,elapsed} = duel
          actors.forEach((actor,k)=>actor.animate(k?rival:player,elapsed,i<0?0:dt,false,0))
          for (const event of duel.events.splice(0)) {
            if (event.effect==='cast') zoom=-.66
            if (event.effect==='hit') zoom=.18
            fx.play(event)
          }
          fx.update(player,rival,dt,false)
          blades=Math.max(blades,fx.blades.count)
          frame(duel,dt,0,zoom,0,elapsed,i<0)
          fit(area,dt,i<0,0,player.time)
          lens.updateMatrixWorld()
          zoom*=Math.exp(-7*dt)
          actors.forEach((actor,k)=>{
            actor.head.getWorldPosition(point).project(lens)
            if (i>=0) {
              dx=Math.max(dx,Math.abs(point.x-previous[k].x)/2)
              dy=Math.max(dy,Math.abs(point.y-previous[k].y)/2)
            }
            previous[k].copy(point)
          })
        }
        expect(blades).toBe(5)
        const shot = w+'×'+h+' / '+gap
        expect(dx,shot).toBeLessThan(.025)
        expect(dy,shot).toBeLessThan(.025)
      }
    } finally {
      rig.light.dispose()
    }
  })

  it('暂停时往返旋屏保持完整取景，恢复后的镜头与未旋屏一致', () => {
    const rig = lightRig(new Texture())
    const actors = [fighterView(false,rig),fighterView(true,rig)]
    const portrait = {aspect:320/480,area:battleViewport(320,480,126,321,110,133)!}
    const landscape = {aspect:480/320,area:battleViewport(480,320,68,186,118,317)!}
    function camera(duel: Duel) {
      const lens = new PerspectiveCamera(45,1,.055,125)
      const frame = battleCamera(lens)
      const fit = frameBattleHud(lens,actors)
      return (layout: typeof portrait, dt: number, snap = false) => {
        lens.aspect = layout.aspect
        frame(duel,dt,0,.18,.032,duel.elapsed,snap)
        fit(layout.area,dt,snap)
        lens.updateMatrixWorld()
        return lens.projectionMatrix.clone().multiply(lens.matrixWorldInverse).elements
      }
    }
    const expected = (matrix: number[]) => matrix.map(value=>expect.closeTo(value,9))
    try {
      for (const [start,other] of [[portrait,landscape],[landscape,portrait]]) {
        const d = new Duel(1,()=>.5)
        const direct = camera(d), rotated = camera(d)
        d.command('dash')
        let before: number[] = []
        for (let i=0;i<15;i++) {
          d.tick()
          d.tick()
          actors.forEach((a,k)=>a.animate(k?d.rival:d.player,d.elapsed,i?1/60:0,false,0))
          before = direct(start,1/60,!i)
          rotated(start,1/60,!i)
        }
        const turned = rotated(other,0)
        expect(turned).not.toEqual(expected(before))
        expect(rotated(start,0)).toEqual(expected(before))
        expect(rotated(other,0)).toEqual(expected(turned))
        expect(rotated(start,1/60)).toEqual(expected(direct(start,1/60)))
      }
    } finally {
      rig.light.dispose()
    }
  })

  it('同一局旋屏后首帧按新布局取景，不沿用上一方向的缩放与偏移', () => {
    const rig = lightRig(new Texture())
    const actors = [fighterView(false,rig),fighterView(true,rig)]
    const lens = new PerspectiveCamera(45,320/480,.055,125)
    const frame = battleCamera(lens)
    const fit = frameBattleHud(lens,actors)
    const duel = new Duel()
    duel.player.z = 1
    duel.rival.z = -1
    const portrait = battleViewport(320,480,126,321,110,133)!
    const landscape = battleViewport(480,320,68,186,118,317)!
    try {
      actors.forEach((a,k)=>a.animate(k?duel.rival:duel.player,0,0,false,0))
      frame(duel,1/60,0,0,0,0,true)
      fit(portrait,1/60,true)
      for (const area of [landscape,portrait]) {
        lens.aspect = area===landscape ? 480/320 : 320/480
        frame(duel,1/60,0,0,0,0,false)
        fit(area,1/60,false)
        const rotated = lens.projectionMatrix.clone()
        lens.updateProjectionMatrix()
        fit(area,1/60,true)
        expect(rotated.elements).toEqual(lens.projectionMatrix.elements)
      }
    } finally {
      rig.light.dispose()
    }
  })

  it('实战头盔与双靴避开血条、摇杆和招式栏，结算恢复原取景', () => {
    const rig = lightRig(new Texture())
    const actors = [fighterView(false,rig),fighterView(true,rig)]
    const lens = new PerspectiveCamera(45,1,.055,125)
    const frame = battleCamera(lens)
    const fit = frameBattleHud(lens,actors)
    const point = new Vector3()
    try {
      // Browser measurements: the bottom of the status bar, the top of
      // the skills, the right of the joystick and the left of the skills.
      for (const [w,h,top,bottom,left,right] of [
        [320,480,126,321,110,133], [480,320,68,186,118,317],
        [320,568,126,405,110,133], [640,480,68,302,142,436], [861,390,85,289,244,536],
      ]) {
        lens.aspect = w/h
        const area = battleViewport(w,h,top,bottom,left,right)!
        const duel = new Duel(1,()=>.5)
        let clearance = Infinity
        for (let i=0;i<80;i++) {
          if (i===4) duel.command('dash')
          if (i===15) duel.command('cleave')
          for (let j=0;j<4;j++) duel.tick()
          actors.forEach((a,k)=>{
            a.animate(k?duel.rival:duel.player,i/30,i?1/30:0,false,0)
            a.root.updateMatrixWorld(true)
          })
          frame(duel,1/30,0,.18,.06,i/30,!i)
          lens.updateMatrixWorld()
          fit(area,1/30,!i)
          for (const a of actors) {
            for (const part of [a.head,...a.limbs.map(l=>l.foot)]) {
              const {position} = part.geometry.attributes
              for (let j=0;j<position.count;j+=12) {
                point.fromBufferAttribute(position,j).applyMatrix4(part.matrixWorld).project(lens)
                const x=(1+point.x)*w/2, y=(1-point.y)*h/2
                clearance=Math.min(clearance,y-top,h-y,Math.max(bottom-y,Math.min(x-left,right-x)))
              }
            }
          }
        }
        expect(clearance,w+'×'+h).toBeGreaterThan(0)
        frame(duel,1/30,.5,0,0,3,false)
        const original=lens.projectionMatrix.clone()
        fit(area,1/30,false,.5)
        expect(lens.projectionMatrix.equals(original)).toBe(true)
      }
    } finally {
      rig.light.dispose()
    }
  })

  it('演练中两人头盔和脚底避开连招步骤与按键区域', () => {
    const rig = lightRig(new Texture())
    const actors = [fighterView(false,rig),fighterView(true,rig)]
    const point = new Vector3()
    const lens = new PerspectiveCamera()
    for (const lesson of lessons) {
      const d = new ComboPractice(lesson,true)
      for (let i=0;i<60;i++) {
        for (let j=0;j<4;j++) d.tick()
        actors.forEach((actor,index)=>{
          actor.animate(index?d.rival:d.player,i/30,i?(d.freeze?.08:1)/30:0,false,0)
          actor.root.updateMatrixWorld(true)
        })
        // The lower bound is the top edge of the first row of action buttons.
        for (const [w,h,top,bottom] of [
          [320,320,142,249],[320,480,142,401],[320,568,156,424],
          [480,320,96,249],[559,500,156,356],[568,320,96,249],[1440,900,145,772],
        ]) {
          lens.aspect=w/h
          practiceCamera(lens,d,h,0,0,i/30)
          lens.updateMatrixWorld()
          let clearance=Infinity
          for (const actor of actors) {
            for (const part of [actor.head,...actor.limbs.map(l=>l.foot)]) {
              const {position}=part.geometry.attributes
              for(let j=0;j<position.count;j+=6){
                point.fromBufferAttribute(position,j).applyMatrix4(part.matrixWorld).project(lens)
                const y=(1-point.y)*h/2
                clearance=Math.min(clearance,y-top,bottom-y,(1-Math.abs(point.x))*w/2)
              }
            }
          }
          expect(clearance,lesson.name+' '+w+'×'+h).toBeGreaterThan(0)
        }
      }
    }
    rig.light.dispose()
  })

  it.each([[320, 700], [390, 844], [768, 1024], [1280, 720], [844, 390]])(
    '%i × %i 场边转向、贴身交错、跃斩和结算时两人都在画面内',
    (width, height) => {
      const lens = new PerspectiveCamera(45, width / height, .055, 125)
      const frame = battleCamera(lens)
      const d = new Duel()
      const p = d.player, r = d.rival
      const screen = new Vector3()
      let maxX = 0, maxY = 0, separation = 1
      for (let i = 0; i < 400; i++) {
        const angle = i * .19
        const radius = i < 200 ? .61 : .61 + (LIMIT - .61) * Math.sin((i - 200) * Math.PI / 200)
        p.x = Math.sin(angle) * radius
        p.z = Math.cos(angle) * radius + LIMIT - radius
        r.x = -p.x
        r.z = -Math.cos(angle) * radius + LIMIT - radius
        p.move = 'cleave'
        r.move = 'crush'
        p.time = r.time = i / 30 % 1
        frame(d, 1 / 30, i > 360 ? 1.2 : 0, .34, .115, i / 30, i === 0)
        lens.updateMatrixWorld()
        const project = (x: number, y: number, z: number) => screen.set(x, y, z).project(lens)
        const x = project(p.x, 1, p.z).x
        separation = Math.min(separation, project(r.x, 1, r.z).x - x)
        for (const f of [p, r]) {
          for (const y of [0, (f.enemy ? 2.4 : 2) + jumpHeight(f)]) {
            for (const side of [-.36, .36]) {
              project(f.x + side, y, f.z)
              maxX = Math.max(maxX, Math.abs(screen.x))
              maxY = Math.max(maxY, Math.abs(screen.y))
            }
          }
        }
      }
      expect(maxX).toBeLessThan(.96)
      expect(maxY).toBeLessThan(.86)
      expect(separation).toBeGreaterThan(.08)
    },
  )
})
