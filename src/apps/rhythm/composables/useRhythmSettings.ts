import { reactive, watch } from 'vue'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type RhythmSettings } from '../core/settings'
import { generateBeatmap } from '../core/beatmap'
import type { AnalyzeResult } from '../core/analyze'

export const DIFFICULTY_PRESETS = [
  {
    preset: 'easy',
    targetDensity: 1.5,
    chordRatio: 0.05,
    holdRmsPercentile: 0.2,
    minIntervalMs: 270,
  },
  {
    preset: 'normal',
    targetDensity: 2.5,
    chordRatio: 0.15,
    holdRmsPercentile: 0.25,
    minIntervalMs: 160,
  },
  {
    preset: 'hard',
    targetDensity: 4,
    chordRatio: 0.25,
    holdRmsPercentile: 0.3,
    minIntervalMs: 110,
  },
  {
    preset: 'master',
    targetDensity: 5.5,
    chordRatio: 0.35,
    holdRmsPercentile: 0.35,
    minIntervalMs: 80,
  },
] as const

export function buildChart(
  title: string,
  analysis: AnalyzeResult,
  bpmScale: number,
  settings: RhythmSettings,
) {
  return generateBeatmap(
    {
      title,
      songId: title,
      bpm: analysis.bpm * bpmScale,
      offset: analysis.offset,
      duration: analysis.duration,
      attacks: analysis.attacks,
    },
    {
      targetDensity: settings.targetDensity,
      chordRatio: settings.chordRatio,
      minInterval: settings.minIntervalMs / 1000,
      beatBias: settings.beatBias,
      rms: settings.holdEnabled ? analysis.rms : undefined,
      rmsFrameDuration: analysis.frameDuration,
      holdRmsPercentile: settings.holdRmsPercentile,
    },
  )
}

export function useRhythmSettings() {
  const settings = reactive(loadSettings())
  watch(settings, () => saveSettings({ ...settings }))
  function applyPreset(preset: (typeof DIFFICULTY_PRESETS)[number]) {
    Object.assign(settings, preset)
  }
  function resetSettings() {
    Object.assign(settings, DEFAULT_SETTINGS)
  }
  return { settings, applyPreset, resetSettings }
}
