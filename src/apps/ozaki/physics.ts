import { canopyHitsWall } from './parachute'
import { diveError, scoreDive, somersault } from './dive'
import type { Run } from './course'
import { arches, hitsArch } from './arches'
import { aerial, canLaunch, curl, inTube, maxLead, railGrab, surfBurst, tubeAt, waveEnergy, waveHeight } from './surf'
import {
  approach, archFlight, barrelRoll, barrelWidth, carve, clamp, climbRate, crevasses, diveTwist, dyno,
  foamLine, gapLength, grabDuration, heelTarget, holds, landings, lockOff, lowFlight, shaftRadius, shaftX, shaftY,
  skiCenter, skiFloor, skiHalfWidth, skiHeading, skiRocks, skiSlope, skiSpin, skiTail, skiTip, streamFlight, streamLevel, streamWidth, streamX,
  valleyFir, wingCenter, wingFloor, wingGrade, wingWall, type Effect,
} from './routes'

const gravity = 9.81
const drag = (v: number, terminal: number) => gravity * v * Math.abs(v) / (terminal * terminal)
const relax = (v: number, target: number, rate: number, dt: number) => v + (target - v) * (1 - Math.exp(-rate * dt))

export function wind(d: number) {
  return 2.1 * Math.sin(d * 0.027) + 1.2 * Math.sin(d * 0.064 + 1.5)
}

// 沿身体纵轴翻滚，收臂加速、展臂制动。角度跨圈连续，避免插帧在 360° 处反转。
function roll(run: Run, dt: number, side: number, action: boolean) {
  if (action && run.canRoll) {
    run.roll = 'turning'
    const target = run.chapter.marks[run.nextGate]
    run.spinTarget += 360*(Math.sign(side) || Math.sign(target.x-run.x) || 1)
  }
  if (run.roll==='turning' && (!run.holdingAction || run.rollAngle>barrelRoll.limit)) {
    run.arrestRoll(!run.holdingAction)
  }
  const turning = run.roll==='turning'
  run.tuck = clamp(run.tuck+(turning ? dt/.29 : -dt/.34),0,1)
  if (turning) {
    run.spin = relax(run.spin,Math.sign(run.spinTarget-run.rotation)*barrelRoll.rate,13,dt)
    run.rotation += run.spin*dt
  } else if (run.spin || run.rotation!==run.spinTarget) {
    // 临界阻尼回到稳定姿态。松得太晚会自动展臂自稳，但不补发技巧分。
    const error = run.rotation-run.spinTarget
    const k = 12, b = run.spin+k*error, decay = Math.exp(-k*dt)
    run.rotation = run.spinTarget+(error+dt*b)*decay
    run.spin = (run.spin-dt*k*b)*decay
    if (Math.abs(error)<.008 && Math.abs(run.spin)<.1) {
      run.rotation = run.spinTarget
      run.spin = 0
    }
  }
}

export function landingIssue(run: Run, miss: number, radius: number) {
  if (run.flareAt<0) return '未拉平'
  if (run.speed>=3.7) return '下沉过快'
  if (Math.hypot(run.drift,run.vertical)>=2.6) return '横移过快'
  if (miss>=radius*.5) return '偏离靶心'
}

// 下落时的横向平面使用 X 和 -Z。开伞先充气，再由增大的迎风面积产生阻力。
export function descend(run: Run, dt: number, side: number, up: number, action: boolean): Effect | undefined {
  const stage = run.stage
  if (stage !== 1 && stage !== 2 && stage !== 7) return
  const landing = landings[stage]
  const cave = stage === 2
  const dive = stage === 7
  const d = run.meters
  const x = run.x
  const y = run.y
  let effect: Effect | undefined
  if (dive) {
    effect = somersault(run,dt,side,action)
  } else if (action && !run.deployed && run.remaining <= landing.open) {
    run.deployed = true
    run.deployHeight = run.remaining
    run.deployAt = run.seconds-dt
    effect = 'deploy'
  } else if (run.pitch === 1 && run.flareAt < 0) {
    // 只有重新按下才拉前组带。持续俯冲会牺牲横向机动，松手后速度仍靠伞翼阻力消散。
    if (run.diving && !run.holdingAction) {
      run.recovered = run.recoveryWindow
      run.diving = false
      run.diveMeters = 0
    }
    if (action && run.remaining <= approach.flare) {
      if (run.canFlare) run.spot = 'holding'
      run.flareAt = run.seconds-dt
    } else if (action) {
      run.diving = true
      run.recovered = false
    }
  }
  if (!dive) {
    roll(run,dt,side,action)
    if (run.deployed) run.pitch = Math.min(1, run.pitch + dt / (cave ? 1.05 : 1.65))
  }
  run.riser = relax(run.riser,run.diving ? 1 : 0,run.diving ? 4.2 : 3.7,dt)
  // 拉低后缘消耗滑翔动能。提前拉完时升力会在落地前消退，不能靠反复点按悬停。
  if (run.flareAt >= 0) {
    // 拉平只有一次机会。伞翼制动生效后松开，收起左腿，右脚跟先落在靶面上。
    if (run.spot==='holding' && (!run.holdingAction || run.remaining<heelTarget.low)) {
      run.spot = run.canSpot ? 'released' : 'missed'
    }
    run.stride = clamp(run.stride+(run.spot==='released' ? dt : -dt)/.23,0,1)
    const age = run.seconds-run.flareAt
    run.flare = clamp(age/.26,0,1)*clamp((1.54-age)/.68,0,1)
  }
  const terminal = (cave ? 46 : 56)*(1+.11*run.tuck)
  const canopy = dive ? 0 : run.pitch ** 3
  const resistance = drag(run.speed, terminal) + canopy * (drag(run.speed, 6.1 + 7.6*run.riser) + run.flare*8.9)
  run.speed += dt * (gravity - Math.min(48, resistance))
  const control = dive
    ? (run.deployed ? .3-.24*run.seal : 1)*(1-.68*Math.abs(run.twistSpeed)/diveTwist.rate)
    : (1-.81*run.flare)*(1-.58*run.riser)*(1-.42*run.tuck)
  const air = dive ? 0.24 : cave ? 0.73 : 1
  const lateral = dive ? 4.7 : (cave ? 14 : 23) * (1 - run.pitch * 0.58)
  run.drift = relax(run.drift, side * lateral * control + air * wind(d), dive ? 0.94 : 1.95, dt)
  run.vertical = relax(run.vertical, up * lateral * control + air * wind(d + 180) + (dive ? 1.45 : 2.45*run.riser), dive ? 0.85 : 1.95, dt)
  run.lean = relax(run.lean, side * 0.8, 3.2, dt)
  run.x += dt * run.drift
  run.y += dt * run.vertical
  run.meters = Math.min(run.chapter.length, d + run.speed * dt)
  if (run.diving && run.riser >= .65) run.diveMeters += run.meters-d
  if (cave) {
    const dx = run.x - shaftX(run.meters), dy = run.y - shaftY(run.meters)
    if (Math.hypot(dx, dy) > shaftRadius(run.meters, Math.atan2(dy, dx)) - .82) {
      return run.fail('撞上洞壁')
    }
    if (run.deployed && canopyHitsWall(run)) return run.fail('伞衣擦壁')
  }
  if (run.remaining <= 0) {
    if (dive) {
      if (!run.deployed || diveError(run.rotation) > 27 || run.pitch < 0.78) return run.fail('入水角度过大')
    } else if (run.speed > 8.5) return run.fail('着陆速度过高')
    const miss = Math.hypot(run.x - landing.x, run.y - landing.y)
    if (miss > landing.radius) {
      return run.fail(dive ? '偏离深水区' : '偏离着陆区')
    }
    if (run.drill || run.passed >= run.chapter.quota) {
      const late = !dive && run.deployHeight > 0 && run.deployHeight <= landings[stage].late
      if (!dive && !landingIssue(run,miss,landing.radius)) {
        const precision = run.recovered && miss < landing.radius*approach.bull
        const spot = run.spot==='released' && run.stride===1 && Math.hypot(run.drift,run.vertical)<heelTarget.speed &&
          Math.hypot(run.x+heelTarget.x-landing.x,run.y-heelTarget.z-landing.y)<=heelTarget.radius
        const skill = spot ? (precision ? '俯冲踩靶' : '定点踩靶') : precision ? '俯冲定点' : '软着陆'
        run.skill(late ? '低开·'+skill : skill,(late ? 800 : 500)+(precision ? 500 : 0)+(spot ? heelTarget.bonus : 0))
      } else if (dive) {
        scoreDive(run,miss)
      } else if (late) run.skill()
    }
    return run.finish()
  }
  return run.cross(d, x, y) ?? effect
}

// 甩尾只改变板头朝向。松手预报和落板共用抛物线，按实际落点处的浪高预留伸腿时间。
function surfClearance(run: Run, dt: number) {
  const height = run.y+waveHeight(run.x-foamLine(run.meters),run.meters)
  const d = Math.min(run.chapter.length,run.meters+run.speed*dt)
  return flightHeight(height,run.vertical,dt)-waveHeight(run.x+run.drift*dt-foamLine(d),d)
}

export function railTiming(run: Run) {
  if (run.vertical>0) return 'hold'
  if (surfClearance(run,railGrab.extend)<=.01) return 'late'
  return run.grabTime>=railGrab.hold ? 'release' : 'hold'
}

function surfAir(run: Run, dt: number, side: number, duck: boolean): Effect | undefined {
  const x = run.x, d = run.meters
  if (duck && run.railGrip==='idle') run.railGrip = run.vertical>0 ? 'holding' : 'missed'
  if (duck && run.railGrip==='released') run.railGrip = 'missed'
  if (!duck && run.railGrip==='holding') run.railGrip = railTiming(run)==='release' ? 'released' : 'missed'
  const holding = run.railGrip==='holding'
  if (holding) run.grabTime += dt
  run.crouch = clamp(run.crouch+(holding ? dt/railGrab.reach : -dt/railGrab.extend),0,1)
  run.y = Math.max(0,surfClearance(run,dt))
  run.x += run.drift*dt
  run.meters = Math.min(run.chapter.length,d+run.speed*dt)
  const across = run.x-foamLine(run.meters)
  run.vertical -= gravity*dt
  run.lean = relax(run.lean,0,6,dt)
  // 收腿后转动惯量减小，甩尾和回正都更快。
  run.rotation = relax(run.rotation,side*76,(side ? 5 : 4.4)*(1+.28*run.crouch),dt)
  run.spin = Math.max(run.spin,Math.abs(run.rotation))
  const gate = run.cross(d,x)
  if (run.remaining <= 0) return run.finish()
  if (run.y > 0) return gate

  run.jumping = false
  if (holding) run.railGrip = 'missed'
  run.landingTime = run.seconds
  run.landingForce = clamp(-run.vertical/6,.35,1.3)
  run.vertical = 0
  run.cooldown = .64
  if (Math.abs(across)>=barrelWidth(run.meters)) return run.fail(across > 0 ? '越过浪唇' : '跌入浪底')
  run.offBalance = Math.abs(run.rotation)>aerial.tolerance
  if (run.offBalance) {
    run.speed *= .72
    run.streak = run.bonusTime = 0
    run.linkOpen = false
    run.charge -= .23
    if (run.charge <= 0) return run.fail('落板失衡')
    return 'hit'
  }
  if (run.spin>=aerial.turn) {
    run.speed = Math.min(22,run.speed+1.8)
    run.charge = Math.min(1,run.charge+.2)
    if (run.railGrip==='released' && !run.crouch) return run.skill('抓板甩尾',railGrab.bonus)
    return run.skill('腾空甩尾',aerial.bonus)
  }
  return gate
}

// 在浪面横切。压板的冲量有恢复时间，持续卡在浪底或浪唇会被白浪追上。
export function ride(run: Run, dt: number, side: number, pump: boolean, duck: boolean, launch: number, kick: boolean): Effect | undefined {
  run.burst = Math.max(0,run.burst-dt)
  run.effort = relax(run.effort,launch ? 1 : 0,launch ? 6 : 10,dt)
  // 阻力随下蹲迅速建立，手臂与髋部则需要完整的行程。
  if (run.jumping) return surfAir(run,dt,side,duck)
  run.crouch = clamp(run.crouch+(duck ? 3.6 : -2.9)*dt,0,1)
  const d = run.meters
  const x = run.x
  const offset = x - foamLine(d)
  const edge = Math.abs(offset) / barrelWidth(d)
  run.rotation = relax(run.rotation,0,8,dt)
  // 蹲伏伸手压住浪壁会增加阻力，收窄转向幅度。出筒时伸膝，借斜面重新加速。
  const exit = !duck && run.canExitTube
  run.tuck = relax(run.tuck, duck ? 1 : 0, duck ? 10 : 7, dt)
  run.lean = relax(run.lean, side*(1-.26*run.tuck), 4.7, dt)
  run.drift += dt * (13.2 * run.lean - 1.08 * offset - 1.62 * run.drift + 2.4 * Math.sin(d * 0.165))
  run.x += run.drift * dt
  let skill: Effect | undefined
  if (exit) {
    run.exitAt = run.seconds
    run.speed = Math.sqrt(run.speed**2 + 2*gravity*edge*2.9)
    run.charge = Math.min(1,run.charge+.21)
    run.cooldown = Math.max(run.cooldown,.36)
  } else if (kick && run.canBurst) {
    // 每次穿筒后只给一次蹬板窗口。借右侧浪壁的落差向左下切。
    run.exitAt = -Infinity
    run.burst = surfBurst.duration
    run.drift -= clamp(offset*.55,0,2.1)
    run.cooldown = 1.26
    skill = run.skill('蹬浪冲刺',surfBurst.bonus)
  } else if (pump && !duck && run.tuck < .4 && run.cooldown === 0) {
    // 浪壁高处换刃，先向浪心回切再压板，把落差转为前进速度。
    if (edge >= .58 && run.lean*offset < -1.15 && run.drift*offset < -2) {
      run.speed = Math.hypot(run.speed, Math.sqrt(2*gravity*edge*1.65))
      run.charge = Math.min(1,run.charge+.17)
      skill = run.skill()
    }
    run.speed += Math.max(1.25, 4.65 - 2.8 * edge)
    run.cooldown = 1.26
  }
  run.speed += dt * (2.62 - (0.022+.004*run.tuck) * run.speed ** 2 - 2.65 * edge ** 2 - 0.019 * run.drift ** 2)
  run.speed = clamp(run.speed + dt*13.5*run.burst/surfBurst.duration, 5, 22)
  run.meters = Math.min(run.chapter.length, d + run.speed * dt)
  // 大浪和封筒时的白水推进更快。贴住筒壁可避开落水区。
  const whitewater = 11.65 + waveEnergy(d) + curl(d) * (run.tubeMeters ? .18 : 1.75)
  run.charge = clamp(run.charge + (run.speed - whitewater) * dt / maxLead,0,1)
  const across = run.x - foamLine(run.meters)
  const tube = tubeAt(run.meters)
  if (duck && run.tuck >= .6 && tube && (d < tube.center || run.tubeMeters > 0) && inTube(run.x,run.meters)) {
    run.tubeMeters += run.meters - Math.max(d,tube.start)
  } else run.tubeMeters = 0
  if (Math.abs(across) >= barrelWidth(run.meters)) return run.fail(across > 0 ? '越过浪唇' : '跌入浪底')
  if (run.charge <= 0) return run.fail('被白浪吞没')
  if (launch && run.meters>=launch && canLaunch(run.x,run.meters,run.speed)) {
    run.jumping = true
    run.railGrip = 'idle'
    run.grabTime = 0
    run.spin = run.rotation = 0
    run.vertical = 3.22+.053*run.speed
    run.drift = clamp(.32*run.drift-1.95-.3*across,-4,-2.35)
    return 'jump'
  }
  if (exit) return run.skill('穿筒出浪',550)
  if (run.remaining <= 0) return run.finish()
  return run.cross(d, x) ?? skill
}

// 翼装沿速度方向受阻力，垂直于气流的升力随滚转分给横向和竖直方向。
export function glide(run: Run, dt: number, side: number, up: number, action: boolean): Effect | undefined {
  const d = run.meters
  const x = run.x
  const y = run.y
  // 先收臂，再让气室排气。收翼时阻力变小，升力和横向操纵力一同减弱。
  // 岩窗越线仍由 Run.step 的金标判定，漏标、过早松手或错过出口即取消。
  if (action && run.canFold) run.foldAt = run.risk.at
  const exit = !run.holdingAction && run.canSpread
  if (!run.holdingAction || d-run.foldAt > archFlight.limit) run.foldAt = 0
  run.tuck = clamp(run.tuck + dt*(run.foldAt ? 1/archFlight.fold : -1/archFlight.reopen),0,1)
  const folded = run.tuck*run.tuck*(3-2*run.tuck)
  run.lean = relax(run.lean, side * 1.05, 3.9, dt)
  run.pitch = relax(run.pitch, up * 0.9, 4, dt)
  const v = Math.hypot(run.speed, run.vertical)
  const lift = 0.00536 * v * v * (1 + 0.65 * run.pitch) * (1-.39*folded)
  const forward = run.speed / v
  const rise = run.vertical / v
  const resistance = v * v * (0.00163 + 0.00065 * run.pitch ** 2) * (1-.36*folded)
  run.speed += (-rise * lift - forward * resistance) * dt
  run.vertical += (forward * lift * Math.cos(run.lean) - gravity - rise * resistance) * dt
  run.drift += (lift * Math.sin(run.lean) * 1.7 + wind(d) - run.drift * 0.52) * dt
  run.x += run.drift * dt
  run.y += run.vertical * dt
  run.meters = Math.min(run.chapter.length, d + Math.max(7, run.speed) * dt)
  const altitude = run.y - wingFloor(run.meters)
  if (altitude < 1.45) return run.fail('撞上谷底')
  if (altitude > 100) return run.fail('偏离航线')
  const across = run.x - wingCenter(run.meters)
  if (Math.abs(across) > wingWall(run.meters, altitude, Math.sign(across)) - 1.05) return run.fail('撞上山壁')
  for (const arch of arches) {
    if (hitsArch(arch,run.x,run.y,run.meters,1)) return run.fail('撞上岩窗')
  }
  if (altitude < 7) {
    const index = Math.round(run.meters / 1.86)
    for (let i = Math.max(0, index - 2); i <= index + 2; i++) {
      const tree = valleyFir(i)
      const depth = tree.height - 1 - (run.y - wingFloor(tree.d))
      if (depth > 0 && Math.hypot(tree.x - run.x, tree.d - run.meters) < .73 + depth * .24) {
        return run.fail('撞上树冠')
      }
    }
  }
  if (run.remaining <= 0) return run.finish()
  if (run.foldAt || exit) {
    run.lowMeters = run.pullUpUntil = run.skimMeters = 0
    if (exit) return run.skill('收翼穿窗',archFlight.bonus)
    return
  }
  if (altitude <= lowFlight.height && !run.cooldown) run.lowMeters += run.meters-d
  else run.lowMeters = 0
  const gate = run.cross(d, x, y)
  // 掠溪时需要连续贴着河床飞行。离开弯道后给一次拉升机会，净空相对下倾的谷底计算。
  const aboveWater = run.y-streamLevel(run.meters)
  if (run.pullUpUntil) {
    if (run.seconds > run.pullUpUntil) {
      run.pullUpUntil = 0
    } else if (up > 0 && run.pitch > .28 && aboveWater >= streamFlight.exit &&
        run.vertical+wingGrade*run.speed > 0) {
      run.pullUpUntil = run.lowMeters = 0
      run.cooldown = 3
      return run.skill('掠溪拉升',450)
    }
  } else if (aboveWater <= streamFlight.height && Math.abs(run.x-streamX(run.meters)) <= streamWidth(run.meters)) {
    run.skimMeters += run.meters-d
    if (run.skimMeters >= streamFlight.distance) {
      run.pullUpUntil = run.seconds+streamFlight.seconds
      run.skimMeters = 0
    }
  } else run.skimMeters = 0
  if (run.lowMeters >= lowFlight.distance) {
    run.cooldown = 3
    run.lowMeters = 0
    return run.skill()
  }
  return gate
}

export function inCrevasse(d: number) {
  return crevasses.some((start) => d >= start && d < start + gapLength)
}

const takeoff = (speed: number, slope: number) => speed * slope + 5.4 * Math.hypot(1, slope)
const flightHeight = (y: number, vy: number, t: number) => y + vy * t - 0.5 * gravity * t * t

// 起跳时保留沿坡方向的速度。用自由落体轨迹检查两个边缘，不按固定秒数提示。
export function canClearGap(run: Run, start: number) {
  if (run.speed <= 0 || run.y > skiFloor(run.meters) + .001) return false
  const vy = takeoff(run.speed, skiSlope(run.meters))
  for (let d = run.meters + 2; d < start; d += 2) {
    if (flightHeight(run.y, vy, (d - run.meters) / run.speed) <= skiFloor(d)) return false
  }
  for (const edge of [start, start + gapLength]) {
    const t = (edge - run.meters) / run.speed
    if (flightHeight(run.y, vy, t) < skiFloor(edge) + .2) return false
  }
  return true
}

// 抱板收紧身体后转速上升。用同一个指数响应积分，预报此刻放手到触雪还会转过多少度。
const foldRate = 10
function spinAngle(t: number, pitch: number, target: number) {
  const held = target*t + (pitch-target)*(1-Math.exp(-foldRate*t))/foldRate
  return skiSpin.open*t + skiSpin.tuck*held
}

export function skiEntry(run: Run) {
  const direction = Math.sign(run.spin)
  const turned = 360 + direction*(run.rotation-run.spinTarget)
  for (let frame=1; frame<=150; frame++) {
    const t = frame/60
    if (flightHeight(run.y,run.vertical,t) <= skiFloor(run.meters+run.speed*t)) {
      return turned + spinAngle(t,run.pitch,0)
    }
  }
  return turned
}

// 裂缝前只提示起跳。压刃看抵达旗门的剩余时间，快慢两种进场都能按同一节奏换刃。
export function carveTiming(run: Run) {
  const gate = run.chapter.marks[run.nextGate]
  if (!gate || !run.speed || run.immunity || run.y>skiFloor(run.meters)+.001 ||
      crevasses.some(d=>d>=run.meters && d-gate.at<78)) return
  const until = (gate.at-run.meters)/run.speed
  if (until>carve.lead || until<=0) return
  if (run.carve==='holding') return until<=carve.release && run.lean*run.carveSide>=carve.lean ? 'release' : 'hold'
  if (run.carve==='idle' && !run.downHeld && until>=carve.latest) return 'press'
}

function loadEdge(run: Run, dt: number, side: number, down: boolean, jumping: boolean) {
  const timing = carveTiming(run)
  if (jumping || run.immunity) {
    if (run.carve!=='idle') run.carve = 'missed'
  } else if (run.carve==='holding') {
    if (!down) run.carve = timing==='release' ? 'released' : 'missed'
    else if (Math.sign(side)!==run.carveSide) run.carve = 'missed'
  } else if (down && !run.downHeld) {
    if (timing==='press' && side) {
      run.carve = 'holding'
      run.carveSide = Math.sign(side)
    } else if (run.carve==='released') run.carve = 'missed'
  }
  run.downHeld = down
  run.effort = relax(run.effort,run.carve==='holding' ? 1 : 0,10,dt)
}

// 板头、板尾比两侧钢刃更早碰到石面。保护期只免除重复扣分，仍沿接触面侧滑。
function deflectSkis(run: Run, previous: number, air: number) {
  for (const rock of skiRocks) {
    const ahead = rock.at-run.meters
    const length = rock.radius+(ahead>=0 ? skiTip : skiTail)
    if (ahead > length) break
    const across = run.x-rock.x
    if (ahead < -length || Math.abs(across) > length) continue
    const side = Math.sign(across) || Math.sign(skiCenter(rock.at)-rock.x)
    // 斜切时算入向岩石一侧伸出的前铲，板头转开后恢复正常板宽。
    const yaw = skiHeading(run.drift,run.speed,run.lean)
    const width = rock.radius+.38+clamp(-side*Math.sin(yaw),0,.66)*clamp(ahead,0,skiTip)
    const dx = across/width
    const dz = ahead/length
    const height = Math.max(0,air-.25)/rock.radius
    const distance = Math.hypot(dx,dz,height)
    if (distance >= 1) continue
    const hit = run.impact(side,'撞上岩石')
    // 沿法线移回接触面。里程不倒退，腾空时由板底承受一部分冲量，避免落在岩顶时横向瞬移。
    const along = Math.min((rock.at-previous)/length,dz/(distance || 1))
    const radius = Math.sqrt(Math.max(0,1-along*along))
    const lateral = Math.hypot(dx,height)
    const scale = radius/(lateral || 1)
    run.meters = rock.at-length*along
    run.x = rock.x+width*(lateral ? dx*scale : side*radius)
    if (height) air += height*rock.radius*(scale-1)
    run.y = skiFloor(run.meters)+air
    run.drift = side*Math.max(side*run.drift,run.speed*.42*Math.max(0,along))
    return hit
  }
}

export function ski(run: Run, dt: number, side: number, jump: boolean, grab: boolean, trickJump: boolean): Effect | undefined {
  const d = run.meters
  const x = run.x
  const slope = skiSlope(d)
  const grounded = run.y <= skiFloor(d) + 0.001 && run.vertical <= 0
  const gap = trickJump && grounded ? crevasses.find(edge => edge >= d && edge-d < 78) : undefined
  const spin = gap !== undefined && canClearGap(run,gap)
  if (spin) jump = true
  loadEdge(run,dt,side,grab,jump || !grounded)
  run.lean = relax(run.lean, side, 5.7, dt)
  if (grounded) {
    // 触雪后板刃逐渐回到滑行方向。保留累计角度，避免相邻渲染帧跨过整圈。
    const correction = relax(run.rotation,run.spinTarget,12,dt)-run.rotation
    run.rotation += clamp(correction,-450*dt,450*dt)
    run.speed += dt * (-gravity * slope / (1 + slope ** 2) - 0.0032 * run.speed ** 2 - 0.68 * run.lean ** 2)
    // 立刃加深时钢刃咬住雪面，横向速度更快跟上压弯方向。
    run.drift += dt * (1+.32*run.effort) * (run.lean * (13 + 0.47 * run.speed) - run.drift * 2.05)
  }
  run.x += run.drift * dt
  run.meters = Math.min(run.chapter.length, d + run.speed * dt)
  if (jump && grounded) {
    run.crossedGap = false
    run.grabTime = 0
    run.vertical = takeoff(run.speed, slope)
    run.cooldown = 1
    if (spin) {
      const direction = Math.sign(side) || Math.sign(run.lean) || 1
      run.spin = direction*skiSpin.open
      run.spinTarget += direction*360
    }
  }
  const floor = skiFloor(run.meters)
  const airborne = jump || !grounded
  const descent = run.speed*skiSlope(run.meters)-run.vertical
  const air = airborne ? flightHeight(run.y, run.vertical, dt) - floor : 0
  // 裂缝中没有雪地。仅在两侧边缘检测越障净空，越线时按实际飞行时间求交。
  for (const start of crevasses) {
    if (run.meters < start || d >= start + gapLength) continue
    for (const edge of [start, start + gapLength]) {
      if (d > edge || run.meters < edge) continue
      if (edge > start) run.crossedGap = true
      const time = (edge - d) / run.speed
      if (!airborne || flightHeight(run.y, run.vertical, time) < skiFloor(edge) + .12) {
        return run.fail('坠入冰裂缝')
      }
    }
    if (!airborne) return run.fail('坠入冰裂缝')
  }
  const fold = air > .1 && grab ? 1 : 0
  if (fold) run.grabTime += dt
  if (run.spin) run.rotation += Math.sign(run.spin)*spinAngle(dt,run.pitch,fold)
  run.pitch = relax(run.pitch,fold,foldRate,dt)
  // 触地时立即判定平衡，手臂和躯干仍需时间伸展，失衡也不能瞬间从抱板切回站姿。
  run.tuck = clamp(run.tuck + (fold ? 5 : -4.2)*dt,0,1)
  run.y = floor + Math.max(0, air)
  run.vertical = air > 0 ? run.vertical - gravity * dt : 0
  const across = run.x - skiCenter(run.meters)
  if (Math.abs(across) >= skiHalfWidth) return run.fail('冲出雪道')
  let hit: Effect | undefined
  let trick: Effect | undefined
  if (airborne && air <= 0) {
    // 触雪时只吸收相对坡面的法向速度。记录冲量而不是按渲染帧数衰减。
    run.landingTime = run.seconds
    run.landingForce = clamp(descent / (7 * Math.hypot(1,slope)),0,1)
    const error = Math.abs(run.rotation-run.spinTarget)
    if (run.pitch > .42 || (run.spin && error > skiSpin.tolerance)) {
      hit = run.impact(Math.sign(run.drift) || 1,'落地失衡')
      run.spinTarget = Math.round(run.rotation/360)*360
    } else if (run.crossedGap && run.grabTime >= grabDuration && !run.immunity) {
      if (run.spin) {
        const exact = error <= skiSpin.exact
        trick = run.skill(exact ? '精准转体 360°' : '抱板转体 360°',skiSpin.bonus+(exact ? 250 : 0))
      } else trick = run.skill()
    }
    run.spin = 0
    run.pitch = 0
  }
  hit ??= deflectSkis(run,d,Math.max(0,air))
  if (run.remaining <= 0) return run.finish()
  return run.cross(d, x, 0, !!hit) ?? hit ?? trick ?? (jump && grounded ? 'jump' : undefined)
}

// 估算横向摆速和脚蹬冲量带来的飞行时间，只在弧顶前后够得到外侧抓点时允许起跳。
export function kickSpeed(run: Run) {
  if (run.jumping || run.cooldown || run.risk?.at !== run.passed+1) return 0
  const dx = run.risk.x-run.x
  const speed = Math.sign(dx)*2.95 + .28*run.drift
  const time = dx/speed
  return time >= .27 && time <= .43 ? speed : 0
}

export function canCatch(run: Run) {
  return run.jumping && run.y >= dyno.minHeight && Math.abs(run.x-run.risk.x) <= dyno.reach
}

// 已抓牢的手是摆动支点。另一只手需要横移到下一抓点并在伸手范围内扣紧。
export function climb(run: Run, dt: number, side: number, up: number, action: boolean, kick: boolean): Effect | undefined {
  const anchor = run.anchor
  const next = holds[run.passed]
  run.resting = false
  if (run.seconds > 65) return run.fail('超出时限')
  const impulse = kick && up <= 0 ? kickSpeed(run) : 0
  if (impulse) {
    run.jumping = true
    run.vertical = dyno.impulse
    run.drift = impulse
  }
  if (run.jumping) {
    // 双脚离壁后不能横移或休整。必须在触及岩沿时重新抓握，长按不自动扣住。
    if (action && up > 0 && canCatch(run)) {
      run.previousAnchor = anchor
      run.anchor = run.risk.x
      run.jumping = false
      run.vertical = 0
      run.drift *= .18
      run.cooldown = .52
      return run.award()
    }
    run.x += run.drift*dt
    run.y = flightHeight(run.y,run.vertical,dt)
    run.vertical -= gravity*dt
    if (run.vertical < 0 && run.y < dyno.minHeight) return run.fail('飞抓脱手')
    return impulse ? 'jump' : undefined
  }
  // 锁臂先消耗体力，只有下一次主动精准抓握才回收。错过仍可按普通路线前进。
  if (kick && run.linkOpen && run.lockAt === 0) {
    if (run.canLock) {
      run.lockAt = run.seconds
      run.charge -= lockOff.cost
    } else run.lockAt = -1
  }
  if (run.lockAt > 0 && run.seconds-run.lockAt > lockOff.seconds) run.lockAt = -1
  run.effort = relax(run.effort,run.lockAt > 0 ? 1 : 0,11,dt)
  run.resting = up < 0 && !side && run.cooldown === 0 && run.lockAt <= 0
  run.lean = relax(run.lean, side, 7.5, dt)
  run.drift += (13 * run.lean - 8 * (run.x - anchor) - 4.3 * run.drift + 0.95 * wind(run.seconds * 24)) * dt
  run.x = clamp(run.x + run.drift * dt, anchor - 1.46, anchor + 1.46)
  run.charge = clamp(run.charge + dt * (run.resting ? 0.17 : -0.027 - 0.029 * Math.abs(run.lean)), 0, 1)
  run.meters = Math.min(run.passed, run.meters + dt * climbRate)
  if (run.meters===run.passed) run.y = 0
  run.speed = run.meters < run.passed ? climbRate : 0
  if (run.charge === 0) return run.fail('力竭脱手')
  if (!next && run.meters === run.passed) return run.finish()
  if (next && up > 0 && run.cooldown === 0) {
    const risk = run.risk
    const ledge = risk?.at === next.at && Math.abs(risk.x-run.x) <= risk.radius ? risk : next
    if (Math.abs(ledge.x - run.x) > ledge.radius) return
    const precise = ledge === next && action && Math.abs(next.x - run.x) <= next.radius * .48
    run.previousAnchor = anchor
    run.anchor = ledge.x
    const recovery = run.lockAt > 0 ? lockOff.recover : .015
    run.charge = clamp(run.charge + (precise ? recovery : -.046),0,1)
    run.cooldown = 0.52
    return run.award(precise)
  }
}
