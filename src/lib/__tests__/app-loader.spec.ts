import { describe, it, expect } from 'vitest'
import { extractMetaFromBundle } from '../app-loader'

describe('发布包元数据', () => {
  it('静态读取构建产物内导出的应用，不运行初始化代码', () => {
    const code = `throw new Error('不应运行'); var MarketApp=(function(v){
      const meta={name:'笔记',icon:'📖',version:'1.1.0',permissions:['cloud']};
      return {component:{meta:{name:'其他'}},route:'/m/notes',meta}
    })(window.__VueChest__.Vue)`
    expect(extractMetaFromBundle(code)).toEqual({
      name: '笔记',
      icon: '📖',
      description: '',
      version: '1.1.0',
      permissions: ['cloud'],
    })
  })
  it('读取挂在 window 上的默认导出', () => {
    expect(
      extractMetaFromBundle('window.MarketApp={default:{meta:{name:"小工具",icon:"A"}}}')?.name,
    ).toBe('小工具')
  })
  it.each([
    'broken {',
    'const app={meta:{name:"小工具",icon:"A"}}',
    'window.MarketApp={meta:{name:"小工具",icon:"A",permissions:load()}}',
  ])('拒绝无法确定的应用声明 %s', (code) => {
    expect(extractMetaFromBundle(code)).toBeNull()
  })
})
