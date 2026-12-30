import { imageFrame, loadImage } from './images'

// 控制采样体积，在线程内识别像素。替换输入时可以中止耗时的扫描。
export async function scanQr(source: File | string, signal: AbortSignal): Promise<string> {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source)
  const image = await loadImage(url).finally(() => {
    if (typeof source !== 'string') URL.revokeObjectURL(url)
  })
  signal.throwIfAborted()
  const frame = imageFrame(image, 2048, '#fff')
  const worker = new Worker(new URL('./qr.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise<string>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      worker.onmessage = ({ data }: MessageEvent<string | null>) =>
        data === null ? reject(Error('未识别到二维码')) : resolve(data)
      worker.onerror = () => reject(Error('图片识别失败'))
      worker.postMessage(frame, [frame.data.buffer])
    })
  } finally {
    worker.terminate()
  }
}
