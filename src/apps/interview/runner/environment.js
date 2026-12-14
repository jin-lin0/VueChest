// 仅作为文本加载到 QuickJS 中。所有回调、计时器与数据都留在虚拟机内。
globalThis.__practice = (() => {
  let time = 0
  let serial = 0
  const timers = new Map()
  const output = []
  const format = (value) => {
    if (value && typeof value === 'object') {
      try {
        return JSON.stringify(value)
      } catch {
        return String(value)
      }
    }
    return String(value)
  }
  const log = (...args) => {
    if (output.length === 100) output.push('… 已截断输出')
    if (output.length < 100) output.push(args.map(format).join(' ').slice(0, 2000))
  }
  globalThis.console = { log, info: log, warn: log, error: log, debug: log }
  const schedule =
    (repeat) =>
    (fn, delay, ...args) => {
      const ms = Math.max(0, Number(delay) || 0)
      timers.set(++serial, { at: time + ms, repeat, ms, fn, args })
      return serial
    }
  globalThis.setTimeout = schedule(false)
  globalThis.setInterval = schedule(true)
  globalThis.clearTimeout = globalThis.clearInterval = (id) => {
    timers.delete(id)
  }
  globalThis.queueMicrotask = (fn) => {
    Promise.resolve().then(fn)
  }
  globalThis.performance = { now: () => time }
  const start = Date.now()
  Date.now = () => start + time
  return {
    output,
    done: false,
    next() {
      let id
      for (const [key, value] of timers) {
        if (!id || value.at < timers.get(id).at) id = key
      }
      if (!id) return false
      const timer = timers.get(id)
      time = timer.at
      if (timer.repeat) timer.at += Math.max(1, timer.ms)
      else timers.delete(id)
      timer.fn.apply(globalThis, timer.args)
      return true
    },
    check(value) {
      Promise.resolve(value).then(
        (result) => {
          this.actual = result
          this.done = true
        },
        (error) => {
          this.failure = String(error)
          this.done = true
        },
      )
    },
  }
})()
