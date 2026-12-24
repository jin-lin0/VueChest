import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'

const { publishSelectedApps } = await createJiti(import.meta.url).import('./market-apps.ts')
try {
  await publishSelectedApps(fileURLToPath(new URL('..', import.meta.url)), process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
