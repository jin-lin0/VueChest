import { API_BASE, getAuthToken } from '@/lib/request'
import { readSseData } from '@/lib/sse'

type LoginSite = 'lobsterai' | 'minimax'

function validAddress(site: LoginSite, url: URL) {
  if (url.username || url.password) return false
  if (site === 'minimax')
    return [
      'https://account.minimax.cn',
      'https://agent.minimax.cn',
      'https://agent.minimaxi.com',
    ].includes(url.origin)
  return (
    url.origin === 'https://lobsterai.youdao.com' &&
    url.pathname === '/portal' &&
    url.hash.startsWith('#/login?')
  )
}

/** 登录令牌只在后端处理，浏览器仅接收授权网址、用户确认码和最终结果。 */
export async function loginSite(
  site: LoginSite,
  signal: AbortSignal,
  showCode: (code: string) => void,
) {
  const label = site === 'minimax' ? 'MiniMax' : '有道'
  const token = getAuthToken()
  if (!token) throw new Error('请先登录 VueChest')
  const popup = window.open('about:blank', '_blank', 'popup,width=990,height=780')
  if (!popup) throw new Error('浏览器拦截了登录窗口，请允许弹窗后重试')
  popup.opener = null
  try {
    const response = await fetch(`${API_BASE}/api/daily/admin/login/${site}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      redirect: 'error',
      signal,
    })
    if (!response.ok || !response.body) {
      if (response.status === 401 && getAuthToken() === token) {
        window.dispatchEvent(new CustomEvent('vc:auth-expired', { detail: token }))
      }
      throw new Error(`无法启动${label}登录，请检查服务和登录状态`)
    }
    let opened = false
    for await (const raw of readSseData(response.body, signal)) {
      const event = JSON.parse(raw)
      if (event.type === 'error') throw new Error(event.message || `${label}登录失败`)
      if (event.type === 'authorize' && !opened) {
        const url = new URL(event.url)
        if (!validAddress(site, url)) throw new Error(`${label}登录地址无效`)
        if (popup.closed) throw new Error('登录窗口已关闭')
        if (site === 'minimax' && typeof event.userCode === 'string') showCode(event.userCode)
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
