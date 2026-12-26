import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { strToU8, zipSync } from 'fflate'
import { createJiti } from 'jiti'

const root = fileURLToPath(new URL('..', import.meta.url))
const { selectMarketApps } = await createJiti(import.meta.url).import('./market-apps.ts')
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'local-sdk': { type: 'boolean' } },
})
const apps = selectMarketApps(root, positionals)
const output = join(root, 'market-apps/dist')
mkdirSync(output, { recursive: true })

// SDK 尚未发布时，独立项目也可按相同的包名和 CLI 测试本地打包版本。
function packSdk() {
  const dir = mkdtempSync(join(tmpdir(), 'vuechest-sdk-'))
  try {
    execFileSync('npm', ['pack', '--silent', '--pack-destination', dir], {
      cwd: join(root, 'packages/market'),
    })
    const name = readdirSync(dir).find((file) => file.endsWith('.tgz'))
    if (!name) throw new Error('未找到市场 SDK 安装包')
    return { name, data: readFileSync(join(dir, name)) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const sdk = values['local-sdk'] ? packSdk() : null

function collectSources(dir, prefix, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const path = join(dir, entry.name)
    const key = prefix + '/' + entry.name
    if (entry.isDirectory()) collectSources(path, key, files)
    if (entry.isFile()) files[key] = readFileSync(path)
  }
}

for (const app of apps) {
  const files = {
    'package.json': readFileSync(join(app.dir, 'package.json')),
    'meta.json': strToU8(app.source),
    'vite.config.ts': readFileSync(join(app.dir, 'vite.config.ts')),
    '.gitignore': strToU8('node_modules/\ndist/\n.env\n.env.*\n*.log\n'),
  }
  if (sdk) {
    const manifest = JSON.parse(files['package.json'].toString())
    manifest.devDependencies['@vuechest/market'] = 'file:./' + sdk.name
    files['package.json'] = strToU8(JSON.stringify(manifest, null, 2) + '\n')
    files[sdk.name] = sdk.data
  }
  collectSources(join(app.dir, 'src'), 'src', files)
  const path = join(output, `${app.name}.zip`)
  writeFileSync(path, zipSync({ [app.name]: files }))
  console.log(`${app.name} → ${path}`)
}
