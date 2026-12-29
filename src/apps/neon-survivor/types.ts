import type { Blueprint, Card, Resonance, Reward } from './upgrades'

export type GamePhase = 'menu' | 'playing' | 'paused' | 'levelup' | 'gameover' | 'victory'
export type Difficulty = 'normal' | 'surge'
export type EnemyKind = 'drone' | 'brute' | 'shooter' | 'splitter' | 'lancer' | 'courier' | 'boss'
export type Core = 'wind' | 'aegis' | 'blaze'
export type SoundName =
  | 'shoot'
  | 'hit'
  | 'kill'
  | 'hurt'
  | 'dash'
  | 'pickup'
  | 'level'
  | 'boss'
  | 'overdrive'

export interface Vector {
  x: number
  y: number
}

export interface Enemy extends Vector {
  kind: EnemyKind
  radius: number
  hp: number
  maxHp: number
  speed: number
  damage: number
  color: string
  angle: number
  hitFlash: number
  contactTimer: number
  shootTimer: number
  orbit: number
  elite: boolean
  bossTier: number
  frozen: number
  bladeTimer: number
  charge: number
  volley: number
}

export interface Bullet extends Vector {
  vx: number
  vy: number
  radius: number
  damage: number
  life: number
  pierce: number
  color: string
  enemy: boolean
  hits?: Enemy[]
  missile?: boolean
  target?: Enemy
}

export interface Pickup extends Vector {
  kind: 'xp' | 'heal'
  value: number
  radius: number
  life: number
  phase: number
  attracted: boolean
}

export interface Particle extends Vector {
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
  drag: number
}
export interface FloatingText extends Vector {
  text: string
  color: string
  life: number
  size: number
}
export interface Star extends Vector {
  size: number
  alpha: number
  layer: number
}

export interface Pulse extends Vector {
  radius: number
  life: number
  color: string
  end?: Vector
  beam?: boolean
}
export interface Hazard extends Vector {
  radius: number
  delay: number
}
export interface Shockwave extends Hazard {
  spent: boolean
}
export interface Beacon extends Vector {
  kind: 'beacon' | 'rift'
  time: number
  progress: number
}

export interface Mission {
  kind: 'hunt' | 'race'
  time: number
  progress: number
}

export interface GameHud {
  phase: Exclude<GamePhase, 'menu'>
  elapsed: number
  remaining: number
  wave: number
  kills: number
  score: number
  hp: number
  maxHp: number
  xp: number
  nextXp: number
  level: number
  dashRatio: number
  energy: number
  overdrive: number
  bossHp: number
  bossMaxHp: number
  bossStage: number
  combo: number
  comboTimer: number
  core: Core
  shield: number
  sand: number
  stock?: Blueprint
  forgePrice: number
  links: Resonance[]
  parries: number
  completed: number
  mission?: Mission
  beacons: Beacon[]
  capture?: Beacon
  inventory: Card[]
  choices: Card[]
  reward: Reward
  rerolls: number
  canReroll: boolean
  revived: boolean
}

export interface GameInput {
  keys: Set<string>
  pointer: Vector
  firing: boolean
  moveStick: Vector
  aimStick: Vector
  dashQueued: boolean
  overdriveQueued: boolean
}
