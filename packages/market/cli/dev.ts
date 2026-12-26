import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, readFileSync, realpathSync, watch } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { compileMarketApp, readMarketApp } from './build.ts'

const host = '127.0.0.1'
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css' }
export const runtimeFiles = [
  'sandbox.html',
  'tokens.css',
  'vendor/pinia.iife.prod.js',
  'vendor/vue.global.prod.js',
]
const shell = ['index.html', 'host.js', 'bridge.js']

// 预览运行时只读取本包内的文件，不依赖应用或宿主的目录结构。
function previewFiles() {
  const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../preview')
  const runtime = resolve(dir, '../dist')
  return new Map([
    ...runtimeFiles.map((name) => [name, join(runtime, name)] as const),
    ...shell.map((name) => [name, join(dir, name)] as const),
  ])
}

export async function startMarketPreview(directory: string, port?: number) {
  const dir = realpathSync(directory)
  if (!existsSync(join(dir, 'meta.json'))) throw new Error('请在含 meta.json 的应用目录启动预览')
  const appId = createHash('sha256').update(dir).digest('hex').slice(0, 16)
  const files = new Map(Array.from(previewFiles(), ([name, path]) => [name, readFileSync(path)]))
  const clients = new Set<ServerResponse>()
  let current = ''
  let url = ''
  let revision = 0
  let stopped = false
  let running = false
  let dirty = false
  let timer: ReturnType<typeof setTimeout>

  // 慢构建期间的连续保存只排队一次；不向浏览器推送过时结果。
  async function rebuild() {
    if (running || stopped) return
    running = true
    try {
      do {
        dirty = false
        try {
          const app = readMarketApp(dir)
          const { code, meta } = await compileMarketApp(app)
          current = JSON.stringify({ appId, meta, bundle: code, cloud: app.meta.preview?.cloud })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          current = JSON.stringify({ error: message })
          console.error(message)
        }
      } while (dirty && !stopped)
      revision++
      for (const client of clients) client.write(`data: ${revision}\n\n`)
    } finally {
      running = false
    }
  }

  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (
      req.method !== 'GET' ||
      'http://' + req.headers.host !== url ||
      (req.headers.origin && req.headers.origin !== url)
    ) {
      res.writeHead(403).end()
      return
    }
    const path = req.url?.split('?')[0]
    if (path === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      clients.add(res)
      res.on('close', () => clients.delete(res))
      res.write(`data: ${revision}\n\n`)
      return
    }
    if (path === '/bundle') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(current)
      return
    }
    const name = path === '/' ? 'index.html' : (path?.slice(1) ?? '')
    const content = files.get(name)
    if (!content) {
      res.writeHead(404).end()
      return
    }
    const isFrame = name === 'sandbox.html'
    const policy = isFrame
      ? "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; frame-ancestors 'self'"
      : "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
    res.setHeader('Content-Security-Policy', policy)
    const extension = name.split('.').at(-1) as keyof typeof mime
    res.writeHead(200, { 'Content-Type': mime[extension] + '; charset=utf-8' }).end(content)
  })
  const watcher = watch(dir, { recursive: true }, (_, file) => {
    if (file && /(^|[/\\])(node_modules|dist|\.git|\.vite[^/\\]*)([/\\]|$)/.test(file)) return
    // 无 node_modules 目录时，Vite 会把临时配置写到 vite.config.ts 旁边。
    if (file && /\.timestamp-.*\.mjs$/.test(file)) return
    dirty = true
    clearTimeout(timer)
    if (!running) timer = setTimeout(rebuild, 100)
  })
  function close() {
    stopped = true
    clearTimeout(timer)
    watcher.close()
    for (const client of clients) client.end()
    server.close()
    server.closeAllConnections()
  }

  try {
    await rebuild()
    let candidate = port ?? 5174
    for (;;) {
      try {
        server.listen(candidate, host)
        await once(server, 'listening')
        break
      } catch (error) {
        if (
          port !== undefined ||
          (error as NodeJS.ErrnoException).code !== 'EADDRINUSE' ||
          candidate >= 5194
        )
          throw error
        candidate++
      }
    }
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('预览服务启动失败')
    url = new URL(`http://${host}:${address.port}`).origin
    return { url, close }
  } catch (error) {
    close()
    throw error
  }
}

export async function runPreview(cwd: string, args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { port: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  })
  if (values.help) {
    console.log('vuechest-market dev [directory] [--port 5174]')
    return
  }
  if (positionals.length > 1) throw new Error('一次只能预览一个应用目录')
  const port = values.port === undefined ? undefined : Number(values.port)
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    throw new Error('端口范围为 1–65535')
  }
  const preview = await startMarketPreview(resolve(cwd, positionals[0] ?? '.'), port)
  console.log(`VueChest 本地预览  ${preview.url}/  ·  保存自动刷新  ·  Ctrl+C 停止`)
  process.once('SIGINT', preview.close)
  process.once('SIGTERM', preview.close)
}
