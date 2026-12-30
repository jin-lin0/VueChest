import jsQR from 'jsqr'

self.onmessage = ({ data }: MessageEvent<ImageData>) => {
  const result = jsQR(data.data, data.width, data.height)
  self.postMessage(result?.data ?? null)
}
