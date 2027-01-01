import { isCleave, type DuelEvent } from './duel'

// Short non-musical effects, synthesized locally after a user gesture.
export function soundEffects() {
  let context: AudioContext | undefined
  let master: GainNode
  let noise: AudioBuffer
  // A browser may defer resume() until a gesture, then reject it when the
  // player leaves the route. Retire that context before calling close().
  function changeState(ac: AudioContext, operation: Promise<void>) {
    void operation.catch(error => {
      if (ac === context) console.warn('烬月音效不可用', error)
    })
  }
  function enable(enabled: boolean) {
    if (!enabled) {
      if (context) changeState(context, context.suspend())
      return
    }
    if (!window.AudioContext) return
    if (!context) {
      context = new AudioContext()
      master=context.createGain()
      master.gain.value=.25
      master.connect(context.destination)
      noise=context.createBuffer(1,context.sampleRate,context.sampleRate)
      const samples=noise.getChannelData(0)
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1
    }
    if (context.state !== 'running') changeState(context, context.resume())
  }

  function play(e:DuelEvent) {
    const ac=context
    if(!ac||ac.state!=='running') return
    const now=ac.currentTime
    function pulse(start:number,end:number,length:number,volume:number,air=false){
      if(!ac)return
      const gain=ac.createGain()
      gain.gain.setValueAtTime(.001,now)
      gain.gain.linearRampToValueAtTime(volume,now+.009)
      gain.gain.exponentialRampToValueAtTime(.0001,now+length)
      gain.connect(master)
      if(air) {
        const filter=ac.createBiquadFilter()
        filter.type='bandpass'
        filter.frequency.setValueAtTime(start,now)
        filter.frequency.exponentialRampToValueAtTime(end,now+length)
        filter.Q.value=.8
        const source=ac.createBufferSource()
        source.buffer=noise
        source.connect(filter).connect(gain)
        source.start(now)
        source.stop(now+length)
      }else{
        const osc=ac.createOscillator()
        osc.frequency.setValueAtTime(start,now)
        osc.frequency.exponentialRampToValueAtTime(end,now+length)
        osc.connect(gain)
        osc.start(now)
        osc.stop(now+length)
      }
    }
    switch(e.effect){
      case 'parry':
      case 'block':
      case 'break':
        pulse(6200,790,.22,1.6,true)
        for(const freq of [864,1634,2971,4285]) pulse(freq,freq*.987,e.effect==='parry'?.95:.44,.17)
        pulse(154,45,.37,.9)
        break
      case 'hit':
      case 'kill':
      case 'rage':
        pulse(150,33,e.effect==='hit'?.32:.98,1.4)
        pulse(2100,85,.46,1.64,true)
        break
      case 'cast':
        if(e.move==='evade') pulse(1490,220,.39,.9,true)
        else if(e.move==='rising') pulse(370,3400,.24,.87,true)
        else if(e.enemy || e.move==='storm'||isCleave(e.move)) {
          const length=e.move==='plunge'?.36:.58
          pulse(140,490,length+.09,.23)
          pulse(430,3400,length,.6,true)
        }
        break
      default: pulse(3200,126,.36,1.37,true)
    }
  }
  function dispose() {
    const ac = context
    context = undefined
    if (ac && ac.state !== 'closed') void ac.close()
  }
  return {enable,play,dispose}
}
