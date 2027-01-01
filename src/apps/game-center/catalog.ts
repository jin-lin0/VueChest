import { CarFront, Crosshair, Gamepad2, Music2, Swords, Waves } from '@lucide/vue'
import type { GameId } from './routes'

export const games = [
  { id: 'ozaki', name: '尾崎八项', genre: '极限运动', color: '#72efdd', icon: Waves },
  { id: 'ashen-moon', name: '烬月', genre: '3D 近战', color: '#ffd391', icon: Swords },
  { id: 'racing', name: '3D 赛车', genre: '极速竞赛', color: '#ffb875', icon: CarFront },
  { id: 'neon-survivor', name: '星渊幸存者', genre: '弹幕生存', color: '#bba2ff', icon: Crosshair },
  { id: 'rhythm', name: '音游', genre: '四键节奏', color: '#ff9fce', icon: Music2 },
  { id: 'snake', name: 'PK 贪吃蛇', genre: '双人对战', color: '#bef680', icon: Gamepad2 },
] as const

export const gameFor = (id: GameId) => games.find(game => game.id === id)!
