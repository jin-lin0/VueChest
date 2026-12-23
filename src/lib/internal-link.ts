/**
 * 只允许站内跳转：后端数据理论上可信，但 link 是「会被直接 router.push 的字符串」，
 * 一旦被写入 `https://evil.com` 就会变成开放重定向。这里做一次白名单校验。
 *
 * ⚠️ 两个必须挡住的形态：
 * 1. 协议相对 URL：`//evil.com` 会被当成 `https://evil.com`。
 * 2. **控制字符与反斜杠**：浏览器解析 URL 前会把它们剥掉，
 *    于是 `/\t/evil.com`、`/\n/evil.com`、`/\evil.com` 都会退化成 `//evil.com` 跳到外站。
 *    `trim()` 只能去掉首尾空白，中间的控制字符必须显式拒绝。
 */
export function isSafeInternalLink(link: string): boolean {
  const value = (link || '').trim()
  if (!value.startsWith('/')) return false
  // 含控制字符或反斜杠一律拒绝（它们在 URL 解析阶段会被剥掉，绕过前缀判断）
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return false
  return !value.startsWith('//')
}

export function authReturnPath(value: unknown) {
  if (typeof value !== 'string' || !isSafeInternalLink(value)) return
  const path = value.trim()
  if (!/^\/(login|register|forgot-password)\/?(?:[?#]|$)/i.test(path)) return path
}
