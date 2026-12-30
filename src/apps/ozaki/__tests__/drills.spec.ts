import { expect, it } from 'vitest'
import { DEFAULT_GAME_PROFILE } from '../../game-center/profile'
import { Run } from '../course'
import { drills } from '../drills'
import { finishChapter } from '../journey'
import type { Stage } from '../routes'
import { drillInput, riskReplays } from './replay'

const stages = drills.map((item,index)=>({stage:index as Stage,title:item.title}))

it.each(stages)('$title 逐步完成，练习不计榜、不推进征程，重试复原入口', ({stage}) => {
  const run = new Run(stage,'drill')
  const entry = [run.x,run.y,run.meters,run.nextGate,run.risk]
  expect(run.passed).toBe(0)
  expect(run.risks).toBe(0)
  run.start()
  const seen = new Set([run.drill!.completed])
  let wins = 0
  for (let i=0;i<900;i++) {
    if (run.step(1/60,drillInput(run,i))==='finish') wins++
    seen.add(run.drill!.completed)
  }
  expect([...seen]).toEqual([0,1,2,3])
  expect(wins).toBe(1)
  expect(run.phase).toBe('won')
  const profile = { ...DEFAULT_GAME_PROFILE, ozaki:{completed:stage,score:0,seconds:0} }
  expect(finishChapter(profile,run)).toBe(profile)
  expect(finishChapter(profile,run,true)).toBe(profile)
  const retry = new Run(stage,'drill')
  expect([retry.x,retry.y,retry.meters,retry.nextGate,retry.risk]).toEqual(entry)
  expect(retry.drill!.completed).toBe(0)
  expect(new Run(stage).drill).toBeUndefined()
})

it.each(stages)('$title 缺少关键操作不会通关，暂停不消耗时间', ({stage}) => {
  const run = new Run(stage,'drill')
  run.start()
  for (let i=0;i<4200 && run.phase==='running';i++) {
    const keys = drillInput(run,i)
    if (i===12) {
      run.pause()
      const elapsed = run.seconds
      expect(run.step(1/60,keys)).toBeUndefined()
      expect(run.seconds).toBe(elapsed)
      run.start()
    }
    if (stage===0 && i>=84) keys.delete('ArrowUp')
    else if (stage===6) {
      keys.clear()
      for (const key of riskReplays[6][Math.floor(i/12)] ?? []) keys.add(key)
    } else if (stage!==0 && (stage!==2 || run.deployed) && (stage!==7 || i>=240)) keys.delete('Space')
    run.step(1/60,keys)
  }
  expect(run.phase).toBe('lost')
  expect(run.failure).toBeTruthy()
  expect(run.drill!.completed).toBeLessThan(3)
})
