import { expect, it, vi } from 'vitest'
import { ambience, RiverAudio } from '../audio'
import { Run } from '../course'
import { skiFloor, wingCenter, wingFloor } from '../routes'
import { replays } from './replay'

it('八项回放全程的频率、增益和声像有界，取样不改变物理结果', () => {
  for (const stage of [0,1,2,3,4,5,6,7] as const) {
    const run = new Run(stage)
    run.start()
    let valid = true
    for (const keys of replays[stage]) {
      for (let i=0;i<12 && run.phase==='running';i++) {
        run.step(1/60,keys)
        const {low,high,body,detail,pan} = ambience(run)
        valid &&= low>0 && low<6000 && high>0 && high<6000 &&
          body>=0 && body<.5 && detail>=0 && detail<.5 && Math.abs(pan)<=1
      }
    }
    expect(valid,run.chapter.title).toBe(true)
    expect(run.phase).toBe('won')
  }
})

it('离雪后板刃声消失，掠溪和擦壁产生与位置对应的声像', () => {
  const skier = new Run(5)
  skier.y = skiFloor(0)
  const glide = ambience(skier)
  skier.lean = .8
  expect(ambience(skier).detail).toBeGreaterThan(glide.detail)
  skier.y++
  expect(ambience(skier).detail).toBe(0)
  const pilot = new Run(4)
  pilot.meters = 160
  pilot.x = wingCenter(160)
  const high = ambience(pilot)
  pilot.y = wingFloor(160)+6
  expect(ambience(pilot).detail).toBeGreaterThan(high.detail)
  pilot.x -= 28
  expect(ambience(pilot).pan).toBeLessThan(0)
  pilot.x += 56
  expect(ambience(pilot).pan).toBeGreaterThan(0)
})

it('暂停压低环境声与短音，继续时不重放上次事件，静音后可重新启用', () => {
  const gains: ReturnType<typeof vi.fn>[] = []
  const connect = (next: unknown) => next
  const start = vi.fn(), stop = vi.fn(), close = vi.fn(async()=>{})
  const param = () => ({value:0,setTargetAtTime:vi.fn(),setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()})
  class Context {
    currentTime = 3
    sampleRate = 48000
    createBuffer = () => ({getChannelData:()=>new Float32Array(8)})
    createGain() {
      const gain = param()
      gains.push(gain.setTargetAtTime)
      return {gain,connect}
    }
    createBufferSource = () => ({start,stop,connect})
    createBiquadFilter = () => ({frequency:param(),Q:param(),connect})
    createOscillator = () => ({frequency:param(),start,stop,connect})
    resume = async()=>{}
    close = close
  }
  vi.stubGlobal('window',{AudioContext:Context})
  vi.stubGlobal('AudioContext',Context)
  const audio = new RiverAudio()
  const run = new Run(2,'drill')
  try {
    audio.enable()
    audio.current(run)
    audio.effect(run,'deploy',true)
    expect(start).toHaveBeenCalledTimes(4)
    expect(stop).toHaveBeenCalledTimes(2)
    audio.quiet(true)
    for (const gain of gains.slice(0,3)) expect(gain).toHaveBeenLastCalledWith(0,3,expect.any(Number))
    audio.enable()
    audio.current(run)
    expect(gains[0]).toHaveBeenLastCalledWith(ambience(run).body,3,.08)
    expect(gains[2]).toHaveBeenLastCalledWith(0,3,.012)
    expect(start).toHaveBeenCalledTimes(4)
    audio.dispose()
    audio.effect(run,'finish')
    expect(start).toHaveBeenCalledTimes(4)
    audio.enable()
    expect(start).toHaveBeenCalledTimes(6)
  } finally {
    audio.dispose()
    vi.unstubAllGlobals()
  }
  expect(close).toHaveBeenCalledTimes(2)
})
