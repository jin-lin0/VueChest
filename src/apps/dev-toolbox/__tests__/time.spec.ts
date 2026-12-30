import { describe, expect, it } from 'vitest'
import { dateText, parseTimestamp } from '../time'
import { wallTimeChoices, zonedTime } from '../timezones'
import { runPipelineStep } from '../pipeline'

describe('时间戳与时区', () => {
  it('自动识别正负时间戳，保留毫秒，超出范围时拒绝转换', async () => {
    expect(parseTimestamp('-0.125').getTime()).toBe(-125)
    expect(parseTimestamp('-1234567890').getTime()).toBe(-1234567890000)
    expect(parseTimestamp('1719475200000').getTime()).toBe(1719475200000)
    expect(parseTimestamp('123', 'ms').getTime()).toBe(123)
    expect(() => parseTimestamp('1.2', 'ms')).toThrow('整数')
    expect(() => parseTimestamp('8640000000000001')).toThrow('范围')
    expect(dateText(parseTimestamp('0'), 'utc')).toBe('1970-01-01 00:00:00')
    expect(await runPipelineStep('-0.001', 'timestamp-date')).toBe('1969-12-31T23:59:59.999Z')
  })
  it('纽约春季跳时不自动平移，秋季回拨保留两种可能', () => {
    const ny = 'America/New_York'
    expect(() => wallTimeChoices('2026-03-08T02:30', ny)).toThrow('不存在')
    const options = wallTimeChoices('2026-11-01T01:30', ny)
    expect(options.map((t) => t.toUTC().toISO())).toEqual([
      '2026-11-01T05:30:00.000Z',
      '2026-11-01T06:30:00.000Z',
    ])
    expect(options.map((t) => zonedTime(t.toMillis(), ny).offset)).toEqual([
      'UTC-04:00',
      'UTC-05:00',
    ])
  })
  it('午夜与非整点偏移保持同一时刻', () => {
    const kathmandu = wallTimeChoices('2026-01-01T00:00:00.123', 'Asia/Kathmandu')[0]
    expect(kathmandu.toUTC().toISO()).toBe('2025-12-31T18:15:00.123Z')
    expect(zonedTime(kathmandu.toMillis(), 'Asia/Kathmandu')).toMatchObject({
      offset: 'UTC+05:45',
      value: expect.stringContaining('00:00:00.123'),
    })
  })
})

it('日期转秒与毫秒支持跨越 1970 年的亚秒级往返', async () => {
  for (const stamp of ['-100.123', '-0.001', '0', '0.123', '1719475200.999']) {
    const date = await runPipelineStep(stamp, 'timestamp-date')
    expect(await runPipelineStep(date, 'date-timestamp')).toBe(stamp)
    expect(await runPipelineStep(date, 'date-timestamp', { unit: 'ms' })).toBe(
      String(Date.parse(date)),
    )
  }
})
