import { Group, Mesh, PerspectiveCamera, Raycaster, Scene, Texture, Vector3, type WebGLRenderer } from 'three'
import { describe, expect, it } from 'vitest'
import { bladeCurve, bladeLength, guardOffset } from '../costume'
import { Fighter } from '../duel'
import { faceGuard } from '../faceGuard'
import { fighterView } from '../fighterView'
import { finish } from '../finish'
import { menuCamera } from '../framing'
import { Carving, lightRig } from '../geometry'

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

  it('行者眼形比鬼将短，眼角比虹膜暗，两侧瞳孔均留有余量', () => {
    const rig=lightRig(new Texture())
    function eyes(enemy: boolean) {
      const {head}=fighterView(enemy,rig)
      expect(head.material.uniforms.rival.value).toBe(Number(enemy))
      const {position,color} = head.geometry.attributes
      const points = []
      for (let i=0;i<position.count;i++) {
        if (Math.round(color.getW(i)*255)!==finish.eye) continue
        points.push({x:position.getX(i), brightness:color.getX(i)+color.getY(i)+color.getZ(i)})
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
      const centre=.057, radius=.0075
      expect(inner.x*side).toBeLessThan(centre-radius)
      expect(outer.x*side).toBeGreaterThan(centre+radius)
      const iris=lens.filter(p=>Math.abs(p.x*side-centre)<radius)
      expect(Math.max(inner.brightness,outer.brightness)).toBeLessThan(Math.max(...iris.map(p=>p.brightness)))
    }
    rig.light.dispose()
  })

  it('行者下半面甲从鼻翼到下巴连续，两层甲片的内外边都接合', () => {
    const carving=new Carving()
    faceGuard(carving,false)
    const geometry=carving.geometry()
    const {position}=geometry.attributes
    const index=geometry.index!
    // A crease can have separate normals on each side. Match by position
    // and count only the interior edges, away from the neck and cheek trim.
    const edges=new Map<string,number>()
    const vertex=(i:number)=>new Vector3().fromBufferAttribute(position,index.getX(i))
    for(let i=0;i<index.count;i+=3) {
      for(let j=0;j<3;j++) {
        const a=vertex(i+j), b=vertex(i+(j+1)%3)
        const mid=a.clone().lerp(b,.5)
        if(Math.abs(mid.x)>.064||mid.y>-.025||mid.y<-.105||mid.z<.13)continue
        const key=[a.toArray(),b.toArray()].sort().join('|')
        edges.set(key,(edges.get(key)??0)+1)
      }
    }
    expect(edges.size).toBeGreaterThan(0)
    expect([...edges].filter(([,faces])=>faces!==2)).toEqual([])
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
      let edge=0
      for (let i=0;i<position.count;i++) {
        point.fromBufferAttribute(position,i).applyMatrix4(head.matrixWorld).project(camera)
        edge=Math.max(edge,Math.abs(point.x),Math.abs(point.y))
      }
      expect(edge).toBeLessThan(1)
      for (const side of [-1,1]) {
        point.set(side*.057,.026,.1575).applyMatrix4(head.matrixWorld)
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
    expect(finishes).toEqual(new Set(Object.values(finish).filter(f => f!==(enemy ? finish.cane : finish.ivory))))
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
    const full = draw(false), shadow = draw(true)
    expect(full).toBe(index!.count)
    expect(shadow).toBeGreaterThan(0)
    expect(shadow).toBeLessThan(full*.7)
    expect(draw(false)).toBe(full)
    for (const [scale,resolution] of [[.58,384],[.7,512],[.84,768],[1,768]]) {
      rig.uniforms.fineDetail.value = scale>=.8
      rig.light.setQuality(scale)
      expect(1/rig.uniforms.shadowTexel.value).toBe(resolution)
      expect(draw(false)).toBe(scale>=.8 ? full : shadow)
      expect(geometry.index).toBe(index)
    }
    rig.light.dispose()
  })
})
