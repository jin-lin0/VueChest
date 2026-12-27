import { computed, ref, watch, onScopeDispose, type Ref } from 'vue'
import type { AnalyzeResult } from '../core/analyze'
import type { Beatmap } from '../core/beatmap'
import { AudioClock } from '../core/clock'
import { ClickTrack } from '../core/click-track'

export function useTrackPreview(
  context: AudioContext,
  buffer: AudioBuffer,
  analysis: AnalyzeResult,
  map: Ref<Beatmap>,
) {
  const clock = new AudioClock(context, buffer)
  const clicks = new ClickTrack(context, clock)
  const mode = ref<'off' | 'notes' | 'attacks' | 'beats'>('notes')
  const playing = ref(false)
  const position = ref(0)
  let raf = 0

  const noteTimes = computed(() => [...new Set(map.value.notes.map((n) => n.time))])
  function syncClicks() {
    clicks.stop()
    if (!playing.value || mode.value === 'off') return
    const { bpm, offset, duration } = map.value
    if (mode.value === 'beats') {
      if (!(bpm > 0 && bpm <= 600)) return
      const step = 60 / bpm
      const first = ((offset % step) + step) % step
      const beats = []
      for (let t = first; t < duration; t += step) beats.push(t)
      clicks.start(beats, 'beats')
    } else {
      clicks.start(
        mode.value === 'attacks' ? analysis.attacks.map((p) => p.time) : noteTimes.value,
        mode.value,
      )
    }
  }
  watch([mode, map], syncClicks)

  function stop() {
    cancelAnimationFrame(raf)
    playing.value = false
    clock.stop()
    clicks.stop()
  }
  function tick() {
    if (!clock.isPlaying) {
      stop()
      position.value = 0
      return
    }
    position.value = Math.max(0, clock.currentTime)
    raf = requestAnimationFrame(tick)
  }
  function play() {
    void context.resume().catch(stop)
    if (position.value >= buffer.duration) position.value = 0
    clock.start(position.value, 0.035)
    playing.value = true
    syncClicks()
    raf = requestAnimationFrame(tick)
  }
  function seek(time: number) {
    position.value = time
    if (playing.value) {
      stop()
      play()
    }
  }
  onScopeDispose(stop)
  return { playing, position, mode, noteTimes, stop, play, seek }
}
