// 重绘为静态位图，限制磁盘占用，同时去掉原图的定位等元数据。
export async function prepareWallpaper(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('请选择 JPG、PNG 或 WebP 图片')
  if (file.size > 15 * 1024 * 1024) throw new Error('图片不能超过 15 MB')
  const source = URL.createObjectURL(file)
  const image = new Image()
  try {
    image.src = source
    await image.decode().catch(() => {
      throw new Error('无法读取图片')
    })
    const { naturalWidth: width, naturalHeight: height } = image
    if (!width || !height) throw new Error('图片尺寸无效')
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('无法处理图片')
    for (const max of [2400, 1600, 1080]) {
      const ratio = Math.min(1, max / Math.max(width, height))
      canvas.width = Math.max(1, Math.round(width * ratio))
      canvas.height = Math.max(1, Math.round(height * ratio))
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/webp', 0.84)
      if (data.startsWith('data:image/') && data.length <= 3 * 1024 * 1024) return data
    }
    throw new Error('图片过大，请换一张图片')
  } finally {
    URL.revokeObjectURL(source)
  }
}
