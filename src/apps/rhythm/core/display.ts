export const QUALITIES = ['low', 'balanced', 'high'] as const
export const FRAME_LIMITS = [0, 30, 60, 90, 120, 144] as const
export type Quality = (typeof QUALITIES)[number]
export type FrameLimit = (typeof FRAME_LIMITS)[number]

export interface DisplaySettings {
  quality: Quality
  /** 0 表示每次屏幕刷新都绘制 */
  frameLimit: FrameLimit
  showFps: boolean
}

export const DEFAULT_DISPLAY: DisplaySettings = {
  quality: 'balanced',
  frameLimit: 0,
  showFps: false,
}
export const PIXEL_RATIO = { low: 1, balanced: 1.5, high: 2.5 } as const

/** 只影响画面。击打、漏判和结算始终直接读取音频时钟。 */
export class FramePacer {
  private deadline = 0
  private lastFrame = -Infinity
  private visualTime = 0
  private sampleStart = -1
  private count = 0

  constructor(private limit: FrameLimit) {}

  reset(limit = this.limit) {
    this.limit = limit
    this.deadline = 0
    this.lastFrame = -Infinity
    this.sampleStart = -1
    this.count = 0
  }

  /** 按目标时间表限帧，保留小数余量。错过的帧不补画。 */
  shouldDraw(stamp: number) {
    if (!this.limit) return true
    if (stamp + 0.5 < this.deadline) return false
    const interval = 1000 / this.limit
    if (!this.deadline || stamp - this.deadline >= interval) this.deadline = stamp
    this.deadline += interval
    return true
  }

  /**
   * 音频按块更新，直接取样会让连续两帧走过的距离忽大忽小。
   * 用显示帧间隔预测位置，再平滑修正小误差。回退、长卡顿或偏离过大时立即对齐。
   */
  presentationTime(audioTime: number, stamp: number) {
    const step = (stamp - this.lastFrame) / 1000
    const predicted = this.visualTime + step
    const error = audioTime - predicted
    this.lastFrame = stamp
    if (step <= 0 || step > 0.1 || Math.abs(error) > 0.03) {
      this.visualTime = audioTime
    } else {
      const adjusted = predicted + error * Math.min(1, step * 6)
      this.visualTime = Math.max(
        this.visualTime,
        Math.max(audioTime - 0.012, Math.min(audioTime + 0.012, adjusted)),
      )
    }
    return this.visualTime
  }

  /** 只计实际提交的画面，约每秒更新一次。 */
  measure(stamp: number) {
    if (this.sampleStart < 0) {
      this.sampleStart = stamp
      return
    }
    this.count++
    const elapsed = stamp - this.sampleStart
    if (elapsed < 1000) return
    const fps = Math.round((this.count * 1000) / elapsed)
    this.sampleStart = stamp
    this.count = 0
    return fps
  }
}
