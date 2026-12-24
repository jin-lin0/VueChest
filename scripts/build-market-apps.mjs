import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'

const { selectMarketApps, buildMarketApp } = await createJiti(import.meta.url).import(
  './market-apps.ts',
)
const root = fileURLToPath(new URL('..', import.meta.url))
const failures = []

try {
  for (const app of selectMarketApps(root, process.argv.slice(2))) {
    try {
      await buildMarketApp(app)
    } catch (error) {
      failures.push(app.name)
      console.error(error.message)
    }
  }
  if (failures.length) throw new Error(`构建失败：${failures.join('、')}`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
