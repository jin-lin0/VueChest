import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strToU8, zipSync } from 'fflate'
import { createJiti } from 'jiti'

const root = fileURLToPath(new URL('..', import.meta.url))
const { selectMarketApps } = await createJiti(import.meta.url).import('./market-apps.ts')
const apps = selectMarketApps(root, process.argv.slice(2))
const output = join(root, 'market-apps/dist')
mkdirSync(output, { recursive: true })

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
  collectSources(join(app.dir, 'src'), 'src', files)
  const path = join(output, `${app.name}.zip`)
  writeFileSync(path, zipSync({ [app.name]: files }))
  console.log(`${app.name} → ${path}`)
}
