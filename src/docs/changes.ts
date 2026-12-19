import { isDocCollection, type DocCollection } from './api'

// 跨标签页只通知哪个目录失效。标题、正文与版本仍由阅读页按当前权限获取。
const channelName = 'vuechest:docs-changed'

function openChannel() {
  try {
    return new BroadcastChannel(channelName)
  } catch {
    // 浏览器禁用跨页通信时，仍可正常阅读和保存。
    return null
  }
}

export function notifyDocsChanged(collection: DocCollection | 'entries') {
  const channel = openChannel()
  channel?.postMessage(collection)
  channel?.close()
  return !!channel
}

export function listenForDocChanges(refresh: (collection: DocCollection | 'entries') => void) {
  const channel = openChannel()
  if (channel) {
    channel.onmessage = ({ data }) => {
      if (data === 'entries' || isDocCollection(data)) refresh(data)
    }
  }
  return () => channel?.close()
}
