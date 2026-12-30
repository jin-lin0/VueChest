import { describe, expect, it } from 'vitest'
import { extractPalette, formatPalette } from '../palette'

const red = [255, 0, 0, 255]
const green = [0, 255, 0, 120]
const empty = [0, 0, 0, 0]
const frame = (...pixels: number[][]) => ({
  width: pixels.length,
  height: 1,
  data: new Uint8ClampedArray(pixels.flat()),
})

describe('图片主色调', () => {
  it('按可见面积排序，忽略完全透明的像素，保留半透明颜色', () => {
    expect(extractPalette(frame(empty, red, red, green, red))).toEqual([
      { hex: '#ff0000', rgb: 'rgb(255, 0, 0)', share: expect.closeTo(0.75, 8) },
      { hex: '#00ff00', rgb: 'rgb(0, 255, 0)', share: expect.closeTo(0.25, 8) },
    ])
    expect(extractPalette(frame(empty))).toEqual([])
    expect(extractPalette(frame(red))).toHaveLength(1)
  })
  it('合并色块中细微的差异，显示数量不影响各个主色的比例', () => {
    const palette = extractPalette(frame([252, 1, 0, 255], red, red, green))
    expect(palette).toHaveLength(2)
    expect(palette.slice(0, 1)[0].share).toBe(0.75)
  })
  it('保持调色板的显示顺序，导出逐行 HEX、CSS 变量或 JSON', () => {
    const hex = ['#205040', '#dd5500', '#347dee']
    expect(formatPalette(hex, 'HEX')).toBe(hex.join('\n'))
    expect(JSON.parse(formatPalette(hex, 'JSON'))).toEqual(hex)
    expect(formatPalette(hex.slice(0, 2), 'CSS')).toBe(
      ':root {\n  --color-1: #205040;\n  --color-2: #dd5500;\n}',
    )
  })
})
