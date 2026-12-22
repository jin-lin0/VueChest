// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { getAppTheme, initTheme, useTheme } from '../useTheme'

it('系统主题实时变化，预览可撤销，手动切换后保持所选主题', () => {
  const media = new EventTarget()
  const query = Object.assign(media, { matches: false })
  const match = vi.spyOn(window, 'matchMedia').mockReturnValue(query as MediaQueryList)
  const changed = vi.fn()
  const stop = getAppTheme().onChange(changed)
  try {
    localStorage.setItem('theme', 'system')
    initTheme()
    const { themeMode, isDark, previewTheme, setThemeMode, toggleTheme } = useTheme()
    query.matches = true
    query.dispatchEvent(new Event('change'))
    expect(isDark.value).toBe(true)
    expect(changed).toHaveBeenCalledWith(true)
    previewTheme('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(localStorage.getItem('theme')).toBe('system')
    previewTheme()
    expect(isDark.value).toBe(true)
    toggleTheme()
    expect(themeMode.value).toBe('light')
    expect(localStorage.getItem('theme')).toBe('light')
    query.dispatchEvent(new Event('change'))
    expect(isDark.value).toBe(false)
    setThemeMode('system')
    expect(isDark.value).toBe(true)
    query.matches = false
    query.dispatchEvent(new Event('change'))
    expect(isDark.value).toBe(false)
  } finally {
    stop()
    match.mockRestore()
    localStorage.removeItem('theme')
    document.documentElement.classList.remove('dark')
  }
})
