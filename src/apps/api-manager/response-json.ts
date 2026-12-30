const nativeJson = JSON as JSON & {
  rawJSON?: (source: string) => unknown
  isRawJSON?: (value: unknown) => boolean
}

export function isRawNumber(value: unknown) {
  return nativeJson.isRawJSON?.(value) ?? false
}

export function parseResponseData(text: string): unknown {
  try {
    return JSON.parse(text, (_key, value: unknown, context?: { source?: string }) => {
      // 只有会被 JS 改写的数字才保留字面量。提取整个对象时也能原样序列化。
      if (typeof value === 'number' && context?.source && String(value) !== context.source)
        return nativeJson.rawJSON?.(context.source) ?? context.source
      return value
    })
  } catch {
    return text
  }
}
