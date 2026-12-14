import { describe, expect, it } from 'vitest'
import { execute } from '../runner/execute'

describe('手写练习的隔离执行环境', () => {
  it('支持原型题的全局 this、微任务和虚拟定时器', async () => {
    const result = await execute({
      code: `
    var a=1; function f(){ console.log(this.a) }
    f()
    setTimeout(()=>console.log('end',performance.now()),1000)
    Promise.resolve().then(()=>console.log('micro'))
    console.log(typeof fetch, typeof document, typeof postMessage)
    `,
      tests: [],
    })
    expect(result).toEqual({
      output: '1\nundefined undefined undefined\nmicro\nend 1000',
      status: 'output',
    })
  })
  it('按浏览器的优先级计算嵌套 new，不改动字符串', async () => {
    const result = await execute({
      code: 'function A() {} A.prototype.f = function() { console.log("new new A().f()") }; new new A().f()',
      tests: [],
    })
    expect(result).toEqual({ status: 'output', output: 'new new A().f()' })
  })
  it('每个用例独立，比较 JSON 和异步返回值，通过时不返回用例或日志', async () => {
    const result = await execute({
      code: 'console.log(123); let n=0; const next=()=>++n',
      tests: [
        { expression: 'next()', expected: '1' },
        {
          expression: 'new Promise(r=>setTimeout(()=>r({a:next(),b:2}),2000))',
          expected: '{"b":2,"a":1}',
        },
      ],
    })
    expect(result).toEqual({ status: 'passed' })
  })
  it('遇到第一个结果不符即停止，不再执行后面的异常用例', async () => {
    const failure = { expression: 'next()', expected: '2' }
    const result = await execute({
      code: 'const next=()=>1',
      tests: [
        { expression: 'next()', expected: '1' },
        failure,
        { expression: 'missing()', expected: '3' },
      ],
    })
    expect(result).toEqual({ status: 'failed', test: failure, actual: '1' })
  })
  it('首次抛错只返回错误信息', async () => {
    const result = await execute({
      code: 'const next=()=>Promise.reject("error")',
      tests: [
        { expression: 'next()', expected: '1' },
        { expression: 'missing()', expected: '3' },
      ],
    })
    expect(result).toEqual({ status: 'error', error: 'error' })
  })
  it('终止死循环、无限微任务和未完成的计时器', async () => {
    for (const code of [
      'while(true) {}',
      'function tick(){queueMicrotask(tick)};tick()',
      'setInterval(()=>{},1)',
    ]) {
      expect(await execute({ code, tests: [] })).toMatchObject({
        status: 'error',
        error: expect.stringContaining('超时'),
      })
    }
  })
})
