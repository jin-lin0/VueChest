/** 无需曲库的试打音源。只生成短促的节拍器脉冲，依然走完整的分析、制谱流程。 */
export function createPulseTest(context: AudioContext) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, rate * 16, rate)
  const samples = buffer.getChannelData(0)
  const patterns = [[0], [0, 0.25], [0, 1 / 3], [0, 1 / 6, 1 / 3]]
  for (let beat = 0; beat < 32; beat++) {
    const pattern = patterns[Math.floor(beat / 8)]
    for (const offset of pattern) {
      const start = Math.round((beat * 0.5 + offset) * rate)
      const volume = offset ? 0.24 : beat % 4 ? 0.45 : 0.65
      for (let i = 0; i < rate * 0.045; i++) {
        const t = i / rate
        samples[start + i] = volume * Math.sin(2 * Math.PI * 950 * t) * Math.exp(-t * 115)
      }
    }
  }
  return buffer
}
