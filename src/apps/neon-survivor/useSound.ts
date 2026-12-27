import { onUnmounted, ref } from 'vue'
import { getStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import type { SoundName } from './types'
const SOUND_KEY = STORAGE_KEYS.SURVIVOR_SOUND

export function useSound() {
  const soundEnabled = ref(getStorage<boolean>(SOUND_KEY, true) !== false)
  let audioContext: AudioContext | null = null
  let masterGain: GainNode | null = null

  interface ActiveTone {
    oscillator: OscillatorNode
    gain: GainNode
  }

  const activeTones = new Set<ActiveTone>()
  const soundTimers = new Set<number>()
  const lastSoundAt: Partial<Record<SoundName, number>> = {}

  function ensureAudio() {
    if (!soundEnabled.value || !window.AudioContext) return
    if (!audioContext) {
      audioContext = new AudioContext()
      masterGain = audioContext.createGain()
      masterGain.gain.value = 0.22
      masterGain.connect(audioContext.destination)
    }
    if (audioContext.state === 'suspended') void audioContext.resume()
  }

  function playTone(
    frequency: number,
    endFrequency: number,
    duration: number,
    volume: number,
    type: OscillatorType = 'sine',
  ) {
    const context = audioContext
    const output = masterGain
    if (!soundEnabled.value || !context || context.state === 'closed' || !output) return
    const now = context.currentTime
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const tone = { oscillator, gain }
    const release = () => {
      oscillator.onended = null
      oscillator.disconnect()
      gain.disconnect()
      activeTones.delete(tone)
    }

    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, now)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration)
    gain.gain.setValueAtTime(volume, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(gain)
    gain.connect(output)
    oscillator.onended = release
    activeTones.add(tone)
    oscillator.start(now)
    oscillator.stop(now + duration)
  }

  function scheduleSound(callback: () => void, delay: number) {
    const timer = window.setTimeout(() => {
      soundTimers.delete(timer)
      callback()
    }, delay)
    soundTimers.add(timer)
  }

  function shutdownAudio() {
    for (const timer of soundTimers) window.clearTimeout(timer)
    soundTimers.clear()

    for (const tone of activeTones) {
      tone.oscillator.onended = null
      try {
        tone.oscillator.stop()
      } catch {
        // 已自然结束的振荡器可以直接断开。
      }
      tone.oscillator.disconnect()
      tone.gain.disconnect()
    }
    activeTones.clear()

    masterGain?.disconnect()
    const context = audioContext
    masterGain = null
    audioContext = null
    if (context && context.state !== 'closed') void context.close()
  }

  function playSound(name: SoundName) {
    if (!soundEnabled.value) return
    const now = performance.now()
    const throttle = name === 'pickup' ? 48 : name === 'hit' ? 32 : name === 'kill' ? 28 : 0
    if (throttle && now - (lastSoundAt[name] || 0) < throttle) return
    lastSoundAt[name] = now
    if (name === 'shoot') playTone(620, 240, 0.055, 0.09, 'square')
    else if (name === 'hit') playTone(145, 85, 0.045, 0.045, 'square')
    else if (name === 'kill') playTone(180, 520, 0.09, 0.08, 'triangle')
    else if (name === 'hurt') playTone(125, 45, 0.22, 0.22, 'sawtooth')
    else if (name === 'dash') playTone(240, 880, 0.15, 0.16, 'sine')
    else if (name === 'pickup') playTone(700, 980, 0.07, 0.055, 'sine')
    else if (name === 'level') {
      playTone(440, 660, 0.16, 0.13, 'sine')
      scheduleSound(() => playTone(660, 990, 0.2, 0.12, 'sine'), 90)
    } else if (name === 'overdrive') playTone(105, 720, 0.42, 0.23, 'triangle')
    else if (name === 'boss') playTone(90, 36, 0.7, 0.28, 'sawtooth')
  }

  function toggleSound() {
    soundEnabled.value = !soundEnabled.value
    setStorage(SOUND_KEY, soundEnabled.value)
    if (soundEnabled.value) ensureAudio()
    else shutdownAudio()
  }

  onUnmounted(shutdownAudio)
  return { ensureAudio, playSound, soundEnabled, toggleSound }
}
