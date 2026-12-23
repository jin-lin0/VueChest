import type { Router } from 'vue-router'

export type Transfer =
  | { tool: 'json' | 'diff'; text: string; compare?: string }
  | { tool: 'curl' | 'chat'; text: string }
// 只保留一次主动传递，URL、浏览器历史和持久化存储中均不放入正文。
let pending: Transfer | undefined
let expiry: ReturnType<typeof setTimeout> | undefined
export async function sendToApp(router: Router, payload: Transfer) {
  pending = payload
  clearTimeout(expiry)
  expiry = setTimeout(() => {
    pending = undefined
  }, 120000)
  try {
    const failure = await router.push(
      payload.tool === 'chat'
        ? '/ai-chat'
        : payload.tool === 'curl'
          ? '/api-manager'
          : { path: '/dev-toolbox', query: { tool: payload.tool } },
    )
    if (failure && pending === payload) pending = undefined
  } catch (e) {
    if (pending === payload) pending = undefined
    throw e
  }
}
export function takeTransfer(tool: Transfer['tool']) {
  if (pending?.tool !== tool) return
  const item = pending
  pending = undefined
  clearTimeout(expiry)
  return item
}
