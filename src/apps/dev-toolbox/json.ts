// 数字直接使用解析器提供的原文，避免中途转成浮点数再输出。
export const jsonCodec: () => Promise<{
  parse: (text: string) => unknown
  stringify: typeof JSON.stringify
  isRawJSON: (value: unknown) => boolean
}> = async function () {
  const { default: json } = await import('core-js-pure/actual/json/index.js')
  return {
    parse(text) {
      return json.parse(text, (_, value, context) =>
        typeof value === 'number' ? json.rawJSON(context.source) : value,
      )
    },
    stringify: json.stringify,
    isRawJSON: json.isRawJSON,
  }
}
