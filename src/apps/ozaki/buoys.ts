import * as THREE from 'three'
import { batch, gearMaterial } from './equipment'
import type { RunPose } from './motion'
import type { SetPiece } from './outdoors'
import { floatingFlags } from './risk'
import { clamp, riskLines, stages } from './routes'
import { surface } from './surf'

const radius = .332
const marks = stages[3].marks

// 浮球内缘与判定线对齐。两种颜色各一次绘制，共用反光带、护圈和锚链环的造型。
function markers(side: number, material: THREE.Material) {
  const tint = side < 0 ? 0xff4817 : 0xffb600
  const parts = batch()
  parts.add(new THREE.SphereGeometry(.32,20,12).scale(1,.91,1),tint)
  parts.add(new THREE.TorusGeometry(.31,.022,6,24).rotateX(Math.PI/2).translate(0,.046,0),0x392e27)
  parts.add(new THREE.CylinderGeometry(.083,.116,1.51,14).translate(0,.988,0),tint)
  for (const y of [.63,1.12,1.61]) {
    const r = .129-.022*y
    parts.add(new THREE.CylinderGeometry(r,r+.004,.15,14).translate(0,y,0),0xfffbee)
  }
  parts.add(new THREE.SphereGeometry(.084,14,8).translate(0,1.74,0),tint)
  parts.add(new THREE.TorusGeometry(.052,.014,6,14).translate(0,.254,.107),0x50483a)
  const group = new THREE.InstancedMesh(parts.mesh(material).geometry,material,marks.length)
  group.name = side < 0 ? 'port-buoys' : 'starboard-buoys'
  group.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  return group
}

export function buoys(ctx: SetPiece) {
  const material = gearMaterial({ roughness:.31, metalness:.07 })
  const pair = [markers(-1,material),markers(1,material)]
  const flags = floatingFlags(ctx.uniforms.uTime)
  ctx.scene.add(...pair,flags)
  const gates = [...marks,...riskLines[3]]
  const rings = [new THREE.Vector4(),new THREE.Vector4()]
  ctx.uniforms.uBuoys = { value:rings }
  const pose = new THREE.Object3D()
  const smooth = THREE.MathUtils.smoothstep
  const deflection = new Float32Array(gates.length*2)
  let previous = -1
  return (run: RunPose, time: number) => {
    const reset = run.meters < previous || run.meters-previous > 4 || run.meters === 0
    for (let j=0;j<2;j++) {
      const side = 2*j-1
      let nearest = Infinity
      for (let i=0;i<gates.length;i++) {
        const mark = gates[i]
        const id = 2*i+j
        const d = mark.at-run.meters
        const anchor = mark.x+side*(mark.radius+radius)
        let push = 0
        // 板头的水流先推开浮球，过门后系绳把它拉回。通过瞬间保留冲量，随后转向不再牵动浮标。
        if (Math.abs(d)<12) {
          if (reset || d>=0 || previous<=mark.at) {
            const dx = anchor-run.x-run.drift*clamp(d/Math.max(1,run.speed),-.2,.2)
            const sign = !reset && d<3 && deflection[id] ? Math.sign(deflection[id]) : Math.sign(dx)||side
            deflection[id] = sign*clamp(.86-sign*dx,0,1.24)
          }
          const age = Math.max(0,-d-1.35)
          push = deflection[id]*(1-smooth(d,1.32,4.1))*Math.exp(-.062*age*age)*Math.cos(.57*age)
        }
        const x = anchor+push
        const h = surface(x,mark.at,time)
        const slope = surface(x+.5,mark.at,time)-surface(x-.5,mark.at,time)
        const pitch = surface(x,mark.at+.5,time)-surface(x,mark.at-.5,time)
        pose.position.set(x,h+.075,-mark.at)
        pose.rotation.set(.34*pitch,.17*Math.sin(time*1.2+i),.24*slope-.56*push,'ZXY')
        pose.updateMatrix()
        if (i<marks.length) pair[j].setMatrixAt(i,pose.matrix)
        else flags.setMatrixAt(id-2*marks.length,pose.matrix)
        if (Math.abs(d)<nearest) {
          nearest = Math.abs(d)
          rings[j].set(x,-mark.at,Math.abs(push),1-smooth(nearest,7,10))
        }
      }
      pair[j].instanceMatrix.needsUpdate = true
    }
    flags.instanceMatrix.needsUpdate = true
    previous = run.meters
  }
}
