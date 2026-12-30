export const imageAccept = 'image/*,.png,.jpg,.jpeg,.gif,.webp,.bmp,.avif,.ico,.svg'

export function fileDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    const failed = () => reject(Error('图片读取失败'))
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : failed())
    reader.onerror = reader.onabort = failed
    reader.readAsDataURL(file)
  })
}

// 按文件头还原裸 Base64 的类型，下载扩展名不依赖粘贴的 MIME 标签。
function imageType(header: string) {
  if (header.startsWith('\x89PNG\r\n\x1a\n')) return 'png'
  if (header.startsWith('\xff\xd8\xff')) return 'jpeg'
  if (/^GIF8[79]a/.test(header)) return 'gif'
  if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') return 'webp'
  if (header.startsWith('BM')) return 'bmp'
  if (header.startsWith('\x00\x00\x01\x00')) return 'x-icon'
  if (header.slice(4, 8) === 'ftyp' && /avif|avis/.test(header.slice(8, 64))) return 'avif'
  if (/<svg[\s/>]/i.test(header)) return 'svg+xml'
  throw Error('不支持的图片格式')
}

export function imageData(value: string) {
  const raw = value
    .trim()
    .replace(
      /^data:(?:image\/[\w.+-]+|application\/octet-stream)?(?:;charset=[^;,]+)?;base64,/i,
      '',
    )
  const payload = raw.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if (
    !/^[A-Za-z0-9+/]+={0,2}$/.test(payload) ||
    payload.length % 4 === 1 ||
    (payload.includes('=') && payload.length % 4 !== 0)
  )
    throw Error('Base64 格式无效')
  const base64 = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')
  const type = imageType(atob(base64.slice(0, 4096)))
  const ext = type === 'x-icon' ? 'ico' : type === 'svg+xml' ? 'svg' : type
  const size = (base64.length / 4) * 3 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0)
  return { dataUrl: 'data:image/' + type + ';base64,' + base64, base64, size, ext }
}

export async function loadImage(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  if (!image.naturalWidth || !image.naturalHeight) throw Error('图片尺寸无效')
  return image
}

// 二维码需合成白底，调色板则保留原图透明度且不在色块边界插值。
export function imageFrame(image: HTMLImageElement, limit: number, background?: string) {
  const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const ctx = canvas.getContext('2d', { alpha: !background })
  if (!ctx) throw Error('无法读取图片')
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  } else ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}
