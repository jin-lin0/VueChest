import { extractColorsFromImageData } from 'extract-colors'
import { colord } from 'colord'

export function extractPalette(frame: Pick<ImageData, 'width' | 'height' | 'data'>) {
  const colors = extractColorsFromImageData(frame, {
    distance: 0.12,
    colorValidator: (_r, _g, _b, alpha) => alpha > 0,
  })
  // 面积以所有非透明样本为分母，改变展示数量时原有色块的占比不变。
  const visible = colors.reduce((sum, c) => sum + c.area, 0)
  return colors
    .sort((a, b) => b.area - a.area)
    .map(({ hex, red, green, blue, area }) => ({
      hex,
      rgb: `rgb(${red}, ${green}, ${blue})`,
      share: area / visible,
    }))
}

export type PaletteFormat = 'HEX' | 'CSS' | 'JSON'
export function formatPalette(colors: string[], format: PaletteFormat) {
  if (format === 'JSON') return JSON.stringify(colors, null, 2)
  if (format === 'CSS') {
    const lines = colors.map((hex, i) => `  --color-${i + 1}: ${hex};`)
    return [':root {', ...lines, '}'].join('\n')
  }
  return colors.join('\n')
}

export function pixelColor(image: HTMLImageElement, x: number, y: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('无法取色')
  const px = Math.min(image.naturalWidth - 1, Math.max(0, Math.floor(x * image.naturalWidth)))
  const py = Math.min(image.naturalHeight - 1, Math.max(0, Math.floor(y * image.naturalHeight)))
  ctx.drawImage(image, px, py, 1, 1, 0, 0, 1, 1)
  const [r, g, b, alpha] = ctx.getImageData(0, 0, 1, 1).data
  return colord({ r, g, b, a: alpha / 255 }).toHex()
}
