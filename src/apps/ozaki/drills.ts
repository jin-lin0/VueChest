import type { Direction, Run } from './course'
import { arches } from './arches'
import { ripIssue } from './dive'
import { landingIssue } from './physics'
import { archFlight, crevasses, grabDuration, landings, skiFloor, waveRamps, type Effect } from './routes'
import { surfBurst, tubes } from './surf'

// 入口位于动作前的助跑段。不预置已过目标、技巧或分数，整段沿用正式赛道的固定步进。
interface DrillInfo {
  title: string
  steps: [string, string, string]
  keys: Partial<Record<Direction, string>>
}
export const drills: readonly DrillInfo[] = [
  { title:'压桨稳艇', steps:['冲桨起跳','压桨','稳艇'], keys:{ ArrowUp:'冲桨 / 压桨' } },
  { title:'侧滚穿环', steps:['侧滚','展臂','穿环'], keys:{ Space:'按住侧滚 / 松开展臂' } },
  { title:'洞底软着陆', steps:['开伞','拉平','软着陆'], keys:{ Space:'开伞 / 拉平' } },
  { title:'穿筒冲刺', steps:['下蹲穿筒','出浪','蹬浪冲刺'], keys:{ Space:'冲刺' } },
  { title:'收翼穿窗', steps:['收翼','穿窗','展翼'], keys:{ Space:'按住收翼 / 松开展翼' } },
  { title:'裂缝转体', steps:['转体跳','抱板','落稳'], keys:{} },
  { title:'飞抓连攀', steps:['蹬跃飞抓','锁臂','精准抓握'], keys:{ Space:'蹬跃 / 锁臂' } },
  { title:'转体压水花', steps:['展体','转体一周','压水花'], keys:{ Space:'展体 / 转体 / 压水花' } },
]

export class Drill {
  completed = 0
  private jumped = false
  readonly start: number

  constructor(run: Run) {
    // 在洞穴末环、首个浪筒、首座岩窗和首条冰缝前，按局部航向和坡速切入。
    switch (run.stage) {
      case 2:
        run.meters = 309
        run.x = 4.8
        run.y = -9
        run.speed = 45.4
        run.drift = 2.4
        run.vertical = 11
        run.lean = -.17
        break
      case 3:
        run.meters = 43.25
        run.x = -2.2
        run.speed = 15.1
        run.drift = -1
        run.lean = -.9
        break
      case 4:
        run.meters = 677.4
        run.x = -45.5
        run.y = 329.4
        run.speed = 39.4
        run.drift = -1.66
        run.vertical = -14.4
        run.lean = .4
        run.pitch = .02
        break
      case 5:
        run.meters = 288.45
        run.x = -.22
        run.y = skiFloor(run.meters)
        run.speed = 27.26
        run.drift = .29
        break
    }
    this.start = run.meters
  }

  // 按动作的物理状态推进，避免依赖可被同帧过门覆盖的奖励文案。
  private judge(run: Run, effect?: Effect): number | string {
    switch (run.stage) {
      case 0:
        if (run.feats && run.braced) return 3
        if (run.y>0) {
          if (run.braceAt>=0 && !run.braced) return '压桨过早'
          return run.braced ? 2 : 1
        }
        if (run.meters>=waveRamps[0]) return run.feats ? '错过压桨' : '错过浪脊'
        return 0
      case 1:
        if (run.nextGate) return run.feats ? 3 : run.passed ? '未侧滚穿环' : '偏离首环'
        if (run.roll==='missed') return '展臂时机偏差'
        return run.roll==='caught' ? 2 : run.roll==='turning' ? 1 : 0
      case 2:
        if (run.phase==='won') {
          const target = landings[2]
          return landingIssue(run,Math.hypot(run.x-target.x,run.y-target.y),target.radius) ?? 3
        }
        return run.flareAt>=0 ? 2 : run.deployed ? 1 : 0
      case 3:
        if (run.burst>0) return 3
        if (run.exitAt>0) return run.seconds-run.exitAt>surfBurst.window ? '错过冲刺' : 2
        if (run.meters>tubes[0].end) return '未穿筒出浪'
        return run.canExitTube ? 1 : 0
      case 4:
        if (run.foldAt) return run.risks ? 2 : 1
        if (this.completed===2 && effect==='skill') return 3
        if (this.completed) return run.meters<arches[0].at+archFlight.exit ? '展翼过早' : '错过展翼'
        if (run.meters>=arches[0].at) return '未收翼穿窗'
        return 0
      case 5:
        if (run.immunity) return '落地失衡'
        if (run.spin) return run.grabTime>=grabDuration ? 2 : 1
        if (this.completed) {
          if (!run.crossedGap) return '起跳过早'
          return run.grabTime>=grabDuration ? 3 : '抱板不足'
        }
        if (run.meters>=crevasses[0]) return '未转体起跳'
        return 0
      case 6:
        if (run.jumping) this.jumped = true
        if (run.passed<4) return 0
        if (!this.jumped || !run.risks) return '未飞抓险线'
        if (run.passed>=5) return this.completed===2 && run.links ? 3 : '未精准抓握'
        if (run.lockAt<0 || !run.lockAt && run.meters>=4) return '错过锁臂'
        return run.lockAt>0 ? 2 : 1
      case 7:
        if (run.twistState==='missed') return '转体失衡'
        if (run.twistState!=='complete') {
          if (run.phase==='won') return '未完成转体'
          return run.deployed ? 1 : 0
        }
        if (run.phase!=='won') return 2
        return ripIssue(run,Math.hypot(run.x-landings[7].x,run.y-landings[7].y)) ?? 3
    }
  }

  update(run: Run, effect?: Effect): Effect | undefined {
    if (run.phase==='lost') return effect
    const result = this.judge(run,effect)
    if (typeof result==='string') return run.fail(result)
    this.completed = result
    if (result===drills[run.stage].steps.length) {
      run.phase = 'won'
      return 'finish'
    }
    return effect
  }
}
