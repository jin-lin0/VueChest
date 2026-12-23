import { expect, it } from 'vitest'
import { cues, linkedSummary, timeLabel } from '../transcript'
import type { ExtractResult } from '../types'
const video: ExtractResult = {
  all: true,
  title: '字幕',
  bvid: 'BV1',
  pages: [
    { page: 1, cid: 11, duration: 7, part: '开场', error: '无字幕' },
    { page: 2, cid: 22, duration: 98, part: '正文', timed: '[0.0s] 一\n[64.8s] 二' },
  ],
}
it('搜索结果和摘要只引用真实分 P 中的时间戳', () => {
  expect(cues(video)[2]).toMatchObject({
    text: '二',
    url: 'https://www.bilibili.com/video/BV1?p=2&t=64',
  })
  expect(linkedSummary('[64.8s] [98.1s]', video, 'BV1:22')).toBe(
    '[01:04](https://www.bilibili.com/video/BV1?p=2&t=64) [98.1s]',
  )
  expect(linkedSummary('[64.8s]', video, 'BV1:11')).toBe('[64.8s]')
  expect(timeLabel(3605)).toBe('01:00:05')
})
