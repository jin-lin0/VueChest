declare module 'core-js-pure/actual/json/index.js' {
  const json: {
    parse(
      text: string,
      reviver: (key: string, value: unknown, context: { source: string }) => unknown,
    ): unknown
    stringify: typeof JSON.stringify
    rawJSON: (text: string) => object
    isRawJSON: (value: unknown) => boolean
  }
  export default json
}
