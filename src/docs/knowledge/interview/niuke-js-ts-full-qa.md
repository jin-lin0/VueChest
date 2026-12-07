---
group: 牛客全量答案
order: 51
---

# 牛客全量标准答案 · 一、JavaScript / TypeScript 基础

> 本文按章节逐条对应《牛客面试题库》，题目标题即匹配依据；维护时只需保证题目文本、所属文件和小节一致。

---

## 数据类型与基础概念

### JS 有哪些基本数据类型？基本类型与引用类型的区别、存储方式？开发中引用类型和基本类型各有什么需要注意的？

> “JavaScript 的基本类型有 `undefined`、`null`、`boolean`、`number`、`bigint`、`string`、`symbol`，其余属于对象，函数是可调用对象。基本类型按值表现、不可变；对象变量保存对象引用，赋值和传参会复制引用。‘栈放基本类型、堆放对象’只是常见实现模型，不是规范保证。开发中我会注意对象浅拷贝、共享修改和相等比较，跨边界数据还要做运行时校验。”

### null 与 undefined 的区别？

> “`undefined` 通常表示尚未赋值、缺少参数或属性不存在；`null` 是开发者显式表达‘没有对象值’。`typeof undefined` 是 `undefined`，而 `typeof null` 因历史兼容返回 `object`。我会在接口契约里统一空值语义，避免同时滥用两者；使用 `value == null` 可以同时判断 null 和 undefined，但其他场景优先严格相等。”

### 如何准确判断一个变量的数据类型？typeof / instanceof / Object.prototype.toString.call 的原理与区别？如何判断一个值是不是数组、是不是空对象？

> “我按目标选择工具：`typeof` 适合基本类型和函数，但 null、数组、普通对象都不够精确；`instanceof` 沿原型链判断，受跨 realm 和 `Symbol.hasInstance` 影响；`Object.prototype.toString.call` 可区分常见内置类型。数组用 `Array.isArray`。判断空普通对象，我会先确认原型符合预期，再用 `Reflect.ownKeys(obj).length === 0`，因为只用 `Object.keys` 会忽略 Symbol 和不可枚举自有属性。”

### let / const / var 的区别？变量提升（函数提升与变量提升的不同）？暂时性死区（TDZ）？为什么需要块级作用域？

> “`var` 是函数作用域，可重复声明，声明提升并初始化为 undefined；`let/const` 是块级作用域，声明也会被创建，但在初始化前处于 TDZ，访问会报错。`const` 限制绑定不能重新赋值，不代表对象内部不可变。函数声明通常整体提升，函数表达式按变量规则处理。块级作用域能限制变量生命周期，解决循环闭包和临时变量泄漏问题。”

### 为什么 var 声明的变量可以重复声明（不报错），var 声明的变量一定是全局的吗（函数作用域内的 var 与全局 var 的区别、变量提升如何造成重复声明不报错）？

> “同一作用域的多个 `var` 声明会绑定到同一个环境记录，重复声明不会创建新绑定，因此不报错；提升后相当于只声明一次。`var` 不一定是全局变量，在函数内它属于函数作用域；顶层脚本中的 `var` 可能成为全局对象属性，但 ES Module 顶层不会。赋值没有声明才可能意外创建全局属性，严格模式会直接报错。”

### == 与 === 的区别？

> “`===` 不做类型转换，类型不同直接 false；`==` 会按抽象相等算法转换，例如字符串与数字、布尔值和 nullish 有特殊规则，容易产生难读边界。业务代码我默认使用严格相等，只有 `value == null` 这种有意同时匹配 null/undefined 的场景才使用宽松相等，并通过注释或规范说明。`Object.is` 还能区分 `+0/-0`，并认为 `NaN` 等于自身。”

### Symbol 是什么？一般使用场景？

> “Symbol 是唯一的基本类型值，即使描述相同也不相等。它适合给对象增加不易冲突的属性键、定义协议钩子如 `Symbol.iterator`，或用 `Symbol.for` 在全局注册表共享标识。Symbol 属性不会被 `Object.keys` 和 JSON 序列化枚举，但并不等于私有或安全；真正的私有字段应使用 `#field` 或闭包。”

### 0.1 + 0.2 !== 0.3 的原因？精度丢失怎么解决（BigInt / 转字符串 / 第三方库）？

> “JavaScript Number 使用 IEEE 754 双精度浮点，0.1 和 0.2 的二进制表示是无限小数，舍入后相加不等于精确的 0.3。一般比较用容差；金额我会使用最小货币单位整数或 decimal 库。BigInt 只适合整数，不能直接和 Number 混算；转字符串本身不会自动解决运算精度，必须配合十进制算法。”

### 可变数据与不可变数据有什么区别？React 中为什么要用 set 方法改数据？引用类型传参要注意什么？

> “不可变更新是创建新值而不是原地修改旧对象，便于通过引用相等判断变化、时间旅行和并发渲染。React 的 state setter既通知调度器，也让框架拿到新引用；直接改旧 state 可能无法触发预期渲染并破坏快照语义。对象传参复制的是引用值，被调函数修改对象内部会影响调用方，所以我会明确所有权，必要时浅拷贝、深拷贝或冻结。”

### 数组的 map() 和 forEach() 有什么区别？forEach() 能改变数组吗（区分基本类型值 / 引用类型整体 / 引用类型内部属性三种情况）？

> “`map` 为每个元素执行回调并返回等长新数组，适合纯转换；`forEach` 返回 undefined，适合副作用且不能用普通方式 break。forEach 给参数重新赋基本值或新对象不会替换原数组元素；通过索引写入会修改数组；若元素本身是对象，修改其内部属性会影响原对象。两者都不会等待 async 回调，需要异步并发时用 map 生成 Promise 再 `Promise.all`。”

### 数组的 slice 与 splice 有什么区别？

> “`slice(start,end)` 不修改原数组，返回左闭右开的浅拷贝，也可用于字符串；`splice(start,deleteCount,...items)` 原地删除、插入或替换，并返回被删除元素。状态管理中我偏向 slice、toSpliced 等不可变 API；使用 splice 时要清楚它会改变索引和原数组，不能把它与 slice 的参数语义混淆。”

### 函数式编程思想？React 中为什么强调不可变数据？

> “函数式编程强调纯函数、不可变数据、函数组合和把函数当一等值，以减少隐式状态。React 强调不可变更新，是因为渲染把 state 当某一时刻的快照，并大量使用引用相等做更新判断。它不是要求所有代码都纯函数；网络、日志等副作用应放到 effect 或事件边界，并保证清理和可测试性。”

### JS 的面向对象与 Java 的面向对象有什么不同？为什么 JS 采用基于原型的 OOP？面向对象编程相关？

> “Java 是以类为核心的静态类型 OOP，JavaScript 是动态、基于原型的对象委托，`class` 主要是原型机制的语法封装。对象可直接以另一个对象为原型，不必先定义类，这给动态组合带来灵活性。工程上我不会争论哪种更纯粹，而会用封装控制不变量，优先组合和小接口，只有稳定的 is-a 关系才用继承。”

### 手写单例模式（含双检查锁）？手写函数柯里化 / 实现 add(1)(2) 累加？

> “JavaScript 单线程场景的单例可用模块顶层实例或闭包缓存；双检查锁主要是多线程语言优化同步开销，JS 主线程照搬没有意义，Worker 间还需共享内存和原子机制。柯里化把多参数函数转换为逐个接收参数的函数；`add(1)(2)` 可让第一次调用返回闭包保存累计值。面试手写时我会先确认终止协议，是固定参数个数、空调用还是 `valueOf/toString` 隐式取值。”

### Symbol 相关 API 以及内置 well-known 符号的用法？

> “`Symbol(desc)` 每次调用都会生成一个唯一值，`Symbol.for(key)` 在全局注册表登记可复用标识，`Symbol.keyFor` 能把注册过的 symbol 反查回键。well-known symbol 是语言内建的协议钩子：`Symbol.iterator` 让对象可被 `for...of`、解构和展开消费，`Symbol.asyncIterator` 支持 `for await`，`Symbol.toPrimitive` 接管类型转换，`Symbol.hasInstance` 决定 `instanceof` 的结果，`Symbol.toStringTag` 影响 `Object.prototype.toString` 的输出，`Symbol.species` 让子类指定派生构造器，正则相关还有 `Symbol.match/matchAll/replace/search/split`，这样自定义对象能接管字符串方法与正则行为。symbol 键不参与 `Object.keys` 和 `JSON.stringify`，要枚举得用 `Object.getOwnPropertySymbols` 或 `Reflect.ownKeys`；`Symbol` 不能隐式转字符串，会抛 TypeError，只能显式 `String(sym)`。它也不等于私有，能被反射拿到，敏感状态我用 `#field` 私有字段或闭包实现。”

### 类型隐式转换的规则是什么？字符串和数字用 == 比较时是怎么转换的？

> “隐式转换的底层是 `ToPrimitive`（优先 `Symbol.toPrimitive`，否则 `valueOf`/`toString`，Date 是例外）和 `ToNumber`/`ToString`/`ToBoolean` 三个抽象操作。`==` 走抽象相等算法：先特判 `null == undefined` 为 true，类型相同直接比较，不同则把一侧转成另一侧；数字与字符串比较时把字符串按 `ToNumber` 转成数字，所以 `'1' == 1` 为 true、`'' == 0` 为 true、`'0x10' == 16` 为 true、`'1e3' == 1000` 为 true，而 `'abc'` 转成 NaN 恒不相等；两个字符串则按字符码逐位比较，`'1' == '01'` 为 true；布尔参与比较先转 0/1。运算符还有各自规则：`+` 有一方是字符串就做拼接，`> <` 走数值转换，`===` 完全不转换。我默认只用 `===`，NaN 用 `Number.isNaN` 判断，`0` 与 `-0` 用 `Object.is` 区分，需要显式转换的地方用 `Number()`/`String()` 而不是靠隐式。”

---

### 数组的 pop、push、shift、unshift、split、join 各自的作用是什么（含数组与字符串之间的转换：join 把数组拼成字符串、split 把字符串拆成数组）？

`push/unshift` 分别向数组尾部/头部加入元素，返回新长度；`pop/shift` 分别删除并返回尾部/头部元素，空数组返回 `undefined`。这四个方法都会修改原数组。`join(separator)` 返回字符串，不修改数组；`split(separator, limit)` 是 **String 方法**，不是数组方法。[MDN 数组指南](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Indexed_collections)、[String.split](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/split)。

```js
const items = ['b', 'c']
items.push('d')       // 3；items 为 ['b', 'c', 'd']
items.unshift('a')    // 4；items 为 ['a', 'b', 'c', 'd']
const last = items.pop()   // 'd'
const first = items.shift() // 'a'
const text = items.join('|') // 'b|c'
const parts = text.split('|') // ['b', 'c']
```

注意：转换通常不保留原类型，`[1, 2].join(',').split(',')` 得到字符串数组；`null/undefined` 在 join 中变为空片段。分隔符出现在字段内时不能直接靠 split 解析 CSV。`split('')` 按 UTF-16 码元拆分，可能拆开 emoji；用户可见字符需要按字素簇处理。

## 闭包 / 原型 / this

### 什么是闭包？闭包的作用和缺点是什么？应用场景？闭包导致的内存泄漏怎么定位？

> “闭包是函数与定义时词法环境的组合，外层返回后仍可访问被引用变量。它用于私有状态、工厂函数、缓存和回调。缺点不是‘一定泄漏’，而是长生命周期监听器、定时器或缓存持有闭包，闭包又保留大对象。排查时我会比较 Heap Snapshot，看 Retainers 引用链，并在卸载时清理监听、定时器和无界缓存。”

### 闭包里被引用的外部变量，内存存放在栈上还是堆上？如果语言没有闭包机制，如何手动模拟闭包（让返回的函数仍能访问原局部变量）？

> “规范只定义闭包可观察语义，不保证变量物理上一定在堆或栈；实现通常会把逃逸环境放在可长期存活区域，也可能经优化消除。没有语言级闭包时，可以显式创建一个环境对象，把原局部变量作为字段，让返回的函数对象或回调结构保存该环境指针；这本质上是手工完成编译器的环境捕获。”

### 讲讲原型链？prototype 与 **proto** 的区别？从对象取属性的过程、原型链顶端是什么、如何判定属性在自身还是原型链上？

> “对象读属性先查自身，没有就沿内部 `[[Prototype]]` 逐层查到 null。构造函数的 `prototype` 是给实例连接的普通对象，`__proto__` 是访问 `[[Prototype]]` 的历史访问器，业务代码优先 `Object.getPrototypeOf`。普通链顶通常是 `Object.prototype`，再往上是 null。自有属性用 `Object.hasOwn` 判断，`in` 会包含原型链属性。”

### 如何实现继承（class extends / Object.create / 组合寄生式）？构造函数和普通函数的区别？new 调用时发生了什么、函数如何知道自己被 new 调用？class 如何实现多继承（手撕）？

> “现代代码用 `class extends`，底层仍建立实例与构造函数两条原型关系；ES5 可用 `Object.create(Parent.prototype)` 加父构造调用实现寄生组合继承。`new` 创建对象、连接原型、以它作为 this 调用构造器，并按返回值规则返回；函数可用 `new.target` 判断是否被 new。JS 没有类的多继承，我会用 mixin 或组合复制能力，并处理命名冲突和初始化顺序。”

### 如何确定函数中 this 的指向？call / apply / bind 的区别与手写实现？箭头函数的 this 有什么特殊之处、为什么没有 arguments？严格模式下 this 的输出有什么变化？

> “普通函数 this 由调用点决定，常见优先级是 new、显式 call/apply/bind、对象方法、默认绑定。call 逐个传参、apply 接数组式参数且立即调用，bind 返回绑定函数。箭头函数没有自己的 this、arguments、prototype 和 new.target，从词法外层捕获，因此 call 不能改它。严格模式下普通独立调用的 this 是 undefined，非严格脚本可能替换为全局对象。”

### this 指向问题（给出代码判断输出）？读代码题：var / this / 事件循环 / for 循环的 i 值？

> “读代码题我按固定顺序分析：先标出作用域和 var 提升，再看每个函数的实际调用形式决定 this，然后分同步、微任务、任务队列，最后看循环变量是共享的 var 还是每轮新绑定的 let。`for(var i...)` 的异步回调通常读到循环结束值；可用 let、IIFE 或显式传参创建每轮环境。任何输出都应逐行给出入队时机，不凭印象背答案。”

### 如何自己设计一个"类似 Babel 的语法机制"（语法解析、执行机制、底层实现）？

> “我会把类似 Babel 的机制拆成 tokenize、parse、transform、generate 四步：词法分析把字符变 token，语法分析构造 AST，遍历器按插件规则变换节点，生成器输出目标代码和 source map。若要执行，可解释 AST 或生成 JS 后交给引擎。生产实现还要处理作用域、错误位置、注释、语义保持和插件顺序，不能只用正则替换语法。”

### GC 中提到闭包，追问：已知一个闭包没有可执行的余地，怎么通过代码把闭包 GC？

> “闭包能被回收的前提是它自己不可达，所以关键是把引用它的强引用断掉，而不是销毁闭包内部结构。常见做法有几种：一是把持有闭包的变量或容器属性置空，例如 `obj.fn = null` 后闭包连同它捕获的整个词法环境一起变成不可达；二是把闭包从数组、Map、事件监听、定时器、Promise 链等引用源里移除，`clearInterval`、`removeEventListener`、`AbortController.abort` 都属于这一类；三是重构代码让闭包不再捕获大对象，把大对象作为参数显式传入而不是被闭包引用，这样即使闭包还在，其保留的堆内存也很小。要注意 const 声明的绑定不能重新赋值，需要用可变容器或 `let`。如果确实要保留闭包本身又要避免它拖住内存，可以用 `WeakRef` 弱引用加 `FinalizationRegistry` 做回收后的清理。V8 还有个细节是优化器可能把捕获的变量提升或做上下文分配共享，所以判断是否真的释放要看 Heap Snapshot 的 Retainers 链，而不是凭感觉判断。”

---

## 异步与事件循环

### 讲讲 JavaScript 的事件循环机制？宏任务和微任务的区别？各自有哪些（async/await 是否全部是微任务、messageChannel 是宏还是微）？给出一段代码问输出顺序？

> “一次任务执行到调用栈清空后，浏览器执行微任务检查点，再有机会渲染并进入下一任务。Promise reaction、`queueMicrotask` 是微任务；计时器、MessageChannel 消息和事件回调是 task。async 函数会同步执行到 await，await 后续才是微任务，并非整个 async 都是微任务。输出题我按实际入队顺序推演，还要注意微任务中新增微任务会在本轮继续清空。”

### 事件循环在没有任务时是否会持续占用 CPU（浏览器空闲调度机制）？浏览器事件从物理硬件 → 操作系统 → 浏览器进程 → JS 事件回调执行的完整链路？

> “没有任务时事件循环不会忙等占满 CPU，浏览器线程通常通过操作系统事件等待机制休眠，由定时器、I/O 或消息唤醒。物理输入先被设备和操作系统转换为事件，浏览器进程接收后做命中测试、合成/主线程路由，再把 DOM 事件任务放入对应事件循环；JS 回调只有在当前任务和微任务完成后执行，所以主线程长任务会造成输入延迟。”

### 浏览器事件循环中的"帧"概念、生命周期与阶段？requestAnimationFrame 的执行时机？requestIdleCallback 有听过吗？

> “显示器刷新形成帧预算，但事件循环任务与帧不是一一对应。浏览器通常在任务和微任务之间选择更新渲染，执行 rAF 回调、样式布局、绘制和合成；`requestAnimationFrame` 适合下一次绘制前更新动画。`requestIdleCallback` 只在剩余空闲预算内执行低优先工作且兼容性有限，必须看 deadline 并设置 timeout，不能承载关键任务。”

### JS 是单线程的，如果要处理比较重的后台任务或网络请求，它是怎么处理的？JS 引擎事件循环与 Node.js 事件循环的区别？Node.js 是单线程还是多线程？

> “JS 代码在一个 agent 线程顺序执行，但网络、文件和计时器由宿主系统及线程池处理，完成后把回调排回事件循环；CPU 重任务可交给 Web Worker/Worker Threads。Node 的事件循环由 libuv 分阶段处理 timers、poll、check 等，并有 `process.nextTick`；Node 不是整体单线程，JS 默认一条主线程，但 I/O、线程池和 Worker 都可并发。”

### setTimeout 一定在给定时间之后执行吗？浏览器计时器适合用什么数据结构（最小堆）？

> “`setTimeout(fn, d)` 只保证达到最小延迟后可被调度，实际还受当前长任务、微任务、嵌套计时器最小间隔、后台标签节流影响，不保证精确时刻。大量计时器可按到期时间放最小堆，快速取得最近到期项；也可用时间轮优化特定规模。回调执行仍要等待主线程可用。”

### Promise 解决了什么问题？Promise 状态含义与流转？Promise 链式调用原理、then 在不同情况的返回值？Promise.then 第二个参数的作用？Promise.then().catch() 写法的收益？

> “Promise 用 pending、fulfilled、rejected 表示未来结果，settled 后不可再变，解决回调难组合和错误传播问题。`.then` 总返回新 Promise：回调返回值使其 fulfilled，返回 thenable 会采用其状态，抛错则 rejected。第二参数只处理前一个 Promise 的 rejection，通常末尾 catch 能同时捕获前面回调抛错，链更清晰；但需要局部恢复时第二参数也有用途。”

### Promise 常用的静态方法（all / race / allSettled / any）区别与使用场景？Promise 相关手写题（手写 Promise 核心逻辑 / Promise.resolve）？

> “`all` 全成功才成功并按输入排序，任一拒绝就短路；`allSettled` 等全部完成；`race` 取第一个 settle；`any` 取第一个 fulfilled，全部失败给 AggregateError。它们不会自动取消其他任务。手写 Promise 的核心是状态锁定、回调队列、微任务调度和 thenable 解析过程；`Promise.resolve` 对同构 Promise 可原样返回，否则采用 thenable。”

### async / await 执行顺序？await 怎么捕获异常、try catch 能否捕获 promise 异常？async/await 与 Promise 的关系与取舍？写代码时怎么判断该用哪个？三个互不依赖的请求用 async/await 与 Promise 的区别？

> “async 函数调用同步执行到第一个 await，await 把后续放到 Promise reaction 微任务；async 总返回 Promise。try/catch 能捕获被 await 的 rejection，不能捕获启动后既不 await 也不 return 的悬空 Promise。流程表达我用 await，可组合并发用 Promise API；三个独立请求先同时创建 Promise，再 `await Promise.all`，若逐个 await 就被无意串行。”

### Generator 是什么？

> “Generator 函数调用后返回迭代器，不立即跑完整函数；`next` 执行到下一个 `yield` 并返回 `{value, done}`，下次 next 的参数会成为上一个 yield 表达式的结果。它适合惰性序列、状态机和自定义迭代协议。早期异步控制可用 generator 加执行器，但现代业务通常用 async/await，可读性更高。”

### JavaScript 中有哪些异步方法（除了 Promise）？想并发请求接口有什么办法？

> “异步来源包括回调事件、计时器、网络/I/O、事件监听、Generator 执行器、async/await、Web Worker 和流。并发请求可以先批量创建 fetch Promise 再 `Promise.all/allSettled`；数量大时用 worker pool 限并发，并配 AbortController、超时、重试和服务端限流。并发不是把所有请求一次性打满，限制要基于浏览器、网关和业务容量。”

### 给出代码判断 apply / bind 的输出（代码题）？Promise 输出顺序题 / 同步异步输出题（长代码）？

> “apply/bind 题先确认原函数是否箭头函数、是否被 new、绑定后是否作为方法调用；bind 的 this 通常不能再被 call 改写，但 new 调用绑定函数时 new 绑定优先。异步输出题则逐行记录同步输出、微任务入队和 timer 入队，注意 then 返回的新 Promise 和 await 后续。我的答案会给出时间线，而不是只报最终序列。”

---

## 内存 / 作用域 / 模块

### 作用域链？词法作用域与动态作用域的区别？

> “作用域链是当前词法环境通过 outer 引用连接到外层环境的查找链，标识符从当前向定义时外层解析。JavaScript 采用词法作用域，作用域取决于代码定义位置；动态作用域则取决于调用栈。this 是调用语义，不等同于作用域链。闭包正是函数保留定义时外层词法环境的结果。”

### 什么是执行上下文（Execution Context）？它包含哪些组成部分（变量对象 / 作用域链 / this 绑定），函数调用时执行上下文如何创建与销毁、与词法作用域的关系？

> “执行上下文是执行全局代码、函数或 eval 时的运行状态，现代规范可理解为词法环境、变量环境、Realm、this/new.target 等。函数调用时创建上下文并压入调用栈，返回后弹出；但被闭包引用的环境仍可存活。词法作用域在函数定义时决定外层环境，执行上下文在调用时创建并保存实际参数、局部绑定和 this。”

### JS 垃圾回收机制（标记清除 / 引用计数）？引用计数的缺点与循环依赖问题？哪些情况会造成内存泄漏（全局变量、定时器、闭包、DOM 引用）？

> “现代 GC 以可达性为核心，从根对象标记可达对象，再回收不可达对象；单纯引用计数无法处理循环引用。常见泄漏是意外全局、未清理监听和定时器、无界缓存、闭包保留大对象、已移除 DOM 仍被 JS 引用。定位用 Heap Snapshot、Allocation Timeline 和 Retainers 链，修复是切断无用强引用而不是手动调用 GC。”

### JS 的内存管理（新生代 / 老年代）？V8 的 GC 回收？Node.js 的 V8 GC（新生代 / 老生代）？

> “V8 利用分代假设：新对象多在新生代，通过 minor GC 快速复制/整理，存活多轮后晋升老生代；老生代用增量、并发标记和压缩等 major GC 策略。Node 同样使用 V8 堆，但还有 Buffer 等堆外内存。排查应同时看 heapUsed、external、GC pause 和分配速率，不能只调大 `--max-old-space-size` 掩盖泄漏。”

### 模块化方案（ESM / CommonJS 等）及区别？ES Module 与 CommonJS 的核心差异、为什么 Vite 默认用 ESM？模块循环引用问题与解决？

> “ESM 是语言标准，import/export 可静态分析、导入是 live binding；CommonJS 用 require/module.exports 运行时加载。Vite 开发期基于原生 ESM 按需提供模块，并预构建依赖，利于 HMR 和 Tree Shaking。循环依赖 ESM 能建立绑定但可能遇到 TDZ，CommonJS 可能得到未完成导出；解决应抽公共模块、依赖倒置或延迟访问，避免强环。”

### 全局异常捕获的方法？image 标签加载异常（后端 url 不准）如何捕获？

> “运行时脚本错误可用 `window.onerror` 或 error 事件，未处理 Promise 用 `unhandledrejection`，框架还应接自己的 error handler。资源加载错误不冒泡，需在捕获阶段监听，或给 image 单独设置 `onerror`；图片失败可替换占位图并防止替换图再次递归报错。生产监控要关联版本、路由和 source map，并脱敏采样。”

### 如何用浏览器原生方法实现订阅发布机制？如何拿到用户在某个页面的停留时间？如何监听哈希模式路由 # 之后部分的变化？

> “原生发布订阅可用 `EventTarget` + `CustomEvent`，或维护 Map<event, Set<listener>> 并返回 unsubscribe。停留时间我会在进入时记录 `performance.now`，在路由离开、visibilitychange/pagehide 时累计可见时长，最终用 `sendBeacon` 上报；beforeunload 不可靠。hash 路由监听 `hashchange`，读取 `location.hash`，初始化还要处理首次路由。”

---

## 计算机基础（JS 视角延伸）

### 数组和链表的区别？JS 数组底层是数组还是链表？

> “数组内存连续、按索引 O(1)，中间插删需搬移；链表节点分散、顺序访问 O(n)，已知节点插删 O(1) 但缓存局部性差。JS Array 是引擎优化的动态对象，不等同链表：元素通常用连续/稠密 elements backing store，出现空洞或混合类型时可能转为稀疏字典模式。具体布局是实现细节，算法选择仍按可观察复杂度。”

### 进程和线程的定义及区别？是否了解协程？多线程竞争状态的产生原因与解决（互斥锁）？

> “进程是资源和地址空间的隔离单位，线程是进程内调度执行单位并共享内存；协程是在用户态可暂停恢复的轻量任务。竞争状态来自多个执行单元在无同步下读写共享状态，结果依赖时序。可用互斥锁、信号量、原子操作、消息传递或避免共享可变状态解决，同时注意死锁和锁粒度。”

### 已经有进程了，为什么还需要线程？进程创建和上下文切换为什么比线程更重（资源开销、地址空间复制）？

> “线程让同一进程内多个执行流共享代码、堆和文件资源，通信成本低，也能利用多核；若只有进程，并发创建和 IPC 成本更高。进程切换通常要切换地址空间和更多内核资源，缓存/TLB 影响也更大；线程切换共享地址空间，状态更少。但具体成本由操作系统实现决定，线程共享也带来同步和故障隔离风险。”

### 并发（concurrency）和并行（parallelism）有什么区别？多个任务看起来同时运行时，CPU 是否真的在并行执行（单核时间片轮转 vs 多核真正同时）？

> “并发是多个任务在同一时间段交错推进，解决组织与响应问题；并行是同一时刻在多个执行单元真正运行。单核通过时间片切换能并发但不并行，多核或 GPU 才能物理并行。异步 I/O 提升并发不代表 CPU 计算并行；JS CPU 重任务要用 Worker 或多进程利用多核。”

### 举一个适合用进程隔离的场景，再举一个适合用多线程的场景（进程间隔离安全性 vs 线程间共享内存通信成本）？

> “不可信插件、浏览器标签页或需要故障隔离的服务适合进程，因为崩溃和地址空间不会直接污染宿主。图像处理、数值计算等需要频繁共享大块内存的任务适合线程，避免昂贵 IPC 拷贝。选择时在隔离性、通信成本、启动开销和共享状态复杂度间权衡，不是所有 CPU 任务都盲目开线程。”

### CPU 和 GPU 的区别，各自擅长什么任务？

> “CPU 核心少但控制逻辑强、低延迟、擅长分支和通用串行任务；GPU 有大量较简单计算单元和高带宽，适合对大量数据执行相同运算，如图形、矩阵和模型训练。GPU 不会让所有代码变快，数据搬运、分支发散和小任务启动开销可能抵消收益。前端 WebGL/WebGPU 适合并行图形与计算。”

### Node.js 的 JS 引擎是什么（V8）？Node.js 相较其他后端的优势？

> “Node.js 默认使用 V8 执行 JavaScript，并由 libuv 提供事件循环和异步 I/O。优势是 I/O 密集场景可用少量线程处理大量连接、前后端共享 JS/TS 生态、JSON 和流处理自然、开发效率高。它不是所有后端都更快：CPU 密集任务会阻塞事件循环，需要 Worker/进程或专门服务，类型安全和多线程模型也有不同权衡。”

### JS 与 C/C++ 的区别？指针与引用的区别？从写代码到程序运行经过哪些环节？静态链接是什么？

> “JS 动态类型、自动内存管理并通常由 JIT 执行；C/C++ 静态编译、可直接管理内存和指针。指针是保存地址且可做地址运算的值，引用通常是某对象的受限别名；JS 所谓引用是对象访问语义，不能做指针运算。C/C++ 从预处理、编译、汇编到链接生成程序；静态链接把所需库代码并入产物，部署简单但体积和升级成本更高。”

### 事件委托（事件代理）的理解、实现原理、优缺点？

> “事件委托利用 DOM 事件冒泡，把多个子节点监听合并到稳定祖先；回调通过 `event.target.closest(selector)` 找目标，并确认仍在容器内。优点是监听器少、动态子节点自动生效；缺点是依赖冒泡，focus 等事件和 stopPropagation 要特殊处理，复杂匹配也可能增加耦合。不是任何场景都委托，独立低频节点直接监听更清晰。”

### 栈和队列的定义和区别？

> “栈是后进先出，只在同一端做插入和删除，`push`/`pop` 均为 O(1)；队列是先进先出，队尾入队、队头出队，`enqueue`/`dequeue` 均为 O(1)，双端队列则两端都能操作。JS 里用数组 `push/pop` 天然是栈，而 `shift` 会搬移元素是 O(n)，所以做队列要用双指针加长度计数、或用链表、或用环形数组来保持摊还 O(1)。工程上，调用栈和作用域链体现栈结构，递归、深度优先搜索、括号匹配、浏览器前进后退栈都用它；任务队列、微任务队列、生产者消费者、消息中间件则是队列。栈解决的是回溯与嵌套问题，队列解决的是公平调度与缓冲问题，选错结构会直接把 O(n) 的操作放进高频路径，所以我在代码评审时会专门看队列是否用了 `shift`。”


### 进程间的通信方式有哪些？线程间的通信方式有哪些？

> “进程间因地址空间隔离，要靠内核提供的 IPC 手段：匿名管道与命名管道（单向字节流，命令行的 | 就是它）、消息队列（内核维护的消息链表，按类型收发）、共享内存（映射同一块物理内存，速度最快，但要配信号量做同步）、信号量（进程同步互斥的计数器）、信号（异步事件通知，如 SIGTERM）、socket 与 Unix 域套接字（跨主机或本机双向通信，HTTP/RPC 的底座）、mmap 内存映射（大文件读写与零拷贝）。线程在同一进程内共享地址空间，全局变量和堆直接可读，主要问题是竞争而不是传递：用互斥锁、读写锁、条件变量、信号量、事件来同步，也可用线程安全队列传任务。JS 主线程与 Worker 之间没有共享可变内存，用 postMessage 结构化克隆或 SharedArrayBuffer + Atomics；Node 的 child_process/cluster 走 IPC 通道传消息。答题时要能按速度、能否传大数据、要不要同步原语对比几种 IPC 的取舍。”

---

## 函数式与 TS

### 防抖（debounce）和节流（throttle）的区别与手写实现（含在防抖里如何终止未执行的函数）？

> “防抖是停止触发 wait 后执行，适合搜索输入；节流是在持续触发时限制最高频率，适合滚动采样。实现要明确 leading/trailing、this、参数和返回值；防抖闭包保存 timer，每次先 clear 再重设，并暴露 `cancel()` 清理未执行计时器，必要时提供 flush。动画更新我常用 requestAnimationFrame 节流。”

### TS 常用工具类型 Record / Pick / Omit / Partial / Required / Readonly 分别有什么作用？

> “`Record<K,V>` 构造键到值映射；`Pick<T,K>` 选字段，`Omit<T,K>` 排除字段；`Partial` 全部可选，`Required` 全部必填，`Readonly` 只读。它们多是映射类型，只提供编译期约束，通常只作用一层，不会在运行时裁剪、补字段或深冻结对象。接口边界仍要实际转换和校验。”

### TS 泛型介绍？keyof 等类型工具？TS 到最终 JS 的流程、Babel 原理？

> “泛型让实现复用时保留输入输出类型关系，`keyof T` 得到属性键联合，`T[K]` 取得对应值类型，`extends` 可加约束。TS 编译器解析、绑定、类型检查后擦除类型并发射 JS/声明文件；Babel 主要做语法解析、AST 转换和代码生成，可移除 TS 语法但默认不做完整类型检查。因此工程中常用 Babel/Vite 转换加 `tsc --noEmit` 或 vue-tsc 检查。”

### interface 与 type 的区别？何时用 type 何时用 interface？TS 可选与必选？如何为早期库（如 jQuery）补充类型？如何为动态 runtime 注入类型做静态检查？

> “interface 适合可扩展对象契约、支持声明合并；type 能表达联合、元组、条件和映射类型，复杂组合更灵活。可选属性用 `?`，必填为默认。旧库可安装/编写 `.d.ts`，用 `declare module`、全局声明或模块增强补类型；动态 runtime 注入只能声明静态契约，真实值仍应通过类型守卫或 schema 校验，不能靠断言伪造安全。”

### TS enum 编译成 JS 是什么（对象，key 和 value 都做索引）？

> “传统数字 enum 通常编译成同时支持 name→value 和 value→name 的对象，所以会看到正反向映射；字符串 enum 只有正向映射。`const enum` 可能内联，但跨包和 isolatedModules 有兼容风险。现代业务若只需有限字符串，我常用 `as const` 对象或字符串联合，生成代码更直观，也更容易和接口 JSON 对齐。”

### TS 装饰器？

> “装饰器是在类、方法、字段等定义阶段附加或变换行为的机制。TypeScript 需要区分新版标准装饰器语义与旧 experimentalDecorators，它们的签名、初始化时机和 metadata 生态不同。适合框架声明、依赖注入和日志等横切能力，但隐藏控制流、顺序敏感，业务代码不应滥用；回答前我会先确认项目采用哪套配置和版本。”

### TypeScript 如何绕过代码检查 / 类型断言？TS 中如何监听变量 / 属性的变化？

> “可以用类型断言、非空断言、`any`、`@ts-expect-error` 等绕过检查，但它们只影响编译器，不改变运行时值；我只在已通过外部验证或类型系统表达不了的边界使用，并优先 `unknown` 加守卫。TypeScript 本身不能监听运行时变量，监听要靠 Proxy、getter/setter、Vue 响应式或事件系统，类型只是描述这些 API。”

### TS 与 Vue3 的结合（用 Vue3 为什么可以不用 TS）？

> “Vue 3 对 TypeScript 支持良好，`<script setup lang='ts'>` 可给 props、emits、template refs 和 composable 建模，vue-tsc 还能检查模板。Vue 仍可不用 TS，因为框架运行时不依赖类型，JavaScript 项目更轻、适合原型验证；但团队和复杂项目会失去重构与契约保护。我会按规模和维护周期选择，而不是说 Vue 3 必须使用 TS。”

### 项目中如何实现 Schema 校验？

> “我倾向用 schema 作为运行时唯一事实来源，配合 TS 类型做静态提示。实践上是选 zod 这类支持从 schema 反推类型的库，把字段类型、必填、默认值、枚举、范围、正则都写在 schema 里，再导出 `z.infer` 得到类型，避免手写 interface 和校验规则两处维护而漂移。校验放在系统边界：接口响应、URL 参数、表单输入、localStorage 读取的旧数据，这些都不可信，必须在入口处 parse 一次，失败就返回结构化错误并给出字段路径，页面再映射到表单提示。数据流方向上，边界处做严格校验（可选择是否剥离多余字段、是否对未知字段报错），内部模块之间用类型保证契约，不重复校验。性能上避免在渲染循环里反复校验，用缓存或只在数据变化时校验一次；错误处理区分可恢复的业务校验错误和不可恢复的程序错误，同时要注意 schema 校验不能替代权限校验和 SQL 注入防护。”

---

## 参考来源

- [牛客网面试经验](https://www.nowcoder.com/discuss)
