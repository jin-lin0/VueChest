declare module '*?toolbox-source' {
  const sources: Record<string, { body: string; configurable: boolean }>
  export default sources
}
