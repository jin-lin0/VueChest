// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, type App } from 'vue'
import RaceGarage from '../components/RaceGarage.vue'
import RaceSetup from '../components/RaceSetup.vue'
import RacingSettingsPanel from '../components/RacingSettingsPanel.vue'
import { RACING_CARS } from '../config'
import { DEFAULT_RACE_CONFIG, DEFAULT_RACING_SETTINGS } from '../game'
import { useRaceSelection } from '../composables/useRaceSelection'

let app: App
const root = document.createElement('div')

function mount(panel: App) {
  document.body.append(root)
  app = panel
  app.mount(root)
}

function button(label: string) {
  const target = Array.from(root.querySelectorAll('button')).find(
    (el) => (el.getAttribute('aria-label') || el.textContent?.trim()) === label,
  )
  if (!target) throw new Error('找不到按钮 ' + label)
  return target
}

function press(target: HTMLElement, key: string) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
}

afterEach(() => {
  app.unmount()
  root.remove()
})

describe('赛车面板', () => {
  it('双人车库分别显示车型、常规极速和五项百分制评分', () => {
    mount(
      createApp(RaceGarage, {
        first: RACING_CARS[1],
        second: RACING_CARS[3],
        mode: 'multi',
        livery: 'classic',
        unlocked: ['classic'],
        loading: false,
      }),
    )
    expect(root.textContent).toContain('漂移型')
    expect(root.textContent).toContain('氮气型')
    expect(root.textContent).toContain('188 km/h')
    expect(root.textContent).toContain('190 km/h')
    expect(root.querySelectorAll('[role="meter"]')).toHaveLength(10)
    expect(
      root
        .querySelector('[aria-label="风暴性能评分"] [aria-label="操控"]')
        ?.getAttribute('aria-valuenow'),
    ).toBe('92')
  })

  it('操控设置保留输入偏好，不能修改车辆转向能力', () => {
    mount(createApp(RacingSettingsPanel, { settings: DEFAULT_RACING_SETTINGS, showKeys: false }))
    expect(root.textContent).toContain('自动加速')
    expect(root.textContent).not.toContain('转向灵敏度')
  })

  it('用方向键切换模式，计时赛锁定三圈，锦标赛只展示固定赛程', async () => {
    const { config, select } = useRaceSelection(DEFAULT_RACE_CONFIG)
    mount(createApp({ render: () => h(RaceSetup, { config, onSelect: select, recording: null }) }))
    const quick = button('快速比赛')
    quick.focus()
    press(quick, 'ArrowRight')
    await nextTick()
    expect(config.mode).toBe('time-trial')
    expect(document.activeElement).toBe(button('计时挑战'))
    expect(root.textContent).toContain('3 圈')
    expect(root.textContent).not.toContain('无限赛道')
    expect(root.textContent).not.toContain('AI 对手')
    expect(button('进入赛道').disabled).toBe(false)
    button('三站锦标赛').click()
    await nextTick()
    expect(root.textContent).toContain('第 3 站')
    expect(root.querySelector('[aria-label="赛道"] button')).toBeNull()
    expect(root.textContent).not.toContain('个人最佳录像')
  })

  it('按键冲突时不覆盖其他操作，Esc 退出改键，保存前不更改当前设置', async () => {
    const onSave = vi.fn()
    const onClose = vi.fn()
    const settings = structuredClone(DEFAULT_RACING_SETTINGS)
    mount(createApp(RacingSettingsPanel, { settings, showKeys: true, onSave, onClose }))
    const gas = button('玩家1油门')
    gas.click()
    press(gas, 'a')
    await nextTick()
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('已占用')
    press(gas, 'Escape')
    await nextTick()
    expect(onClose).not.toHaveBeenCalled()
    expect(gas.textContent).toBe('W')
    gas.click()
    press(gas, 'i')
    await nextTick()
    expect(settings.keyBindings.p1Gas).toBe('w')
    button('保存设置').click()
    expect(onSave.mock.calls[0][0].keyBindings).toMatchObject({ p1Gas: 'i', p1Left: 'a' })
    expect(onClose).toHaveBeenCalledOnce()
  })
})
