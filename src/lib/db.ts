import { openDB, type IDBPDatabase, type IDBPObjectStore } from 'idb'

const DB_NAME = 'vue-chest-db'
const DB_VERSION = 1
const STORE_NAME = 'key-value'

let initPromise: Promise<IDBPDatabase> | null = null

const getDB = (): Promise<IDBPDatabase> => {
  if (initPromise) return initPromise

  initPromise = openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    },
  }).catch((error) => {
    // 清除失败的打开请求，允许下一次操作重试。
    initPromise = null
    throw error
  })

  return initPromise
}

export const dbSet = async (key: string, value: unknown): Promise<void> => {
  const db = await getDB()
  await db.put(STORE_NAME, value, key)
}

export const dbRemove = async (key: string): Promise<void> => {
  const db = await getDB()
  await db.delete(STORE_NAME, key)
}

export interface WriteGuard {
  key: string
  check: (current: unknown) => void
}

/** 在同一事务中检查并提交指定键的变更；null 表示删除，失败时整批回滚。 */
export const dbApplyPatch = async (data: Record<string, unknown>, guard?: WriteGuard): Promise<void> => {
  return writeData(data, 'patch', guard)
}

export async function dbGet(key: string) {
  const db = await getDB()
  return db.get(STORE_NAME, key)
}

type Filter = (key: string) => boolean

/** 先取键，只有需要筛选时才逐项取值。两步始终共享同一事务。 */
async function readData(store: Pick<IDBPObjectStore, 'get' | 'getAll' | 'getAllKeys'>, include?: Filter) {
  const all = (await store.getAllKeys()) as string[]
  const keys = include ? all.filter(include) : all
  const values = keys.length === all.length
    ? await store.getAll()
    : await Promise.all(keys.map((key) => store.get(key)))
  return Object.fromEntries(keys.map((key, index) => [key, values[index]]))
}

export async function dbGetAll(include?: Filter): Promise<Record<string, unknown>> {
  const db = await getDB()
  const tx = db.transaction(STORE_NAME, 'readonly')
  try {
    const data = await readData(tx.store, include)
    await tx.done
    return data
  } catch (error) {
    await Promise.allSettled([tx.done])
    throw error
  }
}

export interface Replacement {
  include: Filter
  recoveryKey: string
  recovery: (previous: Record<string, unknown>) => unknown
  guard?: WriteGuard
}

/** 在同一事务内保存覆盖前的快照、清理旧键和写入新数据。 */
export async function dbImportAll(data: Record<string, unknown>, scope?: Replacement) {
  return writeData(data, scope ?? 'replace', scope?.guard)
}

async function writeData(data: Record<string, unknown>, scope: Replacement | 'patch' | 'replace', guard?: WriteGuard) {
  const db = await getDB()
  const tx = db.transaction(STORE_NAME, 'readwrite')
  const writes: Promise<unknown>[] = []
  try {
    if (guard) guard.check(await tx.store.get(guard.key))
    if (typeof scope === 'object') {
      const before = await readData(tx.store, scope.include)
      writes.push(tx.store.put(scope.recovery(before), scope.recoveryKey))
      for (const key of Object.keys(before)) {
        if (!Object.prototype.hasOwnProperty.call(data, key)) writes.push(tx.store.delete(key))
      }
    } else if (scope === 'replace') {
      writes.push(tx.store.clear())
    }
    for (const [key, value] of Object.entries(data)) {
      writes.push(scope === 'patch' && value === null ? tx.store.delete(key) : tx.store.put(value, key))
    }
    await Promise.all([...writes, tx.done])
  } catch (error) {
    try {
      tx.abort()
    } catch {}
    await Promise.allSettled([...writes, tx.done])
    throw error
  }
}
