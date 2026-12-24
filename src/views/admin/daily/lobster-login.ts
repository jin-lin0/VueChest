import { API_BASE, getAuthToken } from '@/lib/request'
import { readSseData } from '@/lib/sse'

/** 只有登录地址和最终状态通过连接返回。授权码与两种令牌留在本机服务端。 */
export async function loginLobster(signal: AbortSignal) {
  const token = getAuthToken()
  if (!token) throw new Error('请先登录 VueChest')
  const popup = window.open('about:blank', '_blank', 'popup,width=990,height=780')
  if (!popup) throw new Error('浏览器拦截了登录窗口，请允许弹窗后重试')
  popup.opener = null
  try {
    const response = await fetch(`${API_BASE}/api/daily/admin/login/lobsterai`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      redirect: 'error',
      signal,
    })
    if (!response.ok || !response.body) {
      if (response.status === 401 && getAuthToken() === token) {
        window.dispatchEvent(new CustomEvent('vc:auth-expired', { detail: token }))
      }
      throw new Error('无法启动有道登录，请检查本机服务和登录状态')
    }
    let opened = false
    for await (const raw of readSseData(response.body, signal)) {
      const event = JSON.parse(raw)
      if (event.type === 'error') throw new Error(event.message || '有道登录失败')
      if (event.type === 'authorize' && !opened) {
        const url = new URL(event.url)
        if (
          url.origin !== 'https://lobsterai.youdao.com' ||
          url.pathname !== '/portal' ||
          !url.hash.startsWith('#/login?')
        )
          throw new Error('有道登录地址无效')
        if (popup.closed) throw new Error('登录窗口已关闭')
        popup.location.replace(url.href)
        opened = true
      } else if (event.type === 'saved' && opened) {
        return
      }
    }
    throw new Error('登录连接已中断，请刷新查看凭据状态')
  } catch (error) {
    if (error instanceof TypeError || error instanceof SyntaxError)
      throw new Error('登录连接异常，请重试')
    throw error
  } finally {
    popup.close()
  }
}
