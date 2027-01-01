import * as THREE from 'three'
import { attacks, type Duel, type Fighter } from './duel'
import { saturate } from './geometry'
import { phase } from './finale'
import { fanSpread, stormVeil } from './storm'
import type { FighterView } from './fighterView'

// Shared with the skeleton so the camera leads the actual rise of the body.
export function jumpHeight(f: Fighter, time = f.time) {
  switch (f.move) {
    case 'cleave': return .84 * Math.sin(Math.PI * saturate(time / attacks.cleave.beats[0]))
    case 'plunge': return .59 * Math.sin(Math.PI * saturate(time / attacks.plunge.beats[0]))
    case 'crush': return .52 * Math.sin(Math.PI * saturate(time / attacks.crush.beats[0]))
    case 'storm': return .41 * Math.sin(Math.PI * saturate(time / 1.14))
    default: return 0
  }
}

const clamp = THREE.MathUtils.clamp

// Frame the mask and sword above the portrait controls. The slow sideways
// move keeps the distant fighter to the left of the near shoulder.
export function menuCamera(camera: THREE.PerspectiveCamera, time: number) {
  const portrait = camera.aspect < 1
  const offset = portrait ? .042 : Math.min(.91, .375*camera.aspect)
  const orbit = Math.min(.39, .24*camera.aspect)
  // Allow room for the full brim on tall phones, without pushing the face
  // down into the title as the vertical field of view widens.
  const halfHeight = Math.max(.355, .18/camera.aspect)
  camera.fov = portrait ? THREE.MathUtils.radToDeg(2*Math.atan(halfHeight)) : 34
  camera.position.set(-offset-orbit+.052*Math.sin(time*.28), 1.16+.024*Math.cos(time*.34), 5.97+.066*Math.sin(time*.25))
  camera.lookAt(-offset,portrait ? 1.67 - 1.24*halfHeight : 1.34,3.2)
  camera.updateProjectionMatrix()
}

// Practice is a straight approach along Z. Keep the camera on one side of
// the action so the two silhouettes stay separate as the gap closes.
export function practiceCamera(camera: THREE.PerspectiveCamera, duel: Duel, height: number,
  zoom: number, shake: number, time: number) {
  const { aspect } = camera
  // Match moon.css. Short viewports use one row of controls, with the
  // lesson below the header when there is no room between its buttons.
  const width = Math.round(height * aspect)
  const short = height < 500
  const stacked = !short && width < 560
  const top = short ? (width < 440 ? 144 : 98) : stacked ? 156 : height * .03 + 118
  const bottom = stacked ? Math.max(72, height * .11) + 72 : height * .047 + (short ? 64 : 85)
  const space = Math.max(.26, 1 - (top + bottom) / height)
  const gap = duel.player.z - duel.rival.z
  const narrow = saturate((1.2 - aspect) / .8)
  const angle = 1.26 - .39 * narrow
  const side = Math.sin(angle), back = Math.cos(angle)
  const aim = gap * (.5 - .06 * narrow)
  const halfHeight = Math.max(1.36 / space, (side * aim + .48) / (.91 * aspect))
  const focus = duel.player.z - aim
  const y = 1.24 + (top - bottom) / height * halfHeight
  camera.fov = 32
  const distance = halfHeight / Math.tan(camera.fov * Math.PI / 360) + aim * back + .2 - zoom * .3
  camera.position.set(distance * side + shake * Math.sin(time * 135),
    y + .35 + shake * Math.cos(time * 224), focus + distance * back)
  camera.lookAt(0, y, focus)
  camera.updateProjectionMatrix()
}

export interface BattleViewport {
  top: number
  bottom: number
  controlsTop: number
  left: number
  right: number
}

// The regular battle camera leaves this much space above the fighters.
const verticalFit = .73
const desktop = { top: verticalFit, bottom: -1, controlsTop: -1, left: -1, right: 1 }
const portraitWeight = (aspect: number) => saturate((1.2 - aspect) / .8)
const headroom = (narrow: number) => verticalFit - narrow * .16

// Use the larger clear space above or between the lower controls. The choice
// stays fixed while the fighters move. Return normalized device coordinates.
export function battleViewport(width: number, height: number, top: number, bottom: number,
  left: number, right: number, touch = true): BattleViewport | undefined {
  if (!touch && top <= height * (1 - verticalFit) / 2) return
  const padding = 3
  const between = right - left > bottom - top
  const floor = between ? height : bottom
  if (floor - top <= padding * 2 || (between ? right - left : width) <= padding * 2) return
  return {
    left: between ? 2 * (left + padding) / width - 1 : -1,
    right: between ? 2 * (right - padding) / width - 1 : 1,
    top: 1 - 2 * (top + padding) / height,
    bottom: 1 - 2 * (floor - padding) / height,
    controlsTop: 1 - 2 * (bottom - padding) / height,
  }
}

export function frameBattleHud(camera: THREE.PerspectiveCamera, actors: FighterView[], blades?: THREE.InstancedMesh) {
  const boots = actors.flatMap(a => a.limbs.flatMap(l => [l.foot, l.lower]))
  const matrix = new THREE.Matrix4(), view = new THREE.Matrix4()
  const instance = new THREE.Matrix4(), vertex = new THREE.Vector3()
  const box = new THREE.Box3(), bounds = new THREE.Box3(), swords = new THREE.Box3()
  const last = { x: 0, y: 0, scale: 1, aspect: camera.aspect, entryTop: Infinity }

  function project(part: THREE.Mesh) {
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox()
    part.updateWorldMatrix(true, false)
    matrix.multiplyMatrices(view, part.matrixWorld)
    return box.copy(part.geometry.boundingBox!).applyMatrix4(matrix)
  }

  function projectBounds(area: BattleViewport, castTime: number, entryTop: number) {
    camera.updateMatrixWorld()
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    bounds.makeEmpty()
    for (const boot of boots) bounds.union(project(boot))
    // The helmets only need clearance below the status bar.
    for (const actor of actors) bounds.max.y = Math.max(bounds.max.y, project(actor.head).max.y)
    // Use the live instance transforms. Projecting a box as wide as the
    // crossguard at both ends of a tilted sword pulls back too far.
    if (blades?.visible) {
      swords.makeEmpty()
      const vertices = blades.geometry.attributes.position
      blades.updateWorldMatrix(true, false)
      matrix.multiplyMatrices(view, blades.matrixWorld)
      for (let i = 0; i < blades.count; i++) {
        blades.getMatrixAt(i, instance)
        instance.premultiply(matrix)
        for (let j = 0; j < vertices.count; j++) {
          swords.expandByPoint(vertex.fromBufferAttribute(vertices, j).applyMatrix4(instance))
        }
      }
      bounds.min.y = Math.min(bounds.min.y, swords.min.y)
      bounds.max.y = Math.max(bounds.max.y, swords.max.y)
      // Bring both wings into the gap gradually, before the first hit.
      // Waiting for a descending blade to reach the buttons causes a cut.
      const approach = phase(castTime, 0, attacks.storm.beats[0])
      bounds.min.x += Math.min(0, swords.min.x - bounds.min.x) * approach
      bounds.max.x += Math.max(0, swords.max.x - bounds.max.x) * approach
      // Start from the room available before casting, including any offset
      // already in use to keep the feet clear of the controls.
      if (castTime < attacks.storm.beats[0]) {
        const center = Math.min(area.top, -area.bottom, entryTop)
        const apex = headroom(portraitWeight(camera.aspect))
        const lift = saturate(castTime / .175) * (1 - phase(castTime, .185, attacks.storm.beats[0]))
        bounds.max.y = Math.max(bounds.max.y, THREE.MathUtils.lerp(center, apex, lift))
      }
    }
  }

  return (viewport: BattleViewport | undefined, dt: number, snap: boolean, ending = 0, castTime = 0) => {
    // The HUD disappears on victory or defeat. Release the last offset
    // without following the fallen fighter down to the floor.
    const weight = 1 - phase(ending, 0, .42)
    if (!weight) return
    let { x, y, scale } = last
    if (!ending) {
      // Refit the new projection immediately. A resize-only draw must keep
      // the last animated crop intact in case the player rotates back.
      const reset = snap || last.aspect !== camera.aspect
      const ease = reset ? 0 : Math.exp(-dt * 2)
      x *= ease
      y *= ease
      scale = 1 - (1 - scale) * ease
      // Desktop battles normally need no crop. Let the last correction
      // decay after the blades disappear without projecting the actors.
      const area = viewport ?? desktop
      if (viewport || blades?.visible) {
        projectBounds(area, castTime, reset ? Infinity : last.entryTop)
        const { min, max } = bounds
        const fit = () => {
          scale = Math.min(scale, (area.right - area.left) / (max.x - min.x),
            (area.top - area.bottom) / (max.y - min.y))
          x = clamp(x, area.left - min.x * scale, area.right - max.x * scale)
          y = clamp(y, area.bottom - min.y * scale, area.top - max.y * scale)
        }
        fit()
        // While opening, only allow overhang above the controls and on screen.
        if (blades?.visible && castTime < attacks.storm.beats[0] && (swords.min.y * scale + y < area.controlsTop ||
          swords.min.x * scale + x < -1 || swords.max.x * scale + x > 1)) {
          bounds.union(swords)
          fit()
        }
      }
      if (snap || dt > 0) {
        last.x = x
        last.y = y
        last.scale = scale
        last.aspect = camera.aspect
        if (!blades?.visible) last.entryTop = (area.top - y) / scale
        else if (reset) last.entryTop = Infinity
      }
    }
    if (x === 0 && y === 0 && scale === 1) return
    const zoom = 1 - (1 - scale) * weight
    matrix.makeScale(zoom, zoom, 1).setPosition(x * weight, y * weight, 0)
    camera.projectionMatrix.premultiply(matrix)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }
}

// Keep the fighters on opposite sides of the lens. Smoothing the orbit instead
// of the world-space eye prevents a fast dodge from dragging the eye through a body.
export function battleCamera(camera: THREE.PerspectiveCamera) {
  const focus = new THREE.Vector3()
  const last = { yaw: 0, distance: 0, rise: 0 }

  return (duel: Duel, dt: number, ending: number, zoom: number, shake: number, time: number, snap: boolean) => {
    const { player: p, rival: r } = duel
    const dx = r.x - p.x, dz = r.z - p.z
    const heading = Math.atan2(dx, dz)
    const gap = Math.hypot(dx, dz)
    const near = 1 - saturate((gap - 1.35) / 4.8)
    const narrow = portraitWeight(camera.aspect)
    const follow = snap ? 1 : 1 - Math.exp(-dt * 13)
    const final = phase(ending, .06, 1.89)
    // Open up for the fan, then move to the side to see the fifth blade land.
    const storm = stormVeil(p,ending)
    const fan = storm * (1-phase(p.time,.69,1.11))
    const sweep = storm * (.38*phase(p.time,.16,1.04)-.19)
    const shoulder = (.32 + near * .61 + sweep) * (1 - .53 * narrow) + final * (.53 - .29 * narrow)
    const delta = Math.atan2(Math.sin(last.yaw - heading), Math.cos(last.yaw - heading)) - shoulder
    const orbit = shoulder + clamp(delta * (1 - follow), -.35 * shoulder, .31 * shoulder)
    const yaw = heading + orbit

    // Bias the focus towards the closer fighter to balance perspective.
    const fallen = duel.outcome === 'won' ? r : p
    const collapse = duel.outcome ? phase(ending,.24,.97) : 0
    const aim = gap * (.29 + near * .16 - fan*(.075+.06*narrow)) + (fallen.enemy ? .46 : -.46)*collapse
    const leap = Math.max(jumpHeight(p), jumpHeight(r)) * (1-phase(ending,.18,.57))
    const rise = last.rise + (leap * .32 - last.rise) * follow
    focus.set(p.x + Math.sin(heading) * aim, 1.1 + rise - .15*final + fan*.34, p.z + Math.cos(heading) * aim)
    camera.fov = 45 + narrow * 10 + saturate((gap - 6) / 4) * 4 + fan*(5+8*narrow)
    const pitch = .183 + narrow * .054 - final * .09 - fan*.093
    const sin = Math.sin(pitch), cos = Math.cos(pitch)
    const vertical = Math.tan(camera.fov * Math.PI / 360)
    const horizontal = vertical * camera.aspect
    const reach = .47 + (duel.outcome ? .22*narrow*phase(ending,0,.18) : 0)
    let minDistance = 0
    // Solve the perspective divide for both ends of each silhouette. Pull
    // back immediately if necessary, ease in slowly once the space is free.
    function fit(along: number, y: number, side = 0, margin = reach) {
      const ahead = Math.cos(orbit) * along + Math.sin(orbit)*side
      const depth = ahead * cos - y * sin
      const height = ahead * sin + y * cos
      const width = Math.abs(Math.sin(orbit) * along - Math.cos(orbit)*side) + margin
      minDistance = Math.max(minDistance,
        width / (horizontal * .87) - depth,
        Math.abs(height) / (vertical * headroom(narrow)) - depth)
    }
    fit(-aim, -focus.y)
    fit(-aim, 2 + jumpHeight(p) - focus.y)
    fit(gap - aim, -focus.y)
    fit(gap - aim, 2.4 + jumpHeight(r) - focus.y)
    const baseDistance = 3.92 + aim * Math.cos(orbit) + narrow * .31
    if (storm) {
      // Ease towards the distance required by the fully opened fan. Fitting
      // the growing wings directly gives a sudden pull when they pass the heads.
      const start = Math.max(minDistance, baseDistance)
      const open = 1-phase(ending,0,.36)
      const wings = open * (1-phase(p.time,.4,.78))
      fit(-aim-.39*open, 2+1.43*open*(1-phase(p.time,.87,1.04))-focus.y)
      for (const s of [-1,1]) fit(-aim-.86*wings, 2.79*wings-focus.y, s*1.48*wings,.06)
      minDistance = THREE.MathUtils.lerp(start, minDistance, fanSpread(p.time))
    }
    if (collapse) {
      // The helmet moves behind the feet as the defeated fighter falls.
      // Its facing can differ from the duel axis after a sidestep.
      const back = collapse * (fallen.enemy ? 1.29 : 1.04)
      const turn = fallen.yaw - heading
      fit((fallen.enemy ? gap : 0)-aim-back*Math.cos(turn), .26-focus.y, -back*Math.sin(turn))
    }
    const ideal = baseDistance - zoom
    const distance = Math.max(minDistance, last.distance + (Math.max(ideal, minDistance) - last.distance) * follow)
    // A different aspect can clamp the orbit and push the camera back
    // even with zero elapsed time. Only advance tracking with the animation.
    if (snap || dt > 0) {
      last.yaw = yaw
      last.distance = distance
      last.rise = rise
    }
    camera.position.set(
      focus.x - Math.sin(yaw) * cos * distance + Math.sin(time * 135) * shake,
      focus.y + sin * distance + Math.cos(time * 224) * shake,
      focus.z - Math.cos(yaw) * cos * distance,
    )
    camera.lookAt(focus)
    camera.updateProjectionMatrix()
  }
}
