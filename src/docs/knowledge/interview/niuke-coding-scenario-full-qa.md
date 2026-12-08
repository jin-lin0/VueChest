---
group: 牛客全量答案
order: 57
---

# 牛客全量标准答案 · 七、场景 / 手写编程题

> 本文按章节逐条对应《牛客面试题库》，题目标题即匹配依据；维护时只需保证题目文本、所属文件和小节一致。

---

## 异步 / 并发 / 调度

### 实现一个并发控制函数 / 异步调度器 Scheduler（控制最大并发数，结果顺序不变，任务失败不中断，收集所有结果）

> “我把输入设计成返回 Promise 的任务函数，避免任务在进入调度器前就已启动。用共享游标让多个 worker 取任务，结果按原下标写回；每个任务内部捕获异常，因此某个失败不会让整体提前中断。”

```js
async function schedule(tasks, limit = 3) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('limit must be positive')
  const results = new Array(tasks.length)
  let next = 0

  async function worker() {
    while (true) {
      const index = next++
      if (index >= tasks.length) return
      try {
        results[index] = { status: 'fulfilled', value: await tasks[index]() }
      } catch (reason) {
        results[index] = { status: 'rejected', reason }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker))
  return results
}
```

> “时间复杂度是 O(n)，额外空间 O(n)，实际并发数不会超过 limit。”

### 带最大并发数限制的 Promise.all / async pool / 竞态请求只消费最后一次（p-limit）

> “async pool 和上一题的核心相同，我会让 mapper 延迟启动任务。‘只消费最后一次’不是限制并发，而是给每次请求递增版本号，并取消旧请求；即使取消失败，也只提交最新版本的结果。”

```js
async function promisePool(items, mapper, limit = 3) {
  const tasks = items.map((item, index) => () => mapper(item, index))
  const settled = await schedule(tasks, limit)
  return settled.map((item) => {
    if (item.status === 'rejected') throw item.reason
    return item.value
  })
}

function latestOnly(request) {
  let version = 0
  let controller

  return async (...args) => {
    const current = ++version
    controller?.abort()
    controller = new AbortController()
    const value = await request(...args, controller.signal)
    if (current !== version) return { stale: true }
    return { stale: false, value }
  }
}
```

> “若题目要求像 Promise.all 一样快速失败，我会保留 throw；若要求收集全部错误，则直接返回 settled 数组。”

### 实现 Promise.resolve 及手写 Promise 核心逻辑 / 手写 Promise.all

> “`Promise.resolve` 要吸收 thenable；`Promise.all` 要保序、支持可迭代对象、空输入立即完成，并在首个拒绝时失败。完整 Promise 还需异步执行回调、状态只迁移一次，以及递归解析 thenable，面试时我会先写出这些核心。”

```js
class MyPromise {
  #state = 'pending'
  #value
  #handlers = []

  constructor(executor) {
    const resolve = (value) => this.#resolve(value)
    const reject = (reason) => this.#settle('rejected', reason)
    try {
      executor(resolve, reject)
    } catch (error) {
      reject(error)
    }
  }

  #resolve(value) {
    if (value === this) return this.#settle('rejected', new TypeError('cycle'))
    if (value && (typeof value === 'object' || typeof value === 'function')) {
      let then
      try {
        then = value.then
      } catch (error) {
        return this.#settle('rejected', error)
      }
      if (typeof then === 'function') {
        let called = false
        try {
          then.call(
            value,
            (next) => {
              if (!called) {
                called = true
                this.#resolve(next)
              }
            },
            (error) => {
              if (!called) {
                called = true
                this.#settle('rejected', error)
              }
            },
          )
        } catch (error) {
          if (!called) this.#settle('rejected', error)
        }
        return
      }
    }
    this.#settle('fulfilled', value)
  }

  #settle(state, value) {
    if (this.#state !== 'pending') return
    this.#state = state
    this.#value = value
    queueMicrotask(() => this.#flush())
  }

  #flush() {
    const handlers = this.#handlers.splice(0)
    for (const handler of handlers) this.#run(handler)
  }

  #run({ onFulfilled, onRejected, resolve, reject }) {
    const callback = this.#state === 'fulfilled' ? onFulfilled : onRejected
    if (typeof callback !== 'function') {
      ;(this.#state === 'fulfilled' ? resolve : reject)(this.#value)
      return
    }
    try {
      resolve(callback(this.#value))
    } catch (error) {
      reject(error)
    }
  }

  then(onFulfilled, onRejected) {
    return new MyPromise((resolve, reject) => {
      const handler = { onFulfilled, onRejected, resolve, reject }
      this.#handlers.push(handler)
      if (this.#state !== 'pending') queueMicrotask(() => this.#flush())
    })
  }

  static resolve(value) {
    return value instanceof MyPromise ? value : new MyPromise((resolve) => resolve(value))
  }

  static all(iterable) {
    return new MyPromise((resolve, reject) => {
      const values = Array.from(iterable)
      if (values.length === 0) return resolve([])
      const result = new Array(values.length)
      let remaining = values.length
      values.forEach((value, index) => {
        MyPromise.resolve(value).then((item) => {
          result[index] = item
          if (--remaining === 0) resolve(result)
        }, reject)
      })
    })
  }
}
```

### 手写发布订阅模式（含带 once 的 EventEmitter）

> “发布订阅的关键是同一事件维护监听器集合，`emit` 时使用快照，避免监听器在执行期间增删导致遍历错乱；`once` 用包装函数，并让 `off` 同时识别原回调。”

```js
class EventEmitter {
  #events = new Map()

  on(event, listener) {
    if (!this.#events.has(event)) this.#events.set(event, new Set())
    this.#events.get(event).add(listener)
    return () => this.off(event, listener)
  }

  once(event, listener) {
    const wrapper = (...args) => {
      this.off(event, wrapper)
      listener.apply(this, args)
    }
    wrapper.original = listener
    return this.on(event, wrapper)
  }

  off(event, listener) {
    const listeners = this.#events.get(event)
    if (!listeners) return
    for (const item of listeners) {
      if (item === listener || item.original === listener) listeners.delete(item)
    }
    if (listeners.size === 0) this.#events.delete(event)
  }

  emit(event, ...args) {
    const listeners = this.#events.get(event)
    if (!listeners) return false
    for (const listener of [...listeners]) listener.apply(this, args)
    return true
  }
}
```

### 串行执行传入的 promises（区别于 Promise.all）

> “要串行就不能先创建一组已经执行的 Promise，而应传任务函数。`reduce` 或 `for...of` 都可以，后者更易读；是否遇错中断由题目语义决定。”

```js
async function runSerial(tasks) {
  const results = []
  for (const task of tasks) results.push(await task())
  return results
}

async function runSerialSettled(tasks) {
  const results = []
  for (const task of tasks) {
    try {
      results.push({ status: 'fulfilled', value: await task() })
    } catch (reason) {
      results.push({ status: 'rejected', reason })
    }
  }
  return results
}
```

### 手写 bind（可用 apply / call，不能用展开符）/ 手写 call、apply

> “`call/apply` 的本质是以指定 this 调用函数；实现时用唯一 Symbol 临时挂载，`finally` 保证清理。`bind` 还要支持预置参数和 `new`：作为构造器调用时忽略绑定的 this，并保持原型关系。下面的 bind 没有使用展开符。”

```js
Function.prototype.myCall = function (context) {
  const target = context == null ? globalThis : Object(context)
  const key = Symbol('fn')
  target[key] = this
  try {
    return target[key](...Array.prototype.slice.call(arguments, 1))
  } finally {
    delete target[key]
  }
}

Function.prototype.myApply = function (context, args) {
  const target = context == null ? globalThis : Object(context)
  const key = Symbol('fn')
  target[key] = this
  try {
    return args == null ? target[key]() : target[key](...Array.from(args))
  } finally {
    delete target[key]
  }
}

Function.prototype.myBind = function (context) {
  const targetFn = this
  const preset = Array.prototype.slice.call(arguments, 1)
  function bound() {
    const later = Array.prototype.slice.call(arguments)
    const receiver = this instanceof bound ? this : context
    return targetFn.apply(receiver, preset.concat(later))
  }
  if (targetFn.prototype) {
    bound.prototype = Object.create(targetFn.prototype, {
      constructor: { value: bound, writable: true, configurable: true },
    })
  }
  return bound
}
```

> “真实项目不要修改内置原型；这里是为了展示原理。严格复刻原生方法还涉及不可构造函数、length/name 等规范细节。”

### 手写 instanceof

> “`instanceof` 默认沿左值原型链查找右侧函数的 prototype；需要先处理自定义 `Symbol.hasInstance`，并对基本类型和不可调用右值做边界判断。”

```js
function myInstanceof(value, Constructor) {
  if (
    Constructor == null ||
    (typeof Constructor !== 'function' && typeof Constructor !== 'object')
  ) {
    throw new TypeError('Right-hand side is not an object')
  }
  const custom = Constructor[Symbol.hasInstance]
  if (typeof custom === 'function' && custom !== Function.prototype[Symbol.hasInstance]) {
    return Boolean(custom.call(Constructor, value))
  }
  if (typeof Constructor !== 'function') throw new TypeError('not callable')
  if (value == null || (typeof value !== 'object' && typeof value !== 'function')) return false
  let proto = Object.getPrototypeOf(value)
  while (proto !== null) {
    if (proto === Constructor.prototype) return true
    proto = Object.getPrototypeOf(proto)
  }
  return false
}
```

### 手写类型判断 Object.prototype.toString.call

> “我会用 `Object.prototype.toString.call` 获得内置品牌，再转成统一的小写名称；它比 typeof 更能区分数组、Date、RegExp 等，但自定义 `Symbol.toStringTag` 可以影响结果，业务边界仍要做结构校验。”

```js
function getType(value) {
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  return Object.prototype.toString.call(value).slice(8, -1).toLowerCase()
}

getType([]) // 'array'
getType(new Date()) // 'date'
getType(/x/) // 'regexp'
```

### LazyMan（链式调用调度）/ hardman 经典题 / 手写类似柯里化求积

> “LazyMan 的难点是所有链式调用先入队，再在当前同步代码结束后的微任务里启动；`sleepFirst` 插队。柯里化求积则用闭包累计参数，并以无参数调用结束。”

```js
class LazyManRunner {
  constructor(name) {
    this.tasks = [() => console.log(`Hi, ${name}`)]
    queueMicrotask(() => this.run())
  }
  eat(food) {
    this.tasks.push(() => console.log(`Eat ${food}`))
    return this
  }
  sleep(seconds) {
    this.tasks.push(() => new Promise((resolve) => setTimeout(resolve, seconds * 1000)))
    return this
  }
  sleepFirst(seconds) {
    this.tasks.unshift(() => new Promise((resolve) => setTimeout(resolve, seconds * 1000)))
    return this
  }
  async run() {
    for (const task of this.tasks) await task()
  }
}

const LazyMan = (name) => new LazyManRunner(name)

function multiply(...initial) {
  let product = initial.reduce((sum, n) => sum * n, 1)
  return function next(...nums) {
    if (nums.length === 0) return product
    product *= nums.reduce((sum, n) => sum * n, 1)
    return next
  }
}
```

### 手写 repeat(func, times, wait) / 实现定时器 sleep 函数

> “sleep 返回延时完成的 Promise；repeat 顺序执行并等待间隔。我要先确认题目是‘调用后立即执行再等待’，还是‘先等待再执行’，下面选择前者且最后一次不再空等。”

```js
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      },
      { once: true },
    )
  })
}

async function repeat(fn, times, wait, signal) {
  const results = []
  for (let index = 0; index < times; index++) {
    signal?.throwIfAborted()
    results.push(await fn(index))
    if (index + 1 < times) await sleep(wait, signal)
  }
  return results
}
```

### 单例模式 / 实现一个单例 object（双检查锁）

> “JavaScript 主线程创建单例通常不需要双检查锁，只需把实例保存在静态字段；双检查锁是多线程语言中减少加锁开销的模式。异步初始化要缓存同一个 Promise，避免多个调用同时启动资源创建。”

```js
class ConfigStore {
  static #instance
  constructor() {
    if (ConfigStore.#instance) return ConfigStore.#instance
    this.values = new Map()
    ConfigStore.#instance = this
  }
  static getInstance() {
    return (ConfigStore.#instance ??= new ConfigStore())
  }
}

function asyncSingleton(factory) {
  let pending
  return () =>
    (pending ??= Promise.resolve()
      .then(factory)
      .catch((error) => {
        pending = undefined // 允许失败后重试
        throw error
      }))
}
```

### 手写一个计时器，每隔一秒输出一个数字，要设计方法可以暂停然后恢复进度？

> “我会用『绝对时间点』而不是『计数器』来驱动节拍：每次 tick 都以 Date.now() 为基准计算距离下一次节拍还差多少毫秒，用递归 setTimeout 精确排期，这样即使标签页被节流或事件循环被长任务阻塞，也不会像 setInterval 那样永久漂移。暂停时清掉定时器并记录剩余时间 remaining，恢复时用新的当前时间加上 remaining 重新排期，因此暂停多久都能从原进度继续，不会漏计也不会多计。要点还有：计数从 0 还是 1 开始要跟需求对齐；提供 start/pause/resume/stop 幂等入口，重复调用不叠加多个定时器；页面卸载时必须清理定时器，避免内存泄漏和状态更新报错。”

```js
class PausableTimer {
  constructor(interval = 1000, onTick = () => {}) {
    this.interval = interval
    this.onTick = onTick
    this.count = 0
    this.timer = null
    this.deadline = 0
    this.remaining = interval
  }

  start() {
    if (this.timer) return
    this.deadline = Date.now() + this.remaining
    this.schedule()
  }

  schedule() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.tick(), this.remaining)
  }

  tick() {
    this.count += 1
    this.onTick(this.count)
    this.deadline += this.interval // 以绝对节拍推进，纠正漂移
    this.remaining = Math.max(0, this.deadline - Date.now())
    this.schedule()
  }

  pause() {
    if (!this.timer) return
    clearTimeout(this.timer)
    this.timer = null
    this.remaining = Math.max(0, this.deadline - Date.now())
  }

  resume() {
    if (this.timer) return
    this.start()
  }

  stop() {
    clearTimeout(this.timer)
    this.timer = null
  }

  get running() {
    return this.timer !== null
  }
}

const timer = new PausableTimer(1000, (n) => console.log(n))
timer.start()
timer.pause() // 冻结剩余时间
timer.resume() // 从原进度继续
```

> “如果题目进一步要求『恢复后把暂停期间的秒数也补输出』，只需在 resume 时用暂停时长除以 interval 计算需要补齐的次数，但要先和产品确认补齐是否会造成误导。”

### 手写编码：不使用原生 setTimeout，基于 Date.now + requestAnimationFrame 实现简易 setTimeout 与 clearTimeout

> “思路是用一个 rAF 循环统一驱动所有到期任务：维护一个任务表，每个任务记录 deadline 和回调，rAF 每帧醒来后用 Date.now() 扫描一遍到期任务并执行，因此精度上限就是帧率（约 16ms），比原生 setTimeout 的毫秒级精度差，这是必须向面试官说明的取舍。clearTimeout 通过从任务表删除对应 id 实现，删除后该任务自然不会再被触发。要处理的边界：延时为 0 或负数要立即在下一次帧执行而不是丢帧；回调内部再注册定时任务不能打断当前遍历，要先收集再执行；rAF 在页面切到后台会被浏览器暂停，所以后台定时器不可靠，真实业务应该用 worker 里的 setTimeout 或 Worker + MessageChannel 兜底。”

```js
function createRafTimer() {
  const tasks = new Map()
  let seq = 0
  let rafId = null

  function flush() {
    const now = Date.now()
    const due = []
    for (const [id, task] of tasks) {
      if (task.deadline <= now) due.push([id, task])
    }
    for (const [id, task] of due) {
      if (!tasks.has(id)) continue // 已被 clearTimeout 移除
      tasks.delete(id)
      task.fn()
    }
    rafId = tasks.size > 0 ? requestAnimationFrame(flush) : null
  }

  function setTimeoutRaf(fn, delay = 0) {
    const id = ++seq
    tasks.set(id, { fn, deadline: Date.now() + Math.max(0, delay) })
    if (rafId === null) rafId = requestAnimationFrame(flush)
    return id
  }

  function clearTimeoutRaf(id) {
    tasks.delete(id)
  }

  return { setTimeout: setTimeoutRaf, clearTimeout: clearTimeoutRaf }
}

const { setTimeout: rSetTimeout, clearTimeout: rClearTimeout } = createRafTimer()
const id = rSetTimeout(() => console.log('tick'), 1000)
rClearTimeout(id)
```

> “进阶一点可以做定时器排序：把任务按 deadline 排序后只检查队首，配合二叉堆把每帧的扫描复杂度从 O(n) 降到 O(log n)，适合任务量很大的场景。”

---

## 手写基础算法 / 数据操作

### 手写深拷贝 / 浅拷贝（循环引用用 WeakMap；ES6 展开运算符是深拷贝还是浅拷贝）

> “展开运算符、`Object.assign` 和数组 slice 都只复制一层。深拷贝要先约定支持范围；下面处理循环引用、原型、属性描述符、Symbol、Date、RegExp、Map 和 Set，函数仍按引用保留，DOM/WeakMap/宿主对象不在通用克隆承诺内。”

```js
function deepClone(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value
  if (seen.has(value)) return seen.get(value)
  if (value instanceof Date) return new Date(value)
  if (value instanceof RegExp) return new RegExp(value.source, value.flags)

  if (value instanceof Map) {
    const copy = new Map()
    seen.set(value, copy)
    value.forEach((v, k) => copy.set(deepClone(k, seen), deepClone(v, seen)))
    return copy
  }
  if (value instanceof Set) {
    const copy = new Set()
    seen.set(value, copy)
    value.forEach((item) => copy.add(deepClone(item, seen)))
    return copy
  }

  const copy = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value))
  seen.set(value, copy)
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if ('value' in descriptor) descriptor.value = deepClone(descriptor.value, seen)
    Object.defineProperty(copy, key, descriptor)
  }
  return copy
}
```

### 手写数组原地去重 / 数组转树 / 树转扁平化（tree <-> flat）/ 嵌套对象（树）转数组

> “原地去重用读写指针；树和扁平数组互转要明确 id、parentId、children 字段及孤儿/环的处理。下面的扁平转树是 O(n)，不会用嵌套 find 退化到 O(n²)。”

```js
function uniqueInPlace(array) {
  const seen = new Set()
  let write = 0
  for (const item of array) {
    if (!seen.has(item)) {
      seen.add(item)
      array[write++] = item
    }
  }
  array.length = write
  return array
}

function flatToTree(list, rootParent = null) {
  const nodes = new Map(list.map((item) => [item.id, { ...item, children: [] }]))
  const roots = []
  for (const item of list) {
    const node = nodes.get(item.id)
    if (item.parentId === rootParent) roots.push(node)
    else if (nodes.has(item.parentId)) nodes.get(item.parentId).children.push(node)
    else roots.push(node) // 业务中也可选择报“孤儿节点”错误
  }
  return roots
}

function treeToFlat(roots) {
  const result = []
  const stack = roots.map((node) => ({ node, parentId: null })).reverse()
  while (stack.length) {
    const { node, parentId } = stack.pop()
    const { children = [], ...rest } = node
    result.push({ ...rest, parentId })
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push({ node: children[i], parentId: node.id })
    }
  }
  return result
}
```

### 实现 pick / 实现 classnames 函数 / 实现 once 函数（记忆化第一次执行结果）

> “这三题都考参数边界：pick 只复制自有属性；classnames 递归展开字符串、数组和条件对象；once 必须记住第一次成功或第一次调用的结果，并保留 this。”

```js
function pick(object, keys) {
  const result = {}
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(object, key)) result[key] = object[key]
  }
  return result
}

function classNames(...inputs) {
  const result = []
  const visit = (value) => {
    if (!value) return
    if (typeof value === 'string' || typeof value === 'number') result.push(String(value))
    else if (Array.isArray(value)) value.forEach(visit)
    else if (typeof value === 'object') {
      for (const [key, enabled] of Object.entries(value)) if (enabled) result.push(key)
    }
  }
  inputs.forEach(visit)
  return result.join(' ')
}

function once(fn) {
  let called = false
  let value
  return function (...args) {
    if (!called) {
      value = fn.apply(this, args)
      called = true
    }
    return value
  }
}
```

### 实现 myPromiseMap（数组、回调、最大并发，返回结果数组）/ 统计数组元素出现频次并筛选频次 ≥ N

> “`myPromiseMap` 复用并发池即可，但要保证 mapper 的 this/下标契约和结果顺序。频次筛选用 Map 一次统计、一次过滤，整体 O(n)。”

```js
async function myPromiseMap(items, mapper, maxConcurrency = 4) {
  const tasks = items.map((item, index) => () => mapper(item, index, items))
  const settled = await schedule(tasks, maxConcurrency)
  const failed = settled.find((item) => item.status === 'rejected')
  if (failed) throw failed.reason
  return settled.map((item) => item.value)
}

function atLeastN(items, n) {
  const counts = new Map()
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1)
  return [...counts].filter(([, count]) => count >= n).map(([item]) => item)
}
```

### 手写：字符串中提取所有数字（含科学计数法、小数、分数、负数）/ 解析 URL 查询字符串为 JSON（含嵌套、类型转换）

> “数字提取先定义语法，下面支持正负整数、小数、科学计数和形如 3/4 的分数。查询字符串解析不能直接信任 key，我会拒绝 `__proto__` 等污染路径；类型转换也应是显式规则，而非任意 eval。”

```js
function extractNumbers(text) {
  const atom = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?`
  return text.match(new RegExp(`${atom}(?:\/${atom})?`, 'gi')) ?? []
}

function parseScalar(value) {
  if (value === 'true') return true
  if (value === 'false') return false
  if (value === 'null') return null
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return Number(value)
  return value
}

function parseQuery(query) {
  const output = Object.create(null)
  const unsafe = new Set(['__proto__', 'prototype', 'constructor'])
  for (const [rawKey, rawValue] of new URLSearchParams(query.replace(/^\?/, ''))) {
    const path = rawKey.replace(/\]/g, '').split('[')
    if (path.some((key) => unsafe.has(key))) continue
    let target = output
    path.forEach((key, index) => {
      if (index === path.length - 1) target[key] = parseScalar(rawValue)
      else target = target[key] ??= Object.create(null)
    })
  }
  return output
}
```

### 随机生成密码（至少一个大写一个小写一个数字一个特殊符号）/ 特殊路径找嵌套对象

> “密码不能用 `Math.random`，应使用密码学安全随机源；先从四类字符各取一个，再补齐并用 Fisher–Yates 洗牌。嵌套路径读取要同时支持点号和数组下标，并防空值。”

```js
function secureIndex(max) {
  const range = 0x100000000
  const limit = range - (range % max)
  const buffer = new Uint32Array(1)
  do crypto.getRandomValues(buffer)
  while (buffer[0] >= limit)
  return buffer[0] % max
}

function randomPassword(length = 12) {
  if (length < 4) throw new RangeError('length must be at least 4')
  const groups = [
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    'abcdefghijklmnopqrstuvwxyz',
    '0123456789',
    '!@#$%^&*',
  ]
  const all = groups.join('')
  const chars = groups.map((group) => group[secureIndex(group.length)])
  while (chars.length < length) chars.push(all[secureIndex(all.length)])
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureIndex(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

function getByPath(object, path, fallback) {
  const keys = Array.isArray(path) ? path : (path.match(/[^.[\]]+/g) ?? [])
  let current = object
  for (const key of keys) {
    if (current == null || !Object.prototype.hasOwnProperty.call(Object(current), key))
      return fallback
    current = current[key]
  }
  return current
}
```

### 使用千位分隔符转换数字

> “生产代码优先用 `Intl.NumberFormat` 处理地区、精度和货币。若面试要求手写，我会先拆符号、整数和小数，再只对整数部分从右向左加分隔符，避免把小数位也分组。”

```js
function thousands(value) {
  const text = String(value)
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(text)) throw new TypeError('invalid number')
  const sign = /^[+-]/.test(text) ? text[0] : ''
  const [integer, fraction] = text.replace(/^[+-]/, '').split('.')
  const formatted = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return sign + formatted + (fraction == null ? '' : `.${fraction}`)
}

new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 20 }).format(1234567.89)
```

### 反转字符串（多种办法）/ 手写反转链表（迭代 + 递归）/ 反转链表 K 个一组 / 重排链表 / 合并两个有序链表 / 原地合并两个有序数组 / 删除链表倒数第 K 个节点 / 判断链表是否有环（快慢指针）

> “字符串按 Unicode code point 反转可用 `Array.from`。链表题我统一约定节点为 `{ val, next }`，先写最常考的迭代/递归反转，再用这些基础函数组合 K 组反转、重排、合并、删除倒数节点和判环。”

```js
const reverseString = (text) => Array.from(text).reverse().join('')

function reverseList(head) {
  let prev = null
  while (head) {
    const next = head.next
    head.next = prev
    prev = head
    head = next
  }
  return prev
}

function reverseListRecursive(head, prev = null) {
  if (!head) return prev
  const next = head.next
  head.next = prev
  return reverseListRecursive(next, head)
}

function reverseKGroup(head, k) {
  const dummy = { next: head }
  let groupPrev = dummy
  while (true) {
    let kth = groupPrev
    for (let i = 0; i < k && kth; i++) kth = kth.next
    if (!kth) break
    const groupNext = kth.next
    let prev = groupNext
    let current = groupPrev.next
    while (current !== groupNext) {
      const next = current.next
      current.next = prev
      prev = current
      current = next
    }
    const oldStart = groupPrev.next
    groupPrev.next = kth
    groupPrev = oldStart
  }
  return dummy.next
}

function mergeTwoLists(a, b) {
  const dummy = { next: null }
  let tail = dummy
  while (a && b) {
    if (a.val <= b.val) [tail.next, a] = [a, a.next]
    else [tail.next, b] = [b, b.next]
    tail = tail.next
  }
  tail.next = a ?? b
  return dummy.next
}

function reorderList(head) {
  if (!head?.next) return head
  let slow = head,
    fast = head
  while (fast.next?.next) {
    slow = slow.next
    fast = fast.next.next
  }
  let second = reverseList(slow.next)
  slow.next = null
  let first = head
  while (second) {
    const a = first.next,
      b = second.next
    first.next = second
    second.next = a
    first = a
    second = b
  }
  return head
}

function mergeSortedArrays(nums1, m, nums2, n) {
  let i = m - 1,
    j = n - 1,
    write = m + n - 1
  while (j >= 0) nums1[write--] = i >= 0 && nums1[i] > nums2[j] ? nums1[i--] : nums2[j--]
  return nums1
}

function removeNthFromEnd(head, n) {
  const dummy = { next: head }
  let fast = dummy,
    slow = dummy
  for (let i = 0; i <= n; i++) fast = fast.next
  while (fast) {
    fast = fast.next
    slow = slow.next
  }
  slow.next = slow.next.next
  return dummy.next
}

function hasCycle(head) {
  let slow = head,
    fast = head
  while (fast?.next) {
    slow = slow.next
    fast = fast.next.next
    if (slow === fast) return true
  }
  return false
}
```

### 无重复字符的最长子串（带 unicode 编码）/ 最长递增子序列 / 最长连续子数组和 / 最大子数组和 / 股票 II / 改版三数之和 / 三数之和（注意去重）/ 两数之和（三种解法）/ 电话号码的字母组合 / 盛水最多的容器 / 打家劫舍 II（环形房屋）/ 爬楼梯 / 跳台阶 / 硬币找零（最少硬币数）/ 复原 IP 地址 / 前 K 个高频单词 / 最小 K 个数 / 第 K 小/大元素（Quickselect）/ 多数元素 / 除自身以外数组的乘积 / 括号匹配（含有序括号、O(1)、子串提取）/ 唯一路径数 unique-paths / 二叉树右视图 / 二叉树层序遍历（含逆序）/ 对称二叉树 / 二叉树最大深度 / 二叉树最大宽度 / 二叉树路径和（回溯 + 剪枝）/ 二叉树最大路径和 / 创建二叉树求叶子节点高度 / 寻找数组中第 K 小元素 / 多个已排序整数数组求交集 / 全排列 / 全排列 II / 单词搜索（剪枝）/ 最长不含重复字符子串 / 二分查找 / 二维数组查找（全局递增）/ 三角形的最短路径和 / 数组中的第 K 个最大元素 / 圆圈中最后剩下的数 / 求一组数中位数 / 实现优先级队列 / 相亲配对随机算法 / 字符串相似度 / 比较版本号 / 搜索高亮（只高亮前 N 个匹配）/ 根据成绩输出每个班级名次（可并列）/ 实现 LRU 缓存（含超时自动删除）/ 手写快排 / 合并 k 个有序链表

> “这道源题实际合并了五十余道算法题。我会按滑动窗口、双指针、动态规划、二叉树、回溯、堆与快速选择分类准备，而不是背零散答案。主文避免塞成无法复习的超长代码墙；每个列出的子题都在《牛客算法题 JavaScript 代码附录》中给出可运行实现、复杂度和边界说明。现场我会先复述输入输出与边界，再写主函数并用最小样例手动验证。”

```js
// 示例：无重复字符的最长 Unicode 子串，O(n) 时间、O(k) 空间
function longestUniqueSubstring(text) {
  const chars = Array.from(text)
  const last = new Map()
  let left = 0,
    best = 0
  for (let right = 0; right < chars.length; right++) {
    if (last.has(chars[right])) left = Math.max(left, last.get(chars[right]) + 1)
    last.set(chars[right], right)
    best = Math.max(best, right - left + 1)
  }
  return best
}
```

> “完整代码见 [牛客算法题 JavaScript 代码附录](./niuke-algorithms-js.md)。”

### 判断一个字符串是不是累加数 / 判断一个字符串是否是正确的有序括号

> “累加数用回溯枚举前两个数，此后每个数必须等于前两数之和；用 BigInt 避免长数字溢出，并排除前导零。有序括号用栈匹配括号类型，若题目只有一种括号也可用 O(1) 计数器。”

```js
function isAdditiveNumber(text) {
  const valid = (start, end) => end - start === 1 || text[start] !== '0'
  for (let i = 1; i < text.length - 1; i++) {
    if (!valid(0, i)) break
    for (let j = i + 1; j < text.length; j++) {
      if (!valid(i, j)) break
      let a = BigInt(text.slice(0, i)),
        b = BigInt(text.slice(i, j)),
        pos = j,
        count = 2
      while (pos < text.length) {
        const sum = String(a + b)
        if (!text.startsWith(sum, pos)) break
        pos += sum.length
        a = b
        b = BigInt(sum)
        count++
      }
      if (pos === text.length && count >= 3) return true
    }
  }
  return false
}

function isValidBrackets(text) {
  const pairs = { ')': '(', ']': '[', '}': '{' }
  const stack = []
  for (const char of text) {
    if ('([{'.includes(char)) stack.push(char)
    else if (char in pairs && stack.pop() !== pairs[char]) return false
  }
  return stack.length === 0
}
```

### 给定算术表达式字符串求值（hard）/ 迷宫题

> “表达式求值我用递归下降而不是 eval，按 expression、term、factor 分层自然处理优先级、括号和一元正负号。迷宫用 BFS 能得到最短步数，并用 predecessor Map 还原路径。”

```js
function calculate(source) {
  let i = 0
  const skip = () => {
    while (/\s/.test(source[i] ?? '')) i++
  }
  function factor() {
    skip()
    if (source[i] === '+' || source[i] === '-') {
      const sign = source[i++] === '-' ? -1 : 1
      return sign * factor()
    }
    if (source[i] === '(') {
      i++
      const value = expression()
      skip()
      if (source[i++] !== ')') throw new SyntaxError('missing )')
      return value
    }
    const match = source.slice(i).match(/^\d+(?:\.\d+)?/)
    if (!match) throw new SyntaxError(`unexpected token at ${i}`)
    i += match[0].length
    return Number(match[0])
  }
  function term() {
    let value = factor()
    while (true) {
      skip()
      const op = source[i]
      if (op !== '*' && op !== '/') return value
      i++
      const right = factor()
      value = op === '*' ? value * right : value / right
    }
  }
  function expression() {
    let value = term()
    while (true) {
      skip()
      const op = source[i]
      if (op !== '+' && op !== '-') return value
      i++
      const right = term()
      value = op === '+' ? value + right : value - right
    }
  }
  const value = expression()
  skip()
  if (i !== source.length) throw new SyntaxError(`unexpected token at ${i}`)
  return value
}

function shortestMazePath(grid, start, end) {
  const key = ([r, c]) => `${r},${c}`
  const queue = [start],
    previous = new Map([[key(start), null]])
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]
    if (key(current) === key(end)) break
    for (const [dr, dc] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const next = [current[0] + dr, current[1] + dc]
      if (grid[next[0]]?.[next[1]] === 0 && !previous.has(key(next))) {
        previous.set(key(next), current)
        queue.push(next)
      }
    }
  }
  if (!previous.has(key(end))) return []
  const path = []
  for (let node = end; node; node = previous.get(key(node))) path.push(node)
  return path.reverse()
}
```

### 实现倒计时（秒数转 时分秒 + 开始 + 复位）/ 实现深拷贝与浅拷贝（循环引用）

> “倒计时用剩余毫秒作为单一真相，每次根据目标结束时间计算，避免 setInterval 漂移累积；start/reset 都要清理旧计时器。深拷贝使用前文‘手写深拷贝 / 浅拷贝’中的 WeakMap 版本，而浅拷贝只复制第一层。”

```js
function formatDuration(totalSeconds) {
  const total = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':')
}

class Countdown {
  constructor(seconds, onTick) {
    this.initial = seconds
    this.onTick = onTick
    this.remaining = seconds
  }
  start() {
    clearInterval(this.timer)
    const endAt = Date.now() + this.remaining * 1000
    const tick = () => {
      this.remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
      this.onTick(formatDuration(this.remaining))
      if (this.remaining === 0) clearInterval(this.timer)
    }
    tick()
    this.timer = setInterval(tick, 250)
  }
  reset() {
    clearInterval(this.timer)
    this.remaining = this.initial
    this.onTick(formatDuration(this.remaining))
  }
}
```

### 类继承：实现 车 / 汽车 / 单车 类，含成员属性、方法、默认黑色属性

> “我用基类承载共享的品牌、颜色和移动行为，默认参数把颜色设为黑色；汽车和单车通过 extends 增加各自属性并复用 super。”

```js
class Vehicle {
  constructor(brand, color = 'black') {
    this.brand = brand
    this.color = color
  }
  move() {
    return `${this.brand} is moving`
  }
}

class Car extends Vehicle {
  constructor(brand, seats, color = 'black') {
    super(brand, color)
    this.seats = seats
  }
  honk() {
    return 'beep'
  }
}

class Bicycle extends Vehicle {
  constructor(brand, gears = 1, color = 'black') {
    super(brand, color)
    this.gears = gears
  }
  ring() {
    return 'ring'
  }
}
```

### 手写：实现一个简单的 Set 类（add / remove）/ 实现深层比较 isEqual 函数

> “简单 Set 可以用数组实现 SameValueZero 语义；真实性能更应使用原生 Set。深层比较要处理循环、原型、键、Date/RegExp/Map/Set 等，下面给出常见对象和数组版本，并用双向 WeakMap 避免错误地把不同环结构判相等。”

```js
class SimpleSet {
  #values = []
  add(value) {
    if (!this.has(value)) this.#values.push(value)
    return this
  }
  has(value) {
    return this.#values.some((item) => Object.is(item, value) || item === value)
  }
  remove(value) {
    const index = this.#values.findIndex((item) => Object.is(item, value) || item === value)
    if (index < 0) return false
    this.#values.splice(index, 1)
    return true
  }
  get size() {
    return this.#values.length
  }
}

function isEqual(a, b, aToB = new WeakMap(), bToA = new WeakMap()) {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false
  if (aToB.has(a) || bToA.has(b)) return aToB.get(a) === b && bToA.get(b) === a
  aToB.set(a, b)
  bToA.set(b, a)
  if (a instanceof Date) return +a === +b
  if (a instanceof RegExp) return a.source === b.source && a.flags === b.flags
  const aKeys = Reflect.ownKeys(a),
    bKeys = Reflect.ownKeys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(b, key) && isEqual(a[key], b[key], aToB, bToA),
  )
}
```

### 用 JSON.parse(JSON.stringify()) 做深拷贝有什么局限性（函数 / Symbol / 循环引用 / undefined / Date 等丢失）？

> “JSON 往返只适合 JSON 数据，不是通用深拷贝：undefined、函数和 Symbol 会丢失，NaN/Infinity 变成 null，Date 变字符串，Map/Set 变空对象，BigInt 和循环引用会抛错，原型、描述符及对象共享关系也丢失。支持的平台优先用 structuredClone；需要自定义范围时用前文‘手写深拷贝 / 浅拷贝’的实现。”

```js
const source = { date: new Date(), map: new Map([['x', 1]]) }
source.self = source

const copy = structuredClone(source)
console.log(copy.date instanceof Date) // true
console.log(copy.map instanceof Map) // true
console.log(copy.self === copy) // true

// structuredClone 仍不能克隆函数、DOM 节点等不可结构化克隆的值。
```

### 最长公共子串（LeetCode 1143 / 718）如何实现？

> “题号容易混淆：LeetCode 1143 是最长公共子序列，字符不要求连续；718 是最长重复子数组，对字符串就是最长公共子串，要求连续。两者都可用动态规划，但状态转移不同。”

```js
function longestCommonSubsequence(a, b) {
  const dp = new Array(b.length + 1).fill(0)
  for (const x of a) {
    let diagonal = 0
    for (let j = 1; j <= b.length; j++) {
      const old = dp[j]
      dp[j] = x === b[j - 1] ? diagonal + 1 : Math.max(dp[j], dp[j - 1])
      diagonal = old
    }
  }
  return dp[b.length]
}

function longestCommonSubstring(a, b) {
  const dp = new Array(b.length + 1).fill(0)
  let best = 0
  for (let i = 1; i <= a.length; i++) {
    for (let j = b.length; j >= 1; j--) {
      dp[j] = a[i - 1] === b[j - 1] ? dp[j - 1] + 1 : 0
      best = Math.max(best, dp[j])
    }
  }
  return best
}
```

### 找出 1-N（如 1-10000）内的所有质数（埃氏筛 / 欧拉筛）？

> “埃氏筛每找到一个质数，就从 p² 开始标记其倍数，时间约 O(n log log n)。欧拉筛让每个合数只被最小质因子筛一次，理论 O(n)。”

```js
function eratosthenes(n) {
  const prime = new Uint8Array(n + 1).fill(1)
  prime[0] = prime[1] = 0
  for (let p = 2; p * p <= n; p++) {
    if (prime[p]) for (let multiple = p * p; multiple <= n; multiple += p) prime[multiple] = 0
  }
  return Array.from({ length: n + 1 }, (_, i) => i).filter((i) => prime[i])
}

function eulerSieve(n) {
  const primes = [],
    composite = new Uint8Array(n + 1)
  for (let value = 2; value <= n; value++) {
    if (!composite[value]) primes.push(value)
    for (const prime of primes) {
      if (value * prime > n) break
      composite[value * prime] = 1
      if (value % prime === 0) break
    }
  }
  return primes
}
```

### 求二叉树中第 N 大的数（BST 反中序遍历 / 普通二叉树 + 堆）？

> “若明确是 BST，第 N 大可用右-根-左反中序并提前停止，O(h+n) 时间、O(h) 栈空间。普通二叉树没有有序性，只能遍历并维护容量 N 的最小堆，或收集排序。”

```js
function kthLargestInBST(root, k) {
  const stack = []
  let node = root
  while (node || stack.length) {
    while (node) {
      stack.push(node)
      node = node.right
    }
    node = stack.pop()
    if (--k === 0) return node.val
    node = node.left
  }
  throw new RangeError('k exceeds node count')
}

function kthLargestInTree(root, k) {
  const values = [],
    stack = root ? [root] : []
  while (stack.length) {
    const node = stack.pop()
    values.push(node.val)
    if (node.left) stack.push(node.left)
    if (node.right) stack.push(node.right)
  }
  if (k < 1 || k > values.length) throw new RangeError('invalid k')
  return values.sort((a, b) => b - a)[k - 1] // 可替换为容量 k 的最小堆
}
```

### 字符串压缩：把 aabcccaaaa 压缩成 a2bc3a4（连续相同字符计数，只出现一次不加数字）？

> “单次扫描维护当前字符和连续次数，遇到不同字符或到结尾时提交一段；只出现一次不追加数字。用 `Array.from` 可按 Unicode code point 遍历。”

```js
function compress(text) {
  const chars = Array.from(text)
  if (chars.length === 0) return ''
  const result = []
  let current = chars[0],
    count = 1
  for (let i = 1; i <= chars.length; i++) {
    if (chars[i] === current) count++
    else {
      result.push(current, count === 1 ? '' : String(count))
      current = chars[i]
      count = 1
    }
  }
  return result.join('')
}

compress('aabcccaaaa') // 'a2bc3a4'
```

### 给定两个数组，一个是入口文件的依赖关系、一个是参与打包的所有文件的依赖关系，输出最终打包结果（依赖图遍历 + 去重 / 循环依赖处理）？

> “把依赖关系建成邻接表，从入口做 DFS，依赖先入结果即可得到打包顺序；用 visiting/visited 三色状态去重并检测循环依赖。真实打包器还要区分 ESM 的静态图、动态 import、tree shaking 和副作用。”

```js
function bundleOrder(entries, dependencyRecords) {
  const graph = new Map(dependencyRecords.map(({ file, dependencies }) => [file, dependencies]))
  const state = new Map(),
    result = []

  function visit(file, path = []) {
    if (state.get(file) === 'done') return
    if (state.get(file) === 'visiting')
      throw new Error(`circular dependency: ${[...path, file].join(' -> ')}`)
    state.set(file, 'visiting')
    for (const dependency of graph.get(file) ?? []) visit(dependency, [...path, file])
    state.set(file, 'done')
    result.push(file)
  }

  for (const entry of entries) visit(entry)
  return result
}
```

### 找岛屿 / 岛屿数量（DFS 淹没法 与 BFS 两种写法）？

> “岛屿数量就是遍历网格，遇到陆地就计数并把整个连通块标记访问。DFS 写法短，BFS 不受递归深度限制；两者都是 O(mn) 时间。”

```js
function numIslandsDFS(grid) {
  let count = 0
  const flood = (r, c) => {
    if (grid[r]?.[c] !== '1') return
    grid[r][c] = '0'
    flood(r + 1, c)
    flood(r - 1, c)
    flood(r, c + 1)
    flood(r, c - 1)
  }
  for (let r = 0; r < grid.length; r++)
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] === '1') {
        count++
        flood(r, c)
      }
    }
  return count
}

function numIslandsBFS(grid) {
  let count = 0
  for (let r = 0; r < grid.length; r++)
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] !== '1') continue
      count++
      grid[r][c] = '0'
      const queue = [[r, c]]
      for (let head = 0; head < queue.length; head++) {
        const [x, y] = queue[head]
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          if (grid[x + dx]?.[y + dy] === '1') {
            grid[x + dx][y + dy] = '0'
            queue.push([x + dx, y + dy])
          }
        }
      }
    }
  return count
}
```

### 链表排序（对链表做归并排序，ACM 输入输出格式）？其中的 dummy 哨兵节点是必须的吗、为什么选归并而不是快排？

> “链表适合归并排序：找中点拆分、递归排序、线性合并，时间 O(n log n)，额外递归栈 O(log n)，无需随机访问。链表快排不如数组自然且稳定性较差。dummy 不是必须，但能统一处理头节点变化，减少分支。”

```js
function sortList(head) {
  if (!head?.next) return head
  let slow = head,
    fast = head.next
  while (fast?.next) {
    slow = slow.next
    fast = fast.next.next
  }
  const right = slow.next
  slow.next = null
  return mergeTwoLists(sortList(head), sortList(right))
}

// ACM 输入可先把一行整数转链表，输出时再线性遍历：
function fromArray(values) {
  const dummy = { next: null }
  let tail = dummy
  for (const val of values) tail = tail.next = { val, next: null }
  return dummy.next
}
```

### 二叉树的锯齿形（Z 字形）层序遍历如何实现（奇数层正序、偶数层逆序，用双端队列或标记层级方向）？

> “普通队列按层读取，每层根据方向选择 push 或 unshift 即可；为了避免 unshift 的移动成本，可以预分配层数组并计算写入下标，整体 O(n)。”

```js
function zigzagLevelOrder(root) {
  if (!root) return []
  let queue = [root],
    leftToRight = true
  const result = []
  while (queue.length) {
    const level = new Array(queue.length),
      next = []
    for (let i = 0; i < queue.length; i++) {
      const node = queue[i]
      level[leftToRight ? i : queue.length - 1 - i] = node.val
      if (node.left) next.push(node.left)
      if (node.right) next.push(node.right)
    }
    result.push(level)
    queue = next
    leftToRight = !leftToRight
  }
  return result
}
```

### 合并区间（LeetCode 56，给定若干区间，合并所有重叠区间并输出）？

> “先按区间起点排序，再线性扫描：若当前起点不大于上一合并区间的终点就扩展终点，否则开启新区间。排序占 O(n log n)，扫描 O(n)。”

```js
function mergeIntervals(intervals) {
  if (intervals.length < 2) return intervals.map((item) => [...item])
  const sorted = intervals.map((item) => [...item]).sort((a, b) => a[0] - b[0])
  const result = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const last = result[result.length - 1]
    const current = sorted[i]
    if (current[0] <= last[1]) last[1] = Math.max(last[1], current[1])
    else result.push(current)
  }
  return result
}
```

---

### 二叉树的序列化与反序列化（LeetCode 297，前序/后序遍历 + 空指针标记，ACM 模式输入输出）如何实现？

> “思路是前序遍历 + 空指针标记：把树写成一个扁平字符串，反序列化时按同样顺序递归还原。空指针必须显式标记（例如 `#`），否则只有值序列无法确定树形——这也是为什么不能靠「前序 + 中序」两趟还原（重复值场景不成立）。选前序的好处是根节点永远在最前，反序列化只需一个游标从左往右消费，不用额外定位根；后序也能做，序列化顺序是「左右根」，反序列化从右往左消费；中序不行，因为无法定位根。复杂度时间 O(n)、空间 O(n)。ACM 模式要自己处理 IO：读一行节点值（逗号分隔、含 null 标记），构造树，再按同样格式输出序列化结果。”

```js
// 前序序列化 + 反序列化
function serialize(root) {
  const parts = []
  const walk = (node) => {
    if (!node) {
      parts.push('#')
      return
    }
    parts.push(String(node.val))
    walk(node.left)
    walk(node.right)
  }
  walk(root)
  return parts.join(',')
}

function deserialize(data) {
  const parts = data.split(',')
  let index = 0
  const build = () => {
    const value = parts[index++]
    if (value === '#' || value === undefined) return null
    const node = { val: Number(value), left: null, right: null }
    node.left = build()
    node.right = build()
    return node
  }
  return build()
}
```

### 实现数组拍平，支持指定拍平层级？

> “拍平的核心是递归携带一个剩余层级参数 depth：遇到数组且 depth > 0 时把它当数组继续展开并把 depth 减一，否则原样保留到结果里。要注意三个细节：一是 depth 为 Infinity 时应展开到底，可以用一个足够大的常量或显式标志位表示，不能用 depth-1 让 Infinity 变成 NaN；二是空数组应当被直接跳过而不是产出 undefined，原生 flat 的行为就是这样；三是不能依赖 arguments 或类数组对象上的 length 判断是否为数组，直接用 Array.isArray 即可。整体时间复杂度 O(n)（每个元素只被访问常数次），空间复杂度 O(嵌套深度)。生产里其实优先用 Array.prototype.flat(Infinity)，但面试要求手写时要说清层级语义。”

```js
function flattenDeep(input, depth = 1) {
  const result = []
  const walk = (list, level) => {
    for (const item of list) {
      if (Array.isArray(item) && level > 0) walk(item, level - 1)
      else result.push(item)
    }
  }
  walk(input, depth === Infinity ? Number.MAX_SAFE_INTEGER : depth)
  return result
}

flattenDeep([1, [2, [3, [4]], 5]], 2) // [1, 2, 3, [4], 5]
flattenDeep([1, [2, [3, [4]], 5]], Infinity) // [1, 2, 3, 4, 5]
```

### 二叉树的中序遍历是什么？如果不使用递归，如何实现？

> “中序遍历的顺序是左子树 → 根 → 右子树，如果树是二叉搜索树，中序结果天然有序，所以中序常用来验证 BST 性质和求第 K 小。不使用递归时要用一个显式栈模拟系统的递归调用栈：先一路把当前节点及其所有左后代压栈，弹出栈顶即访问该节点，然后转向它的右子树重复同样的过程。栈里最多同时存放树高个节点，空间复杂度 O(h)，时间复杂度 O(n)。相比递归的好处是可以显式控制中断（生成器 yield）或避免深树爆栈；进一步还能用 Morris 遍历做到 O(1) 额外空间，代价是要临时改写右指针再复原。”

```js
function inorderIterative(root) {
  const result = []
  const stack = []
  let node = root
  while (node || stack.length) {
    while (node) {
      stack.push(node)
      node = node.left
    }
    node = stack.pop()
    result.push(node.val)
    node = node.right
  }
  return result
}

function inorderGenerator(root) {
  const stack = []
  let node = root
  while (node || stack.length) {
    while (node) {
      stack.push(node)
      node = node.left
    }
    node = stack.pop()
    yield node.val
    node = node.right
  }
}
```

### 手写代码：实现精简版 querySelector，仅支持类选择器、后代选择器

> “先把选择器语法范围讲清楚：只支持 `.cls` 和后代形式 `.a .b .c`，不支持属性、伪类、逗号分组和子代选择器。实现思路是从右向左匹配：后代选择器的最右侧是待匹配的节点，所以先用 getElementsByClassName 拿到最后一个 class 的候选集，然后对每个候选节点沿 parentElement 向上走，验证是否依次存在前面那些 class（顺序不重要，任意祖先后代关系都算）。这样复杂度是 O(候选数 × 树高)，比对每个节点都做完整匹配要快。还要处理选择器解析：按空白切分、去掉开头的点号、支持 `.a.b` 这种多 class 简写（要求同时拥有两个 class）、对非法输入抛错而不是静默返回 null。”

```js
function parseSimpleSelector(selector) {
  const tokens = selector.trim().split(/\s+/)
  return tokens.map((token) => {
    if (!token.startsWith('.')) throw new SyntaxError(`unsupported selector: ${token}`)
    const classes = token.slice(1).split('.')
    if (!classes.length || classes.some((c) => !c)) throw new SyntaxError('empty class name')
    return classes
  })
}

function matchesClasses(el, classes) {
  return classes.every((c) => el.classList.contains(c))
}

function querySelectorAll(root, selector) {
  const groups = parseSimpleSelector(selector)
  const target = groups[groups.length - 1]
  const ancestors = groups.slice(0, -1)
  const candidates = root.getElementsByClassName(target[0])
  return Array.from(candidates).filter((el) => {
    if (!matchesClasses(el, target)) return false
    return ancestors.every((classes) => {
      let p = el.parentElement
      while (p) {
        if (matchesClasses(p, classes)) return true
        p = p.parentElement
      }
      return false
    })
  })
}
```

### 从先序遍历还原二叉树（hard）

> “只给一个先序序列无法唯一还原二叉树，因为不知道子树在哪里结束，缺失的信息就是空节点标记或另一趟遍历。面试里的 hard 版本通常给前序 + 中序：先记录每个值在中序里的下标，然后前序的根把中序区间切成左右两半，递归处理，复杂度 O(n)。要注意值重复的情况：中序下标若用 Map 存成 value→index 会丢掉重复值导致错位，稳妥做法是在中序序列中按值分组存下标数组，再按出现次数依次取用，此时重构结果可能不唯一，题目通常会保证值互不相同或允许任意合法解。另外若前序序列里带 null 占位符，就可以像前序序列化那样单趟还原，那一版我在前面的序列化题里已经写过。”

```js
function buildTreePreIn(preorder, inorder) {
  const indexMap = new Map()
  inorder.forEach((val, i) => {
    if (!indexMap.has(val)) indexMap.set(val, [])
    indexMap.get(val).push(i)
  })
  let preIndex = 0
  const build = (left, right) => {
    if (left > right) return null
    const value = preorder[preIndex++]
    const positions = indexMap.get(value)
    if (!positions || !positions.length) throw new Error('invalid traversal pair')
    const mid = positions.shift()
    return { val: value, left: build(left, mid - 1), right: build(mid + 1, right) }
  }
  return build(0, inorder.length - 1)
}
```

> “如果值可能重复且要求还原出与原树完全一致的形态，就要额外约定重复值在右子树优先或左子树优先，中序里同值的下标消耗顺序也要相应调整。”

### 算法题：等长分组，使两组和尽量接近

> “这题本质是带『个数约束』的子集和问题：把 n 个数分成两组且两组元素个数相等，同时让两组的和尽量接近，也就是要选 k = n/2 个数，使它们的和最接近总和的一半。它和普通 0/1 背包的区别就在于多了一个计数维度，所以状态要写成 dp[c] = 恰好选 c 个元素时能得到的所有和，用集合或位图去重，转移时按 c 倒序遍历以保证每个元素只用一次。复杂度 O(n · k · S)（S 为可能的和的取值范围），n 大时可以用 BigInt 位集做 bitset 优化，一次移位就能完成一次转移。最后在 dp[k] 里找离 total/2 最近的可达和即可。”

```js
function splitEqualCount(nums) {
  const n = nums.length
  if (n % 2 !== 0) return null
  const k = n / 2
  const total = nums.reduce((a, b) => a + b, 0)
  // dp[c]：恰好选 c 个元素时可得到的和的集合
  const dp = Array.from({ length: k + 1 }, () => new Set())
  dp[0].add(0)
  for (const num of nums) {
    for (let c = k; c >= 1; c--) {
      for (const sum of dp[c - 1]) dp[c].add(sum + num)
    }
  }
  let best = null
  let bestDiff = Infinity
  for (const sum of dp[k]) {
    const diff = Math.abs(total - 2 * sum)
    if (diff < bestDiff) {
      bestDiff = diff
      best = sum
    }
  }
  if (best === null) return null
  return { groupA: best, groupB: total - best, diff: bestDiff }
}
```

### 手撕，接雨水

> “接雨水是典型的双指针题，关键结论是：位置 i 的水位由它左右两侧最高柱子的较小值决定，即 water[i] = min(leftMax[i], rightMax[i]) - height[i]。如果先做前缀最大值和后缀最大值两个数组，思路直观但要 O(n) 空间；双指针可以做到 O(1) 空间，因为当 leftMax 小于 rightMax 时，左边位置的水位已经完全确定（右边一定存在不低于 rightMax 的柱子），可以直接结算并右移左指针，反之结算右指针。这个题容易错的地方是每轮比较的是 height[left] 和 height[right] 而不是 leftMax 和 rightMax，同时要记得先更新 max 再累加。”

```js
function trapRainWater(height) {
  if (!height || height.length < 3) return 0
  let left = 0
  let right = height.length - 1
  let leftMax = 0
  let rightMax = 0
  let water = 0
  while (left < right) {
    if (height[left] < height[right]) {
      leftMax = Math.max(leftMax, height[left])
      water += leftMax - height[left]
      left++
    } else {
      rightMax = Math.max(rightMax, height[right])
      water += rightMax - height[right]
      right--
    }
  }
  return water
}
```

### 算法题：求字符串中最长回文子串的长度，要求 O(N²) 时间复杂度

> “题目已经限定 O(N²)，那就是中心扩展法：枚举 2n-1 个中心（n 个字符中心和 n-1 个间隙中心），从中心向两侧逐字符比较，匹配就继续扩展、失配就停止，取所有中心的最长长度。实现时要注意循环边界不要越界，以及用 charAt 还是码点遍历的问题——如果字符串可能包含 emoji 等代理对，用 Array.from 转成码点数组再比较才正确，否则会把一个 emoji 拆成两个码元导致判断错误。想要 O(n) 可以用 Manacher 算法，但那超出题目要求，面试中先写中心扩展并说明可优化方向即可。”

```js
function longestPalindromeLength(text) {
  const chars = Array.from(text)
  if (chars.length === 0) return 0
  let best = 1
  const expand = (left, right) => {
    while (left >= 0 && right < chars.length && chars[left] === chars[right]) {
      left--
      right++
    }
    return right - left - 1
  }
  for (let i = 0; i < chars.length; i++) {
    best = Math.max(best, expand(i, i), expand(i, i + 1))
  }
  return best
}
```

### 手撕：基于数组实现栈，实现 O(1) 获取最小值，兼顾线程安全

> “用一个普通数组当栈很简单，但 O(1) 取最小值需要额外维护：标准做法是再开一个 minStack，每次 push 时把『当前最小值』也压进去（比栈顶小就压新值，否则重复压栈顶），pop 时两个栈同步弹出，这样 minStack 的栈顶永远是当前最小值，空间换时间，push/pop/min 全是 O(1)。用一个大数组同时存 {value, currentMin} 也可以，效果等价。至于线程安全：JS 主线程是单线程的，真正要防的是重入——如果在 push 的回调里同步再操作同一个栈，状态会错乱，所以栈的实现要保证操作内部不触发用户回调、状态变更原子可见；如果放到 Worker 或 Node worker_threads 里共享内存，那就必须用 Atomics + SharedArrayBuffer 或者给操作加锁，不能假设单线程。下面的实现用不可变快照思路：所有修改都生成新数组，读操作无副作用。”

```js
class MinStack {
  #data = []
  #mins = []

  get min() {
    return this.#mins.length ? this.#mins[this.#mins.length - 1] : undefined
  }

  get size() {
    return this.#data.length
  }

  push(value) {
    this.#data.push(value)
    const current = this.#mins.length ? this.#mins[this.#mins.length - 1] : value
    this.#mins.push(value < current ? value : current)
    return this
  }

  pop() {
    if (!this.#data.length) throw new RangeError('stack is empty')
    this.#mins.pop()
    return this.#data.pop()
  }

  peek() {
    if (!this.#data.length) throw new RangeError('stack is empty')
    return this.#data[this.#data.length - 1]
  }
}
```

### 笔试算法题复盘：为什么没有 AC、可能漏了哪些边界情况？现在再想你会怎么改进？是否考虑背包 DP？

> “这题考的是复盘方法论而不是某一个算法。我会按四步答：第一类是没 AC 的常见原因，包括读题理解偏差（题目要的是子序列还是子串、要不要连续、结果是否要排序去重）、边界漏判（空输入、单元素、全相同元素、含负数、答案超出 int 范围、递归深度过大）、复杂度超标（估成 O(n) 实际是 O(n²) 或 O(2ⁿ)）、以及实现细节（比较写成 <= 还是 <、边界初始化用 0 而不是 ±Infinity、下标越界）。第二类是改进方法：写暴力解法交叉验证、用小规模随机数据对拍、先写清不变量和终止条件、明确空集和单元素这类基础用例。第三类关于背包 DP 是否适用：要先判断问题能否拆成『选择若干物品凑出某个目标』的形式，容量维度是否与规模线性相关、物品能否重复选取（完全背包正序、0/1 背包逆序），如果目标规模极大就要考虑折半搜索或状态压缩，而不是硬套 DP。第四类是自己当时漏了什么、现在给出更稳的写法。”

```js
// 0/1 背包：每个物品最多选一次，容量必须倒序遍历
function zeroOneKnapsack(weights, values, capacity) {
  const dp = Array.from({ length: capacity + 1 }, () => 0)
  for (let i = 0; i < weights.length; i++) {
    for (let c = capacity; c >= weights[i]; c--) {
      dp[c] = Math.max(dp[c], dp[c - weights[i]] + values[i])
    }
  }
  return dp[capacity]
}

// 完全背包：物品可重复使用，容量正序遍历
function unboundedKnapsack(weights, values, capacity) {
  const dp = Array.from({ length: capacity + 1 }, () => 0)
  for (let c = 1; c <= capacity; c++) {
    for (let i = 0; i < weights.length; i++) {
      if (weights[i] <= c) dp[c] = Math.max(dp[c], dp[c - weights[i]] + values[i])
    }
  }
  return dp[capacity]
}
```

> “复盘时最有价值的一条结论是：先写清楚暴力解并用随机对拍验证正确性，再谈优化；没有验证过的『更优解』往往只是更隐蔽的错误。”

### 单向链表如何删除中间节点？

> “标准解法是找前驱：用两个指针 slow/fast，slow 每次走一步、fast 走两步，fast 走到末尾时 slow 正好在待删节点的前一个，把 slow.next 指向 slow.next.next 即可，时间 O(n)、空间 O(1)。如果只给了待删节点本身而没有头指针（经典变体），并且节点不是尾节点，可以把后继节点的值拷贝到当前节点再删掉后继，同样是 O(1)；但这个技巧有前提：当前节点不能是最后一个节点，而且当前节点的值会被后继覆盖，若后续还要按原值查找就需要额外记录。另外要注意 n 为偶数时『中间节点』有两个，取前一个还是后一个要和题目约定一致。”

```js
function deleteMiddle(head) {
  const dummy = { val: null, next: head }
  let slow = dummy
  let fast = head
  while (fast && fast.next) {
    slow = slow.next
    fast = fast.next.next
  }
  slow.next = slow.next?.next ?? null
  return dummy.next
}

// 只知道节点指针时的 O(1) 解法：值覆盖法
function deleteNodeWithoutPrev(node) {
  if (!node || !node.next) return false
  node.val = node.next.val
  node.next = node.next.next
  return true
}
```

### 二叉树的两种基本遍历方法、细分方法、在代码中的具体实现思路、递归栈的实现？

> “二叉树遍历从访问根的时机上分成两类：深度优先（前序根左右、中序左根右、后序左右根）和广度优先（层序）。每类又分递归与迭代两种实现：递归版把『当前节点 + 返回后该干什么』交给系统调用栈，代码最短但深树会栈溢出；迭代版用显式数据结构手动模拟调用栈——前序和中序只需一个栈，后序因为要等左右子树都完成，可以用双栈或者『先求根右左再反转』的技巧，层序则用队列。注意显式栈里光存节点是不够的，后序常常需要额外记录『是从左子树还是右子树返回』的阶段标记。实际写代码前我会先约定节点结构 `{ val, left, right }` 并统一 null 表示空节点。”

```js
function preorder(root) {
  if (!root) return []
  const out = []
  const stack = [root]
  while (stack.length) {
    const node = stack.pop()
    out.push(node.val)
    if (node.right) stack.push(node.right) // 右先入栈，左后入栈 => 左先出
    if (node.left) stack.push(node.left)
  }
  return out
}

function postorder(root) {
  if (!root) return []
  const out = []
  const stack = [root]
  while (stack.length) {
    const node = stack.pop()
    out.push(node.val)
    if (node.left) stack.push(node.left)
    if (node.right) stack.push(node.right)
  }
  return out.reverse() // 根右左反转即左右根
}

function levelOrder(root) {
  if (!root) return []
  const out = []
  const queue = [root]
  while (queue.length) {
    const size = queue.length
    const level = []
    for (let i = 0; i < size; i++) {
      const node = queue.shift()
      level.push(node.val)
      if (node.left) queue.push(node.left)
      if (node.right) queue.push(node.right)
    }
    out.push(level)
  }
  return out
}
```

### 常见的几种排序算法的思路？

> “我会按复杂度分档来答：冒泡、插入、选择都是 O(n²)；插入排序在近乎有序的数据上接近 O(n) 且稳定，选择排序交换次数少但不稳定；快排平均 O(n log n)、最坏 O(n²)（可通过三数取中或随机基准缓解）、原地但不稳定；归并排序稳定且最坏也是 O(n log n)，代价是需要 O(n) 额外空间；堆排序最坏 O(n log n) 且原地。另外还有计数排序、桶排序、基数排序，在数据范围有界时能到 O(n + k) 甚至 O(dn)。面试里通常要求手写快排和归并：快排核心是 partition 分治加三路切分处理大量重复元素；归并核心是分治加双指针合并，注意相等时取左边以保证稳定性。”

```js
function quickSort(arr, lo = 0, hi = arr.length - 1) {
  if (lo >= hi) return arr
  const pivot = arr[hi]
  let lt = lo
  let i = lo
  let gt = hi
  while (i <= gt) {
    if (arr[i] < pivot) [arr[lt++], arr[i++]] = [arr[i], arr[lt]]
    else if (arr[i] > pivot) [arr[i], arr[gt--]] = [arr[gt], arr[i]]
    else i++
  }
  quickSort(arr, lo, lt - 1)
  quickSort(arr, gt + 1, hi)
  return arr
}

function mergeSort(arr) {
  if (arr.length <= 1) return arr
  const mid = arr.length >> 1
  const left = mergeSort(arr.slice(0, mid))
  const right = mergeSort(arr.slice(mid))
  const out = []
  let i = 0
  let j = 0
  while (i < left.length && j < right.length) {
    out.push(left[i] <= right[j] ? left[i++] : right[j++]) // 相等取左，保持稳定
  }
  return out.concat(left.slice(i), right.slice(j))
}
```

### 笔试 K-Median 聚类题的核心算法？

> “K-Median 和 K-Means 的区别是用中位数而不是均值作为中心，目标函数是绝对距离之和而非平方距离，所以不能用普通的 Lloyd 迭代一步到位收敛，只能作为启发式。工程上的核心算法分三步：初始化用 K-Means++ 的思路分散开选初始中心（或用最远点采样），迭代过程是『分配』加『更新』——每个点分到绝对距离最近的中心，每组再用中位数更新中心，重复直到不再变化；为了跳出局部最优再做局部搜索，尝试把某点换到别的组，如果总代价下降就接受。精确解在数学上是 NP-hard，一维有序情况下有 O(k·n²) 的动态规划：dp[i][j] 表示前 i 个点分成 j 组的最小代价，转移时枚举最后一组的起点并用中位数更新代价，面试中能说清这条 DP 思路会是加分项。”

```js
const median = (sorted) => {
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const dist = (a, b) => Math.abs(a - b)

function kMedian(points, k, maxIter = 100) {
  if (k <= 0 || k > points.length) throw new RangeError('invalid k')
  const sorted = [...points].sort((a, b) => a - b)
  // 初始化：等分切段取中位数，比随机初始化稳定
  let centers = []
  for (let i = 0; i < k; i++) {
    const start = Math.floor((i * sorted.length) / k)
    const end = Math.floor(((i + 1) * sorted.length) / k) - 1
    centers.push(median(sorted.slice(start, end + 1)))
  }
  let assign = new Array(points.length).fill(0)
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false
    points.forEach((p, i) => {
      let best = 0
      let bestDist = Infinity
      centers.forEach((c, j) => {
        const d = dist(p, c)
        if (d < bestDist) {
          bestDist = d
          best = j
        }
      })
      if (assign[i] !== best) {
        assign[i] = best
        changed = true
      }
    })
    const groups = Array.from({ length: k }, () => [])
    points.forEach((p, i) => groups[assign[i]].push(p))
    centers = groups.map((g) => (g.length ? median([...g].sort((a, b) => a - b)) : 0))
    if (!changed) break
  }
  const cost = points.reduce((sum, p, i) => sum + dist(p, centers[assign[i]]), 0)
  return { centers, assign, cost }
}
```

> “精确解的一维 DP：dp[j][i] = 前 i 个点分成 j 组的最小代价，转移为 dp[j][i] = min(dp[j][i-1] + cost(i, i), min_{t<j} dp[j-1][t] + cost(t+1, i))，其中 cost(l, r) 是这段点到一个中位数的距离和，预处理成前缀和后可 O(1) 求出，整体 O(k·n²)。”

### 组合总和，编写可运行程序并测试。时间复杂度是多少？N 表示什么？

> “组合总和 IV 的标准解法是动态规划：dp[i] 表示凑出目标和 i 的组合数，dp[0] = 1 作为递推起点，然后对每个容量 i 枚举所有可用数字 num，把 dp[i] 累加 dp[i - num]。外层循环是容量、内层循环是数字，这样统计的是有序组合（1+2 和 2+1 算两种），这正是 LeetCode 377 的定义。如果题目要求的是不区分顺序的组合（LeetCode 39/40），就要改成外层枚举数字、内层枚举容量，并对数组排序以便去重剪枝。复杂度方面：令 N 表示目标容量 target、n 表示数字个数，时间复杂度是 O(N·n)，空间复杂度 O(N)；面试官问『N 表示什么』时，我要明确指出 N 就是目标和这个容量维度，而不是数字个数，这一点很容易答错。此外还要注意：题目给的是『每个数字可重复使用』的完全背包语义，如果数字个数无限或目标过大，DP 会失效，此时要转成回溯加剪枝，并注意去重和负数带来的死循环。”

```js
// 组合总和 IV：统计有序组合数
function combinationSum4(nums, target) {
  const sorted = [...nums].sort((a, b) => a - b)
  const dp = new Array(target + 1).fill(0)
  dp[0] = 1
  for (let sum = 1; sum <= target; sum++) {
    for (const num of sorted) {
      if (num > sum) break
      dp[sum] += dp[sum - num]
    }
  }
  return dp[target]
}

// 组合总和：不区分顺序的结果集合，排序 + 跳过同层相同值
function combinationSum(nums, target) {
  const sorted = [...nums].sort((a, b) => a - b)
  const result = []
  const backtrack = (start, remain, path) => {
    if (remain === 0) {
      result.push([...path])
      return
    }
    for (let i = start; i < sorted.length; i++) {
      if (sorted[i] > remain) break
      if (i > start && sorted[i] === sorted[i - 1]) continue
      path.push(sorted[i])
      backtrack(i, remain - sorted[i], path)
      path.pop()
    }
  }
  backtrack(0, target, [])
  return result
}
```

> “测试时我会至少覆盖：目标为 0（返回 1 种空组合）、数字大于目标（贡献 0）、存在重复数字（需不需要去重看题目）、以及一个手算样例，例如 nums=[1,2], target=3 时有序组合有 3 种（1+1+1、1+2、2+1），不区分顺序则只有 2 种。”

---

### 手撕：二维数组顺时针螺旋遍历输出（螺旋矩阵）

> “维护 top / bottom / left / right 四个边界，按『从左到右走 top 行、从上到下走 right 列、从右到左走 bottom 行、从下到上走 left 列』一圈圈收缩，每走完一条边就把对应边界内移，循环条件是 top <= bottom && left <= right。时间 O(m*n)、额外空间 O(1)（不含输出数组）。最容易错在最后一圈重复访问：当只剩一行或一列时，第三、四条边不能再走，所以走完前两条边后要再判断 top < bottom 和 left < right。面试时先说清边界定义与收缩顺序，再补空矩阵、单行、单列、1×1 和非方阵这几类用例，基本就稳了。”

### 手撕：实现一个 key 列表 diff 算法——把旧 key 数组通过 delete / insert / move 三种 DOM 更新操作转换成新列表（key 全局唯一，支持增删与乱序）

> “本质是带 key 的列表 diff：先用 Map 建立 newKey -> newIndex，遍历旧列表，key 不在新列表就记 delete，在则记下 oldIndex -> newIndex 的映射；然后把保留节点按新顺序求最长递增子序列（LIS），落在 LIS 上的节点原地不动，其余才 move，新有旧无的 key 按位置 insert，这样 move 次数最少、复杂度 O(n log n)。实现要点：move 要用 insertBefore 把已有 DOM 节点挪到锚点前而不是重建，才能保住组件状态和焦点；delete 先标记再统一移除；key 必须全局唯一且稳定，用下标当 key 会退化成按位置比对、头部插入时全量重排；还要覆盖新旧都为空、完全逆序、纯增、纯删四类用例。”

## 场景 / 业务题

### 事件循环执行顺序输出（多道代码题）/ 给出代码判断 Promise / apply / bind 的输出

> “事件循环题我不会只背答案，而是先把同步栈、当前任务产生的微任务、下一轮宏任务分别列队；当前脚本结束后清空微任务，再进入 timer。`apply/bind` 还要先判断 this 和参数，bind 返回的新函数不会立即执行。”

```js
console.log('A')
setTimeout(() => console.log('B'), 0)
Promise.resolve()
  .then(() => {
    console.log('C')
    queueMicrotask(() => console.log('D'))
  })
  .then(() => console.log('E'))
console.log('F')

// 输出：A F C D E B
// 第一个 then 完成后才把 E 对应反应加入微任务队列；D 已先入队。

function show(a, b) {
  return [this.name, a, b]
}
const bound = show.bind({ name: 'bind' }, 1)
console.log(show.apply({ name: 'apply' }, [2, 3])) // ['apply', 2, 3]
console.log(bound(4)) // ['bind', 1, 4]
```

### 提取 URL 中 ? 后和 # 后的参数 / 解析 URL（手撕）

> “标准 URL 解析优先用 URL API，它能正确处理编码、相对地址、重复参数和 hash。题目若要求同时解析 `?` 与 `#` 后参数，我会分别读取 searchParams 和去掉 `#` 后再构造 URLSearchParams；重复 key 保留为数组。”

```js
function paramsToObject(params) {
  const result = Object.create(null)
  for (const [key, value] of params) {
    if (!(key in result)) result[key] = value
    else result[key] = Array.isArray(result[key]) ? [...result[key], value] : [result[key], value]
  }
  return result
}

function parseUrl(input, base = location.href) {
  const url = new URL(input, base)
  const hashText = url.hash.slice(1)
  const hashQuery = hashText.includes('?') ? hashText.split('?').slice(1).join('?') : hashText
  return {
    origin: url.origin,
    pathname: url.pathname,
    query: paramsToObject(url.searchParams),
    hash: url.hash,
    hashParams: paramsToObject(new URLSearchParams(hashQuery)),
  }
}
```

### 手写 SSE 解析器、按 token 流式渲染 Markdown；流式场景下 Markdown 表格如何判断"完整解析"再一次性渲染？HTML 标签流式缓冲区处理？

> “SSE 解析器必须处理一个事件跨多个 chunk、CRLF、多个 data 行和最后残留。Markdown 不应每个 token 全量重解析；我维护协议缓冲与展示缓冲，对未闭合代码围栏、HTML 标签和表格行先保留，达到安全边界再提交渲染。”

````js
async function* parseSSE(byteStream) {
  const decoder = new TextDecoder()
  let buffer = ''
  const parseBlock = (block) => {
    let event = 'message',
      id
    const data = []
    for (const line of block.split(/\r\n|\r|\n/)) {
      if (!line || line.startsWith(':')) continue
      const colon = line.indexOf(':')
      const field = colon < 0 ? line : line.slice(0, colon)
      const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
      if (field === 'data') data.push(value)
      else if (field === 'event') event = value
      else if (field === 'id' && !value.includes('\0')) id = value
    }
    return data.length ? { event, id, data: data.join('\n') } : null
  }

  for await (const chunk of byteStream) {
    buffer += decoder.decode(chunk, { stream: true })
    while (true) {
      const delimiter = buffer.match(/(?:\r\n|\r|\n)(?:\r\n|\r|\n)/)
      if (!delimiter) break
      const block = buffer.slice(0, delimiter.index)
      buffer = buffer.slice(delimiter.index + delimiter[0].length)
      const parsed = parseBlock(block)
      if (parsed) yield parsed
    }
  }
  buffer += decoder.decode()
  const trailing = parseBlock(buffer)
  if (trailing) yield trailing
}

function createMarkdownBuffer(commit) {
  let pending = '',
    fenceOpen = false
  return (token, done = false) => {
    pending += token
    const fences = pending.match(/```/g)?.length ?? 0
    fenceOpen = fences % 2 === 1
    const lastLineComplete = pending.endsWith('\n')
    const htmlOpen = /<([a-z][\w-]*)\b[^>]*>[^<]*$/i.test(pending)
    if (done || (!fenceOpen && !htmlOpen && lastLineComplete)) {
      commit(pending)
      pending = ''
    }
  }
}
````

> “表格的严格处理应交给支持增量 AST 的 Markdown 解析器；启发式正则只能做 UI 缓冲，不能替代净化和 XSS 防护。”

### 推流场景的截流、缓冲区管理、流式数据消费 / AI 流式返回数据的打字机式传输；后端一直吐数据如何保证前端不卡（Web Worker 释放计算线程）

> “网络流、解析、显示节奏要分离。接收端只把 token 放入有上限的队列，`requestAnimationFrame` 每帧消费一小批，批量更新一次 DOM；高水位时暂停 reader 形成背压，重解析任务放 Worker。停止时同时取消 reader 和后端任务。”

```js
function createTokenPainter(render, { perFrame = 24, highWaterMark = 2000 } = {}) {
  const queue = []
  let frame = 0,
    stopped = false
  const paint = () => {
    frame = 0
    if (stopped) return
    const batch = queue.splice(0, perFrame).join('')
    if (batch) render(batch)
    if (queue.length) frame = requestAnimationFrame(paint)
  }
  return {
    async push(token) {
      while (queue.length >= highWaterMark && !stopped) {
        await new Promise(requestAnimationFrame)
      }
      queue.push(token)
      if (!frame) frame = requestAnimationFrame(paint)
    },
    stop() {
      stopped = true
      cancelAnimationFrame(frame)
      queue.length = 0
    },
  }
}

async function consumeResponse(response, painter, signal) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  try {
    while (true) {
      signal?.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      await painter.push(value)
    }
  } finally {
    reader.releaseLock()
  }
}
```

### 虚拟列表 / 几十万行文本渲染卡顿优化（虚拟滚动 / 分片渲染 / DocumentFragment）；表格合并单元格时懒加载设计；长列表遍历阻塞主线程用 Web Worker

> “几十万行的核心不是 DocumentFragment，而是不要同时创建几十万个节点。固定高度虚拟列表根据 scrollTop 算可见区和 overscan，只渲染窗口；动态高度则维护测量缓存和前缀和。CPU 密集的数据预处理放 Worker，DOM 创建仍在主线程。”

```js
function visibleRange({ scrollTop, viewportHeight, rowHeight, total, overscan = 5 }) {
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
  const end = Math.min(total, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan)
  return { start, end, offsetY: start * rowHeight, totalHeight: total * rowHeight }
}

function renderRows(container, rows, range) {
  const fragment = document.createDocumentFragment()
  for (let i = range.start; i < range.end; i++) {
    const row = document.createElement('div')
    row.className = 'virtual-row'
    row.textContent = rows[i].text
    fragment.append(row)
  }
  container.replaceChildren(fragment)
  container.style.transform = `translateY(${range.offsetY}px)`
}
```

> “合并单元格要让服务端或预处理层返回 span 元数据，懒加载分页边界处保留相邻分组信息，避免只加载半组时错误合并。”

### 搜索框设计 / 输入关键词推荐 / 搜索结果请求错乱（第二个先回覆盖第一个）怎么解决 / 搜索字符匹配高亮后端如何处理 / 防止用户连续点击造成多次请求

> “搜索框组合防抖、取消旧请求和版本校验：防抖减少请求，AbortController 节省资源，版本号保证即使取消未生效也不会让旧结果覆盖新结果。高亮要转义用户关键词与输出内容，不能直接拼未净化 HTML。”

```js
function debounce(fn, wait) {
  let timer
  return function (...args) {
    clearTimeout(timer)
    timer = setTimeout(() => fn.apply(this, args), wait)
  }
}

function createSearch(fetchResults, commit) {
  let controller,
    version = 0
  return debounce(async (keyword) => {
    controller?.abort()
    controller = new AbortController()
    const current = ++version
    try {
      const result = await fetchResults(keyword, controller.signal)
      if (current === version) commit(result)
    } catch (error) {
      if (error.name !== 'AbortError') throw error
    }
  }, 250)
}

function highlightParts(text, keyword, max = Infinity) {
  if (!keyword) return [{ text, match: false }]
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let count = 0
  return text.split(new RegExp(`(${escaped})`, 'gi')).map((part) => {
    const match = count < max && part.toLowerCase() === keyword.toLowerCase()
    if (match) count++
    return { text: part, match }
  })
}
```

### 表单校验（含异步校验）/ 动态表单（新增动态输入项）/ 设计一个分页组件（受控还是非受控）/ 复杂表单状态管理与校验

> “复杂表单我会用字段 schema 描述值、同步规则、异步规则、依赖和展示条件；状态区分 value、touched、dirty、pending、error。异步校验要防抖并取消旧请求，提交时统一 await。分页组件默认设计成受控的 `page/pageSize + onChange`，也可提供 defaultPage 作为非受控便捷入口。”

```js
async function validateForm(values, schema, signal) {
  const errors = Object.create(null)
  await Promise.all(
    Object.entries(schema).map(async ([field, rules]) => {
      for (const rule of rules) {
        signal?.throwIfAborted()
        const message = await rule(values[field], values, signal)
        if (message) {
          errors[field] = message
          break
        }
      }
    }),
  )
  return errors
}

const required = (label) => (value) => (value == null || value === '' ? `${label}不能为空` : '')
const uniqueName = (api) => async (value, _, signal) =>
  (await api.exists(value, { signal })) ? '名称已存在' : ''

function pageModel({ page, pageSize, total }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return {
    page: Math.min(Math.max(1, page), pages),
    pages,
    hasPrev: page > 1,
    hasNext: page < pages,
  }
}
```

### 如何实现表单校验（一面）/ 设计一个数据聚合优化方案 / ECharts 数据聚合实现方式

> “表单校验沿用上一题。ECharts 大数据先在数据层聚合，不要把十万原始点直接交给图表：按像素宽度或时间桶聚合 min/max/avg/count，缩放时按新的窗口和粒度重新计算；计算量大可放 Worker，服务端聚合用于更大数据集。”

```js
function aggregateByTime(points, bucketMs) {
  const buckets = new Map()
  for (const [timestamp, value] of points) {
    const start = Math.floor(timestamp / bucketMs) * bucketMs
    const item = buckets.get(start) ?? { start, min: value, max: value, sum: 0, count: 0 }
    item.min = Math.min(item.min, value)
    item.max = Math.max(item.max, value)
    item.sum += value
    item.count++
    buckets.set(start, item)
  }
  return [...buckets.values()]
    .sort((a, b) => a.start - b.start)
    .map((item) => [item.start, item.sum / item.count, item.min, item.max])
}

const option = (data) => ({
  animation: false,
  dataset: { source: data },
  xAxis: { type: 'time' },
  yAxis: { type: 'value' },
  series: [{ type: 'line', encode: { x: 0, y: 1 }, showSymbol: false, sampling: 'lttb' }],
})
```

### 多租户前端改造怎么设计 / 第三方页面 iframe 集成 + 按权限控制展示 / 多系统 API 数据结构（camelCase / snake_case / 中文 key）不统一如何复用 / 20+ 页面经常改字段组件如何设计 / 拖拽式 Dashboard 系统设计

> “我把多租户差异限制在配置和适配层：请求上下文带 tenantId，主题、路由、功能开关和字段 schema 按租户加载，但后端必须再次做租户隔离与 RBAC。iframe 用 sandbox、明确 allow 权限和 postMessage 来源校验。不同 API 在边界层归一化成领域模型，页面只消费稳定字段。Dashboard 用扁平组件表、布局数据、版本迁移和白名单组件注册表。”

```js
const adapters = {
  systemA: (raw) => ({ id: raw.user_id, name: raw.user_name }),
  systemB: (raw) => ({ id: raw.id, name: raw['用户名称'] }),
}

function normalizeUser(system, raw) {
  const adapter = adapters[system]
  if (!adapter) throw new Error(`unsupported system: ${system}`)
  return adapter(raw)
}

window.addEventListener('message', (event) => {
  if (event.origin !== 'https://trusted.example.com') return
  if (event.data?.type === 'dashboard:resize' && Number.isFinite(event.data.height)) {
    document.querySelector('#partner-frame').style.height = `${event.data.height}px`
  }
})

const dashboard = {
  version: 2,
  widgets: { w1: { type: 'line-chart', props: { metric: 'sales' } } },
  layout: [{ id: 'w1', x: 0, y: 0, w: 6, h: 4 }],
}
```

### 300 辆车实时位置 + 轨迹优化（绕圈 / 锯齿处理、GeoJSON、行政区数据裁剪）/ WebSocket 多连接（车辆位置 / 报警 / 设备状态）复用 / 图表与地图数据级联联动

> “300 辆车不需要 300 条连接。我会用一条鉴权 WebSocket 按 topic 复用位置、报警和设备状态，消息带 vehicleId、sequence、timestamp；前端按帧合并同车更新，用插值平滑展示，超时标离线。轨迹先去重和异常点过滤，再按缩放级别用 Douglas–Peucker 简化，行政区 GeoJSON 做切片和按需加载。图表与地图共享选中车辆 ID 和时间窗口。”

```js
function createVehicleBuffer(commit) {
  const latest = new Map()
  let frame = 0
  return (message) => {
    const previous = latest.get(message.vehicleId)
    if (!previous || message.sequence > previous.sequence) latest.set(message.vehicleId, message)
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        commit([...latest.values()])
        latest.clear()
      })
  }
}

function routeSocketMessage(message, handlers) {
  const payload = JSON.parse(message.data)
  handlers[payload.topic]?.(payload.data)
}
```

### 路由配置化 JSON 结构包含哪些属性 / 对象转字符串 JSON.stringify 何时报错（循环引用）及如何判断 / 微前端自动创建子应用更自动化方式 / 用 AI 现场开发动态表单

> “路由 JSON 至少包含 path、name、componentKey、children、meta 权限/标题/缓存和 redirect；componentKey 只能映射白名单组件，不能从服务端传任意代码。JSON.stringify 遇到循环引用会抛 TypeError，可用 WeakSet 检测。微前端自动建应用要依赖模板、脚手架、注册中心和 CI，而不是页面里动态拼代码；AI 生成动态表单也必须产出受 schema 校验的配置。”

```js
const componentRegistry = {
  users: () => import('@/views/Users.vue'),
  settings: () => import('@/views/Settings.vue'),
}

function materializeRoute(config) {
  if (!componentRegistry[config.componentKey]) throw new Error('unknown component')
  return {
    path: config.path,
    name: config.name,
    component: componentRegistry[config.componentKey],
    meta: { title: config.meta?.title, permissions: config.meta?.permissions ?? [] },
    children: config.children?.map(materializeRoute) ?? [],
  }
}

function hasCircularReference(value) {
  const ancestors = new WeakSet()
  function visit(node) {
    if (!node || typeof node !== 'object') return false
    if (ancestors.has(node)) return true
    ancestors.add(node)
    const circular = Reflect.ownKeys(node).some((key) => visit(node[key]))
    ancestors.delete(node)
    return circular
  }
  return visit(value)
}
```

### 前端路由系统（hash / history）实现、路由懒加载、页面过渡动画 / SPA 优化方向 / 弱网降级

> “hash 路由监听 hashchange，路径在 `#` 后不会发给服务端；history 路由用 pushState/replaceState 和 popstate，URL 更自然但服务端必须把未知前端路径回退到 index.html。路由懒加载用动态 import，切换动画要处理异步组件和滚动位置。SPA 优化还包括代码分割、数据缓存、预取、SSR/SSG 和错误边界；弱网时降图片质量、关闭非核心实时功能并展示可恢复状态。”

```js
class TinyHistoryRouter {
  constructor(routes, render) {
    this.routes = routes
    this.render = render
    addEventListener('popstate', () => this.resolve())
  }
  navigate(path) {
    history.pushState(null, '', path)
    this.resolve()
  }
  async resolve() {
    const route = this.routes.find((item) => item.path === location.pathname)
    if (!route) return this.render({ status: 404 })
    try {
      this.render({ status: 200, component: (await route.load()).default })
    } catch (error) {
      this.render({ status: 500, error })
    }
  }
}

const routes = [{ path: '/users', load: () => import('./Users.js') }]
```

### 实时同步服务端数据显示 / 修复数据更新不同步 / 实时音频通话跟大模型交互时延控制 / 现场用 websocket 完成前端实时更新排序的记分面板（含异常处理 / 心跳机制）/ 直播评论前端设计（成千上万条不卡顿）

> “实时页面要有快照加增量：先拉取带版本的完整快照，再消费带 sequence 的事件，发现缺号就暂停增量并重新同步。WebSocket 加应用层 ping/pong、退避重连和鉴权刷新。记分板按服务端权威分数排序，评论流只保留有界窗口并虚拟化；音频 AI 时延则按采集、ASR、LLM、TTS 分段监控并全链路流式化。”

```js
function createScoreboard(applySnapshot, applyEvent) {
  let lastSequence = 0
  return {
    snapshot(data) {
      lastSequence = data.sequence
      applySnapshot(data.rows.sort((a, b) => b.score - a.score))
    },
    event(data) {
      if (data.sequence <= lastSequence) return 'duplicate'
      if (data.sequence !== lastSequence + 1) return 'resync'
      lastSequence = data.sequence
      applyEvent(data)
      return 'applied'
    },
  }
}

function boundedAppend(list, incoming, max = 1000) {
  list.push(...incoming)
  if (list.length > max) list.splice(0, list.length - max)
}
```

### 高并发场景：1s 内对数据库进行 10w 次写入如何优化 / 后端高并发 1w 接口 down 了怎么处理 / 多用户并发操作同一资源竞态冲突（前端锁 / 服务锁 / 分布式锁）

> “十万写入不能从浏览器直打数据库，应在网关限流、批量接口、消息队列和消费者批写之间削峰，配合分区、幂等键、背压和监控。服务 down 时熔断、降级、排队或返回可查询任务 ID。多人修改同一资源首选服务端乐观锁/版本号或数据库原子条件更新；分布式锁只用于确有跨节点互斥且要处理租约、fencing token。前端锁只能防本页重复操作。”

```js
async function updateWithVersion(resource, patch) {
  const response = await fetch(`/api/resources/${resource.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'If-Match': resource.etag },
    body: JSON.stringify(patch),
  })
  if (response.status === 412) throw new Error('资源已被他人修改，请刷新后合并')
  if (!response.ok) throw new Error(`update failed: ${response.status}`)
  return response.json()
}
```

### 大文件分片上传、断点续传、进度同步一致性 / 大文件上传弱网怎么办 / 文件下载断点续传（HTTP Range）

> “上传采用初始化、查询已传分片、限并发上传、校验合并四阶段，分片以 uploadId+index 幂等；弱网动态降低并发、有限重试并把状态持久化。进度以服务端已确认字节为准，避免失败重传造成百分比倒退。下载断点续传才直接使用 Range 和 206/Content-Range。”

```js
async function uploadFile(file, api, { chunkSize = 5 * 1024 * 1024, concurrency = 3 } = {}) {
  const session = await api.init({ name: file.name, size: file.size, type: file.type })
  const uploaded = new Set(await api.uploadedParts(session.uploadId))
  const parts = []
  for (let start = 0, index = 0; start < file.size; start += chunkSize, index++) {
    if (!uploaded.has(index)) {
      const blob = file.slice(start, Math.min(file.size, start + chunkSize))
      parts.push({ index, blob })
    }
  }
  await promisePool(
    parts,
    (part) => api.uploadPart(session.uploadId, part.index, part.blob),
    concurrency,
  )
  return api.complete(session.uploadId)
}

async function resumeDownload(url, receivedBytes = 0) {
  const response = await fetch(url, {
    headers: receivedBytes ? { Range: `bytes=${receivedBytes}-` } : {},
  })
  if (!response.ok && response.status !== 206) throw new Error('download failed')
  return response.body
}
```

### 从零手写轻量业务状态机（核心模块与容错逻辑）/ 项目状态机六大状态与流转、指数退避重试、熔断

> “状态机把允许状态、事件和转移显式化，非法转移立即拒绝；副作用放在转移外并保证幂等。六态可设计为 idle、running、retrying、succeeded、failed、open，连续失败进入熔断 open，冷却后半开探测。重试只针对可恢复且幂等的操作，使用带抖动指数退避。”

```js
class StateMachine {
  constructor(initial, transitions) {
    this.state = initial
    this.transitions = transitions
  }
  send(event, payload) {
    const transition = this.transitions[this.state]?.[event]
    if (!transition) throw new Error(`invalid transition: ${this.state} -> ${event}`)
    const next = typeof transition === 'function' ? transition(payload, this) : transition
    const previous = this.state
    this.state = next
    return { previous, event, current: next }
  }
}

const task = new StateMachine('idle', {
  idle: { START: 'running' },
  running: { OK: 'succeeded', RETRY: 'retrying', FAIL: 'failed' },
  retrying: { START: 'running', OPEN: 'open' },
  open: { PROBE: 'running' },
  failed: { RESET: 'idle' },
  succeeded: { RESET: 'idle' },
})

const retryDelay = (attempt, base = 300, cap = 10_000) =>
  Math.random() * Math.min(cap, base * 2 ** attempt)
```

### 一个死锁（多线程）/ 多线程竞争状态（互斥锁）/ 数组和链表区别 / 哈希表（hashMap）原理

> “死锁是多个执行单元循环等待彼此持有的资源，通常通过固定加锁顺序、缩小临界区、超时和避免嵌套锁预防。浏览器主线程没有共享内存多线程竞争，但异步任务仍有逻辑竞态；Worker 的 SharedArrayBuffer 才会涉及 Atomics。数组连续索引、随机访问快但中间插入移动多；链表相反。HashMap 用哈希定位桶，通过链表/开放寻址处理冲突，负载因子过高时扩容。”

```js
class AsyncMutex {
  #tail = Promise.resolve()
  async runExclusive(fn) {
    let release
    const previous = this.#tail
    this.#tail = new Promise((resolve) => {
      release = resolve
    })
    await previous
    try {
      return await fn()
    } finally {
      release()
    }
  }
}

const mutex = new AsyncMutex()
let balance = 0
await Promise.all(
  [1, 2, 3].map((amount) =>
    mutex.runExclusive(async () => {
      balance += amount
    }),
  ),
)
```

### 原生 HTML 实现可编辑数据表格的增删改查（新增 / 编辑 / 删除行，斑马线背景，表头点击正序倒序排序，删除弹确认框，鼠标移入显示操作列）？

> “原生表格也要保持数据为单一真相，DOM 只负责渲染；事件用 tbody 委托，排序只改变状态，删除先确认。编辑时可以用 input 或 contenteditable，但保存前必须校验，输出统一用 textContent 防 XSS。”

```js
const state = { rows: [], sortKey: 'name', direction: 1 }
const tbody = document.querySelector('tbody')

function renderTable() {
  const rows = [...state.rows].sort(
    (a, b) => String(a[state.sortKey]).localeCompare(String(b[state.sortKey])) * state.direction,
  )
  tbody.replaceChildren(
    ...rows.map((item) => {
      const tr = document.createElement('tr')
      tr.dataset.id = item.id
      for (const key of ['name', 'score']) {
        const td = document.createElement('td')
        td.textContent = item[key]
        td.contentEditable = 'true'
        td.dataset.key = key
        tr.append(td)
      }
      const action = document.createElement('td')
      const button = document.createElement('button')
      button.textContent = '删除'
      button.dataset.action = 'delete'
      action.append(button)
      tr.append(action)
      return tr
    }),
  )
}

tbody.addEventListener('input', (event) => {
  const row = state.rows.find((item) => String(item.id) === event.target.closest('tr')?.dataset.id)
  if (row && event.target.dataset.key)
    row[event.target.dataset.key] = event.target.textContent.trim()
})
tbody.addEventListener('click', (event) => {
  if (event.target.dataset.action !== 'delete') return
  const id = event.target.closest('tr').dataset.id
  if (confirm('确认删除？')) {
    state.rows = state.rows.filter((row) => String(row.id) !== id)
    renderTable()
  }
})
```

### 笔试逻辑题：两个 8 斤桶 + 一个 3 斤桶，将 16 斤水平均倒入 4 个水池（各 4 斤）如何操作？

> “这类题必须先澄清规则：水池容量是不是 4、允许桶与池之间互倒吗、每次是否必须倒到源空或目标满。若四个水池容量均为 4，允许七个容器互倒，初态 `[8,8,0,0,0,0,0]`、目标 `[0,0,0,4,4,4,4]`，可以用 BFS 自动找到最短合法步骤，避免口述遗漏。”

```js
function solveWater() {
  const capacities = [8, 8, 3, 4, 4, 4, 4]
  const start = [8, 8, 0, 0, 0, 0, 0]
  const target = '0,0,0,4,4,4,4'
  const queue = [{ state: start, steps: [] }]
  const seen = new Set([start.join(',')])
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]
    if (current.state.join(',') === target) return current.steps
    for (let from = 0; from < capacities.length; from++) {
      for (let to = 0; to < capacities.length; to++) {
        if (from === to || !current.state[from] || current.state[to] === capacities[to]) continue
        const amount = Math.min(current.state[from], capacities[to] - current.state[to])
        const next = [...current.state]
        next[from] -= amount
        next[to] += amount
        const key = next.join(',')
        if (!seen.has(key)) {
          seen.add(key)
          queue.push({ state: next, steps: [...current.steps, { from, to, amount, state: next }] })
        }
      }
    }
  }
  return null
}
```

> “若题目对水池操作另有限制，答案会变化，所以面试时先确认约束本身也是得分点。”

### 笔试逻辑题：两两 PK、输的人休息，小明玩 15 局、小刚 21 局、小强休息 5 局，问某一局是谁和谁 PK？

> “设总局数为 T。每局两人比赛，因此三人的参赛局数之和是 2T；小强休息 5 局，所以参赛 T-5 局。代入 `15 + 21 + (T-5) = 2T` 得 T=31，小强参赛 26 局。这里只能得到汇总次数，无法唯一确定某一具体局是谁 PK；还需要给出局号、轮换规则或休息序列。”

```js
function deriveMatches(xiaomingPlayed, xiaogangPlayed, xiaoqiangRested) {
  const total = xiaomingPlayed + xiaogangPlayed - xiaoqiangRested
  return {
    total,
    xiaoqiangPlayed: total - xiaoqiangRested,
    uniquelyDeterminesEachRound: false,
  }
}

deriveMatches(15, 21, 5)
// { total: 31, xiaoqiangPlayed: 26, uniquelyDeterminesEachRound: false }
```

### 封装一个 v-scroll 自定义滚动指令的思路是什么？触底加载（是否到底、何时触发请求、重复触发如何拦截）的逻辑怎么实现？

> “Vue 指令只封装 DOM 行为，不把业务请求写死；值传入 onReachEnd、disabled 和 threshold。优先用 IntersectionObserver 观察底部哨兵，比持续计算 scrollTop 更稳；指令要在 updated 更新配置，在 unmounted 释放 observer。组件侧用 loading 和 hasMore 防重复。”

```js
const scrollRecords = new WeakMap()

function observeScrollEnd(el, config) {
  const current = scrollRecords.get(el)
  current?.observer?.disconnect()
  const sentinel = current?.sentinel ?? el.querySelector('[data-scroll-sentinel]')
  const record = { config, sentinel, observer: null }
  record.observer = new IntersectionObserver(
    ([entry]) => {
      const latest = scrollRecords.get(el)?.config
      if (entry.isIntersecting && latest && !latest.disabled) latest.onReachEnd()
    },
    { root: el, rootMargin: `0px 0px ${config.threshold ?? 100}px` },
  )
  record.observer.observe(sentinel)
  scrollRecords.set(el, record)
}

export const vScroll = {
  mounted(el, binding) {
    const sentinel = document.createElement('div')
    sentinel.dataset.scrollSentinel = ''
    el.append(sentinel)
    scrollRecords.set(el, { sentinel })
    observeScrollEnd(el, binding.value)
  },
  updated(el, binding) {
    const previousThreshold = binding.oldValue?.threshold ?? 100
    const nextThreshold = binding.value.threshold ?? 100
    if (previousThreshold !== nextThreshold) observeScrollEnd(el, binding.value)
    else scrollRecords.get(el).config = binding.value
  },
  unmounted(el) {
    scrollRecords.get(el)?.observer.disconnect()
    scrollRecords.delete(el)
  },
}

async function loadMore() {
  if (state.loading || !state.hasMore) return
  state.loading = true
  try {
    await fetchNextPage()
  } finally {
    state.loading = false
  }
}
```

### 让你封装一个弹出框（Modal）组件，说说你的封装思路（挂载方式 / 层级 / 遮罩 / 关闭时机 / API 设计）？不依赖框架用原生怎么实现？

> “Modal 要处理挂载到 body/Teleport、z-index 管理、遮罩点击策略、ESC、焦点陷阱、关闭后焦点恢复、滚动锁和动画结束后销毁。API 同时支持声明式 open 状态和命令式 Promise。原生实现至少用 dialog 元素获得较好的可访问性基础，并用 close/cancel 统一收口。”

```js
function confirmModal({ title, message }) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    dialog.setAttribute('aria-labelledby', 'modal-title')
    const heading = document.createElement('h2')
    heading.id = 'modal-title'
    heading.textContent = title
    const content = document.createElement('p')
    content.textContent = message
    const cancel = document.createElement('button')
    cancel.textContent = '取消'
    const confirm = document.createElement('button')
    confirm.textContent = '确认'
    confirm.autofocus = true
    dialog.append(heading, content, cancel, confirm)
    document.body.append(dialog)

    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      dialog.close()
      dialog.remove()
      resolve(value)
    }
    cancel.addEventListener('click', () => finish(false))
    confirm.addEventListener('click', () => finish(true))
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      finish(false)
    })
    dialog.showModal()
  })
}
```

### 手写代码：父组件下有两个子组件，子组件 A 展示数字、子组件 B 是按钮，通过父组件传递实现点击按钮改变数字（状态提升与父子通信）

> “两个兄弟组件不直接互相修改。把 count 提升到父组件，A 通过 prop 展示，B 通过 emit 通知父组件，父组件更新后响应式数据再向下流动。”

```vue
<!-- Parent.vue -->
<script setup>
import { ref } from 'vue'
import NumberDisplay from './NumberDisplay.vue'
import IncrementButton from './IncrementButton.vue'

const count = ref(0)
</script>

<template>
  <NumberDisplay :value="count" />
  <IncrementButton @increment="count++" />
</template>

<!-- NumberDisplay.vue -->
<script setup>
defineProps({ value: { type: Number, required: true } })
</script>
<template>
  <output>{{ value }}</output>
</template>

<!-- IncrementButton.vue -->
<script setup>
const emit = defineEmits(['increment'])
</script>
<template><button type="button" @click="emit('increment')">+1</button></template>
```

### 拖拽画布 / 低代码编辑器：平台是基于 DOM、SVG 还是 Canvas 实现的、怎么做渲染选型？画布上有上百个组件、缩放到最小时视口内要展示多少组件、性能怎么保证？组件的自动吸附 / 对齐辅助线能力是怎么实现的？

> “表单式低代码优先 DOM，便于可访问性和组件生态；大量矢量图元选 SVG；节点/边或自由绘制达到数千时选 Canvas/WebGL，并用 DOM 覆盖编辑器。缩小时不是机械显示全部细节，而是按视口和 LOD 聚合。性能依赖扁平数据、空间索引、脏矩形、rAF 合帧和交互期间降级。吸附是在拖动候选边/中心与附近元素边界比较，低于阈值就修正坐标并画辅助线。”

```js
function snapRect(moving, nearby, threshold = 6) {
  const xCandidates = [moving.x, moving.x + moving.width / 2, moving.x + moving.width]
  const yCandidates = [moving.y, moving.y + moving.height / 2, moving.y + moving.height]
  let dx = 0,
    dy = 0,
    bestX = threshold + 1,
    bestY = threshold + 1
  for (const rect of nearby) {
    const xs = [rect.x, rect.x + rect.width / 2, rect.x + rect.width]
    const ys = [rect.y, rect.y + rect.height / 2, rect.y + rect.height]
    for (const from of xCandidates)
      for (const to of xs) {
        if (Math.abs(to - from) < bestX) {
          bestX = Math.abs(to - from)
          dx = to - from
        }
      }
    for (const from of yCandidates)
      for (const to of ys) {
        if (Math.abs(to - from) < bestY) {
          bestY = Math.abs(to - from)
          dy = to - from
        }
      }
  }
  return {
    x: moving.x + (bestX <= threshold ? dx : 0),
    y: moving.y + (bestY <= threshold ? dy : 0),
  }
}
```

### 自定义 JSON 编码协议 / 数据结构设计时，为什么用扁平数组而不是嵌套数组（树）？嵌套树结构在什么场景下会更好（可读性、增删改查效率、序列化体积、层级关系表达）？

> “编辑态我偏向规范化的扁平结构：实体按 id 存 Map/对象，父子关系用 parentId 和有序 childIds，单节点增删改是 O(1) 且易做协作、撤销和局部同步；嵌套树更贴近一次性递归渲染和服务端文档，可读性好。扁平结构并不一定体积更小，重复 id 关系也有成本。自定义 JSON 协议要有 version、type、payload、校验和迁移策略，不能只省几个字段名。”

```js
const documentModel = {
  version: 1,
  rootIds: ['page-1'],
  entities: {
    'page-1': { id: 'page-1', type: 'page', parentId: null, childIds: ['text-1'] },
    'text-1': {
      id: 'text-1',
      type: 'text',
      parentId: 'page-1',
      childIds: [],
      props: { text: 'Hi' },
    },
  },
}

function encodeMessage(type, payload) {
  return JSON.stringify({ version: 1, type, requestId: crypto.randomUUID(), payload })
}

function decodeMessage(text) {
  const value = JSON.parse(text)
  if (value.version !== 1 || typeof value.type !== 'string' || !('payload' in value)) {
    throw new TypeError('invalid protocol message')
  }
  return value
}
```

### 手撕：实现一个支持流式追加消息的聊天列表组件（新消息到来时如何高效更新、避免整列表全量重渲染）？

> 消息以稳定 id 存在 Map 中，列表只保存 id 顺序；流式 delta 先写入当前消息的非响应式缓冲区，再用 requestAnimationFrame 每帧批量提交一次，避免每个 token 都触发渲染。单条消息拆成独立组件并使用稳定 key，Markdown 只重算正在生成的消息，长列表使用虚拟滚动。自动滚底仅在用户本来位于底部时开启，用户上滑后显示“回到底部”按钮。切换会话或停止生成时用 AbortController 中止旧流，并校验 conversationId，防止旧响应写入新会话。

### 手撕：实现一个支持多轮对话和流式返回的 API 接口（服务端如何边生成边向客户端吐数据、如何维护每轮会话上下文）？

> 接口接收 conversationId、messageId 和本轮用户消息，服务端先校验会话归属，再从数据库加载最近消息并按 token 预算裁剪或摘要。调用模型时开启 stream，把上游 delta 转成带 sequence 的 SSE 事件及时 flush；客户端断开后通过 AbortSignal 取消上游请求。用户消息与最终助手消息用事务或明确状态落库，流中断则保存 partial/failed 状态，重试使用幂等 messageId 防止重复。并发请求按会话加锁或比较版本号，保证同一会话消息顺序稳定。

### 一个直播 App 要给每个直播间增加点赞功能，用户点击后直播间左上角展示点赞总数，要求从前端到后端描述设计（同一用户是否可以连续点赞）？

> “我会分前端、链路、服务端、存储四层来讲。前端要点是乐观更新加防重：点击立刻本地 +1 并播放爱心动画，同时把按钮置为 disabled 并用节流挡住连点，请求带上 liveId + userId + requestId 作为幂等键；如果请求失败要回滚计数并提示。链路层要考虑实时性，左上角总数如果要秒级更新，可以让 WebSocket 长连接推送增量；但更常见的做法是前端定时（1~5s）拉取聚合数，因为推送扇出成本高。服务端核心是用 Redis 做计数与去重：点赞是幂等写，用一个 Redis Set 记录 liveId 下已点赞的 userId，配合 Lua 脚本原子完成『未点赞则加入集合并 INCRBY 计数』，避免判断和自增之间的竞态；然后投递 MQ 异步落库，DB 用 (live_id, user_id) 唯一索引兜底幂等。同一用户能否连续点赞是个产品决策：如果允许，就不能只用 Set 去重，要改成计数型结构（Redis Hash 记 userId→count 或直接 INCRBY），并用 userId + 时间窗做限频防刷；我倾向的方案是允许连点但同一直播间内每用户只计一次有效点赞（重复点击只是动画反馈），这样计数语义清晰也最好防刷，DB 明细表仍记录每次行为用于风控。总数展示口径上要说明是实时值还是最终一致值。”

```js
// Redis Lua：原子完成"判重 + 计数 + 写集合"，避免并发下多计
const likeScript = `
local setKey = KEYS[1]
local countKey = KEYS[2]
local userId = ARGV[1]
if redis.call('SISMEMBER', setKey, userId) == 1 then
  return {0, redis.call('GET', countKey)}   -- 已点赞，不重复计数
end
redis.call('SADD', setKey, userId)
local total = redis.call('INCRBY', countKey, 1)
redis.call('EXPIRE', setKey, ARGV[2])
return {1, total}
`
```

```js
// 前端：乐观更新 + 防连点 + 失败回滚 + 幂等键
function useLike(liveId) {
  const [count, setCount] = useState(0)
  const [locked, setLocked] = useState(false)

  const like = async () => {
    if (locked) return
    setLocked(true)
    setCount((c) => c + 1) // 乐观更新
    const requestId = crypto.randomUUID()
    try {
      const res = await fetch(`/api/live/${liveId}/like`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestId },
        body: JSON.stringify({ liveId }),
      })
      if (!res.ok) throw new Error('like failed')
      const { total } = await res.json()
      setCount(total) // 以服务端聚合数纠正本地偏差
    } catch (error) {
      setCount((c) => c - 1) // 回滚
    } finally {
      setLocked(false)
    }
  }

  return { count, like }
}
```

### 场景题：扫码摇一摇领取红包的活动流程怎么设计？怎么增强整个活动的并发能力？如果奖金池现在只剩 1 元钱了，但还有 1 千个用户在排队该怎么办？

> “流程上我会拆成五段：扫码拿到活动实例 ID → 前端拉活动配置并开始摇一摇动画 → 摇动结束调用领取接口 → 服务端做资格校验和原子扣奖 → 异步发奖并回写结果。资格校验包括登录态、活动时间窗、参与次数限制、黑名单和风控；资格这一步要在领取接口之前的前置接口里做完，因为摇一摇动画可以承担大部分等待时间。并发能力上：领取接口必须幂等（活动 ID + 用户 ID 作为唯一键，或 Redis SETNX 抢占资格），奖池用 Redis 预扣——用 Lua 脚本原子判断余额是否足够并 DECRBY，绝不允许先查后扣；扣减成功的记录写 Redis 再投 MQ 异步落库与发钱；入口做网关限流和活动维度的令牌桶，热点用户做本地缓存；数据库层面明细表按 user_id 分片、批量插入，余额表用乐观锁版本号兜底对账。最后那个极端场景我一般这样回答：奖金池只剩 1 元而还有 1000 人排队，产品上必须明确是『先到先得』还是『人人有份』，两种方案的后端处理完全不同。先到先得就让 Redis 原子扣减自然失败，前端统一提示『红包已抢完』并把后续请求快速失败（fail fast），不要让 1000 个请求都进入扣减逻辑再失败；人人有份则把剩余 1 元拆成最小单位（比如 100 份 0.01 元）按剩余名额做加权随机，剩余名额按时间片分批释放，保证任何时刻余额不为负。无论哪种方案都要加三道保险：余额扣减用 Lua 保证不超发、失败用户进候补队列做『未中奖补偿』（发积分或下次机会）、以及一份最终对账任务比对 Redis 扣减流水与 DB 余额，差异立刻告警。”

```js
// 领取接口：资格校验 -> 原子扣奖 -> 异步发奖
async function claimRedPacket({ activityId, userId, token }) {
  // 1) 资格校验（前置接口已在摇一摇动画期间完成，这里做二次确认）
  const pass = await activityService.checkEligibility(activityId, userId, token)
  if (!pass.ok) return { code: 'NOT_ELIGIBLE', message: pass.reason }

  // 2) 原子扣奖：Lua 保证"判余额 + 扣减"不可分割
  const { code, balance } = await redis.eval(
    `local balance = tonumber(redis.call('GET', KEYS[1]) or '0')
     if balance < 1 then return {'EXHAUSTED', balance} end
     redis.call('DECRBY', KEYS[1], 1)
     redis.call('SET', KEYS[2] .. ':' .. ARGV[1], balance, 'EX', 3600)
     return {'OK', balance - 1}`,
    2,
    `activity:${activityId}:pool`,
    `activity:${activityId}:claimed`,
    userId,
  )
  if (code !== 'OK') return { code, message: '红包已被抢完' }

  // 3) 异步发奖 + 落库，失败进入重试/死信
  await mq.publish('redpacket.grant', { activityId, userId, amount: 0.01 })
  return { code: 'OK' }
}
```

> “排队 1000 人但只剩 1 元时，前端还要做限流与降级：领取按钮进入排队态，剩余名额通过轮询或 WebSocket 下发，队列满直接提示售罄，避免前端把 1000 个请求同时打出去。”

### 大促活动（抽奖 / 邀请）开放瞬间涌入大量用户、峰值几万 QPS，怎么做性能优化（前端、后端、数据库、运维各个层面）？

> “我会按层给方案，因为这类题考的是系统性。前端：活动页静态化 + CDN 承载流量，页面骨架和图片资源预加载；抽奖动画与业务逻辑解耦，摇一摇只是本地动画，资格校验和抽奖请求分离；按钮做点击防重和队列化提交；倒计时用服务端时间戳校准避免本地时钟漂移；结果页在活动期结束前不刷新只轮询或用 SSE 订阅。服务端：抽奖资格在活动开始前批量预计算好放在 Redis（用户维度 SET 标记），把‘是否可抽’这种高读操作挡在数据库之外；抽奖结果用 Redis Lua 原子扣减奖池 + 幂等记录，中奖写 MQ 异步落库和发奖；接口层做网关限流、活动维度令牌桶、按 userId 哈希分片打散热点 key；服务无状态化便于水平扩容，热点数据本地缓存加随机 TTL 防击穿。数据库：抽奖流水按活动 ID 分库分表，批量写入，余额表用 version 乐观锁；读写分离，把活动配置、用户参与状态这类读多写少的数据放 Redis；避免深分页和大事务。运维层面：活动前做全链路压测和容量评估，预留 2~3 倍冗余；限流降级开关提前配置好，必要时牺牲非核心功能（推荐位、分享、楼层）保主链路；缓存预热在活动开始前完成；监控要盯 QPS、P99、Redis CPU、慢 SQL 和奖池余额告警；再准备降级预案，比如抽奖入口排队化、灰度放量、以及『超出预估容量的请求直接返回参与成功但结果异步通知』这种保命策略。”

```js
// 抽奖：资格走 Redis 预计算，结果走 Lua 原子扣减 + MQ 异步落库
async function draw({ activityId, userId }) {
  const qualified = await redis.sismember(`act:${activityId}:participants`, userId)
  if (!qualified) return { code: 'NOT_QUALIFIED' }

  const drawn = await redis.sismember(`act:${activityId}:drawn`, userId)
  if (drawn) return { code: 'DUPLICATE' }

  const result = await redis.eval(
    `if redis.call('SISMEMBER', KEYS[1], ARGV[1]) == 1 then return {'DUP', ''} end
     redis.call('SADD', KEYS[1], ARGV[1])
     local remain = tonumber(redis.call('GET', KEYS[2]) or '0')
     if remain <= 0 then return {'EMPTY', ''} end
     redis.call('DECRBY', KEYS[2], 1)
     return {'OK', remain}`,
    2,
    `act:${activityId}:drawn`,
    `act:${activityId}:stock`,
    userId,
  )
  if (result[0] !== 'OK') return { code: result[0] }

  await mq.publish('activity.award', { activityId, userId, amount: prizePool.next() })
  return { code: 'ACCEPTED' } // 结果通过 SSE/轮询异步下发
}
```

> “真正决定大促成败的往往不是单点优化，而是限流降级开关和容量预案有没有在活动前验证过。”

### 多端链路迭代项目里，source 透传是用来做什么的？source 透传的逻辑是什么，怎么保证透传的时候不丢失、不中断？

> “source 在多端链路里表示流量的来源标识，比如来自哪个渠道、哪个场景、哪个业务方、哪个版本号。它最常见的用途是流量归因和数据看板、AB 实验分组、灰度路由与降级、以及风控识别异常来源。逻辑上是逐跳透传：入口处（网关或前端 URL query）解析出 source 后写入服务端上下文，之后每一次下游调用都通过 RPC 拦截器自动塞进请求头，异步消息则写进 message header，消费端再从消息上下文还原回本地上下文，最终落库时把 source 和业务主键一起打标。保证不丢失有几点很关键：第一，不要依赖业务代码手动传参，一定要用统一 SDK 或拦截器自动注入，人工传参一定会漏；第二，source 的载体要选对，URL query 可能被网关改写、也可能被前端截断，HTTP 头更可靠但要注意长度限制和大小写不敏感的问题；第三，缺失要有兜底，下游读不到 source 时填 unknown 并单独上报指标，把静默丢失变成可观测的异常；第四，跨线程和跨进程边界要显式传递——线程池、异步任务、定时任务里 ThreadLocal 会丢，需要用 TransmittableThreadLocal 或者在任务提交时手动捕获上下文；第五，全链路用 traceId 把一次请求的所有 span 串起来，抽样核对 source 在每一跳的值是否一致，出问题能定位到断点。”

```js
// 服务端：入口解析 -> 上下文保存 -> RPC 拦截器自动注入 -> MQ header 透传
function sourceMiddleware(req, res, next) {
  const source = req.query.source || req.get('x-source') || 'unknown'
  if (source === 'unknown') metrics.increment('source.missing') // 缺失可观测
  req.context = { source, traceId: req.get('x-trace-id') ?? crypto.randomUUID() }
  next()
}

// RPC 拦截器：调用下游时自动注入，不依赖业务代码
function rpcInterceptor(config) {
  config.headers['x-source'] = context.get('source')
  config.headers['x-trace-id'] = context.get('traceId')
  return config
}

// 异步任务：提交时捕获上下文，避免在线程池里丢失
function submitWithContext(task) {
  const snapshot = { source: context.get('source'), traceId: context.get('traceId') }
  return executor.submit(() => context.run(snapshot, task))
}
```

> “多端迭代时还要注意 source 的口径要统一：前端、网关、服务端各用一个字段名会漏斗式衰减，团队里最好约定同一个枚举值字典并做启动时校验。”

### 如何恢复（刷新后）请求的筛选条件？

> “我的做法是把筛选条件作为唯一真相源放在 URL query 里，因为 URL 天然可分享、可收藏、可后退前进，也天然跨刷新存活。具体流程是：用户改筛选条件时用 replaceState 或 pushState 同步到 query（连续微调用 replace 避免塞满历史栈，翻页这类可回溯的动作才用 push）；页面初始化时从 query 解析出筛选态，再经过一层白名单 schema 校验——只接受声明过的字段、逐个做类型转换和枚举合法性检查，非法值直接丢弃回落到默认值而不是抛错白屏；然后把校验后的结果同时灌到请求参数和表单控件的初始值，两边必须同源否则会出现界面和请求不一致。分页、排序、tab 这类也属于筛选态的一部分，一并写进 URL。要处理的边界：URL 过长时改成短码或把次要条件放 sessionStorage，主体条件仍留 URL；需要登录态才能恢复的条件要在未登录时降级为只保留非敏感项；对 URL 里的值做转义处理避免注入。仅仅依赖 Vuex 或 React state 是不够的，刷新就丢；只依赖 URL 也不够，复杂筛选条件序列化后难以阅读，所以常见组合是 URL 存主条件 + store 存中间态。”

```js
// 筛选态 <-> URL：白名单校验 + 类型转换，非法值回落默认值
const FILTER_SCHEMA = {
  keyword: { type: 'string', default: '' },
  status: { type: 'enum', options: ['all', 'pending', 'done'], default: 'all' },
  tags: { type: 'array', default: [] },
  page: { type: 'number', default: 1 },
  pageSize: { type: 'number', default: 20 },
}

function parseFilters(search) {
  const params = new URLSearchParams(search)
  const result = {}
  for (const [key, rule] of Object.entries(FILTER_SCHEMA)) {
    const raw = params.get(key)
    if (raw === null) {
      result[key] = rule.default
      continue
    }
    if (rule.type === 'number') {
      const num = Number(raw)
      result[key] = Number.isFinite(num) && num > 0 ? num : rule.default
    } else if (rule.type === 'array') {
      result[key] = raw.split(',').filter(Boolean)
    } else if (rule.type === 'enum') {
      result[key] = rule.options.includes(raw) ? raw : rule.default
    } else {
      result[key] = raw.slice(0, 200) // 限制长度
    }
  }
  return result
}

function syncFiltersToUrl(filters, { push = false } = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value == null || value === '' || (Array.isArray(value) && !value.length)) continue
    params.set(key, Array.isArray(value) ? value.join(',') : String(value))
  }
  const url = `${location.pathname}?${params}`
  history[push ? 'pushState' : 'replaceState']({}, '', url)
}
```

### 给一套 Agent 的代码找出错误的点？

> “这类题我按清单逐层扫，因为 Agent 代码的坑高度集中。第一层是并发与时序：工具调用有没有被正确 await，循环里的并发请求有没有共享同一个可变状态，计数器用 ++ 在异步场景下的语义，对同一个会话并发发消息有没有串台（要带 conversationId 校验）。第二层是终止条件：ReAct 循环有没有最大步数上限，工具连续失败会不会无限重试，任务已完成时是否真的退出而不是继续调工具。第三层是错误处理：异常有没有被吞掉导致模型以为成功了，工具超时有没有设置，有没有可恢复与不可恢复错误的区分。第四层是上下文管理：历史消息是否超出 token 预算被静默截断，工具返回的大结果有没有裁剪，有没有把上一轮的中间推理重复塞回去导致上下文膨胀。第五层是资源泄漏：定时器、事件监听、WebSocket、SSE 的 reader 在组件卸载时有没有清理，AbortController 有没有传给下游。第六层是安全：模型输出的内容直接当 SQL 或 shell 执行就是注入；系统提示里的密钥不能被工具结果或用户输入覆盖；用户输入要当不可信数据隔离。第七层是幂等与一致性：重试必须带幂等键，否则副作用会执行多次。第八层是成本与可观测：有没有对 token 消耗和工具调用次数做统计，出错时有没有可复现的日志。下面这段是典型的有问题的写法，注释里标出问题。”

```js
// 问题版 Agent 循环
async function runAgent(userInput) {
  const history = [] // 1) 没有步数上限，工具一直失败会死循环
  history.push({ role: 'user', content: userInput })

  while (true) {
    const reply = await callModel(history) // 2) 没有 timeout，模型卡住则整条链路挂住
    history.push(reply)

    if (!reply.toolCalls?.length) break

    for (const call of reply.toolCalls) {
      // 3) 异常被吞：失败后 assistant 已记录 tool 结果为成功，模型基于假象继续
      const result = await safeCallTool(call)
      history.push({ role: 'tool', content: JSON.stringify(result) })
      // 4) 工具结果未裁剪，大结果直接进上下文，token 迅速爆掉
    }
  }
  return history // 5) 返回全部历史，包含 system prompt 与中间推理，泄漏且冗长
}
```

```js
// 修正版：步数上限 + timeout + 错误显式传播 + 结果裁剪 + 资源清理
async function runAgent(userInput, { signal, maxSteps = 12 } = {}) {
  const history = [{ role: 'user', content: userInput }]
  for (let step = 0; step < maxSteps; step++) {
    const reply = await callModel(history, { signal, timeout: 30_000 })
    history.push(reply)
    if (!reply.toolCalls?.length) return summarize(history)

    for (const call of reply.toolCalls) {
      try {
        const raw = await runTool(call.name, call.args, { signal, timeout: 10_000 })
        const content = JSON.stringify(raw).slice(0, 4000) // 裁剪，防上下文爆炸
        history.push({ role: 'tool', toolCallId: call.id, content })
      } catch (error) {
        // 显式把失败告诉模型，让它决定重试还是换路径，而不是伪造成功
        history.push({
          role: 'tool',
          toolCallId: call.id,
          content: `TOOL_ERROR: ${error.message}`,
        })
      }
    }
  }
  throw new Error('max steps exceeded') // 明确终止，而不是静默截断
}
```

> “总结时我会说：Agent 代码的质量往往取决于错误路径和终止条件写没写对，而不是主流程写得多漂亮。”

### SKU 笛卡尔积性能怎么优化？

> “笛卡尔积爆炸的本质是维度值的组合数是各维度值的乘积：三个维度各 20 个值就是 8000 种组合，五个维度就是 320 万种，任何『先生成全量再渲染』的做法都会崩。优化我按优先级讲。第一优先是需求侧剪枝：规格之间常有互斥和依赖关系，比如『颜色=黑』时某个尺码不存在、某维度必须依赖另一维度的取值，这类规则要在生成阶段就作为约束，让不合法组合根本不产生，组合数常常能降一个数量级。第二优先是生成方式改造：不要物化全量集合，改成惰性生成，用深度优先按当前选择路径剪枝——用户选到某一步时若该路径下已无可选值就立即回溯提示，而不是等他选完最后一项才发现无解；同理，前端下拉只请求与已选维度相容的候选值，这就是把笛卡尔积从枚举问题变成查询问题。第三是数据结构与存储：不存组合行，而是存维度定义（维度 -> 值列表）和 SKU 行（每个 SKU 记录它的维度取值组合），组合是否存在由 SKU 表反查；校验存在性用布隆过滤器或按维度哈希的位图做 O(1) 级别的近似判断，精确判断才查库。第四是渲染层：即使有合法组合也可能很多，列表要分页加虚拟滚动，并且用 SKU 维度分组折叠展示。第五是服务端缓存热门组合的展开结果，避免重复计算。”

```js
// 惰性生成 + 约束剪枝：不做全量笛卡尔积
function* generateSkus(dimensions, selection = {}, index = 0) {
  if (index === dimensions.length) {
    yield { ...selection }
    return
  }
  const dim = dimensions[index]
  for (const value of dim.values) {
    // 约束剪枝：该取值与已选维度是否冲突
    if (!isCompatible(dim, value, selection)) continue
    selection[dim.id] = value
    yield* generateSkus(dimensions, selection, index + 1)
    delete selection[dim.id]
  }
}

// 候选值查询：只返回与当前选择相容的值，避免拉全量再前端过滤
async function fetchCandidates(dimensions, selection, dimId) {
  const all = await api.getSkuMatrix({ dimId })
  return all.filter((v) => isCompatible(dimId, v, selection))
}
```

> “一句话总结：笛卡尔积不能靠算得更快解决，要靠剪枝把它变小、靠惰性把它变懒、靠分页把它藏起来。”

### 多 SKU 多规格组合，如何快速判断规格组合是否有库存？

> “这题的核心是把『组合是否有货』从运行时枚举变成一次索引查询。我会这样设计：每个 SKU 对应一组规格值，规格值用全局唯一的 specValueId 表示，一个 SKU 的规格组合可以编码成一个规范化的 key——把参与组合的 specValueId 排序后用分隔符拼接，这样『颜色=红 + 尺码=M』和『尺码=M + 颜色=红』得到同一个 key，不会因为前端传参顺序不同而漏判。第一层用位图做快速判定：把所有在售 SKU 的组合编码成一个 bitmap（或者按维度分桶存 bitmap），用户选中的组合编码后与在售 bitmap 做 AND，非零即说明存在可售组合，这是 O(组合长度) 的近似判断。第二层做精确校验：维护 specKey -> skuId 的映射（Redis Hash 或 MySQL 唯一索引），拿到 skuId 后查该 SKU 的库存数量，判定有货。第三层是下单前的最终校验，必须在服务端做且用 Lua 保证原子：检查每个 SKU 的可用库存、扣减、生成订单要在同一个脚本里完成，避免超卖。多规格还有一个容易忽略的点：如果允许‘部分有货也允许下单’（比如三件里两件有货），判定逻辑要从『全有货』改成『任一有货』并把缺货项回传给前端，这两种语义要在接口层显式区分，不能靠前端猜。”

```js
// 组合编码 + 位图快速判定 + 精确查库存
const encodeSpecKey = (selection) =>
  Object.entries(selection)
    .map(([dimId, valueId]) => `${dimId}:${valueId}`)
    .sort() // 排序保证与传参顺序无关
    .join('|')

async function checkStock(selection, { skuCache }) {
  const key = encodeSpecKey(selection)
  if (!key) return { ok: false, reason: 'EMPTY_SELECTION' }

  // 1) 位图快速判定：是否属于任一在售组合
  const bitmap = await redis.get('sku:onSale:bitmap')
  if (bitmap && !(bitmap.has(key) || bitmap.hasPrefixMatch(key))) {
    return { ok: false, reason: 'NO_SKU' }
  }

  // 2) 精确查：specKey -> skuId -> 库存
  const skuId = await skuCache.get(key)
  if (!skuId) return { ok: false, reason: 'NO_SKU' }
  const stock = await redis.hget(`sku:stock:${skuId}`, 'available')
  const available = Number(stock ?? 0)
  return { ok: available > 0, skuId, available }
}
```

> “下单前的最终校验一定要在服务端用 Lua 原子扣减，前端拿到的『有货』只是提示，热点 SKU 一定有超卖窗口，靠脚本而不是靠前端来兜住。”

### A 标签页修改购物车，其他标签页如何立刻感知数据变化？

> “我会先给出首选方案：BroadcastChannel。它是同源多标签页之间的原生通信通道，postMessage 广播一条『购物车变更』事件，其他标签页监听后按需刷新即可，不需要轮询也不用共享存储的脏读技巧，而且不会触发其他标签页的 storage 事件。若要兼容更老的浏览器，降级方案是 localStorage 的 storage 事件——写一个带随机时间戳的键触发变更监听，但要注意同源多标签页写同一 key 时后写覆盖先写、以及写入相同值不会触发事件的坑。更彻底的方案是 SharedWorker：多个标签页共用一个 Worker 作为唯一的购物车状态中心，所有读写都通过它代理，由它负责去重请求、串行化写入并向各标签页广播，好处是避免每个标签页各发一份重复请求、也能避免并发写冲突。再往上一层是服务端推送（WebSocket 或 SSE），当购物车是纯服务端状态、或者涉及多端（App + Web）一致性时，这是唯一可靠的选择，浏览器发起的变更经服务端确认后向所有连接广播。关键取舍是：购物车属于‘最终一致但要快’的数据，所以我会做本地乐观更新 + 服务端为准的策略，任何一端变更后由服务端返回权威快照再广播给所有端。还要处理两个坑：一是并发修改冲突，需要给购物车加版本号或 ETag，冲突时以服务端为准并提示用户；二是事件风暴，多个标签页收到广播后不要各自都去请求接口，要做请求合并和节流。”

```js
// BroadcastChannel：标签页间广播变更，带版本号防止旧事件覆盖新状态
const channel = new BroadcastChannel('cart')
let version = 0

function broadcastCart(cart, v) {
  version = v
  channel.postMessage({ type: 'cart:updated', cart, version: v })
}

channel.onmessage = (event) => {
  if (event.data.type !== 'cart:updated') return
  if (event.data.version <= version) return // 丢弃过期消息
  version = event.data.version
  store.setCart(event.data.cart)
}

// 降级：storage 事件（写随机值保证一定触发）
function broadcastViaStorage(cart) {
  localStorage.setItem('cart:signal', JSON.stringify({ cart, v: version, t: Date.now() }))
}
window.addEventListener('storage', (e) => {
  if (e.key !== 'cart:signal' || !e.newValue) return
  const data = JSON.parse(e.newValue)
  if (data.v <= version) return
  version = data.v
  store.setCart(data.cart)
})
```

> “面试时我会补一句：如果购物车还要跨端一致，浏览器方案只是优化，最终仍要以服务端为准，跨端走 WebSocket 广播。”

### 项目相关，怎么实现写扩散？

> “写扩散指一次数据变更要同步到多个下游存储，比如商品价格改了要更新缓存、更新搜索引擎索引、更新数据仓库、推给订阅方。通常的做法是写扩散源表 + 订阅变更：一侧把业务数据写进主库，同时往消息队列投递一条变更事件，下游各自订阅并更新自己的存储，这就是最终一致。关键设计点有几个：一是可靠性，DB 写成功但 MQ 投递失败会丢事件，所以要用本地消息表或事务消息保证两者原子，或者直接订阅 binlog 做 CDC，把一致性交给 binlog 顺序保证；二是幂等，下游消费要能容忍重复投递，用业务唯一键 + 版本号做去重，旧版本更新要直接丢弃；三是顺序，如果同一实体的多次更新必须有序消费，就按实体 ID 做分区键保证同分区有序，同时用版本号兜底乱序；四是失败处理，重试要有退避和死信队列，并且要有补偿任务做定期对账；五是扩散范围可配置，不同下游的时延要求不同，缓存可以异步且允许短暂不一致，支付相关就必须同步或走补偿；六是读扩散作为补充，下游如果数据量大且不需要实时，可以在查询时回源主库并回填缓存，避免写放大。面试里我还会提到写扩散要和业务主库解耦，避免下游故障拖垮主链路。”

```js
// 本地消息表：业务写与事件写在同一事务，之后由投递器扫描发送
async function updateProduct(product) {
  await db.transaction(async (tx) => {
    await tx.update('product').set(product).where('id = ?', product.id)
    await tx.insert('outbox').values({
      bizType: 'product',
      bizId: product.id,
      eventType: 'product.updated',
      payload: JSON.stringify(product),
      status: 'pending',
      version: product.version, // 下游按 version 去重与防乱序
    })
  })
}

// 消费者：幂等 + 版本比较 + 死信
async function handleProductUpdated(event) {
  const exists = await db.query('consumed_event', { eventId: event.id })
  if (exists) return
  if (event.version <= (await cache.getVersion(event.bizId))) return // 旧版本丢弃
  await searchIndex.upsert(event.bizId, event.payload)
  await cache.set(`product:${event.bizId}`, event.payload)
  await db.insert('consumed_event', { eventId: event.id })
}
```

> “一句话：写扩散的核心是‘让变更可追溯、可重放、不重复’，靠 binlog 或本地消息表保可靠，靠幂等和版本号保正确。”

### 如果一个大 v 的粉丝有百万，考虑怎么推送帖子给每个粉丝？

> “百万粉丝不可能给每个粉丝都写一条收件箱记录，那是百万级的写放大，任何活动都扛不住。标准答案是拉模式（读扩散）为主、写模式（写扩散）为辅的混合方案。拉模式是只存大 V 自己的帖子列表，粉丝刷信息流时再把『我关注的人』的帖子拉出来做归并，粉丝只需要记住自己关注了谁以及已读到哪里，存储成本与粉丝数无关；写模式只用在关注数很小或者大 V 粉丝活跃度极高需要强时效的场景，对这类用户才预写收件箱。工程实现上通常这样分层：一是按粉丝活跃度分桶，活跃粉丝走写扩散保证秒级触达，长尾粉丝走拉扩散靠信息流刷新时自然获取；二是把热门帖子的收件箱预生成到『粉丝收件箱 ID 列表』这种大 key 里，用 Redis 的 list/zset 分片存储，避免百万级单 key；三是写扩散必须异步化，走消息队列削峰，帖子发布只写一条 MQ 消息，消费端批量写粉丝收件箱，失败可重试并且要幂等；四是一定要有『拉取兜底』——写扩散失败或延迟时，用户拉信息流依然能通过归并拿到帖子，这就是最终一致性的保险；五是对于百万级大 V，可以把粉丝列表按 ID 哈希分桶存多份，发布时并行写多个分片。另外要处理退坑与删除，已退坑用户不再收到，写扩散时用位图判断用户是否还在粉丝关系中。”

```js
// 写扩散 + 拉扩散的混合：活跃粉丝写收件箱，长尾粉丝拉取时归并
async function publishPost(post) {
  await db.insert('post', post)

  // 粉丝关系按桶存储，便于并行消费与部分失败重试
  const buckets = await fanBucketRepo.getBucketIds(post.authorId)
  await mq.publishBatch('post.published', buckets.map((b) => ({ bucketId: b, postId: post.id })))

  // 用户拉信息流时归并：关注的作者最新帖子 + 自己收件箱
  const [followFeed, inbox] = await Promise.all([
    feedRepo.listByFollowedAuthors(userId, { cursor }),
    inboxRepo.list(userId, { cursor }),
  ])
  return mergeByTime(followFeed, inbox).slice(0, pageSize)
}
```

> “要点是：写扩散的量级必须和『粉丝活跃度』成正比而不是和粉丝总数成正比，剩下的靠拉扩散兜底。”

### 场景题：设计一个排行榜，按实时点赞量排序？

> “实时排行榜的经典答案是 Redis Sorted Set：把条目 ID 作为 member、点赞数作为 score，点赞时用 ZINCRBY 原子自增，读取时用 ZREVRANGE 取 Top N。几个设计要点：一是要做成分片，因为单个榜单的 key 在活动期间是热点，会把一个分片打满，按条目 ID 哈希或者按时间窗口拆成多个 zset，查询时再归并；二是 score 不只是点赞数，可以做成加权公式，比如点赞数乘权重加上时间衰减因子，让新帖有机会上榜，用 double 存分数要小心精度，可以把整数部分和衰减系数编码成整数再乘以固定倍率；三是内存与性能，zset 每个成员的开销不低，榜单只保留 Top N 或者只保留有分数的成员，定期把冷数据落库归档；四是实时性的取舍，如果要求‘每一秒都精确’，就用 MQ 消费点赞事件实时更新 zset 并通过 WebSocket 推送增量，如果允许秒级延迟则前端轮询；五是一致性与作弊，点赞要先去重（同一用户同一条目只计一次），并且风控识别出的异常点赞不计入榜单，榜单结果最终要与明细库对账；六是分页与游标，zset 的分页用 ZREVRANGEBYSCORE 加游标，比 offset 分页更稳定，因为分数会实时变化。”

```js
// 分片 zset + 归并取 TopN
async function addLike(redis, itemId, delta = 1) {
  const shard = hash(itemId) % SHARD_COUNT
  return redis.zincrby(`rank:like:${shard}`, delta, String(itemId))
}

async function topN(redis, n = 100) {
  const merged = new Map()
  for (let s = 0; s < SHARD_COUNT; s++) {
    const rows = await redis.zrevrange(`rank:like:${s}`, 0, n - 1, 'WITHSCORES')
    rows.forEach((row, i) => {
      const id = row[0]
      const score = Number(row[1])
      merged.set(id, (merged.get(id) ?? 0) + score)
    })
  }
  return [...merged.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
}
```

### 追问 zset 中字段如何设计，业务含义是什么？

> “Redis 的 zset 严格来说只有两个字段：member 和 score，没有『字段』概念，所以这个追问实际考察的是怎么把业务语义编码进这两个位置，以及要不要用额外的 hash 存明细。设计上有几种思路：一是纯 zset，member 存条目 ID，score 存排序依据，比如点赞数就直接存点赞数，简单高效但丢掉了业务维度，比如没法直接查这个条目的作者；二是 zset 加旁路 hash，zset 只负责排序（member=条目 ID，score=加权热度分），另建一个 hash 存 member 到业务详情的映射（作者、发布时间、封面），查询时先取 TopN 的 member 再批量 hmget 补详情，这是最常用也最灵活的方案；三是把多个维度编码进 score，比如把点赞数和相对时间衰减值打包成一个整数，高位存点赞数低位存时间分值，这样 zset 自带时间序信息，但要注意 double 的 53 位精度限制，超过安全整数范围要改用字符串或拆成两个 zset。关于业务含义要说清楚：member 的选择要唯一且稳定，用 ID 而不是标题，ID 里可以带业务前缀便于按前缀查；score 的含义要定义成『热度分』而不是『点赞数』，要说明加权公式和归一化方式，否则后续很难排查排序异常。另外还要讲清过期与清理策略、zset 内存占用估算（每个成员大致几十字节）、大 key 的拆分与合并，以及 zset 的 score 是 double 不能直接存很大的整数这类工程细节。”

```js
// 方案二：zset 负责排序 + hash 存业务详情
const RANK_KEY = 'rank:hot:daily'
const META_KEY = 'rank:hot:meta'

// 热度分 = 点赞数 * 1000 + 时间衰减分（低位放时间，保证同赞时新帖靠前）
const encodeScore = (likes, publishedAt) => {
  const days = Math.floor((Date.now() - publishedAt) / 86400000)
  const decay = Math.max(0, 1000 - days * 50)
  return likes * 1000 + decay
}

async function like(redis, itemId, likes, publishedAt) {
  await redis.zadd(RANK_KEY, encodeScore(likes, publishedAt), itemId)
  await redis.hset(META_KEY, itemId, JSON.stringify({ itemId, likes, publishedAt }))
}

async function topN(redis, n = 50) {
  const ids = await redis.zrevrange(RANK_KEY, 0, n - 1)
  const metas = await redis.hmget(META_KEY, ...ids)
  return ids.map((id, i) => ({ ...JSON.parse(metas[i] ?? '{}'), id, score: await redis.zscore(RANK_KEY, id) }))
}
```

### 场景题：小红书给每一个用户发一条通知，如何实现？

> “『给每个用户发一条通知』在千万级用户规模下，写扩散到每个用户的收件箱是彻底不可行的，所以主流方案是拉模式为主、写模式为辅的混合架构。拉模式的做法是把通知存成『事件流』：服务端只写一条通知事件（通知 ID、类型、内容、目标群体、生成时间），每个用户读的时候按『通知 ID > 我的已读位点』去增量拉取，配合一个『未读数』的计数器——未读数可以用总通知数减去已读数，或者用 Redis 计数器在用户访问时增减。为了避免每次都去数据库扫事件表，常见做法是按用户维度维护一个『用户通知位点』（读到哪个 ID 了），服务端把通知按 ID 分片递增，查询时只取用户位点之后的事件，条数天然很少。这种方案的写入成本是 O(1)，与用户数无关。写模式只用在定向且强时效的通知上，比如某个用户被作者回复了、被私信了，这类只对特定用户可见的高价值通知才写扩散到该用户的收件箱，通常是几十到几百条量级。还有第三种是『订阅式拉取』：用户关注了作者，作者发帖不产生任何用户维度的数据，粉丝刷信息流时归并作者的最新帖子，这在信息流产品里是主流。工程上还要解决：通知的优先级与分类（营销类可合并、系统类必达）、已读状态的批量更新（客户端上报最大已读 ID，服务端做幂等推进）、以及消息通道（站内信 + App Push）的分离处理——Push 由离线推送队列消费，同一条通知在多次推送间要合并，避免用户被刷屏。最后要说明一致性：站内信用最终一致，重要的资金类通知走强一致通道并单独告警。”

```js
// 拉模式：全局通知流 + 用户已读位点，未读数按位点差计算
async function listNotifications(userId, { limit = 20 } = {}) {
  const cursor = await redis.get(`notice:cursor:${userId}`) ?? '0'
  const list = await db.query(
    `SELECT id, type, content, created_at FROM notice_event
     WHERE id > ? ORDER BY id DESC LIMIT ?`,
    [Number(cursor), limit],
  )
  const total = await redis.get('notice:maxId')
  const unread = Math.max(0, Number(total) - Number(cursor))
  return { list, unread, nextCursor: list.at(-1)?.id ?? cursor }
}

// 已读位点只增不减，天然幂等
async function markRead(userId, noticeId) {
  const current = Number(await redis.get(`notice:cursor:${userId}`) ?? 0)
  if (Number(noticeId) <= current) return { ok: true }
  await redis.set(`notice:cursor:${userId}`, String(noticeId))
  return { ok: true }
}
```

> “要点：写扩散只用于定向强时效通知，全量通知用『全局事件流 + 用户位点』的拉模式，写入成本与用户数解耦。”

### 追问：用户只能看到一条 +1 信息的提示，只有点进通知才能看到内容，怎么实现？

> “这是典型的通知聚合与降噪问题：列表页只展示『有 N 条新通知』这一条聚合提示，展开后才拉取具体内容。实现上要在数据层做两段式：一份是聚合态，存在用户维度，记录『未读总数 + 最新一条的摘要 + 最新时间』，用于列表页展示；一份是明细态，存每一条具体通知，用于点开后渲染。聚合态可以用 Redis Hash 存用户的通知桶（字段是通知类型或来源 ID，value 是计数与摘要），收到通知时只做一次 HINCRBY 加计数并更新摘要元数据，读取时直接 HGETALL 拿到所有桶，列表页渲染成几条聚合项。点进详情时再按桶去查对应的明细列表，明细可以用『通知 ID + 用户 ID』的表或者按用户分片的存储查询。难点在一致性与并发：聚合计数是热点的，要用 Redis 的原子操作或 Lua 保证计数和摘要更新一致（更新摘要时用 LUA 判断计数是否从 0 变 1，只有首次才更新摘要）；明细写入与聚合更新之间不能丢事件，通常是先写明细再更新聚合，或者用 MQ 保证最终一致并配合定时对账；另外用户可能因为只读了最新一条导致中间几条没标记已读，所以已读状态要用『未读区间』或按条维护已读集合，不能简单地用一个最大 ID 覆盖。还有降噪策略：同一来源的短时间内多条通知合并成一条计数，同一类型超过阈值则折叠显示『等 12 条新通知』。”

```js
// 聚合态：Redis Hash 存通知桶，Lua 保证计数与摘要一致
const AGGREGATE_LUA = `
local field = ARGV[1]
local count = redis.call('HINCRBY', KEYS[1], field, 1)
if count == 1 then
  redis.call('HSET', KEYS[1], field .. ':summary', ARGV[2])
  redis.call('HSET', KEYS[1], field .. ':latestId', ARGV[3])
end
redis.call('HSET', KEYS[1], field .. ':ts', ARGV[4])
return count
`

async function pushNotification(userId, { type, sourceId, summary, noticeId }) {
  // 1) 先写明细，保证展开时不丢内容
  await db.insert('notice_detail', { userId, type, sourceId, summary, noticeId })
  // 2) 再更新聚合态
  const count = await redis.eval(
    AGGREGATE_LUA,
    1,
    `notice:bucket:${userId}`,
    type,
    summary,
    String(noticeId),
    String(Date.now()),
  )
  // 3) 未读总数单独计数
  await redis.incr(`notice:unread:${userId}`)
  return { count }
}

// 列表页：只读聚合态，不查明细
async function listAggregated(userId) {
  const hash = await redis.hgetall(`notice:bucket:${userId}`)
  const buckets = []
  for (const [field, value] of Object.entries(hash)) {
    if (field.endsWith(':summary')) {
      const type = field.replace(':summary', '')
      buckets.push({ type, summary: value, count: Number(hash[type] ?? 0) })
    }
  }
  return buckets
}

// 点进详情：再按桶拉明细
async function listDetail(userId, type, cursor) {
  return db.query(
    'SELECT * FROM notice_detail WHERE user_id = ? AND type = ? AND id > ? ORDER BY id DESC LIMIT 20',
    [userId, type, cursor ?? 0],
  )
}
```

### 无领导小组讨论：物料 BOM（多级无限层级树形结构、循环 BOM 风险、懒加载 / 分页）方案设计——树形数据结构设计、循环 BOM 识别与拦截、深层级性能优化、导出与异常提示、前后端接口与错误码对齐？

> “这题我按无领导小组讨论的节奏来答，先给整体结构再逐点深入。树形数据结构有三种经典选型：邻接表（parent_id 指针）、物化路径（path 存祖先路径串）、闭包表（closure 表存所有祖先-后代对）。BOM 场景我会推荐物化路径 + parent_id 双写：parent_id 让单层查询和更新最简单，path 让『查某节点整棵子树』变成一次前缀匹配（LIKE '/root/12/%'），免去递归；闭包表适合层级关系查询频繁但写放大严重，BOM 写入频繁所以不选。层级深度不设上限在业务上不现实，要设一个最大层数（如 20 层）并在写入时拦截。循环 BOM 是核心风险：节点 A 的子节点是 B，B 的子节点又是 A 就构成了环，展开时会无限递归导致栈溢出和数据错乱。识别方式有三种，写入时增量检查（沿 parent 链向上走，看是否遇到自己，O(深度)）、批量导入时全量 DFS 三色标记法（white/gray/black，遇到 gray 即成环，O(n)）、以及建图后用拓扑排序看是否有环。拦截要放在服务端写入层，返回明确错误码和成环路径，前端把成环路径高亮出来。深层级性能优化：读侧用懒加载（展开某节点时才请求它的直接子节点），配合分页（子节点过多时游标分页）；前端渲染用扁平数组 + 虚拟滚动而不是嵌套 DOM；缓存用『节点 ID + 版本』做 key；写侧避免递归更新整棵树，尽量只更新受影响节点。导出是大坑：BOM 可能几万行，不能同步生成，要做成异步任务（提交任务返回 jobId，前端轮询或 WebSocket 通知），用流式写出（Excel 用 POI 的 SXSSF 或 easyexcel，CSV 直接流式写），避免一次性加载到内存导致 OOM，同时支持按当前筛选条件导出和全量导出两种模式。异常提示要分级：BOM 循环、层级超限、引用了不存在的物料、必填属性缺失、单位不一致，每种给不同的错误码和可读文案，能定位到具体行。最后前后端接口与错误码对齐：定义一份统一的错误码枚举和错误响应结构（code、message、detail 含具体物料 ID 和路径），前后端共用一份 TS 常量或从 OpenAPI 生成，接口设计上把『结构化校验』『引用完整性校验』『循环检测』的职责在文档里写清楚，避免联调时扯皮。”

```js
// 循环 BOM 检测：DFS 三色标记，返回成环路径
function detectCycle(nodes, { idKey = 'id', parentKey = 'parentId' }) {
  const WHITE = 0, GRAY = 1, BLACK = 2
  const color = new Map()
  const parentOf = new Map()
  for (const node of nodes) {
    color.set(node[idKey], WHITE)
    parentOf.set(node[idKey], node[parentKey])
  }
  const path = []
  let cycle = null

  const visit = (id) => {
    if (cycle) return
    color.set(id, GRAY)
    path.push(id)
    const parent = parentOf.get(id)
    if (parent != null && color.has(parent)) {
      if (color.get(parent) === GRAY) {
        const index = path.indexOf(parent)
        cycle = path.slice(index).concat(parent) // 成环路径
      } else if (color.get(parent) === WHITE) {
        visit(parent)
      }
    }
    path.pop()
    color.set(id, BLACK)
  }

  for (const id of color.keys()) if (color.get(id) === WHITE) visit(id)
  return cycle
}
```

```js
// 服务端写入拦截 + 统一错误码
const BOM_ERROR = {
  CYCLE_DETECTED: 'BOM_CYCLE_DETECTED',
  MAX_DEPTH_EXCEEDED: 'BOM_MAX_DEPTH_EXCEEDED',
  MATERIAL_NOT_FOUND: 'BOM_MATERIAL_NOT_FOUND',
  DUPLICATED: 'BOM_DUPLICATED',
}

async function createBOMLine({ parentId, materialId, depth }) {
  if (depth > MAX_DEPTH) throw new BizError(BOM_ERROR.MAX_DEPTH_EXCEEDED, { depth })
  if (!(await materialRepo.exists(materialId))) {
    throw new BizError(BOM_ERROR.MATERIAL_NOT_FOUND, { materialId })
  }
  // 增量环检测：沿祖先链上溯，若遇到自身即成环
  let cursor = parentId
  const seen = new Set()
  while (cursor != null && !seen.has(cursor)) {
    if (cursor === materialId) {
      throw new BizError(BOM_ERROR.CYCLE_DETECTED, { path: [materialId, cursor] })
    }
    seen.add(cursor)
    cursor = await bomRepo.getParentId(cursor)
  }
  return bomRepo.insert({ parentId, materialId })
}

// 懒加载 + 游标分页
async function listChildren(parentId, { cursor, limit = 50 } = {}) {
  return bomRepo.listChildren(parentId, { cursor, limit })
}
```

> “总结一句：树形选型看查询模式，BOM 选物化路径 + parent_id；循环检测是硬需求，写入层拦截并给出成环路径；导出一定异步流式；错误码要结构化且前后端共用一份定义。”

### Promise 弹窗队列怎么做？谁去调度？

> “弹窗队列的核心是『把并发弹窗串行化』：多个业务同时要弹窗时，按进入顺序一个个显示，前一个关闭后再弹下一个，并且调用方要能拿到结果——所以每个弹窗任务都用 Promise 包装，resolve/reject 对应用户的确认和取消。调度者是队列本身，也就是一个全局的弹窗管理器（通常挂在应用级或路由级，提供 inject），而不是各个业务方自己来控制顺序。实现上要区分两类：模态弹窗（必须独占，同一时刻只能有一个）和轻提示（可以叠加，不进队列）。队列要提供的能力：push 返回一个 Promise、可以带优先级（高优先级插队）、支持超时自动关闭（避免某个弹窗卡住导致后面全部阻塞）、支持手动清空队列（页面跳转或路由离开时把剩余任务 reject 掉，否则会内存泄漏和悬挂的 Promise）、以及根据业务 key 去重（同一 key 的重复请求合并成一个）。关键细节：弹窗的关闭回调要保证一定被调用——用户点确认、点取消、点遮罩、按 ESC、路由跳转、组件卸载，这六条路径都要走同一个收口函数，否则队列会死锁。还要处理『弹窗中又触发弹窗』的情况：当前正在显示的弹窗里再 push 一个新弹窗，新弹窗应该排队等当前关闭，而不是立刻打断，否则会丢状态。超时和路由跳过的 reject 要带上可区分的错误码，方便调用方区分处理。”

```js
class DialogQueue {
  #queue = []
  #current = null
  #dedupe = new Map()

  push(options) {
    const { key, priority = 0, timeout = 0 } = options
    if (key && this.#dedupe.has(key)) return this.#dedupe.get(key) // 去重合并

    return new Promise((resolve, reject) => {
      const task = { options, resolve, reject, timer: null }
      this.#queue.push(task)
      if (key) this.#dedupe.set(key, task.promise)
      this.#queue.sort((a, b) => (b.options.priority ?? 0) - (a.options.priority ?? 0))
      this.#schedule()
    })
  }

  #schedule() {
    if (this.#current || this.#queue.length === 0) return
    const task = this.#queue.shift()
    this.#current = task
    if (task.options.key) this.#dedupe.delete(task.options.key)

    const settle = (result) => {
      if (!this.#current || this.#current !== task) return
      clearTimeout(task.timer)
      this.#current = null
      result()
      this.#schedule() // 关闭后推进下一个
    }
    task.options.onOpen({
      confirm: (data) => settle(() => task.resolve(data)),
      cancel: (reason) => settle(() => task.reject(reason ?? new Error('cancelled'))),
    })
    if (task.options.timeout > 0) {
      task.timer = setTimeout(() => settle(() => task.reject(new Error('DIALOG_TIMEOUT'))), task.options.timeout)
    }
  }

  clear(reason = new Error('DIALOG_QUEUE_CLEARED')) {
    const pending = this.#queue.splice(0)
    this.#dedupe.clear()
    for (const task of pending) task.reject(reason)
  }
}

export const dialogQueue = new DialogQueue()
```

> “回答要点：队列由全局管理器统一调度；每个弹窗是 Promise；关闭路径必须收口否则队列会卡死；页面离开要清空队列并 reject 掉未完成的 Promise。”

### AB 用户同时修改如何保证信息一致？即状态锁的异步过程，如果两个人同时修改，本地时间一样，但到达服务端有延迟，如何处理这个冲突？别的端已经修改了上屏怎么办？

> “这个问题的核心是『不能用本地时间做冲突判定』。客户端时钟不可信，两端时间相同只说明本地时钟一致，服务端接收顺序才是权威，所以正确做法是引入服务端版本号或序列号做乐观锁。方案是：每个可编辑实体在服务端维护一个 version 字段，客户端提交时带上自己读到时的 baseVersion，服务端用『UPDATE ... WHERE id = ? AND version = ?』做原子条件更新，受影响行数为 0 就说明期间已被别人改过，此时返回冲突而不是覆盖。这样冲突检测与本地时间完全无关，客户端时钟偏差也不影响。服务端接收顺序天然定义了『最后到达者』，但『最后到达』不一定符合业务预期，所以还要定义冲突策略：常见的是字段级合并（不同字段各自修改则自动合并，同一字段冲突则保留服务端值并返回差异让用户选择），或者整体以服务端为准并把对方的修改作为待合并草稿返回给客户端。状态锁的异步过程要澄清：前端锁只能防同一页面重复提交，真正的互斥必须落在服务端；服务端锁（Redis 分布式锁或数据库行锁）适合强互斥场景，但会引入锁超时、持锁者宕机的复杂度，一般优先用乐观锁，只有冲突代价极高（比如库存扣减）才用悲观锁加库存预扣。别的端已经修改上屏的问题属于『多端实时同步』：需要一个变更通知通道让其他端知道有新版本。常见做法是 WebSocket 或 SSE 推送变更事件，带上 version；客户端收到高于本地版本的变更时，如果本地没有未保存的编辑就直接应用覆盖；如果本地正好有未保存的编辑，就不能静默覆盖，要提示『该内容已被他人修改』并提供查看差异、合并或放弃本地修改的选项。同时要处理推送乱序和丢失——用 version 做单调校验，收到低版本直接丢弃，漏收则靠重连后拉取全量或增量补偿。离线编辑则需要本地暂存队列，重连后按 baseVersion 重放并处理冲突。”

```js
// 服务端：乐观锁，冲突检测与客户端时钟无关
async function updateWithVersion(id, patch, baseVersion) {
  const result = await db.query(
    `UPDATE entity SET data = ?, version = version + 1, updated_at = NOW()
     WHERE id = ? AND version = ?`,
    [JSON.stringify(patch), id, baseVersion],
  )
  if (result.affectedRows === 1) {
    return { ok: true, version: baseVersion + 1 }
  }
  // 版本不匹配：拉取最新数据交由客户端做字段级合并
  const latest = await db.query('SELECT data, version FROM entity WHERE id = ?', [id])
  return { ok: false, conflict: true, server: latest[0] }
}

// 客户端：字段级合并，同字段冲突交由用户决定
function mergePatch(base, local, remote) {
  const merged = { ...remote }
  const conflicts = []
  for (const key of Object.keys(local)) {
    if (JSON.stringify(local[key]) === JSON.stringify(base[key])) continue // 本地未改
    if (JSON.stringify(remote[key]) === JSON.stringify(base[key])) {
      merged[key] = local[key] // 远端未改，采用本地
    } else {
      conflicts.push(key) // 同一字段双改
    }
  }
  return { merged, conflicts }
}

// 变更推送：按 version 单调校验，丢弃乱序消息
function applyRemoteChange(state, change) {
  if (change.version <= state.version) return state // 乱序或重复，丢弃
  if (state.dirty) {
    return { ...state, pendingRemote: change, conflict: true } // 不静默覆盖本地编辑
  }
  return { ...state, data: change.data, version: change.version }
}
```

> “答题要点：本地时间不能用于定序，要用服务端 version + 条件更新；客户端锁只能防重复提交，互斥在服务端；多端已改上屏用推送加版本号，冲突时不静默覆盖而是提示合并。”

---

### 场景题：弹幕引擎和页面系统之间双向收发内容，适合使用什么设计模式？

> “这种双向、多对多的通信，我会用发布-订阅（观察者）模式：在两者之间放一个事件总线，弹幕引擎发新弹幕事件、页面系统订阅并展示，页面系统发切换直播间等控制事件、弹幕引擎订阅并响应，双方只依赖总线而不互相持有引用。如果还需要统一调度与协议转换，可以在总线之上再包一层中介者来集中管理交互规则，避免两者直接耦合。落地上要注意事件的订阅与取消订阅防止内存泄漏、高频弹幕的批量合并与节流、以及背压处理；跨线程时用消息队列而非直接回调。”

---

### 逻辑题：1000 瓶中有一瓶毒药，怎么用最少的老鼠找出是哪一瓶（二进制编码原理）？若改成 2026 瓶、或毒发时间从 24 小时缩短到 6 小时 / 观察窗口变为 48 小时，进制与最少老鼠数怎么变？

> “核心是进制编码：每只老鼠在观察窗口内的生死是一个二进制位，n 只老鼠能区分 2^n 种结果，1000 瓶需要 2^10 = 1024 > 1000，所以 10 只。做法是给瓶子编号 0~999 转成 10 位二进制，第 i 只老鼠喝下所有第 i 位为 1 的瓶子的混合样本，按哪几只死掉的位模式反查瓶号；2026 瓶同理需要 2^11 = 2048 > 2026，即 11 只。若允许多轮观察，每位就不再只有生死两种状态：24 小时毒发、48 小时窗口能看 2 轮，用三进制（不死 / 第 1 轮死 / 第 2 轮死），每位携带 log2(3) 的信息；24 小时窗口、6 小时毒发可看 4 轮，用五进制，n 位覆盖 5^n 瓶。答题关键是先说清『一只老鼠能提供几种可区分状态』，再用 k^n >= 瓶数取最小 n。”

### 用版本号（递增计数器）解决请求竞态时，如果页面一直发请求、操作无数次让计数器持续递增，会出现什么问题？超过阈值后如何维护？

> “问题出在数值上限与精度：JS Number 是 IEEE 754 双精度，安全整数只到 Number.MAX_SAFE_INTEGER（2^53-1），再往上连续 +1 会出现重复值，版本号就可能和旧版本相同，竞态判断彻底失效；即便没到上限，全局单调计数器也要长期占用，多标签页 / 多会话各自维护还会撞号，刷新后持久化还要处理旧值。维护上：超阈值改用 BigInt 或字符串存计数；更常见的做法是别用全局单调值，改成按请求或会话维度的局部序号（每次新输入重置，配 AbortController 取消旧请求），或用时间戳 + 随机串 / UUID 做版本标识；需要严格单调时由服务端下发 sequence，或 32 位回绕并只比较相对新旧；同时补上溢出告警和定期归档重置。”

## 参考来源

- [牛客网面试经验](https://www.nowcoder.com/discuss)
