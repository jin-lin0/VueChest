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
  let channel = openChannel()
  if (channel) {
    channel.onmessage = ({ data }) => {
      if (data === 'entries' || isDocCollection(data)) refresh(data)
    }
  }
  return {
    close() {
      channel?.close()
      channel = null
    },
    // 从监听端发送时，本窗口不会再次收到自己刚刚保存的改动。
    notifyEntries() {
      if (channel) channel.postMessage('entries')
      // 排序提交后可能已离开管理页，仍需通知其他打开的阅读页。
      else notifyDocsChanged('entries')
    },
  }
}
