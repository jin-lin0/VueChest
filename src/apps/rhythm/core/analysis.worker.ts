import { extractFeatures, type FeatureInput } from './features'

self.onmessage = (event: MessageEvent<FeatureInput>) => {
  const result = extractFeatures(event.data)
  self.postMessage(result, { transfer: [result.rms.buffer] })
}
