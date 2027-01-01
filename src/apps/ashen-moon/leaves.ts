import * as THREE from 'three'
import type { DuelEvent } from './duel'
import { seeded, TAU } from './geometry'

// Five pointed lobes, folded along the midrib. The centre and outer tips
// catch the light differently as a leaf tumbles past the camera.
function mapleLeaf() {
  const shape=new THREE.BufferGeometry()
  const vertices=[
    0,.18,-.22,
    -.09,0,-.35, -.87,-.23,-.57, -.51,.02,-.08, -1,-.1,.46,
    -.29,.07,.27, 0,.32,1.32, .31,.01,.27, .98,-.32,.43,
    .51,-.04,-.11, .81,-.16,-.55, .09,0,-.35, 0,-.15,-1.17,
  ]
  const indices:number[]=[], color:number[]=[]
  for(let i=0;i<vertices.length/3;i++) {
    const tint=i===0 ? .86 : i===12 ? .21 : i%2 ? .45 : 1.16
    color.push(tint,tint*tint,tint*.9)
    if (i>1 && i<12) indices.push(0,i-1,i)
  }
  indices.push(0,11,1,1,11,12)
  shape.setIndex(indices)
  shape.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  shape.setAttribute('color',new THREE.Float32BufferAttribute(color,3))
  return shape
}

export function createLeafDrift() {
  const rand=seeded(321)
  const count=550, airborne=295
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,vertexColors:true})
  const mesh=new THREE.InstancedMesh(mapleLeaf(),material,count)
  const item=new THREE.Object3D()
  const gusts:{x:number;z:number;start:number;strength:number}[]=[]
  let last=0,refresh=true
  const data=Array.from({length:count},(_,i)=>{
    const spark=i%3===0
    const still=i>=airborne
    mesh.setColorAt(i,new THREE.Color(spark&&!still?0xffac42:rand()<.5?0xec3819:0x9d1513))
    const size=spark&&!still?.007+rand()*.009:.032+rand()*.049
    return {x:rand()*22-11,y:rand()*9,z:rand()*22-11,size,phase:rand()*TAU,spark,still}
  })
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  function setQuality(scale:number) {
    const next=Math.round(count*Math.min(1,Math.max(.58,scale)))
    // Hidden leaves may still carry the transform of a previous impact.
    if(next>mesh.count)refresh=true
    mesh.count=next
  }
  function react(e:DuelEvent) {
    const strength=e.effect==='break'||e.effect==='kill'?.95:e.effect==='parry'?.78:
      e.effect==='hit'?.56:e.effect==='block'?.38:e.effect==='swing'?.18:
      e.effect==='cast'&&e.move==='storm'?.3:0
    if(!strength)return
    const same=gusts.find(g=>g.start===last && Math.hypot(g.x-e.x,g.z-e.z)<.25)
    if(same) {
      same.strength=Math.max(same.strength,strength)
      return
    }
    // A trade can produce a sword tip and a contact on each side.
    if(gusts.length>=6)gusts.shift()
    gusts.push({x:e.x,z:e.z,start:last,strength})
  }
  function update(t:number) {
    last=t
    while(gusts.length && t-gusts[0].start>=1.12) {
      gusts.shift()
      refresh=true
    }
    const updated=gusts.length||refresh ? mesh.count : airborne
    for(let i=0;i<updated;i++) {
      const {x,y,z,phase,size,spark,still}=data[i]
      if(still) {
        item.position.set(x,.014,z)
        item.rotation.set(0,phase,0)
      } else {
        const time=t*(spark?1:.63)
        item.position.set(x+1.53*Math.sin(phase+time),spark?(y+time*1.24)%9:9-(y+time)%9,z+Math.sin(time*.73+phase))
        item.rotation.set(time*2+phase,phase+t,2.6*time)
      }
      // Sample each expanding front at the undisturbed point. Absolute age
      // keeps the lift, tumble and settling independent of render frequency.
      const p=item.position
      const px=p.x,pz=p.z,py=p.y
      for(const g of gusts) {
        const dx=px-g.x,dz=pz-g.z
        const r2=dx*dx+dz*dz
        if(r2>36 || py>4) continue
        const d=Math.sqrt(r2)
        const age=t-g.start-d/19
        if(age<=0)continue
        const strength=g.strength*(1-r2/36)**2*(1-py*.25)
        const lift=strength*(1-Math.exp(-21*age))*Math.exp(-4.8*age)*Math.min(1,(1.12-t+g.start)*6)
        const swirl=Math.sin(phase-age*14)*lift
        const inv=1/Math.max(.18,d)
        p.x+=(dx*lift*.62-dz*swirl*.26)*inv
        p.y+=lift*(still?.47:.23)
        p.z+=(dz*lift*.62+dx*swirl*.26)*inv
        item.rotation.z+=swirl*3.4
        item.rotation.x+=lift*2.7
      }
      item.scale.set(size,size*.38,size*(spark&&!still?1.4:.89))
      item.updateMatrix()
      mesh.setMatrixAt(i,item.matrix)
    }
    // Clear and update may run before a single GPU upload on restart.
    const matrix=mesh.instanceMatrix
    const range=matrix.updateRanges[0]
    if(range) range.count=Math.max(range.count,updated*matrix.itemSize)
    else matrix.addUpdateRange(0,updated*matrix.itemSize)
    matrix.needsUpdate=true
    refresh=false
  }
  update(0)
  function clear() {
    gusts.length=0
    refresh=true
    update(last)
  }
  return {mesh,react,update,clear,setQuality}
}
