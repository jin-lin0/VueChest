// 玩家设置的本地持久化。
//
// 为什么值得单独一个模块：延迟校准（userOffset）是**每个人的设备特有值**，
// 靠打一局看平均误差才能定下来。如果刷新就丢，玩家每次都要重新校准，
// 这个设置项等于形同虚设。下落速度同理——手感偏好不会天天变。
//
// 只存"玩家偏好"，不存"当前选了哪首歌"：歌曲状态属于会话，
// 恢复一个可能已经失效的歌曲 URL 只会带来困惑。

import { DEFAULT_DISPLAY, FRAME_LIMITS, QUALITIES, type DisplaySettings } from './display'
import { DEFAULT_APPROACH_TIME } from './renderer'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { getStorage, removeStorage, setStorage } from '@/lib/storage'

const STORAGE_KEY = STORAGE_KEYS.RHYTHM_SETTINGS
/** 可持久化的玩家设置。全部可选——旧版本存档缺字段时走默认值 */
export interface RhythmSettings extends DisplaySettings {
  /** 音符下落时间（秒） */
  noteSpeed: number
  /** 延迟校准（毫秒） */
  userOffset: number
  /** 难度预设 key，或 'custom' */
  preset: string
  /** 目标密度（音符/秒） */
  targetDensity: number
  /** 双押比例 0~1 */
  chordRatio: number
  /** 整拍强度倍率 */
  beatBias: number
  /** 是否生成长按 */
  holdEnabled: boolean
  /** 长按 RMS 分位数门槛 */
  holdRmsPercentile: number
  /** 最短连击间隔（毫秒） */
  minIntervalMs: number
}

/**
 * 默认值。**这里是唯一真相** —— App.vue 的 ref 初值也从这里取，
 * 避免两处默认值各写一份后悄悄不一致。
 */
export const DEFAULT_SETTINGS: RhythmSettings = {
  ...DEFAULT_DISPLAY,
  // 下落速度的真相在 renderer.ts —— 渲染和设置必须用同一个值，
  // 否则「未指定 approachTime 时的表现」和「设置面板的默认档」会不一致
  noteSpeed: DEFAULT_APPROACH_TIME,
  userOffset: 0,
  preset: 'normal',
  targetDensity: 2.5,
  chordRatio: 0.15,
  beatBias: 2.5,
  holdEnabled: true,
  holdRmsPercentile: 0.25,
  minIntervalMs: 160,
}

/**
 * 每个字段的合法区间，与 UI 滑块的 min/max 保持一致。
 *
 * 为什么要校验而不是直接信任存档：导入文件和浏览器数据都可能被修改，
 * 手写一个 noteSpeed: 0 进去会让 renderer 的 pxPerSec 变成 Infinity，
 * 整个画面直接崩。这类"读外部数据"的边界必须自己守。
 */
const RANGES: Record<string, [number, number]> = {
  noteSpeed: [0.4, 2.2],
  minIntervalMs: [80, 320],
  userOffset: [-150, 150],
  targetDensity: [0.8, 6],
  chordRatio: [0, 0.4],
  beatBias: [1, 4],
  holdRmsPercentile: [0.1, 0.6],
}

function clampNumber(key: string, value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  const range = RANGES[key]
  if (!range) return value
  return Math.min(range[1], Math.max(range[0], value))
}

/**
 * 读取设置。缺失、类型错误或字段被改坏时都退回默认值。
 */
export function loadSettings(): RhythmSettings {
  const parsed = getStorage<unknown>(STORAGE_KEY)
  if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SETTINGS }

  const o = parsed as Record<string, unknown>
  const d = DEFAULT_SETTINGS
  return {
    quality: QUALITIES.find((q) => q === o.quality) ?? d.quality,
    frameLimit: FRAME_LIMITS.find((f) => f === o.frameLimit) ?? d.frameLimit,
    showFps: typeof o.showFps === 'boolean' ? o.showFps : d.showFps,
    noteSpeed: clampNumber('noteSpeed', o.noteSpeed, d.noteSpeed),
    userOffset: clampNumber('userOffset', o.userOffset, d.userOffset),
    preset: typeof o.preset === 'string' ? o.preset : d.preset,
    targetDensity: clampNumber('targetDensity', o.targetDensity, d.targetDensity),
    chordRatio: clampNumber('chordRatio', o.chordRatio, d.chordRatio),
    beatBias: clampNumber('beatBias', o.beatBias, d.beatBias),
    holdEnabled: typeof o.holdEnabled === 'boolean' ? o.holdEnabled : d.holdEnabled,
    holdRmsPercentile: clampNumber('holdRmsPercentile', o.holdRmsPercentile, d.holdRmsPercentile),
    minIntervalMs: clampNumber('minIntervalMs', o.minIntervalMs, d.minIntervalMs),
  }
}

/** 保存设置到统一 IndexedDB 存储层。 */
export function saveSettings(s: RhythmSettings): void {
  setStorage(STORAGE_KEY, s)
}

/** 清除存档，用于「恢复默认」 */
export function clearSettings(): void {
  removeStorage(STORAGE_KEY)
}
