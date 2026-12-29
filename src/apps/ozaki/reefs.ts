import { riverCenter, rocks } from './course'

// 判定使用距河心的横向偏移。岩石、浪花和艇底支点在同一条局部切线上取样。
export const reefs = rocks.map((rock) => ({
  ...rock,
  center: riverCenter(rock.at) + rock.x,
  slope: (riverCenter(rock.at + 2) - riverCenter(rock.at - 2)) / 4,
}))

// 用平滑的岩冠包住破碎岩面。横向单位为岩石半径，纵向先乘赛道的 0.85。
export function crown(rangeSquared: number) {
  return (0.44 - 0.5 * rangeSquared) / (1 + 0.63 * rangeSquared)
}
