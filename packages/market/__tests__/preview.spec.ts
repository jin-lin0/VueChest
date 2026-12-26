import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { startMarketPreview } from '../cli/dev'
import { runMarketCli } from '../cli/release'
import { buildMarketApp, readMarketApp } from '../cli/build'

it('预览使用发布时的应用包，只提供沙箱所需文件，不修改版本或生成 dist', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'vuechest-preview-'))
  const write = (file: string, content: string) => writeFileSync(join(dir, file), content)
  const meta = JSON.stringify({
    name: '预览测试',
    icon: '☀',
    version: '1.0.2',
    permissions: ['cloud'],
    preview: { cloud: { demo: '预览初始值' } },
    readme: '非运行时字段',
  })
  write('meta.json', meta)
  write('package.json', '{"name":"preview-test","type":"module"}')
  write('.env.local', 'MARKET_PASS=test-only')
  write(
    'vite.config.ts',
    `export default { build: { lib: {entry: 'main.js', name: 'MarketApp', formats: ['iife'], fileName: ()=>'app.js'} } }`,
  )
  write(
    'main.js',
    "import meta from './meta.json'; import './app.css'; export default {meta, component:{}}",
  )
  write('app.css', '.first{color:red}')

  let server: Awaited<ReturnType<typeof startMarketPreview>> | undefined
  const controller = new AbortController()
  try {
    server = await startMarketPreview(dir, 0)
    const { url } = server
    const load = async () => (await fetch(url + '/bundle')).json()
    const initial = await load()
    expect(initial.meta).toMatchObject({ name: '预览测试', permissions: ['cloud'] })
    expect(initial.bundle).toContain('.first')
    expect(initial.cloud).toEqual({ demo: '预览初始值' })
    expect(initial.bundle).not.toContain('预览初始值')
    expect(JSON.stringify(initial)).not.toMatch(/非运行时字段|test-only/)
    expect(existsSync(join(dir, 'dist'))).toBe(false)
    for (const path of [
      '/',
      '/host.js',
      '/bridge.js',
      '/sandbox.html',
      '/tokens.css',
      '/vendor/pinia.iife.prod.js',
      '/vendor/vue.global.prod.js',
    ]) {
      expect((await fetch(url + path)).status).toBe(200)
    }
    expect((await fetch(url + '/.env.local')).status).toBe(404)
    expect((await fetch(url + '/main.js')).status).toBe(404)
    expect(
      (await fetch(url + '/bundle', { headers: { Origin: 'https://external.invalid' } })).status,
    ).toBe(403)
    const stream = await fetch(url + '/events', { signal: controller.signal })
    const reader = stream.body!.getReader()
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('data:')
    write('app.css', '.next{color:blue}')
    await vi.waitFor(async () => expect((await load()).bundle).toContain('.next'), {
      timeout: 5000,
    })
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('data:')

    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      write('meta.json', '{')
      await vi.waitFor(async () => expect((await load()).error).toBeTruthy(), { timeout: 3000 })
      write('meta.json', meta)
      await vi.waitFor(async () => expect((await load()).bundle).toContain('.next'), {
        timeout: 5000,
      })
    } finally {
      log.mockRestore()
    }
    expect(readFileSync(join(dir, 'meta.json'), 'utf8')).toBe(meta)
    expect(existsSync(join(dir, 'dist'))).toBe(false)
    const preview = await load()
    server.close()
    server = undefined
    const { file } = await buildMarketApp(readMarketApp(dir))
    expect(await file.text()).toBe(preview.bundle)
  } finally {
    controller.abort()
    server?.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('拒绝多余的应用参数和无效端口', async () => {
  await expect(runMarketCli('.', ['dev', 'a', 'b'])).rejects.toThrow('一个应用')
  await expect(runMarketCli('.', ['dev', '--port', '99999'])).rejects.toThrow('端口')
  await expect(runMarketCli('.', ['dev', '--dry-run'])).rejects.toThrow()
})

it('按目录隔离本地和模拟云存储，检查权限，不访问真实账号、网络或系统剪贴板', async () => {
  const { createPreviewBridge } = await import(
    new URL('../preview/bridge.js', import.meta.url).href
  )
  const data = new Map<string, string>()
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  }
  const open = (id: string, permissions: string[] = []) =>
    createPreviewBridge(id, permissions, storage, vi.fn(), { notes: { revision: 0, items: [] } })
  const msg = (name: string, ...args: unknown[]) => ({ kind: 'capability', id: 'c1', name, args })
  const app = open('one', ['cloud', 'clipboard'])
  const key = 'notes'
  expect(app.respond(msg('cloud.get', 'missing')).value).toBeNull()
  expect(app.respond(msg('cloud.get', key)).value).toEqual({ revision: 0, items: [] })
  expect(app.respond(msg('storage.set', 'shared', 1)).value).toBe(true)
  expect(app.respond(msg('cloud.set', key, { revision: 1, items: [] })).value).toBe(true)
  expect(app.respond(msg('clipboard.write', '本地')).value).toBe(true)
  expect(app.respond(msg('clipboard.read')).value).toBe('本地')
  expect(app.respond({ kind: 'fetch', id: 'f1' })).toMatchObject({
    id: 'f1',
    error: expect.any(String),
  })
  expect(open('one').respond(msg('cloud.get', key)).error).toContain('未授权')
  const reload = open('one', ['cloud'])
  expect(reload.snapshot()).toEqual({ shared: 1 })
  expect(reload.respond(msg('cloud.get', key)).value.revision).toBe(1)
  const other = open('two', ['cloud'])
  expect(other.snapshot()).toEqual({})
  expect(other.respond(msg('cloud.list')).value).toEqual([])
  other.respond(msg('storage.set', 'shared', 2))
  reload.clear()
  expect(open('one').snapshot()).toEqual({})
  expect(open('two').snapshot()).toEqual({ shared: 2 })
})
