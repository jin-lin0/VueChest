import type { Plugin } from 'prettier'

export function starterCursor(starter: string) {
  const line = /\{[ \t]*\r?\n[ \t]*(?=\r?\n|\})/.exec(starter)
  return line ? line.index + line[0].length : 0
}

// 仅排版预览，判题始终使用未经改写的原始表达式。
export async function formatFailureCode(source: string) {
  if (source.length <= 64) return source
  try {
    const [prettier, babel, estree] = await Promise.all([
      import('prettier/standalone'),
      import('prettier/plugins/babel'),
      import('prettier/plugins/estree'),
    ])
    return (
      await prettier.format(source, {
        parser: 'babel',
        plugins: [babel, estree] as unknown as Plugin[],
        printWidth: 76,
        semi: false,
        singleQuote: true,
        trailingComma: 'none',
      })
    ).trim()
  } catch {
    return source
  }
}
