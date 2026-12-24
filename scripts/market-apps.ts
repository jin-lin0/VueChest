import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { readMarketApp } from '@vuechest/market/build'
import { publishMarketApps } from '@vuechest/market/release'

export { buildMarketApp } from '@vuechest/market/build'

export function selectMarketApps(root: string, names: string[]) {
  const appsDir = join(root, 'market-apps')
  const available = readdirSync(appsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .filter((name) => existsSync(join(appsDir, name, 'vite.config.ts')))
  const selected = names.length ? [...new Set(names)] : available
  if (!selected.length) throw new Error('没有找到市场 App')
  return selected.map((name) => {
    if (!available.includes(name)) throw new Error(`找不到市场 App：${name}`)
    return readMarketApp(join(appsDir, name), join(root, 'dist/market-apps'))
  })
}

export async function publishSelectedApps(root: string, args: string[]) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean' } },
  })
  await publishMarketApps(selectMarketApps(root, positionals), {
    configDir: root,
    dryRun: !!values['dry-run'],
    autoPatch: false,
  })
}
