import { describe, expect, it } from 'vitest'
import {
  Build,
  isWeapon,
  resonanceIds,
  resonances,
  starters,
  unlockedStarters,
  type Reward,
  weaponIds,
  weapons,
} from '../upgrades'

describe('星渊武器构筑', () => {
  it('仅已发现的进化可解锁对应初始武器', () => {
    expect(unlockedStarters(['echo', 'relay', 'arc'])).toEqual(starters)
    expect(unlockedStarters(['wing', 'vortex', 'wing'])).toEqual([...starters, 'vortex', 'wing'])
  })

  it.each(resonanceIds)('%s 双向配对即生效，升级不会重复触发', (key) => {
    const { pair } = resonances[key]
    for (const starter of pair) {
      const other = pair.find((id) => id !== starter)!
      const build = new Build(starter)
      expect(build.links).toEqual([])
      expect(build.install(other, 'level')).toBe(true)
      expect(build.install(starter, 'level')).toBe(true)
      expect(build.install(other, 'beacon')).toBe(true)
      expect(build.links).toEqual([key])
    }
  })

  it('一张卡可同时联动两把武器，选卡预览不提前激活', () => {
    const build = new Build('arc')
    build.install('blade', 'level')
    const frost = build.draft('level', () => 0.5).find((card) => card.id === 'frost')
    expect(frost?.links).toEqual(['thunder', 'halo'])
    expect(build.links).toEqual([])
    build.install('frost', 'level')
    expect(build.links).toEqual(frost?.links)
  })

  it.each(weaponIds)('%s 满级与搭配模块按任意顺序组合，均只进化一次', (id) => {
    for (const moduleFirst of [true, false]) {
      const build = new Build('arc')
      const partner = weapons[id].partner
      if (moduleFirst) expect(build.install(partner, 'level')).toBe(true)
      while (build.level(id) < 3) {
        expect(build.evolved(id)).toBe(false)
        expect(build.install(id, 'level')).toBe(true)
      }
      if (!moduleFirst) {
        expect(build.evolved(id)).toBe(false)
        expect(build.install(partner, 'beacon')).toBe(true)
      }
      expect(build.evolved(id)).toBe(true)
      expect(build.install(id, 'level')).toBe(false)
      expect(build.inventory().filter((card) => card.category === '进化')).toMatchObject([
        { id, title: weapons[id].evolution },
      ])
    }
  })

  it('装满三把武器后排除其他武器，满级项目不会回到牌池', () => {
    const build = new Build('arc')
    build.install('blade', 'level')
    build.install('missile', 'beacon')
    expect(build.install('laser', 'level')).toBe(false)
    for (let i = 0; i < 4; i++) build.install('crit', 'level')
    expect(build.install('crit', 'level')).toBe(false)
    const draft = build.draft('level', () => 0)
    expect(
      draft
        .filter((c) => isWeapon(c.id))
        .map((c) => c.id)
        .sort(),
    ).toEqual(['arc', 'blade', 'missile'])
  })

  it.each(['level', 'beacon', 'rift', 'boss'] as Reward[])(
    '%s 重抽优先替换旧选项，奖励类型隔离',
    (reward) => {
      const build = new Build('blade')
      const first = build.draft(reward, () => 0)
      const next = build.draft(reward, () => 0, first)
      const ids = new Set([...first, ...next].map((c) => c.id))
      expect(ids.size).toBe(reward === 'boss' ? 5 : 6)
      expect(build.install('shock', reward)).toBe(reward === 'boss')
      expect(build.install('glass', reward)).toBe(reward === 'rift')
      expect(build.install('arc', reward)).toBe(reward === 'level' || reward === 'beacon')
    },
  )

  it('裂隙异变和首领遗物同局不可重复，剩余三张时禁止无效重抽', () => {
    const build = new Build('missile')
    for (const id of ['glass', 'fury', 'focus'] as const) {
      expect(build.install(id, 'rift')).toBe(true)
      expect(build.install(id, 'rift')).toBe(false)
    }
    expect(build.canReroll('rift')).toBe(false)
    expect(build.draft('rift', () => 0)).toHaveLength(3)
    expect(build.install('rebirth', 'boss')).toBe(true)
    expect(build.install('rebirth', 'boss')).toBe(false)
  })
})
