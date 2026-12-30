import { type Run } from './course'

const fields = ['meters', 'x', 'y', 'speed', 'drift', 'vertical', 'lean', 'effort', 'pitch', 'flare',
  'charge', 'rotation', 'spin', 'twist', 'twistSpeed', 'seconds', 'cooldown', 'tuck', 'crouch', 'riser', 'seal', 'stride', 'burst'] as const
export type RunPose = Pick<Run, typeof fields[number] | 'phase' | 'immunity' | 'deployed' | 'passed' |
  'anchor' | 'previousAnchor' | 'jumping' | 'landingTime' | 'landingForce' | 'braceAt' | 'braceSide' | 'deployAt'> & { stage: Run['stage'] }

function initialPose(): RunPose {
  return {
    meters: 0, x: 0, y: 0, speed: 0, drift: 0, vertical: 0, lean: 0, effort: 0, pitch: 0, stride: 0,
    charge: 1, burst: 0, rotation: 0, spin: 0, twist: 0, twistSpeed: 0, seconds: 0, immunity: 0, cooldown: 0, phase: 'ready', flare: 0, braceAt: -1, braceSide: 0, tuck: 0,
    stage: 0, deployed: false, deployAt: 0, passed: 0, anchor: 0, previousAnchor: 0, jumping: false, landingTime: -1, landingForce: 0, riser: 0, seal: 0, crouch: 0,
  }
}

// 在相邻两次模拟间取样。镜头、运动员和赛道用同一个时间点，不预测碰撞。
export class BoatMotion {
  private readonly previous = initialPose()
  private readonly pose = initialPose()

  capture(run: Run) {
    for (const key of fields) this.previous[key] = run[key]
    this.previous.immunity = run.immunity
  }

  sample(run: Run, fraction: number): RunPose {
    if (run.phase !== 'running' && run.phase !== 'paused') return run
    for (const key of fields) {
      const from = this.previous[key]
      this.pose[key] = from + (run[key] - from) * fraction
    }
    // 压板和冲刺开始时倒计时跳到满值。跨过这一刻才开始递减，否则一帧内会倒放整个动作。
    if (run.stage===3 && fraction<1) {
      if (run.cooldown>this.previous.cooldown) this.pose.cooldown = this.previous.cooldown
      if (run.burst>this.previous.burst) this.pose.burst = this.previous.burst
    }
    const remaining = Math.max(this.previous.immunity, run.immunity)
    this.pose.immunity = remaining + (run.immunity - remaining) * fraction
    this.pose.phase = run.phase
    this.pose.stage = run.stage
    this.pose.deployed = run.deployed
    this.pose.deployAt = run.deployAt
    this.pose.passed = run.passed
    this.pose.anchor = run.anchor
    this.pose.previousAnchor = run.previousAnchor
    this.pose.jumping = run.jumping
    this.pose.landingTime = run.landingTime
    this.pose.landingForce = run.landingForce
    this.pose.braceAt = run.braceAt
    this.pose.braceSide = run.braceSide
    return this.pose
  }
}
