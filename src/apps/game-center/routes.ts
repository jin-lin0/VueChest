// 游戏 ID 就是一级路由名。外壳只需要区分游戏页，不必在首页加载成绩和存档。
export const gameIds = ['racing', 'rhythm', 'snake', 'neon-survivor', 'ozaki', 'ashen-moon'] as const
export type GameId = (typeof gameIds)[number]

export function gameForPath(path: string) {
  return gameIds.find(id => path === '/' + id || path.startsWith('/' + id + '/'))
}
