#!/usr/bin/env node
import { createJiti } from 'jiti'

try {
  const { runMarketCli } = await createJiti(import.meta.url).import('./release.ts')
  await runMarketCli(process.cwd(), process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
