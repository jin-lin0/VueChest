// 所有值都留在本地预览的 origin。不要复用宿主的共享键、账号、系统剪贴板或网络代理。
export function createPreviewBridge(appId, permissions, storage, notify, defaults = {}) {
  const key = 'vuechest-preview:' + appId
  const initial = JSON.parse(storage.getItem(key) || '{}')
  const local = new Map(Object.entries(initial.local ?? {}))
  const cloud = new Map(Object.entries(initial.cloud ?? {}))
  let clipboard = ''

  function save(map, name, value) {
    const prev = map.get(name)
    if (value === undefined) map.delete(name)
    else map.set(name, value)
    try {
      storage.setItem(
        key,
        JSON.stringify({
          local: Object.fromEntries(local),
          cloud: Object.fromEntries(cloud),
        }),
      )
    } catch (error) {
      if (prev === undefined) map.delete(name)
      else map.set(name, prev)
      throw error
    }
    return true
  }

  function invoke(name, args) {
    const permission = name.split('.')[0]
    if (permission !== 'storage' && !permissions.includes(permission)) {
      throw new Error('未授权的能力: ' + name)
    }
    const field = String(args[0] ?? '')
    const k = permission === 'cloud' ? field.trim() : field
    if (permission === 'cloud' && name !== 'cloud.list' && (!k || k.length > 120)) {
      throw new Error('云存储 key 无效')
    }
    switch (name) {
      case 'storage.set':
        return save(local, k, args[1])
      case 'storage.remove':
        return save(local, k, undefined)
      case 'cloud.get':
        if (cloud.has(k)) return cloud.get(k).value
        return Object.hasOwn(defaults, k) ? defaults[k] : null
      case 'cloud.set': {
        const value = args[1] ?? null
        if (JSON.stringify(value).length > 200000) throw new Error('云存储单条数据过大')
        return save(cloud, k, { value, updatedAt: new Date().toISOString() })
      }
      case 'cloud.remove':
        return save(cloud, k, undefined)
      case 'cloud.list':
        return Array.from(cloud, ([key, entry]) => ({ key, updatedAt: entry.updatedAt }))
      case 'profile':
        return { id: 1, username: '本地预览', avatar: null }
      case 'notify':
        notify(String(args[0]?.body ?? args[0]?.title ?? '').slice(0, 200))
        return true
      case 'clipboard.write':
        clipboard = field
        return true
      case 'clipboard.read':
        return clipboard
      default:
        throw new Error('本地预览不支持 ' + name)
    }
  }

  return {
    snapshot: () => Object.fromEntries(local),
    clear() {
      storage.removeItem(key)
      local.clear()
      cloud.clear()
      clipboard = ''
    },
    respond(message) {
      const reply = { kind: 'capability-response', id: message.id }
      try {
        if (message.kind === 'fetch') throw new Error('本地预览未开放网络请求')
        return { ...reply, value: invoke(message.name, message.args ?? []) }
      } catch (error) {
        return { ...reply, error: error.message }
      }
    },
  }
}
