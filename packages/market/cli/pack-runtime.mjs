import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'

const { runtimeFiles } = await createJiti(import.meta.url).import('./dev.ts')
const root = fileURLToPath(new URL('../../../public/', import.meta.url))
const runtime = fileURLToPath(new URL('../dist/', import.meta.url))
for (const name of runtimeFiles) {
  const dest = join(runtime, name)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(join(root, name), dest)
}
