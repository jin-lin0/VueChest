export const weapons = {
  arc: {
    title: '连锁闪电',
    color: '#65edff',
    partner: 'crit',
    evolution: '雷暴网络',
    effect: '额外释放一条闪电链',
    describe: (n: number) => `电弧连续击中 ${n + 2} 个目标`,
  },
  blade: {
    title: '轨道飞刃',
    color: '#b69aff',
    partner: 'armor',
    evolution: '星环壁垒',
    effect: '双层飞刃，可拦截敌弹',
    describe: (n: number) => `${n + 1} 枚飞刃环绕切割近身敌人`,
  },
  missile: {
    title: '追踪导弹',
    color: '#ffaf60',
    partner: 'power',
    evolution: '集束烈焰',
    effect: '爆炸后再引爆三枚子弹头',
    describe: (n: number) => `齐射 ${n + 1} 枚追踪导弹，命中爆炸`,
  },
  frost: {
    title: '冰霜新星',
    color: '#86baff',
    partner: 'magnet',
    evolution: '极寒碎星',
    effect: '击杀冻结的敌人引发碎冰爆炸',
    describe: (n: number) => `冻结半径 ${130 + n * 35} 内的敌人 ${(0.6 + n * 0.2).toFixed(1)} 秒`,
  },
  laser: {
    title: '脉冲光束',
    color: '#ff819c',
    partner: 'haste',
    evolution: '十字星芒',
    effect: '追加一道垂直贯穿光束',
    describe: (n: number) => `每 ${(3 - n * 0.5).toFixed(1)} 秒贯穿一列敌人`,
  },
  vortex: {
    title: '引力井',
    color: '#bc91ff',
    partner: 'pierce',
    evolution: '奇点坍缩',
    effect: '引力井消失时大范围爆炸',
    describe: (level: number) => `牵引半径 ${105 + level * 25} 内的敌人，持续造成伤害`,
  },
  wing: {
    title: '猎隼僚机',
    color: '#76ffc6',
    partner: 'burst',
    evolution: '猎隼中队',
    effect: '双机编队，弹药穿透两名敌人',
    describe: (level: number) =>
      `僚机每 ${(0.6 - level * 0.1).toFixed(1)} 秒射击，优先攻击精英和首领`,
  },
} as const

export const resonances = {
  thunder: { pair: ['arc', 'frost'], title: '霜雷', effect: '电弧冻结非首领目标 0.45 秒' },
  halo: { pair: ['frost', 'blade'], title: '冰轮', effect: '冰霜新星同时引爆每枚飞刃' },
  salvo: { pair: ['blade', 'missile'], title: '蜂巢', effect: '齐射时从飞刃增发两枚导弹' },
  implosion: { pair: ['missile', 'vortex'], title: '坍缩弹', effect: '导弹爆炸半径 +50%' },
  lens: { pair: ['vortex', 'laser'], title: '引力透镜', effect: '引力井消失时发射贯穿光束' },
  prism: { pair: ['laser', 'wing'], title: '棱镜编队', effect: '僚机同步发射半伤光束' },
  relay: { pair: ['wing', 'arc'], title: '电磁接力', effect: '僚机同步释放半伤闪电链' },
} as const satisfies Record<string, { pair: [Weapon, Weapon]; title: string; effect: string }>

export type Resonance = keyof typeof resonances
export const resonanceIds = Object.keys(resonances) as Resonance[]

export const POWER_PERCENT = 22
export const modules = {
  crit: { title: '弱点解析', max: 4, description: '所有武器暴击率 +10%' },
  armor: { title: '偏转装甲', max: 4, description: '受到的伤害降低 10%' },
  power: { title: '高能弹芯', max: 4, description: `所有武器基础伤害 +${POWER_PERCENT}%` },
  magnet: { title: '引力涡轮', max: 3, description: '拾取范围 +65，移动速度 +8%' },
  haste: { title: '超频扳机', max: 4, description: '所有武器攻击速度 +15%' },
  burst: { title: '棱镜阵列', max: 3, description: '主炮每轮多射 1 发' },
  pierce: { title: '相位穿透', max: 3, description: '主炮额外穿透 1 个敌人，弹径 +25%' },
  vitality: { title: '再生装甲', max: 4, description: '生命上限 +25，立即恢复 40' },
  dash: { title: '闪烁推进', max: 3, description: '冲刺冷却缩短 20%，冲刺伤害 +100%' },
  repair: { title: '纳米修复', max: 3, description: '每秒恢复 0.6 生命' },
} as const

export const HARVEST_INTERVAL = 30
export const relics = {
  sacrifice: { title: '破釜沉舟', description: '最终伤害 +55%，生命上限降低 30%' },
  rebirth: { title: '不死鸟', description: '致命伤时恢复全部生命并无敌 3 秒，限一次' },
  engine: { title: '永动核心', description: '过载持续时间翻倍，所需能量减半' },
  shock: { title: '震荡尾流', description: '每次冲刺在起点和终点引爆冲击波' },
  harvest: {
    title: '虹吸反应堆',
    description: `每击杀 ${HARVEST_INTERVAL} 个敌人，吸取全场掉落并恢复 5 生命`,
  },
} as const

export const mutations = {
  glass: { title: '易碎晶体', description: '暴击率 +35%，受到的伤害 +35%' },
  recoil: { title: '重型炮架', description: '主炮额外射出 2 发，移动速度降低 15%' },
  drain: { title: '血能转换', description: '攻击速度 +45%，每秒流失 1 生命，最低保留 1' },
  void: { title: '虚空折跃', description: '冲刺冷却减半，拾取范围减半' },
  fury: { title: '燃烧协议', description: '过载时伤害翻倍，过载持续时间缩短 35%' },
  focus: { title: '孤注一掷', description: '对首领伤害翻倍，对其他敌人伤害降低 20%' },
} as const

export const forge = {
  nova: { title: '碎星环', description: '每击杀 12 个敌人，向四周发射 12 枚穿透弹' },
  stasis: { title: '零度脉冲', description: '开启过载时冻结全场非首领敌人 3 秒' },
  capacitor: { title: '应激电容', description: '受击刷新冲刺，额外获得 18 能量' },
  echo: { title: '脉冲回声', description: '每三轮主炮追加两枚穿透弹' },
  execute: { title: '终结指令', description: '命中后直接斩杀生命低于 20% 的非首领敌人' },
} as const

export const prices = { repair: 6, reroll: 4, forge: 14 }

export type Weapon = keyof typeof weapons
export type Starter = Weapon
export const starters: Starter[] = ['arc', 'blade', 'missile']
export type Blueprint = keyof typeof forge
export type Upgrade =
  | Weapon
  | keyof typeof modules
  | keyof typeof relics
  | keyof typeof mutations
  | Blueprint
export type Reward = 'level' | 'beacon' | 'boss' | 'rift'
export const weaponIds = Object.keys(weapons) as Weapon[]
const moduleIds = Object.keys(modules) as (keyof typeof modules)[]
const mutationIds = Object.keys(mutations) as (keyof typeof mutations)[]
const relicIds = Object.keys(relics) as (keyof typeof relics)[]
const blueprints = Object.keys(forge) as Blueprint[]
export const isWeapon = (id: Upgrade): id is Weapon => id in weapons
export const unlockedStarters = (discoveries: string[]) =>
  weaponIds.filter((id) => starters.includes(id) || discoveries.includes(id))

export interface Card {
  id: Upgrade
  title: string
  color: string
  level: number
  category: '武器' | '模块' | '遗物' | '进化' | '异变' | '星铸'
  description: string
  synergy: string
  links?: Resonance[]
}

export class Build {
  private levels = new Map<Upgrade, number>()
  links: Resonance[] = []

  constructor(starter: Starter) {
    this.levels.set(starter, 1)
  }

  level(id: Upgrade) {
    return this.levels.get(id) ?? 0
  }

  evolved(id: Weapon) {
    return this.level(id) === 3 && this.level(weapons[id].partner) > 0
  }

  private matching(id: Weapon) {
    return resonanceIds.filter((key) => {
      const [first, second] = resonances[key].pair
      return (first === id && this.level(second)) || (second === id && this.level(first))
    })
  }

  offer(random: () => number, previous?: Blueprint) {
    const available = blueprints.filter((id) => !this.level(id))
    if (!available.length) return
    const options = available.length > 1 ? available.filter((id) => id !== previous) : available
    return options[Math.floor(random() * options.length)]
  }

  get forgePrice() {
    return prices.forge * (1 + blueprints.filter((id) => this.level(id)).length)
  }

  private pool(reward: Reward | 'forge'): Upgrade[] {
    if (reward === 'forge') return blueprints.filter((id) => !this.level(id))
    if (reward === 'rift') return mutationIds.filter((id) => !this.level(id))
    if (reward === 'boss') return relicIds.filter((id) => !this.level(id))
    const full = weaponIds.filter((id) => this.level(id)).length >= 3
    return [
      ...weaponIds.filter((id) => this.level(id) < 3 && (!full || this.level(id))),
      ...moduleIds.filter((id) => this.level(id) < modules[id].max),
    ]
  }

  install(id: Upgrade, reward: Reward | 'forge') {
    if (!this.pool(reward).includes(id)) return false
    if (isWeapon(id) && !this.level(id)) this.links = [...this.links, ...this.matching(id)]
    this.levels.set(id, this.level(id) + 1)
    return true
  }

  canReroll(reward: Reward) {
    return this.pool(reward).length > 3
  }

  // 保留一条能推进当前构筑的路线，同时为未尝试的武器留出机会。
  draft(reward: Reward, random: () => number, previous: Card[] = []) {
    const pool = this.pool(reward)
    const cards: Card[] = []
    while (pool.length && cards.length < 3) {
      const fresh = pool.filter((id) => !previous.some((card) => card.id === id))
      const options = fresh.length ? fresh : pool
      const focus = options.filter((id) =>
        isWeapon(id)
          ? this.level(id)
          : weaponIds.some(
              (w) => this.level(w) >= 2 && !this.level(id) && weapons[w].partner === id,
            ),
      )
      const newWeapons = options.filter((id) => isWeapon(id) && !this.level(id))
      let choices = options
      if (!cards.length && focus.length) choices = focus
      else if (cards.length === 1 && newWeapons.length && random() < 0.7) {
        const pairs = newWeapons.filter((id) => isWeapon(id) && this.matching(id).length)
        choices = pairs.length && random() < 0.6 ? pairs : newWeapons
      }
      const picked = choices[Math.floor(random() * choices.length)]
      pool.splice(pool.indexOf(picked), 1)
      cards.push(this.card(picked, true))
    }
    // 每次都打乱展示顺序，避免用固定按键一路完成进化。
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      const card = cards[i]
      cards[i] = cards[j]
      cards[j] = card
    }
    return cards
  }

  inventory() {
    return [...this.levels.keys()].map((id) => this.card(id, false))
  }

  private card(id: Upgrade, preview: boolean): Card {
    const level = this.level(id) + Number(preview)
    if (isWeapon(id)) {
      const w = weapons[id]
      const evolved = level === 3 && this.level(w.partner) > 0
      const partner = this.level(w.partner) ? '✓ ' : ''
      return {
        id,
        level,
        color: w.color,
        title: evolved ? w.evolution : w.title,
        category: evolved ? '进化' : '武器',
        description: evolved ? w.effect : w.describe(level),
        links: preview && level === 1 ? this.matching(id) : undefined,
        synergy: evolved
          ? w.title
          : `Lv.3 + ${partner}${modules[w.partner].title} → ${w.evolution}`,
      }
    }
    if (id in modules) {
      const data = modules[id as keyof typeof modules]
      const weapon = weaponIds.find((key) => weapons[key].partner === id && this.level(key))
      const evolves = weapon && this.level(weapon) === 3 && level === 1 && preview
      return {
        id,
        level,
        title: data.title,
        category: '模块',
        description: data.description,
        color: weapon ? weapons[weapon].color : '#77edbe',
        synergy:
          !weapon || this.evolved(weapon)
            ? ''
            : evolves
              ? `立即进化 · ${weapons[weapon].evolution} · ${weapons[weapon].effect}`
              : `与 ${weapons[weapon].title} Lv.3 组合进化`,
      }
    }
    if (id in forge)
      return {
        id,
        level,
        category: '星铸',
        ...forge[id as Blueprint],
        color: '#6dffcf',
        synergy: '',
      }
    if (id in mutations)
      return {
        id,
        level,
        category: '异变',
        ...mutations[id as keyof typeof mutations],
        color: '#f094ff',
        synergy: '',
      }
    const data = relics[id as keyof typeof relics]
    return { id, level, category: '遗物', ...data, color: '#ffca65', synergy: '' }
  }
}
