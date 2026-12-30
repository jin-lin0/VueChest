import type { Run } from './course'
import { clamp, diveTwist, ripEntry, type Effect } from './routes'

export function diveError(rotation: number) {
  return Math.abs(180 - rotation % 360)
}

export function canSeal(run: Run) {
  return run.deployed && run.pitch >= .78 && diveError(entryAngle(run)) <= ripEntry.tolerance &&
    run.remaining <= ripEntry.high && run.remaining >= ripEntry.low
}

// 展体增大转动惯量，剩余转速随气动阻尼衰减。提示和实际入水使用同一段余转。
const spinDown = 5.8
// 错过第一轮展体后继续抱膝，转动惯量变小，留出一周半的第二个入水窗口。
const spinRate = (run: Run) => 112 + Math.min(18, run.speed * .8) +
  69 * clamp((run.rotation-210)/60,0,1)
export function entryAngle(run: Run) {
  return run.rotation + (run.deployed ? run.spin : spinRate(run)) / spinDown
}

// 半周展体后才有足够的净空做纵轴转体。入水角仍由绕横轴的空翻决定。
export function canTwist(run: Run) {
  return run.stage === 7 && run.twistState === 'idle' && run.deployed && run.pitch >= .89 &&
    run.remaining >= diveTwist.low && run.remaining <= diveTwist.high && diveError(entryAngle(run)) <= 27
}

export function canBrakeTwist(run: Run) {
  const angle = Math.abs(run.twist)
  return run.twistState === 'turning' && angle >= diveTwist.release && angle <= diveTwist.limit
}

function twist(run: Run, dt: number, side: number, action: boolean) {
  if (action && canTwist(run)) {
    run.twistState = 'turning'
    run.spinTarget = 360*(Math.sign(side) || Math.sign(run.lean) || 1)
  }
  if (run.twistState === 'turning') {
    if (!run.holdingAction || Math.abs(run.twist) > diveTwist.limit) {
      run.twistState = !run.holdingAction && canBrakeTwist(run) ? 'braking' : 'missed'
    } else {
      const speed = Math.min(diveTwist.rate,Math.abs(run.twistSpeed)+dt*diveTwist.rate/diveTwist.ramp)
      const next = Math.sign(run.spinTarget)*speed
      run.twist += (run.twistSpeed+next)*.5*dt
      run.twistSpeed = next
      return
    }
  }
  if (run.twistState !== 'braking' && run.twistState !== 'missed') return
  // 刚起转就松手时反向展臂回正。已带起足够角动量则顺势转完，不补发技巧分。
  if (run.twistState === 'missed' && (!run.spinTarget || Math.abs(run.twist) < 105)) {
    run.spinTarget = 0
    const k = 12, error = run.twist, b = run.twistSpeed+k*error
    const decay = Math.exp(-k*dt)
    run.twist = (error+b*dt)*decay
    run.twistSpeed = (run.twistSpeed-k*b*dt)*decay
    if (Math.abs(run.twist)<.01 && Math.abs(run.twistSpeed)<.12) run.twist = run.twistSpeed = 0
    return
  }
  // 按剩余角度求匀减速时间，末步精确停在一周。角度保持连续供高刷插值。
  if (!run.twistSpeed) return
  const time = 2*(run.spinTarget-run.twist)/run.twistSpeed
  if (time <= dt) {
    run.twist = run.spinTarget
    run.twistSpeed = 0
    if (run.twistState === 'braking') run.twistState = 'complete'
  } else {
    run.twist += run.twistSpeed*dt*(1-.5*dt/time)
    run.twistSpeed *= 1-dt/time
  }
}

export function somersault(run: Run, dt: number, side: number, action: boolean): Effect | undefined {
  if (!run.deployed && !action) {
    run.spin = spinRate(run)
    run.rotation += dt*run.spin
    return
  }
  const opening = !run.deployed
  run.deployed = true
  twist(run,dt,side,action)
  // 展体后重新按住，双臂夹耳、两手叠合。收紧后只能微调落点，提前松手会破坏入水姿态。
  if (action && canSeal(run)) run.sealing = true
  if (!run.holdingAction) run.sealing = false
  run.seal = clamp(run.seal+(run.sealing ? dt : -dt)/ripEntry.close,0,1)
  const previous = run.spin
  run.spin *= Math.exp(-spinDown*dt)
  run.rotation += (previous-run.spin)/spinDown
  run.pitch += (1-run.pitch)*(1-Math.exp(-5*dt))
  if (opening) return 'deploy'
}

export function ripIssue(run: Run, miss: number) {
  if (run.seal<1 || diveError(run.rotation)>ripEntry.tolerance) return '未压住水花'
  if (miss>ripEntry.radius) return '偏离靶心'
}

// 只有落入深水区才结算整套动作，避免转体完成时提前消耗险线连招。
export function scoreDive(run: Run, miss: number) {
  const flip = run.rotation > 360
  const turned = run.twistState === 'complete'
  const error = diveError(run.rotation)
  if (!ripIssue(run,miss)) {
    const bull = miss < .7 && error <= 4
    const prefix = turned ? '转体·' : flip ? '一周半·' : ''
    run.skill(prefix+(bull ? '定点压水花' : '压水花'),
      ripEntry.bonus+(turned ? diveTwist.bonus : flip ? 300 : 0)+(bull ? 350 : 0))
  } else if (turned) run.skill('转体一周',diveTwist.bonus)
  else if (flip) run.skill()
}
