import { arches, hitsArch } from './arches'
import type { ActionKey } from './controls'
import type { Run } from './course'
import {
  approach, archFlight, barrelRoll, barrelWidth, clamp, crevasses, diveTwist, feats, foamLine, grabDuration, gripX, heelTarget, holds, landings, lockOff, lowFlight, ripEntry, skiFloor, skiSlope,
  skiSpin, streamFlight, streamLevel, streamWidth, streamX, waveRamps, wingFloor, wingGrade, type Mark,
} from './routes'
import { canBrakeTwist, canSeal, canTwist, diveError, entryAngle } from './dive'
import { canCatch, canClearGap, carveTiming, kickSpeed, railTiming, skiEntry } from './physics'
import { aerial, canLaunch, inTube, nextShoulder, surfBurst, tubeAt, tubeLength, tubes } from './surf'

export const units = ['旗门', '穿环', '穿环', '浮标', '穿环', '旗门', '抓点', '入水角']
export const actions = ['漂流', '跳伞', '定点跳伞', '冲浪', '飞行', '滑雪', '攀岩', '跳水']

// 在翼装里以谷底坡度外推远处高度，近处改用当前升降和侧滑速度。
function offset(run: Run, target: Pick<Mark, 'x' | 'y'>, at: number) {
  let dx = target.x-run.x, dy = target.y-run.y
  if (run.stage===4) {
    const d = at-run.meters
    const t = Math.min(1.25,d/Math.max(7,run.speed))
    dx -= run.drift*t
    dy += d*wingGrade-(run.vertical+wingGrade*run.speed)*t
  }
  return { dx, dy }
}

// 指示盘固定上北下南，偏差按目标半径缩放，超出范围时仍显示正确方位。
export function instrument(run: Run, touch = false) {
  const { stage, x, y, remaining, chapter, meters, passed, nextGate, drill } = run
  const press = touch ? '点按' : '空格'
  const hold = touch ? '按住' : '按住空格'
  const releaseKey = touch ? '松开' : '松开空格'
  let cue = ''
  let active = false
  let alert = false
  let prompt: ActionKey | '' = chapter.controls.actions[0]
  let action = ''
  let dial
  let meter = ''
  let fill = 0
  let speed = Math.round(run.speed * 3.6) + ' km/h'
  let distance = Math.floor(meters) + ' / ' + chapter.length + ' m'
  let line = ''
  const risk = run.risk
  if (!drill && stage !== 6 && risk && risk.at-meters < Math.max(42,run.speed*3.1) &&
      risk.at < (chapter.marks[nextGate]?.at ?? Infinity) && !run.immunity) {
    const aim = offset(run,risk,risk.at)
    const dx = aim.dx
    const dy = stage===1 || stage===2 || stage===4 || stage===7 ? aim.dy : 0
    const bearing = Math.round(Math.atan2(dy,dx)*4/Math.PI)
    const arrow = Math.hypot(dx,dy) <= risk.radius ? '◆' : '→↗↑↖←↙↓↘'[(bearing+8)%8]
    const window = stage===4 && arches.includes(risk)
    line = arrow+(window ? ' 岩窗 ' : ' 险线 ')+Math.ceil(risk.at-meters)+' m'
  }
  if (stage === 0) {
    const lip = run.approachingRamp
    active = run.canBoof && !run.primed && !run.holdingAction
    if (run.y > 0) {
      action = '压桨'
      active = run.braceAt < 0 && !run.holdingAction && run.braceWindow
      if (run.braceAt >= 0) cue = run.braced ? '支撑' : '错过时机'
      else if (run.holdingAction) cue = '松桨'
      else cue = active ? (touch ? '压桨' : '↑ 压桨') : '腾空 ' + run.y.toFixed(1) + ' m'
    }
    else if (run.primed) cue = '迎浪'
    else if (run.canBoof && run.holdingAction) cue = '松桨'
    else if (lip) cue = active ? '冲桨' : '浪脊 ' + Math.ceil(lip-meters) + ' m'
    if (drill) {
      distance = run.y > 0 ? '腾空 ' + run.y.toFixed(1) + ' m' : '浪脊 ' + Math.ceil(waveRamps[0]-meters) + ' m'
      if (run.y > 0 && run.braceAt < 0) {
        meter = '入水'
        fill = clamp(1-run.timeToWater,0,1)
      } else if (run.primed && run.holdingAction) cue = '松桨'
      else if (!run.y) cue = active ? (touch ? '冲桨' : '↑ 冲桨') : run.holdingAction ? '松桨' : ''
    }
  }
  if (stage === 1 || stage === 2 || stage === 4 || stage === 7) {
    const arch = drill && stage === 4
    const ring = arch ? (meters < arches[0].at ? arches[0] : undefined) : chapter.marks[nextGate]
    const target = ring ?? (stage !== 4 ? landings[stage] : null)
    if (target) {
      const { dx, dy } = offset(run,target,ring?.at ?? chapter.length)
      const radius = Math.hypot(dx, dy)
      const precision = !ring && run.recovered
      const rip = stage === 7 && run.deployed && diveError(entryAngle(run)) <= ripEntry.tolerance
      const reach = drill && stage === 1 ? target.radius*barrelRoll.radius :
        drill && stage === 2 ? target.radius*.5 :
        rip || (drill && stage === 7) ? ripEntry.radius : target.radius*(precision ? approach.bull : 1)
      const scale = 34 / Math.max(reach * 2.6, radius)
      dial = { dx: dx * scale, dy: -dy * scale, aligned: precision || (drill && stage===2) ? radius < reach : radius <= reach,
        label: arch ? '岩窗' : ring ? '穿环' : drill || rip || precision ? '靶心' : stage === 7 ? '深水区' : '着陆区',
        distance: (ring ? Math.ceil(ring.at - meters) : radius.toFixed(1)) + ' m' }
    }
    if (stage !== 4) distance = '高度 ' + Math.ceil(remaining) + ' m'
    if (stage === 1 || stage === 2) {
      const jump = landings[stage]
      active = !run.deployed && remaining <= jump.open
      alert = active && remaining < jump.minimum
      cue = run.deployed ? (run.pitch < 1 ? '开伞中' : '滑降') : active ?
        (remaining <= jump.late ? feats[stage] : '开伞') : jump.open + ' m 开伞'
      if (drill && stage === 1 && run.roll === 'idle' && !run.canRoll) {
        action = '侧滚'
        cue = '对准环心'
      } else if (run.canRoll) {
        active = !run.holdingAction
        action = '侧滚'
        cue = active ? hold + ' · 侧滚' : releaseKey
      } else if (run.roll!=='idle') {
        active = run.canArrest
        action = '展臂'
        cue = active ? '松开 · 展臂' : run.roll==='turning' ? '侧滚 '+Math.round(run.rollAngle)+'°' :
          run.roll==='caught' ? '对准环心' : '回正'
        if (drill && run.roll==='turning') {
          meter = '展臂'
          fill = Math.min(1,run.rollAngle/barrelRoll.release)
        }
      }
      if (drill && stage===2 && run.pitch === 1) {
        action = '拉平'
        active = run.canFlare && !run.holdingAction
        if (run.flareAt >= 0) cue = '下沉 ' + run.speed.toFixed(1) + ' m/s'
        else if (run.holdingAction) cue = releaseKey
        else cue = active ? press + ' · 拉平' : '5 m 拉平'
        line = '横移 '+Math.hypot(run.drift,run.vertical).toFixed(1)+' m/s'
      } else if (run.pitch === 1 && (run.diving || remaining > approach.flare)) {
        action = '俯冲'
        if (run.diving) {
          meter = '俯冲'
          fill = Math.min(1,run.diveMeters/approach.distance)
          active = run.recoveryWindow
          alert = remaining < approach.releaseLow
          cue = active || alert ? '松开 · 回正' : '下沉 ' + run.speed.toFixed(1) + ' m/s'
          if (remaining > approach.releaseHigh) line = approach.releaseHigh+' m 松开'
        } else if (run.recovered) {
          cue = '回正'
        } else if (remaining > approach.releaseLow+approach.distance+4) {
          cue = run.holdingAction ? '松开' : hold + ' · 俯冲'
        }
      } else if (run.pitch === 1) {
        action = '拉平'
        active = run.canFlare && !run.holdingAction
        if (run.flareAt >= 0) cue = '下沉 ' + run.speed.toFixed(1) + ' m/s'
        else if (run.holdingAction) cue = '松开'
        else cue = active ? press + ' · 拉平' : remaining > 5.1 ? '5 m 拉平' : '着陆'
      }
      if (!drill && (run.spot==='holding' || run.spot==='released')) {
        const dx = jump.x-x-heelTarget.x, dy = jump.y-y+heelTarget.z
        const miss = Math.hypot(dx,dy)
        const scale = 34/Math.max(heelTarget.radius*2.6,miss)
        dial = { dx:dx*scale, dy:-dy*scale, aligned:miss<=heelTarget.radius, label:'脚跟', distance:miss.toFixed(2)+' m' }
        active = run.canSpot
        action = '踩靶'
        cue = run.spot==='released' ? '对准靶心' : active ? '松开 · 踩靶' : '保持拉平'
        line = '横移 '+Math.hypot(run.drift,run.vertical).toFixed(1)+' m/s'
      } else if (!drill && run.recovered && dial) {
        line = dial.aligned ? '◆ 俯冲定点' : '对准靶心'
      }
    } else if (stage === 4) {
      if (drill) distance = '岩窗 ' + Math.max(0,Math.ceil(arches[0].at - meters)) + ' m'
      prompt = 'ArrowUp'
      const clearance = y - wingFloor(meters)
      cue = '净空 ' + Math.round(clearance) + ' m'
      alert = clearance < 10 || clearance > 80
      if (!drill && clearance < lowFlight.height+5 && !run.cooldown) {
        meter = '贴地'
        fill = run.lowMeters / lowFlight.distance
      }
      if (run.pullUpUntil) {
        active = true
        meter = '拉升'
        fill = (run.pullUpUntil-run.seconds)/streamFlight.seconds
        cue = '↑ 拉升 · '+(run.pullUpUntil-run.seconds).toFixed(1)+' s'
      } else if (!drill) {
        const dx = streamX(meters)-x
        const height = y-streamLevel(meters)
        if (height < 17 && Math.abs(dx)<12) {
          const inside = Math.abs(dx) <= streamWidth(meters)
          const arrow = inside ? '' : dx<0 ? '← ' : '→ '
          meter = arrow+(height>streamFlight.height ? streamFlight.height+' m 掠溪' : '掠溪')
          fill = run.skimMeters/streamFlight.distance
          cue = '离水 '+height.toFixed(1)+' m'
          alert = clearance < 6
        }
      }
      if (risk && arches.includes(risk) && risk.at-meters < run.speed*1.65) {
        const aim = offset(run,risk,risk.at)
        if (hitsArch(risk,risk.x-aim.dx,risk.y-aim.dy,risk.at,1.4)) {
          cue = '岩窗 · '+Math.ceil(risk.at-meters)+' m'
          alert = true
          active = false
        } else if (run.canFold && Math.hypot(aim.dx,aim.dy) <= risk.radius && !alert) {
          prompt = 'Space'
          active = !run.holdingAction
          cue = active ? hold + ' · 收翼' : releaseKey
        }
      }
      if (run.foldAt && (!alert || drill)) {
        const past = meters-run.foldAt
        prompt = 'Space'
        active = run.canSpread
        action = active ? '展翼' : '收翼'
        cue = active ? '松开 · 展翼' : '保持收翼'
        meter = active ? '出口' : '收翼'
        fill = active ? (archFlight.limit-past)/(archFlight.limit-archFlight.exit) : run.tuck
        if (past>=0) line = active ? '' : '出口 '+Math.ceil(archFlight.exit-past)+' m'
      }
    } else {
      const angle = entryAngle(run)
      active = !run.deployed && diveError(angle) <= (drill ? ripEntry.tolerance : 27)
      alert = run.deployed && diveError(angle) > 27
      const straight = diveError(angle) <= ripEntry.tolerance
      cue = (run.deployed ? '入水角' : straight ? '精准展体' : '展体') + ' · ' + Math.round(angle) + (angle > 207 ? '° / 540°' : '° / 180°')
      if (canTwist(run)) {
        active = !run.holdingAction
        action = '转体'
        cue = active ? hold + ' · 转体' : releaseKey
      } else if (run.twistState === 'turning' || run.twistState === 'braking') {
        active = canBrakeTwist(run)
        action = '展臂'
        cue = active ? '松开 · 展臂' : '转体 '+Math.round(Math.abs(run.twist))+'°'
        if (drill && run.twistState==='turning') {
          meter = '展臂'
          fill = Math.min(1,Math.abs(run.twist)/diveTwist.release)
        }
      } else if (run.deployed && straight && !risk) {
        action = '压水花'
        active = canSeal(run) && !run.holdingAction
        if (run.sealing) line = '保持压水'
        else if (remaining >= ripEntry.low) {
          line = run.holdingAction ? '松手' : active ? '按住 · 压水花' : ripEntry.high+' m 压水花'
        }
      } else if (run.twistState === 'complete') cue = '转体一周'
    }
  }
  if (stage === 3 || stage === 6) {
    fill = run.charge
    meter = stage === 3 ? '领先' : '体力'
    alert = fill < 0.24
    if (stage === 3) {
      prompt = 'ArrowUp'
      active = run.cooldown === 0 && run.tuck < .4
      const across = x-foamLine(meters)
      const cutback = Math.abs(across) >= .58*barrelWidth(meters)
      cue = !active ? run.tuck >= .4 ? '起身' : run.cooldown.toFixed(1)+' s' : cutback ?
        (across > 0 ? '← 回切压板' : '回切压板 →') : '压板'
      const tube = tubeAt(meters)
      if (drill) {
        distance = meters<tubes[0].start ? '浪筒 '+Math.ceil(tubes[0].start-meters)+' m' :
          '出口 '+Math.max(0,Math.ceil(tubes[0].open-meters))+' m'
        if (meters < tubes[0].start && across < 1.35) line = '→ 贴近浪壁'
      }
      const entry = tubes.find(t=>meters<t.start && t.start-meters<run.speed*.45)
      // 入筒前已在向浪壁横切时，按屈膝后的预计位置提示，避免先叫玩家起身。
      const lead = entry ? Math.max(.24,(entry.start-meters)/run.speed) : .24
      const entering = (entry || (tube && meters<tube.center)) &&
        (inTube(x,meters) || inTube(x+run.drift*lead,meters+run.speed*lead))
      const shoulder = nextShoulder(meters)
      if (run.jumping) {
        const angle = Math.abs(run.rotation)
        const turned = run.spin>=aerial.turn
        const aligned = angle<=aerial.tolerance
        meter = turned ? '回正' : '甩尾'
        fill = turned ? 1-clamp(angle/76,0,1) : angle/aerial.turn
        cue = !turned ? '← 甩尾 →' : aligned ? '稳住' : '松开回正'
        active = turned && aligned
        prompt = ''
        alert = !aligned && run.vertical < -1.2
        line = Math.round(angle)+'° / '+(turned ? aerial.tolerance : aerial.turn)+'°'
        if (run.railGrip==='idle' && run.vertical>0) {
          prompt = 'ArrowDown'
          action = '抓板'
          line = touch ? '按住 · 抓板' : '↓ 抓板'
        } else if (run.railGrip==='holding') {
          const timing = railTiming(run)
          prompt = 'ArrowDown'
          action = timing==='hold' ? '抓板' : '松手'
          active = timing==='release'
          if (active) {
            line = cue
            cue = touch ? '松开 · 展体' : '松开 ↓ 展体'
            alert = false
          } else if (timing==='hold') line = touch ? '保持抓板' : '按住 ↓'
          else {
            cue = touch ? '松手' : '松开 ↓'
            alert = true
          }
        }
      } else if (run.offBalance && run.seconds-run.landingTime<.6) {
        alert = true
        cue = '落板失衡'
      } else if (run.canBurst) {
        prompt = 'Space'
        active = !run.holdingKick
        action = '冲刺'
        cue = active ? press + ' · 冲刺' : releaseKey
        line = ''
        meter = '出浪'
        fill = 1-(run.seconds-run.exitAt)/surfBurst.window
      } else if (run.burst > 0) {
        prompt = ''
        active = false
        cue = ''
        meter = '冲刺'
        fill = run.burst / surfBurst.duration
      } else if (shoulder && (run.primed || run.canAerial)) {
        prompt = 'Space'
        active = !run.primed && !run.holdingKick
        cue = !run.primed ? (active ? press + ' · 腾跃' : releaseKey) :
          canLaunch(x,meters,run.speed) ? '蓄力' : across<aerial.across ? '上浪 →' : '调整'
        line = '浪肩 '+Math.ceil(shoulder-meters)+' m'
      } else if (shoulder && shoulder-meters>2 && !line) {
        line = (across<aerial.across ? '→ ' : '')+'浪肩 '+Math.ceil(shoulder-meters)+' m'
      } else if (run.tubeMeters || entering) {
        prompt = 'ArrowDown'
        active = run.canExitTube || !run.downHeld
        if (run.canExitTube) {
          cue = touch ? '松开 · 出浪' : '松开 ↓ 出浪'
          line = ''
        } else if (run.tubeMeters > 0) {
          cue = '穿筒 ' + Math.min(tubeLength,Math.floor(run.tubeMeters)) + '/' + tubeLength + ' m'
          if (run.linkOpen) line = '接出浪'
        } else cue = run.downHeld ? '保持下蹲' : touch ? '按住下蹲' : '按住 ↓ 穿筒'
      }
    } else {
      distance = '倒计时 ' + Math.ceil(65 - run.seconds) + ' s'
      prompt = 'ArrowUp'
      const hold = holds[passed]
      const offset = (hold?.x ?? x) - x
      const steer = (offset > 0 ? '→ ' : '← ') + gripX(Math.abs(offset)).toFixed(1) + ' m'
      const alt = risk && risk.at === hold?.at ? risk : null
      const gold = alt && Math.abs(alt.x-x) <= alt.radius
      active = !!hold && (!!gold || Math.abs(offset) <= hold.radius) && run.cooldown === 0
      if (run.resting) {
        meter = '恢复'
        alert = false
      }
      speed = passed + ' / ' + (drill ? 5 : chapter.length)
      if (alt) line = gold ? '◆ 险线' : (alt.x > x ? '→ ' : '← ') + '险线'
      if (run.linkOpen && run.lockAt === 0 && meters < passed && run.charge > lockOff.cost) {
        prompt = 'Space'
        action = '锁臂'
        active = run.canLock && !run.holdingKick
        cue = run.holdingKick ? releaseKey : active ? press + ' · 锁臂' : '扣紧'
        line = drill ? '' : '锁臂连攀 +'+lockOff.bonus
      } else if (run.lockAt > 0 && hold) {
        active = !run.cooldown && !run.holdingAction && Math.abs(offset) <= hold.radius*.48
        line = '锁臂 '+(lockOff.seconds-run.seconds+run.lockAt).toFixed(1)+' s'
        cue = run.holdingAction ? (touch ? '松手' : '松开 ↑') : active ? (touch ? '精准抓握' : '↑ 精准抓握') : Math.abs(offset) <= hold.radius*.48 ?
          '稳住' : steer
      } else if (run.jumping) {
        active = canCatch(run) && !run.holdingAction
        action = '飞抓'
        cue = run.holdingAction ? (touch ? '松手' : '松开 ↑') : active ? (touch ? '飞抓' : '↑ 飞抓') : '腾空'
        alert = !active && run.vertical < 0
        line = ''
      } else if (drill && alt) {
        prompt = 'Space'
        action = '蹬跃'
        active = !!kickSpeed(run) && !run.holdingAction && !run.holdingKick
        const direction = Math.sign(alt.x-x)
        const setup = alt.x-direction*1.03-x
        cue = run.holdingAction ? (touch ? '松手' : '松开 ↑') : run.holdingKick ? releaseKey :
          active ? press + ' · 蹬跃' : run.cooldown ? '稳住' : (setup<0 ? '← ' : '→ ') + '调整'
        line = ''
      } else if (!hold) cue = '登顶'
      else if (!run.cooldown && alert) {
        prompt = 'ArrowDown'
        active = true
        cue = touch ? '按住休整' : '↓ 休整'
        line = ''
      } else if (active) {
        cue = gold ? '险线抓握' : !run.holdingAction && Math.abs(offset) <= hold.radius*.48 ? '精准抓握' : '抓握'
      } else if (kickSpeed(run) && !run.holdingAction) {
        // 蹬跃只是一条可选路线。保留普通抓点的横移方向，避免越接近岩台越看不到目标。
        prompt = 'Space'
        active = true
        cue = steer
        line = press + ' · 蹬跃'
      } else if (!run.cooldown) cue = steer
    }
  }
  if (stage === 5) {
    prompt = 'ArrowUp'
    const gap = crevasses.find((d) => d >= meters)
    if (drill) distance = run.spin ? '腾空 ' + (y-skiFloor(meters)).toFixed(1)+' m' : '冰裂缝 ' + Math.ceil(crevasses[0]-meters) + ' m'
    const air = y-skiFloor(meters)
    const edge = carveTiming(run)
    if (run.spin) {
      const angle = skiEntry(run)
      const release = angle >= 360-skiSpin.tolerance
      prompt = 'ArrowDown'
      active = !release
      alert = angle > 360+skiSpin.tolerance
      cue = !release ? (touch ? '按住抱板' : '↓ 抱板') : run.pitch > .2 ? '松手' : '落地'
      meter = '转体'
      fill = clamp(1-Math.abs(run.spinTarget-run.rotation)/360,0,1)
      line = '落地 '+Math.round(angle)+'° / 360°'
    } else if (air > .1 && (run.crossedGap || (gap && gap-meters < 36))) {
      const rising = run.vertical-run.speed*skiSlope(meters)
      const release = run.grabTime >= grabDuration || (rising < 0 && air < 1.18)
      prompt = 'ArrowDown'
      active = !release
      alert = release && run.pitch > .42
      cue = !release ? '抱板' : run.pitch > .42 ? '松手' : '落地'
    } else if (gap && gap - meters < 78) {
      const until = (gap - meters) / run.speed
      active = canClearGap(run, gap)
      alert = until < 1 && !active && run.cooldown <= 0
      cue = active ? '起跳' : '冰裂缝 ' + Math.ceil(gap - meters) + ' m'
      if (drill) {
        prompt = 'Space'
        active = active && !run.holdingKick
        cue = run.holdingKick ? releaseKey : active ? press + ' · 转体跳' : '准备起跳'
      } else if (active) line = press + ' · 转体跳'
    } else if (edge) {
      prompt = 'ArrowDown'
      action = edge==='release' ? '松刃' : '压刃'
      active = edge!=='release'
      cue = edge==='press' ? '转向压刃' : edge==='release' ? '松刃' : '稳住'
      meter = '立刃'
      fill = run.effort
    } else if (run.carve==='released') {
      cue = '过门'
    }
  }
  if (!drill && run.linkOpen && !line && !run.foldAt && run.roll==='idle') {
    if (run.sprint) line = (Math.abs(x)<=1.45 ? '◆ ' : x>0 ? '← ' : '→ ') + '居中冲线'
    else if (stage === 7 && !run.deployed) line = '接一周半'
    else if (stage === 6) line = '接精准抓握'
    else if (nextGate < chapter.marks.length) line = '接穿心'
  }
  if (!alert && !(stage===5 && prompt==='ArrowUp' && active)) {
    const hazard = run.predictHazard()
    if (hazard) {
      const label = stage===0 ? '避让' : stage===3 ? '回切' : hazard.edge ? '回雪道' : '避岩'
      line = cue.includes(label) ? '' : (hazard.side<0 ? '← ' : '→ ')+label
    }
  }
  return { distance, speed, dial, cue, alert, active, prompt, action, meter, fill, line, progress: clamp(meters / chapter.length, 0, 1) }
}
