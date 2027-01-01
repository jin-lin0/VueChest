import { BufferGeometry, Group, Mesh, PerspectiveCamera, Raycaster, Scene, Texture, Vector3, type WebGLRenderer } from 'three'
import { describe, expect, it } from 'vitest'
import { bladeCurve, bladeLength, guardOffset } from '../costume'
import { Fighter } from '../duel'
import { sculptFace } from '../faceSculpt'
import { fighterView, type FighterView } from '../fighterView'
import { finish } from '../finish'
import { menuCamera } from '../framing'
import { Carving, lightRig } from '../geometry'

// Sample the actual cornea, including the narrow triangles at the canthi.
// A sphere fitted to the pupil misses the recessed corners in profile.
function eyeSamples(geometry: BufferGeometry) {
  const {position,color}=geometry.attributes
  const {start,count}=geometry.drawRange
  const index=geometry.index!
  const samples: Vector3[]=[]
  const point=(i:number)=>new Vector3().fromBufferAttribute(position,index.getX(i))
  for(let i=start;i<start+count;i+=3){
    if(Math.round(color.getW(index.getX(i))*255)===finish.eye)
      samples.push(point(i).add(point(i+1)).add(point(i+2)).divideScalar(3))
  }
  return samples
}

// The head-space rays start and end between -3 and 20 mm. Retain every
// triangle crossing that slab, plus the full travel of both eyelids.
function eyeRegion(head: FighterView['head']) {
  return headSlice(head,-.004,.032)
}

function headSlice(head: FighterView['head'], bottom: number, top: number) {
  const {index,attributes:{position},drawRange:{start,count}}=head.geometry
  const visible:number[]=[]
  for(let i=start;i<start+count;i+=3){
    const a=index!.getX(i), b=index!.getX(i+1), c=index!.getX(i+2)
    const y1=position.getY(a), y2=position.getY(b), y3=position.getY(c)
    if(Math.max(y1,y2,y3)<bottom || Math.min(y1,y2,y3)>top)continue
    visible.push(a,b,c)
  }
  // Only the index changes. The original attributes still receive each blink.
  const region=new BufferGeometry()
  for(const [key,attribute] of Object.entries(head.geometry.attributes))region.setAttribute(key,attribute)
  region.setIndex(visible)
  region.setDrawRange(0,visible.length)
  return new Mesh(region,head.material)
}

describe('剑士模型与材质', () => {
  it.each([false,true])('敌方 %s · 两档画质下副手张开扶鞘，格挡四指环抱剑柄', enemy => {
    const rig=lightRig(new Texture())
    const actor=fighterView(enemy,rig)
    const {support,weapon,sheath}=actor
    const fighter=new Fighter(enemy,100)
    const ray=new Raycaster(), axis=new Vector3(), dir=new Vector3()
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    for(const fine of [true,false]){
      rig.uniforms.fineDetail.value=fine
      support.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),support.geometry,support.material,new Group())
      for(const menu of [true,false]){
        fighter.enter(menu?'idle':'guard')
        actor.animate(fighter,0,0,menu,0)
        actor.root.updateMatrixWorld(true)
        const prop=menu?sheath:weapon
        // Cast from inside the prop, not from a marker attached to the hand.
        for(const z of [-.04,-.014,.013,.041]){
          axis.set(0,0,menu?.108-z:z-.126).applyMatrix4(prop.matrixWorld)
          let hits=0, nearest=Infinity
          for(let i=0;i<24;i++){
            const a=i*Math.PI/12
            dir.set(Math.cos(a),Math.sin(a),0).transformDirection(prop.matrixWorld)
            ray.set(axis,dir)
            const contact=ray.intersectObject(support)[0]
            if(!contact)continue
            const r=contact.distance/actor.root.scale.x
            nearest=Math.min(nearest,r)
            if(r<(menu?.1:.04))hits++
          }
          expect(hits).toBeGreaterThan(12)
          expect(nearest).toBeGreaterThan(menu?.03:.021)
        }
      }
    }
    rig.light.dispose()
  })

  it('行者瞳距和眼裂保持成人比例，眼球从两角向瞳孔隆起', () => {
    const rig=lightRig(new Texture())
    function eyes(enemy: boolean) {
      const {head}=fighterView(enemy,rig)
      expect(head.material.uniforms.rival.value).toBe(Number(enemy))
      const {position,color} = head.geometry.attributes
      const points = []
      for (let i=0;i<position.count;i++) {
        if (Math.round(color.getW(i)*255)!==finish.eye) continue
        points.push({x:position.getX(i), y:position.getY(i), z:position.getZ(i)})
      }
      return points
    }
    const player=eyes(false), rival=eyes(true)
    for (const side of [-1,1]) {
      const lens=player.filter(p=>p.x*side>0).sort((a,b)=>(a.x-b.x)*side)
      const inner=lens[0], outer=lens[lens.length-1]
      const ember=rival.filter(p=>p.x*side>0).map(p=>p.x*side)
      expect((outer.x-inner.x)*side).toBeLessThan(Math.max(...ember)-Math.min(...ember))
      // Keep the iris inside the aperture on either side of the bridge.
      expect((inner.x+outer.x)*side).toBeCloseTo(.064,5)
      expect((outer.x-inner.x)*side).toBeCloseTo(.031,5)
      const centre=.032+side*.00125, radius=.0059
      expect(inner.x*side).toBeLessThan(centre-radius)
      expect(outer.x*side).toBeGreaterThan(centre+radius)
      const iris=lens.filter(p=>Math.abs(p.x*side-centre)<radius)
      const opening=Math.max(...iris.map(p=>p.y))-Math.min(...iris.map(p=>p.y))
      expect(opening).toBeGreaterThan(.007)
      expect(opening).toBeLessThan(.011)
      expect(Math.max(inner.z,outer.z)+.003).toBeLessThan(Math.max(...iris.map(p=>p.z)))
    }
    rig.light.dispose()
  })

  it.each([true,false])('精细模式 %s · 鼻翼到下巴连续，脸颊和后脑共用边缘', fine => {
    const carving=new Carving()
    sculptFace(carving)
    const rig=lightRig(new Texture())
    const head=carving.mesh(rig.surface(.82))
    const geometry=head.geometry
    rig.uniforms.fineDetail.value=fine
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),geometry,head.material,new Group())
    const {position}=geometry.attributes
    const index=geometry.index!
    // Count shared edges across the front, profile and nape, excluding the
    // neck opening inside the collar and the separate locks of hair.
    const edges=new Map<string,number>()
    const vertex=(i:number)=>new Vector3().fromBufferAttribute(position,index.getX(i))
    const {start,count}=geometry.drawRange
    for(let i=start;i<start+count;i+=3) {
      if(Math.round(geometry.attributes.color.getW(index.getX(i))*255)!==finish.skin) continue
      for(let j=0;j<3;j++) {
        const a=vertex(i+j), b=vertex(i+(j+1)%3)
        const mid=a.clone().lerp(b,.5)
        if(mid.y>-.025||mid.y<-.105)continue
        const key=[a.toArray(),b.toArray()].sort().join('|')
        edges.set(key,(edges.get(key)??0)+1)
      }
    }
    rig.light.dispose()
    expect(edges.size).toBeGreaterThan(500)
    expect([...edges].filter(([,faces])=>faces!==2)).toEqual([])
  })

  it.each([true,false])('精细模式 %s · 鼻梁顺滑过渡到鼻尖，两侧鼻翼各自隆起', fine => {
    const rig=lightRig(new Texture())
    rig.uniforms.fineDetail.value=fine
    const {head}=fighterView(false,rig)
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),head.geometry,head.material,new Group())
    const mesh=headSlice(head,-.042,.005)
    const ray=new Raycaster()
    const sample=(x:number,y:number)=>{
      ray.ray.origin.set(x/1000,y/1000,.23)
      return ray.intersectObject(mesh)[0]
    }
    // Measure the bridge against the chord between its ends. Track the
    // turn over 6 mm all the way under the tip so a kink cannot just move.
    const top=sample(0,4).point.z, end=sample(0,-17).point.z
    let deviation=0,bridgeTurn=0,turn=0
    const normals:Vector3[]=[]
    for(let y=4;y>=-41;y-=.5){
      const {point,normal}=sample(0,y)
      if(y>=-17)deviation=Math.max(deviation,Math.abs(point.z-top-(end-top)*(4-y)/21))
      if(normals.length>=12) {
        const bend=normal!.angleTo(normals[normals.length-12])
        // The underside turns more sharply than the bridge leading into
        // the tip. Its larger allowance must not hide a kink above it.
        if(y>=-23)bridgeTurn=Math.max(bridgeTurn,bend)
        turn=Math.max(turn,bend)
      }
      normals.push(normal!)
    }
    expect(end-top).toBeGreaterThan(.009)
    expect(deviation).toBeLessThan(.0008)
    expect(bridgeTurn).toBeLessThan(40*Math.PI/180)
    expect(turn).toBeLessThan(68*Math.PI/180)
    const tip=sample(0,-23)
    expect(tip.point.z-end).toBeGreaterThan(.002)
    expect(tip.normal!.z).toBeGreaterThan(.98)
    for(const side of [-1,1]){
      const crease=sample(side*10,-27).point.z
      const wing=sample(side*14,-27).point.z
      expect(wing-crease).toBeGreaterThan(.0004)
      expect(wing-sample(side*20,-27).point.z).toBeGreaterThan(.004)
    }
    rig.light.dispose()
  })

  it.each([true,false])('精细模式 %s · 鼻翼包住鼻孔，鼻尖与唇缝两侧的曲面平缓对齐', fine => {
    const rig=lightRig(new Texture())
    rig.uniforms.fineDetail.value=fine
    const {head}=fighterView(false,rig)
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),head.geometry,head.material,new Group())
    const mesh=headSlice(head,-.061,-.021)
    const ray=new Raycaster()
    const sample=(x:number,y:number)=>{
      ray.ray.origin.set(x/1000,y/1000,.23)
      return ray.intersectObject(mesh)[0]
    }
    // The alar rim should stand in front of the dark nostril even with
    // the colour map removed. Keep a rounded tip above the narrow septum.
    const tip=sample(0,-23).point.z
    for(const side of [-1,1]){
      const pit=sample(side*10,-31.3).point.z
      const rim=sample(side*14,-31.3).point.z
      expect(rim-pit).toBeGreaterThan(.001)
      expect(rim-pit).toBeLessThan(.0035)
      expect(tip-sample(side*4,-23).point.z).toBeLessThan(.003)
      expect(tip-sample(side*10,-23).point.z).toBeGreaterThan(.006)
    }
    // A flat mouth would also pass a smoothness check.
    const seam=sample(0,-53).point.z
    expect(sample(0,-49).point.z-seam).toBeGreaterThan(.0015)
    expect(sample(0,-57).point.z-seam).toBeGreaterThan(.001)
    let bias=0,turn=0
    for(const x of [0,4,8,12,16]){
      for(const [from,to] of [[-34,-23],[-58,-48]]){
        let previous: Vector3|undefined
        for(let y=from;y<=to;y+=.5){
          const right=sample(x,y).normal!, left=sample(-x,y).normal!
          left.x*=-1
          bias=Math.max(bias,right.angleTo(left))
          if(previous)turn=Math.max(turn,previous.angleTo(right))
          previous=right
        }
      }
    }
    rig.light.dispose()
    expect(bias).toBeLessThan(5*Math.PI/180)
    expect(turn).toBeLessThan(27*Math.PI/180)
  })

  it.each([true,false])('精细模式 %s · 唇峰止于嘴角，耳下的下颌线平滑收进颈部', fine => {
    const rig=lightRig(new Texture())
    rig.uniforms.fineDetail.value=fine
    const {head}=fighterView(false,rig)
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),head.geometry,head.material,new Group())
    const mesh=headSlice(head,-.095,-.024)
    const ray=new Raycaster()
    let bulge=0,cheekTurn=0,jawTurn=0
    for(const side of [-1,1]){
      // From the cheekbone down past the lips, measure how far the
      // cheek projects again after its deepest point so far.
      ray.ray.direction.set(0,0,-1)
      for(const x of [30,34,38,42]){
        let nearestToNeck=Infinity, previous:Vector3|undefined
        for(let y=-25;y>=-65;y--){
          ray.ray.origin.set(side*x/1000,y/1000,.23)
          const {point:{z},normal}=ray.intersectObject(mesh)[0]
          // A shallow crease can still cast a stripe at the corner of the mouth.
          if(previous)cheekTurn=Math.max(cheekTurn,previous.angleTo(normal!))
          previous=normal!
          nearestToNeck=Math.min(nearestToNeck,z)
          bulge=Math.max(bulge,z-nearestToNeck)
        }
      }
      // Look in from the side between the earlobe and the hat ties.
      // Preserve a jaw angle even if all its normals are smooth.
      ray.ray.direction.set(-side,0,0)
      for(const z of [16,25,35]){
        let start=0, end=0, previous:Vector3|undefined
        for(let y=-40;y>=-94;y--){
          ray.ray.origin.set(side*.15,y/1000,z/1000)
          const hit=ray.intersectObject(mesh)[0]
          if(previous)jawTurn=Math.max(jawTurn,previous.angleTo(hit.normal!))
          previous=hit.normal!
          if(y===-55)start=side*hit.point.x
          end=side*hit.point.x
        }
        expect(start-end).toBeGreaterThan(.015)
      }
    }
    rig.light.dispose()
    expect(bulge).toBeLessThan(.0006)
    expect(cheekTurn).toBeLessThan(6.5*Math.PI/180)
    expect(jawTurn).toBeLessThan(10*Math.PI/180)
  })

  it.each([true,false])('精细模式 %s · 眼睑与眼窝共用边缘，内外眼角没有突变的折面', fine => {
    const rig=lightRig(new Texture())
    rig.uniforms.fineDetail.value=fine
    const {head}=fighterView(false,rig)
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),head.geometry,head.material,new Group())
    const mesh=headSlice(head,0,.036)
    const {index,attributes:{position,color}}=mesh.geometry
    const surface=(i:number)=>Math.round(color.getW(i)*255)
    const at=(i:number)=>new Vector3().fromBufferAttribute(position,i)
    const inside=(p:Vector3)=>p.z>.06 && p.y>.003 && p.y<.034 && Math.abs(p.x)>.01 && Math.abs(p.x)<.054
    // Only the opening against the eye can have an unpaired skin edge.
    // Matching by vertex index also catches coincident but split normals.
    const eye=new Set<string>()
    const edges=new Map<string,number>()
    for(let i=0;i<index!.count;i+=3){
      const ids=[index!.getX(i),index!.getX(i+1),index!.getX(i+2)]
      if(surface(ids[0])===finish.eye)for(const id of ids)eye.add(at(id).toArray().join())
      if(surface(ids[0])!==finish.skin)continue
      for(let j=0;j<3;j++){
        const a=ids[j],b=ids[(j+1)%3]
        if(!inside(at(a)) || !inside(at(b)))continue
        const key=a<b ? a+':'+b : b+':'+a
        edges.set(key,(edges.get(key)??0)+1)
      }
    }
    expect(edges.size).toBeGreaterThan(1000)
    const openings=[...edges].filter(([,count])=>count!==2)
    expect(openings.length).toBeGreaterThan(0)
    for(const [key,count] of openings){
      expect(count).toBe(1)
      for(const id of key.split(':'))expect(eye.has(at(Number(id)).toArray().join())).toBe(true)
    }

    const ray=new Raycaster()
    let turn=0
    for(const side of [-1,1])for(const x of [17.5,18,20,26,32,40,45,47.5]){
      let last:Vector3|undefined
      for(let y=3;y<=34;y+=.25){
        ray.ray.origin.set(side*x/1000,y/1000,.2)
        const hit=ray.intersectObject(mesh)[0]
        const normal=surface(hit.face!.a)===finish.skin ? hit.normal : undefined
        if(normal && last)turn=Math.max(turn,last.angleTo(normal))
        last=normal
      }
    }
    rig.light.dispose()
    expect(turn).toBeLessThan(18*Math.PI/180)
  })

  it.each([true,false])('精细模式 %s · 下眼睑贴着角膜，向颧骨平缓过渡', fine => {
    const rig=lightRig(new Texture())
    rig.uniforms.fineDetail.value=fine
    const {head}=fighterView(false,rig)
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),head.geometry,head.material,new Group())
    const mesh=eyeRegion(head)
    const ray=new Raycaster(new Vector3(),new Vector3(0,0,-1))
    const {color}=mesh.geometry.attributes
    const sample=(x:number,y:number)=>{
      ray.ray.origin.set(x/1000,y/1000,.23)
      return ray.intersectObject(mesh)[0]
    }
    let projection=-Infinity, turn=0
    for(const side of [-1,1])for(const x of [22,27,32,37,42]){
      const cornea=sample(side*x,15)
      expect(Math.round(color.getW(cornea.face!.a)*255)).toBe(finish.eye)
      const normals:Vector3[]=[]
      for(let y=-3;y<15;y+=.25){
        const hit=sample(side*x,y)
        if(Math.round(color.getW(hit.face!.a)*255)===finish.eye)break
        if(y>=9)projection=Math.max(projection,hit.point.z-cornea.point.z)
        normals.push(hit.normal!)
      }
      // Leave room for the rolled margin in the last 1.25 mm before the eye.
      for(let i=1;i<normals.length-5;i++)turn=Math.max(turn,normals[i-1].angleTo(normals[i]))
    }
    rig.light.dispose()
    expect(projection).toBeLessThan(.0006)
    expect(turn).toBeLessThan(36*Math.PI/180)
  })

  it('眨眼时睫毛边沿角膜滑动，闭眼后与下眼睑逐点合拢', () => {
    const rig=lightRig(new Texture())
    const actor=fighterView(false,rig), fighter=new Fighter(false,140)
    const {position,color}=actor.head.geometry.attributes
    // Find the seam by matching the two surfaces, independent of vertex order.
    const columns=new Map<number,Vector3[]>()
    const skin=new Map<string,number>()
    for(let i=0;i<position.count;i++){
      const id=Math.round(color.getW(i)*255)
      const p=new Vector3().fromBufferAttribute(position,i)
      if(id===finish.skin)skin.set(p.toArray().join(),i)
      if(id!==finish.eye)continue
      const points=columns.get(p.x)??[]
      points.push(p)
      columns.set(p.x,points)
    }
    expect(columns.size).toBeGreaterThan(30)
    actor.animate(fighter,2.8+.083/2,0,true,0)
    const seam=[...columns.values()].map(points=>{
      points.sort((a,b)=>a.y-b.y)
      const bottom=points[0], top=points.at(-1)!
      const i=skin.get(top.toArray().join())!
      const mid=points[Math.floor(points.length/2)]
      expect(new Vector3().fromBufferAttribute(position,i).distanceTo(mid)).toBeLessThan(.00005)
      return {i,bottom}
    })
    actor.animate(fighter,2.9,0,true,0)
    for(const {i,bottom} of seam)expect(new Vector3().fromBufferAttribute(position,i)).toEqual(bottom)
    rig.light.dispose()
  })

  it('回眸时上眼睑盖住双眼，睁眼和进入战斗后完整恢复', () => {
    const rig=lightRig(new Texture())
    const actor=fighterView(false,rig), fighter=new Fighter(false,140)
    const head=actor.head, {position,normal,color}=head.geometry.attributes
    const original=position.array.slice(), rest=normal.array.slice()
    const camera=new PerspectiveCamera(45,1.6,.055,125)
    const p=new Vector3(), ray=new Raycaster()
    const samples=eyeSamples(head.geometry).filter(point=>
      Math.abs(Math.abs(point.x)-.032)<.01 && Math.abs(point.y-.015)<.002)
    function visible(time:number){
      menuCamera(camera,time)
      actor.animate(fighter,time,0,true,0)
      actor.root.updateMatrixWorld(true)
      let eyes=0
      for(const point of samples){
        p.copy(point).applyMatrix4(head.matrixWorld)
        ray.set(camera.position,p.sub(camera.position).normalize())
        const hit=ray.intersectObject(head)[0]
        const id=Math.round(color.getW(hit.face!.a)*255)
        if(id===finish.eye)eyes++
        else expect(id).toBe(finish.skin)
      }
      return eyes
    }
    const open=visible(0)
    expect(open).toBeGreaterThan(100)
    expect(open).toBe(samples.length)
    const closing=visible(2.84)
    expect(closing).toBeGreaterThan(0)
    expect(closing).toBeLessThan(open)
    expect(visible(2.90)).toBe(0)
    expect(visible(3.10)).toBe(open)
    expect(position.array).toEqual(original)
    expect(normal.array).toEqual(rest)
    expect(visible(7.30)).toBe(0)
    actor.animate(fighter,7.30,0,false,0)
    expect(position.array).toEqual(original)
    expect(normal.array).toEqual(rest)
    rig.light.dispose()
  })

  it.each([true,false])('精细模式 %s · 眼角贴合眼窝，左右侧看闭眼不露白', fine => {
    const rig=lightRig(new Texture())
    rig.uniforms.fineDetail.value=fine
    const actor=fighterView(false,rig), fighter=new Fighter(false,140)
    const {head}=actor
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),head.geometry,head.material,new Group())
    // Work in head space to keep the sightlines fixed throughout the blink.
    const mesh=eyeRegion(head)
    const ray=new Raycaster(), origin=new Vector3(), dir=new Vector3()
    const samples=eyeSamples(mesh.geometry)
    expect(samples.length).toBeGreaterThan(0)
    let jump=0, exposed=0
    for(const t of [0,2.84,2.90]){
      actor.animate(fighter,t,0,true,0)
      for(const side of [-1,1]){
        // Cross the outer corner in quarter-millimetre steps. A detached
        // edge jumps several millimetres from the lid to the cheek.
        for(const y of [15,17,18]){
          let last: number|undefined
          for(let x=44;x<=51;x+=.25){
            ray.set(origin.set(side*x/1000,y/1000,.23),dir.set(0,0,-1))
            const z=ray.intersectObject(mesh)[0].point.z
            if(last!==undefined)jump=Math.max(jump,Math.abs(z-last))
            last=z
          }
        }
        if(t!==2.90)continue
        origin.set(side*3*Math.sin(Math.PI/3),.015,1.59)
        for(const point of samples){
          ray.set(origin,dir.copy(point).sub(origin).normalize())
          const hit=ray.intersectObject(mesh)[0]
          if(Math.round(mesh.geometry.attributes.color.getW(hit.face!.a)*255)===finish.eye)exposed++
        }
      }
    }
    rig.light.dispose()
    expect(jump).toBeLessThan(.0015)
    expect(exposed).toBe(0)
  })

  it.each([true,false])('精细模式 %s · 耳轮露在鬓发外，帽绳与脸侧保持间距', fine => {
    const rig=lightRig(new Texture())
    rig.uniforms.fineDetail.value=fine
    const {head}=fighterView(false,rig)
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),head.geometry,head.material,new Group())
    const mesh=new Mesh(head.geometry,head.material)
    const ray=new Raycaster()
    for(const side of [-1,1]){
      const across=(y:number,z:number)=>{
        ray.set(new Vector3(side*.15,y,z),new Vector3(-side,0,0))
        return ray.intersectObject(mesh).filter(h=>h.point.x*side>0).map(h=>({
          surface:Math.round(mesh.geometry.attributes.color.getW(h.face!.a)*255),
          x:h.point.x*side,
        }))
      }
      for(const [y,z] of [[-.019,-.003],[0,-.008],[.014,-.006]]){
        const hits=across(y,z)
        expect(hits[0].surface).toBe(finish.skin)
        const skull=hits.filter(h=>h.surface===finish.skin).at(-1)!
        const flare=hits[0].x-skull.x
        expect(flare).toBeGreaterThan(.005)
        expect(flare).toBeLessThan(.018)
      }
      for(const [y,z] of [[-.025,.045],[0,.041],[.015,.039]]){
        const hits=across(y,z)
        const cord=hits.filter(h=>h.surface===finish.cord).at(-1)!
        const cheek=hits.find(h=>h.surface===finish.skin)!
        expect(cord.x-cheek.x).toBeGreaterThan(.003)
        expect(cord.x-cheek.x).toBeLessThan(.018)
      }
    }
    rig.light.dispose()
  })

  it('斗笠与颧宽适配双肩，帽檐和帽顶在动作避让范围内', () => {
    const rig=lightRig(new Texture())
    const actor=fighterView(false,rig)
    actor.animate(new Fighter(false,140),0,0,true,0)
    const {head,limbs}=actor
    const {position,color}=head.geometry.attributes
    let cheek=0, brim=0, bottom=Infinity, peak=0, envelope=0
    for(let i=0;i<position.count;i++){
      const x=position.getX(i), y=position.getY(i), z=position.getZ(i)
      const id=Math.round(color.getW(i)*255)
      // Measure across the cheekbones in front of the ears.
      if(id===finish.skin && z>.025 && Math.abs(y)<.015)cheek=Math.max(cheek,Math.abs(x))
      if(id!==finish.cane && !(id===finish.gold && y>.05))continue
      const r=Math.hypot(x,z)
      brim=Math.max(brim,r)
      bottom=Math.min(bottom,y)
      peak=Math.max(peak,y)
      envelope=Math.max(envelope,y+.56*r)
    }
    rig.light.dispose()
    expect(cheek*2).toBeGreaterThan(.148)
    expect(cheek*2).toBeLessThan(.16)
    expect(brim/cheek).toBeGreaterThan(2.9)
    expect(brim/cheek).toBeLessThan(3.5)
    // The whole head can be undersized even when its local ratios pass.
    // Compare in torso space, before the camera foreshortens the shoulders.
    const span=limbs[0].sleeve.position.distanceTo(limbs[1].sleeve.position)
    expect(cheek*2*head.scale.x/span).toBeCloseTo(1/3,1)
    expect(brim*2*head.scale.x/span).toBeGreaterThan(1)
    expect(brim*2*head.scale.x/span).toBeLessThan(1.1)
    expect(peak-bottom).toBeLessThan(.16)
    expect(bottom).toBeGreaterThan(.061)
    expect(brim).toBeLessThan(.235)
    expect(envelope).toBeLessThan(.22)
  })

  it.each([true,false])('精细模式 %s · 帽面和内衬沿同一弧度收口，帽带和绳头嵌在两层之间', fine => {
    const rig=lightRig(new Texture())
    rig.uniforms.fineDetail.value=fine
    const {head}=fighterView(false,rig)
    const renderer={getRenderTarget:()=>null} as WebGLRenderer
    head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),head.geometry,head.material,new Group())
    const mesh=new Mesh(head.geometry,head.material)
    const {position,color}=mesh.geometry.attributes
    const material=(i:number)=>Math.round(color.getW(i)*255)
    const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0))
    const layers=(x:number,z:number)=>{
      ray.ray.origin.set(x,.25,z)
      return ray.intersectObject(mesh).filter(h=>material(h.face!.a)===finish.cane).map(h=>h.point.y)
    }
    // Pass between the raised stays, from the inner band out to the lip.
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4+.07
      for(const r of [.114,.135,.174,.219]){
        const hits=layers(r*Math.sin(a),r*Math.cos(a))
        expect(hits).toHaveLength(2)
        expect(hits[0]-hits[1]).toBeCloseTo(.008,4)
      }
    }
    const anchors=new Set<string>()
    for(let i=0;i<position.count;i++){
      const id=material(i), y=position.getY(i)
      if(y<.105 || (id!==finish.leather && id!==finish.cord))continue
      const x=position.getX(i), hits=layers(x,position.getZ(i))
      expect(y).toBeLessThan(hits[0])
      expect(y).toBeGreaterThan(hits.at(-1)!)
      anchors.add(id===finish.leather?'band':x>0?'right':'left')
    }
    expect(anchors).toEqual(new Set(['band','left','right']))
    rig.light.dispose()
  })

  it.each([[320,700],[390,844],[844,390],[1440,900]])('%i × %i 菜单回眸时帽檐不出画，双眼不被遮挡', (w,h) => {
    const camera = new PerspectiveCamera(45,w/h,.055,125)
    const rig = lightRig(new Texture())
    const actor = fighterView(false,rig)
    const fighter = new Fighter(false,140)
    const {head} = actor
    const {position,color} = head.geometry.attributes
    const point = new Vector3(), ray = new Raycaster()
    for (const t of [0,.6,1.8,5.5,12.5]) {
      menuCamera(camera,t)
      camera.updateMatrixWorld()
      actor.animate(fighter,t,0,true,0)
      actor.root.updateMatrixWorld(true)
      let edge=0, crown=-Infinity, rim=Infinity, band=Infinity, chin=Infinity
      for (let i=0;i<position.count;i++) {
        point.fromBufferAttribute(position,i).applyMatrix4(head.matrixWorld).project(camera)
        edge=Math.max(edge,Math.abs(point.x),Math.abs(point.y))
        const id=Math.round(color.getW(i)*255)
        if(id===finish.skin && position.getZ(i)>.07)chin=Math.min(chin,point.y)
        if(id===finish.leather && position.getZ(i)>.1)band=Math.min(band,point.y)
        if(id===finish.cane || (id===finish.gold && position.getY(i)>.05)){
          crown=Math.max(crown,point.y)
          rim=Math.min(rim,point.y)
        }
      }
      expect(edge).toBeLessThan(1)
      // Compare the projected crown with the face from the front band to
      // the chin. Checking only the diameter misses a tall conical peak.
      const proportion=(crown-rim)/(band-chin)
      expect(proportion).toBeGreaterThan(.55)
      expect(proportion).toBeLessThan(.84)
      for (const side of [-1,1]) {
        point.set(side*.032+.00125,.01535,.096).applyMatrix4(head.matrixWorld)
        ray.set(camera.position,point.sub(camera.position).normalize())
        const front=ray.intersectObject(actor.root,true)[0]
        expect(front?.object===head).toBe(true)
        expect(Math.round(color.getW(front.face!.a)*255)).toBe(finish.eye)
      }
    }
    rig.light.dispose()
  })

  it.each([false,true])('敌方 %s · 各类表面保持独立，每个面法线有效，刀尖准确闭合', enemy => {
    const rig = lightRig(new Texture())
    const actor = fighterView(enemy,rig)
    const finishes = new Set<number>()
    const a = new Vector3(), b = new Vector3(), c = new Vector3()
    let worstNormal = 0, worstError = 0, smallest = Infinity, mixed = 0, bytes = 0, meshes = 0
    actor.root.traverse(obj => {
      if (!(obj instanceof Mesh)) return
      meshes++
      const {index,attributes} = obj.geometry
      const {position,normal,color} = attributes
      bytes+=index.array.byteLength
      for (const key of Object.keys(attributes)) bytes+=attributes[key].array.byteLength
      if (obj===actor.support || !color) expect(normal.array).toBeInstanceOf(Float32Array)
      else {
        expect(normal.array).toBeInstanceOf(Int16Array)
        expect(normal.normalized).toBe(true)
      }
      if (!color) return
      // Recompute from the original triangles, with a fresh floating-point
      // accumulator. Check direction as well as length after quantization.
      const reference = obj.geometry.clone()
      const {start}=obj.geometry.drawRange
      if(start)reference.setIndex(Array.from(index.array.slice(start)))
      reference.deleteAttribute('normal')
      reference.computeVertexNormals()
      for (let i=0;i<position.count;i++) {
        a.fromBufferAttribute(reference.attributes.normal,i)
        worstNormal = Math.max(worstNormal,Math.abs(a.length()-1))
        worstError = Math.max(worstError,a.distanceTo(b.fromBufferAttribute(normal,i)))
        finishes.add(Math.round(color.getW(i)*255))
      }
      for (let i=0;i<index.count;i+=3) {
        const x=index.getX(i), y=index.getX(i+1), z=index.getX(i+2)
        if (color.getW(x)!==color.getW(y) || color.getW(x)!==color.getW(z)) mixed++
        a.fromBufferAttribute(position,x)
        b.fromBufferAttribute(position,y).sub(a)
        c.fromBufferAttribute(position,z).sub(a)
        smallest=Math.min(smallest,b.cross(c).lengthSq())
      }
    })
    const missing: number[]=enemy?[finish.cane,finish.skin,finish.hair]:[finish.ivory]
    expect(finishes).toEqual(new Set(Object.values(finish).filter(f=>!missing.includes(f))))
    expect(mixed).toBe(0)
    expect(worstNormal).toBeLessThan(1e-5)
    expect(worstError).toBeLessThanOrEqual(Math.sqrt(3)*.5/32767)
    expect(smallest).toBeGreaterThan(1e-18)
    expect(meshes).toBe(19)
    expect(bytes).toBeLessThan(850_000)
    const tip = new Vector3(0,bladeCurve,guardOffset+bladeLength(enemy))
    for (const obj of [actor.weapon,...actor.weapon.children]) {
      const position = (obj as Mesh).geometry.attributes.position
      let ends = 0
      for (let i=0;i<position.count;i++) {
        if (position.getZ(i)<tip.z-1e-5) continue
        expect(a.fromBufferAttribute(position,i).distanceTo(tip)).toBeLessThan(1e-5)
        ends++
      }
      expect(ends).toBe(2)
    }
  })

  it('圆弧闭合处共享法线，上下折边保持分离', () => {
    const shape = new Carving()
    shape.loft([[0,1,1],[1,1,1],[1,0,0]],0xffffff,16)
    const { index, attributes:{position,normal} } = shape.geometry()
    expect(position.count).toBe(49)
    expect(index!.count/3).toBe(48)
    const normals: Vector3[] = []
    const p = new Vector3()
    for (let i=0;i<position.count;i++) {
      p.fromBufferAttribute(position,i)
      if (p.y===1 && p.z===1) normals.push(new Vector3().fromBufferAttribute(normal,i))
    }
    expect(normals).toHaveLength(2)
    expect(Math.abs(normals[0].dot(normals[1]))).toBeLessThan(.001)
  })

  it('阴影与倒影省去细小配件，主画面升档后恢复原始索引和阴影精度', () => {
    const rig = lightRig(new Texture())
    const { head } = fighterView(false,rig)
    const geometry = head.geometry
    const index = geometry.index
    const draw = (offscreen: boolean) => {
      const renderer = {getRenderTarget:()=>offscreen ? {} : null} as WebGLRenderer
      head.onBeforeRender(renderer,new Scene(),new PerspectiveCamera(),geometry,head.material,new Group())
      return geometry.drawRange.count
    }
    const full = draw(false)
    const coarse=geometry.drawRange.start
    expect(coarse).toBeGreaterThan(0)
    expect(coarse+full).toBe(index!.count)
    const shadow = draw(true)
    expect(geometry.drawRange.start).toBe(0)
    expect(shadow).toBeGreaterThan(0)
    expect(shadow).toBeLessThan(full*.7)
    expect(draw(false)).toBe(full)
    for (const [scale,resolution] of [[.58,384],[.7,512],[.84,768],[1,768]]) {
      rig.uniforms.fineDetail.value = scale>=.8
      rig.light.setQuality(scale)
      expect(1/rig.uniforms.shadowTexel.value).toBe(resolution)
      expect(draw(false)).toBe(scale>=.8 ? full : shadow)
      expect(geometry.drawRange.start).toBe(scale>=.8 ? coarse : 0)
      expect(geometry.index).toBe(index)
    }
    rig.light.dispose()
  })
})
