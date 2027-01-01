// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import {
  InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Scene, ShaderMaterial,
  Texture, Vector3, WebGLRenderTarget,
} from 'three'
import { Duel } from '../duel'
import { battleViewport } from '../framing'
import { createStage } from '../stage'

// Keep the camera, actors and frame loop real. Record the size of the buffer
// and the projection at the point where the scene would be presented.
const size = vi.fn()
const present = vi.fn()
const animate = vi.fn()
let inspect: ((scene: Scene, camera: PerspectiveCamera) => void) | undefined
vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: class {
    setDrawingBufferSize = size
    setRenderTarget() {}
    render(scene: Scene, camera: PerspectiveCamera) {
      if (camera.isPerspectiveCamera) {
        const projection = camera.projectionMatrix.elements
        present(projection[5] / projection[0])
        inspect?.(scene,camera)
      }
    }
    dispose() {}
  },
}))
vi.mock('../fighterView', async importOriginal => {
  const { fighterView } = await importOriginal<typeof import('../fighterView')>()
  return { fighterView(...args: Parameters<typeof fighterView>) {
    const actor = fighterView(...args)
    const pose = actor.animate
    actor.animate = (...params) => { animate(); pose(...params) }
    return actor
  } }
})
vi.mock('../sky', () => ({
  makeNoise: () => new Texture(),
  makeSky: () => ({
    mesh: new Mesh(undefined, new ShaderMaterial({uniforms:{moonX:{value:0},time:{value:0}}})),
    ridges: new Texture(),
  }),
}))
vi.mock('../temple', () => ({
  glowTexture: () => new Texture(),
  temple: () => ({grounds:new Mesh(),update:vi.fn()}),
}))
vi.mock('../terrace', async importOriginal => ({
  ...await importOriginal<typeof import('../terrace')>(),
  terrace: () => ({
    mesh:new Mesh(undefined,new ShaderMaterial({uniforms:{time:{value:0}}})),
    stone:new Texture(),reflection:new WebGLRenderTarget(),reflect:vi.fn(),
  }),
}))

it('旋屏通知返回前按新尺寸绘制，复用当前姿态且同尺寸不重复绘制', () => {
  let notify!: () => void
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { notify = callback }
    observe() {}
    disconnect = disconnect
  })
  const canvas = {clientWidth:320,clientHeight:480}
  const duel = new Duel()
  duel.player.z=1
  duel.rival.z=-1
  const portrait = battleViewport(320,480,126,321,110,133)
  const landscape = battleViewport(480,320,68,186,118,317)
  const stage = createStage(canvas as HTMLCanvasElement, () => {
    stage.setViewport(canvas.clientWidth===320 ? portrait : landscape)
    stage.render(duel,false,0,0)
  })
  try {
    stage.setViewport(portrait)
    stage.render(duel,false,0,0,true)
    expect(animate).toHaveBeenCalledTimes(2)
    for(const [w,h] of [[480,320],[320,480]]) {
      size.mockClear()
      present.mockClear()
      canvas.clientWidth=w
      canvas.clientHeight=h
      notify()
      expect(size).toHaveBeenCalledExactlyOnceWith(w,h,expect.any(Number))
      expect(size).toHaveBeenCalledBefore(present)
      expect(present).toHaveBeenCalledExactlyOnceWith(expect.closeTo(w/h,6))
      expect(animate).toHaveBeenCalledTimes(2)
      expect(stage.needsResize()).toBe(false)
      notify()
      expect(size).toHaveBeenCalledTimes(1)
      expect(present).toHaveBeenCalledTimes(1)
    }
  } finally {
    stage.dispose()
    vi.unstubAllGlobals()
  }
  expect(disconnect).toHaveBeenCalledOnce()
})

it('千刃归月从展翼到末剑落下，飞剑避开敌方状态栏和操作区', () => {
  const canvas = {clientWidth:320,clientHeight:480}
  const point = new Vector3(), instance = new Matrix4()
  let notify!: () => void
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { notify = callback }
    observe() {}
    disconnect() {}
  })
  let duel: Duel
  const stage = createStage(canvas as HTMLCanvasElement, () => stage.render(duel,false,0,0))
  try {
    for (const [w,h,top,bottom,left,right] of [
      [320,480,126,321,110,133], [480,320,68,186,118,317],
      [844,390,75,253,136,666], [861,390,85,289,244,536], [1280,720,94,580,362,791],
    ]) {
      duel=new Duel(1,()=>.95)
      duel.mind.update=()=>{}
      Object.assign(canvas,{clientWidth:w,clientHeight:h})
      stage.setViewport(battleViewport(w,h,top,bottom,left,right,w<=860))
      notify()
      duel.energy=100
      duel.command('storm')
      stage.render(duel,false,0,0,true)
      let clearance=Infinity, blades=0
      inspect=(scene,lens)=>{
        lens.updateMatrixWorld()
        scene.traverseVisible(mesh=>{
          if (!(mesh instanceof InstancedMesh) || !(mesh.material instanceof ShaderMaterial) || !mesh.material.uniforms.firstSword) return
          const vertices=mesh.geometry.attributes.position
          blades=Math.max(blades,mesh.count)
          for (let i=0;i<mesh.count;i++) {
            mesh.getMatrixAt(i,instance)
            for (let j=0;j<vertices.count;j++) {
              point.fromBufferAttribute(vertices,j).applyMatrix4(instance).project(lens)
              const x=(1+point.x)*w/2, y=(1-point.y)*h/2
              clearance=Math.min(clearance,x,w-x,y-top,h-y,Math.max(bottom-y,Math.min(x-left,right-x)))
            }
          }
        })
      }
      for (let i=0;i<60;i++) {
        for (let tick=0;tick<4;tick++) duel.tick()
        for (const event of duel.events.splice(0)) stage.play(event)
        stage.render(duel,false,1/30,0)
      }
      inspect=undefined
      expect(blades).toBe(5)
      expect(clearance,w+'×'+h).toBeGreaterThan(0)
    }
  } finally {
    inspect=undefined
    stage.dispose()
    vi.unstubAllGlobals()
  }
})
