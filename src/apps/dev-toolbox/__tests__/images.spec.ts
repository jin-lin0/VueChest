import { describe, it, expect } from 'vitest'
import { imageData } from '../images'

describe('图片 Base64', () => {
  it.each([
    ['\x89PNG\r\n\x1a\n', 'png', 'png'],
    ['\xff\xd8\xff', 'jpeg', 'jpeg'],
    ['GIF89a', 'gif', 'gif'],
    ['BM', 'bmp', 'bmp'],
    ['RIFF1234WEBP', 'webp', 'webp'],
    ['\x00\x00\x01\x00', 'x-icon', 'ico'],
    ['\x00\x00\x00\x20ftypavif', 'avif', 'avif'],
    ['<?xml version="1.0"?><svg width="1"/>', 'svg+xml', 'svg'],
  ])('按文件头识别 %s 的 MIME、体积和后缀', (prefix, type, ext) => {
    const bytes = prefix + '\0\xFF'
    const base64 = btoa(bytes)
    const expected = {
      dataUrl: 'data:image/' + type + ';base64,' + base64,
      base64,
      size: bytes.length,
      ext,
    }
    const urlSafe = base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(imageData(urlSafe)).toEqual(expected)
    expect(imageData('data:image/jpeg;charset=UTF-8;base64,\n' + base64)).toEqual(expected)
    expect(imageData('data:application/octet-stream;base64,' + base64)).toEqual(expected)
  })

  it('拒绝非图片、无效填充和文件头之后的非法字符', () => {
    const header = btoa('GIF89a')
    for (const value of [
      '',
      'data:image/png;base64,',
      btoa('hello world'),
      header + '===',
      header + '=abc',
      header + 'A',
      header + 'B=',
      header + 'A'.repeat(5000) + '!',
      'data:text/html;base64,' + header,
    ]) {
      expect(() => imageData(value)).toThrow()
    }
  })
})
