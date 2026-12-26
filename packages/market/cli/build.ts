import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { build, normalizePath } from 'vite'
import { extractMetaFromBundle } from '../protocol/app-loader.ts'
import { isMarketVersion } from '../protocol/version.ts'
import { isSandboxPermission } from '../protocol/permissions.ts'

interface MarketMeta {
  appId?: number
  name: string
  icon: string
  description?: string
  category?: string
  readme?: string
  version: string
  permissions?: string[]
  preview?: { cloud?: Record<string, unknown> }
}

export function readMarketApp(directory: string, outputDir?: string) {
  // Vite 会按真实路径解析 meta.json。
  const dir = realpathSync(directory)
  const name = basename(dir)
  const metaPath = join(dir, 'meta.json')
  const source = readFileSync(metaPath, 'utf8')
  const meta: MarketMeta = JSON.parse(source)
  if (!meta.name?.trim() || !meta.icon?.trim()) throw new Error(`${name}：缺少名称或图标`)
  if (!isMarketVersion(meta.version)) throw new Error(`${name}：meta.json 版本号格式无效`)
  if (meta.appId !== undefined && (!Number.isSafeInteger(meta.appId) || meta.appId < 1)) {
    throw new Error(`${name}：无效的 appId`)
  }
  if (
    meta.permissions !== undefined &&
    (!Array.isArray(meta.permissions) || !meta.permissions.every(isSandboxPermission))
  ) {
    throw new Error(`${name}：meta.json 权限声明无效`)
  }
  return { name, dir, metaPath, source, meta, outputDir }
}

export type MarketApp = ReturnType<typeof readMarketApp>

// 预览与发布使用相同的 Vite 配置、元数据和 CSS 内联流程。预览不写入或清空 dist。
export async function compileMarketApp(app: MarketApp, version = app.meta.version, write = false) {
  const { name, icon, description, permissions } = app.meta
  const result = await build({
    root: app.dir,
    logLevel: 'warn',
    build: { write, watch: null },
    plugins: [
      {
        name: 'market-app-meta',
        enforce: 'pre',
        // 只把公开字段编入应用包。自动升版时先在内存里构建，提交成功后再改源文件。
        load(id) {
          if (id === normalizePath(app.metaPath)) {
            return JSON.stringify({ name, icon, description, version, permissions })
          }
        },
      },
    ],
  })

  const files = (Array.isArray(result) ? result : [result]).flatMap((output) =>
    'output' in output ? output.output : [],
  )
  const entries = files.filter((file) => file.type === 'chunk' && file.fileName.endsWith('.js'))
  if (entries.length !== 1) throw new Error(`${app.name}：市场应用必须构建成单个 JS 文件`)
  const css = files
    .flatMap((file) =>
      file.type === 'asset' && file.fileName.endsWith('.css')
        ? [Buffer.from(file.source).toString()]
        : [],
    )
    .join('\n')
  const entry = entries[0]!
  if (entry.type !== 'chunk') throw new Error('缺少应用入口')
  let code = entry.code
  if (css) {
    code =
      `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.appendChild(s)})();` +
      code
  }
  const meta = extractMetaFromBundle(code)
  if (
    meta?.name !== name ||
    meta.version !== version ||
    JSON.stringify(meta.permissions) !== JSON.stringify(permissions ?? [])
  ) {
    throw new Error(`${app.name}：应用包中的名称、版本或权限与 meta.json 不一致`)
  }
  const file = new File([code], entry.fileName, { type: 'application/javascript' })
  if (file.size > 10 * 1024 * 1024) throw new Error(`${app.name}：应用包超过 10 MB`)
  return { file, code, meta }
}

export async function buildMarketApp(app: MarketApp, version = app.meta.version) {
  console.log(`构建 ${app.name} · ${version}`)
  const { file, code } = await compileMarketApp(app, version, true)
  const dist = join(app.dir, 'dist')
  if (app.outputDir) mkdirSync(app.outputDir, { recursive: true })
  const dest = app.outputDir
    ? join(app.outputDir, `${app.name}-${file.name}`)
    : join(dist, file.name)
  writeFileSync(dest, code)
  console.log(`  → ${dest} (${file.size} bytes)`)
  return { file, sha256: createHash('sha256').update(code).digest('hex'), version }
}
