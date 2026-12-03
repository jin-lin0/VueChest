---
group: 牛客全量答案
order: 54
---

# 牛客全量标准答案 · 四、网络 / 浏览器

> 本文按章节逐条对应《牛客面试题库》，题目标题即匹配依据；维护时只需保证题目文本、所属文件和小节一致。

---

## HTTP 与缓存

### HTTP 有哪些版本（1.0 / 1.1 / 2.0 / 3.0）？核心区别？HTTP/2 有什么特点（多路复用 / 二进制分帧 / 头部压缩 / Server Push）？HTTP/3 为什么更快（QUIC / UDP）？

> “我会按传输模型来比较：HTTP/1.0 默认短连接；HTTP/1.1 引入持久连接、管线化和更完整的缓存控制，但同一连接仍容易发生应用层队头阻塞；HTTP/2 把报文改为二进制帧，在一个 TCP 连接上多路复用，并支持 HPACK 头部压缩和流优先级，Server Push 虽存在但实践中收益有限且已被主流浏览器弱化。HTTP/3 把语义承载在基于 UDP 的 QUIC 上，握手更快，连接迁移更友好，而且一个流丢包不会阻塞其他流；它并不是‘UDP 天生可靠’，可靠性、拥塞控制和加密由 QUIC 实现。”

### 介绍 HTTP 强缓存与协商缓存？强缓存有什么缺点为什么还需要协商缓存？cache-control 有哪些值、与 expires 优先级谁高？协商缓存字段（ETag / If-Modified-Since / Last-Modified / If-None-Match）？启发式缓存？

> “我先看强缓存：`Cache-Control: max-age` 或 `s-maxage` 在有效期内可直接复用本地或共享缓存，不发请求；`Expires` 是绝对时间，受客户端时钟影响，和 Cache-Control 同时存在时后者优先。强缓存无法感知有效期内的资源变化，所以过期或要求校验后要走协商缓存：客户端携带 `If-None-Match` 或 `If-Modified-Since`，服务端没变化返回 304。ETag 精度更高且优先于 Last-Modified。常用指令包括 `no-store`、`no-cache`、`private`、`public`、`must-revalidate`、`immutable`。若响应没有显式新鲜度，浏览器可能依据 Last-Modified 等估算启发式缓存；生产上我会给带内容哈希的静态资源长强缓存，HTML 短缓存或协商缓存。”

### HTTP 状态码有哪些（301/302/304/401/500/502/504 等）？301 与 302 使用场景与浏览器执行区别？302 和 304 的区别？

> “我会按类别记：2xx 成功，3xx 重定向或缓存，4xx 客户端问题，5xx 服务端或网关问题。301 是永久重定向，适合域名或资源永久迁移，可能被浏览器和搜索引擎长期缓存；302 是临时重定向。历史客户端可能把 301/302 后的非 GET 请求改成 GET，要求保持方法应使用 307/308。304 不是跳转，而是协商缓存命中，响应通常没有实体。401 表示未认证，403 是已识别但无权限；500 是源站内部错误，502 是网关收到无效上游响应，504 是网关等待上游超时。”

### HTTP 报文格式？请求头字段？请求报文的 content-type 有哪些常见字段？GET 与 POST 区别（含跨域上区别）？

> “HTTP 请求由请求行、请求头、空行和可选请求体组成，响应对应状态行、响应头、空行和响应体。常见请求头有 Host、Accept、Content-Type、Authorization、Cookie、Origin、Referer、Cache-Control；常见 Content-Type 有 JSON、表单 URL 编码、multipart/form-data、text/plain 和二进制流。GET 语义是安全、幂等地读取，参数常放 URL 且更容易被缓存；POST 常用于提交或创建，数据可放请求体，但它并不天然更安全。跨域限制由同源策略和 CORS 决定，不是由 GET/POST 决定；某些简单 GET 或 POST 可免预检，最终仍要服务端允许 Origin。”

### HTTPS / TLS 加密流程？HTTPS 与 HTTP 的区别？证书验证（CA 签名）如何防止中间人攻击？为什么用对称 + 非对称两种加密结合？浏览器提示证书无效如何处理？

> “HTTPS 是 HTTP 运行在 TLS 之上。握手时客户端发送支持的版本、密码套件和随机数，服务端返回证书与密钥协商信息；客户端验证证书域名、有效期、信任链和吊销状态，再通过 ECDHE 等方式协商会话密钥，后续用对称加密保护数据并用 AEAD 校验完整性。非对称密码便于认证和安全协商，但计算成本高；对称密码适合大量数据，所以两者结合。CA 对证书签名让客户端能验证公钥确属目标域名，配合主机名校验可阻断普通中间人。证书无效时我不会让用户忽略告警，而会排查域名、时间、证书链、SNI、续期和代理劫持。”

### 浏览器缓存机制？浏览器本地存储一般用在哪些场景（localStorage / sessionStorage / cookie / IndexedDB）？cookie / localStorage / sessionStorage 的区别、大小限制？IndexedDB 与 localStorage 如何选型？跨域访问 localStorage 可以吗？

> “我按数据寿命、容量、查询方式和安全性选存储：Cookie 容量通常约 4KB，会按规则随请求发送，适合服务端会话标识；Web Storage 通常按每源 localStorage 5 MiB、sessionStorage 5 MiB 计，不能把合计额度当作 localStorage 的可用空间，写入要处理 QuotaExceededError；localStorage 同源持久保存但采用同步 API；sessionStorage 按源与标签页会话隔离，刷新保留、关闭页签结束，带 opener 的新窗口可能取得初始副本，之后彼此独立；IndexedDB 是异步、事务型数据库，适合较大的结构化数据、索引查询和离线缓存。敏感令牌优先放 Secure、HttpOnly、SameSite Cookie，避免被 XSS 直接读取。localStorage 受协议、域名、端口组成的源隔离，不能直接跨域读取；确需共享要通过受控后端、`postMessage` 或同站点方案，并验证来源。”

配额、隐私模式和驱逐政策由浏览器决定；IndexedDB 也不能替代备份。参见 [MDN 存储配额](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) 与 [sessionStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage)。

### DNS 解析前端会遇到什么问题？CDN 是什么、缓存查询步骤、怎么落地？Nginx 解决跨域时是什么角色？正向 / 反向代理区别、负载均衡、静态资源缓存？

> “DNS 把域名解析为 IP，前端会关注解析延迟、缓存、污染、切换不及时和 DNS 故障；可用 DNS 预解析、HTTPDNS 或多线路容灾，但要评估隐私和证书匹配。CDN 把静态内容缓存到边缘节点，请求经 DNS/Anycast 调度到合适节点，边缘先查缓存，未命中再回源并按缓存策略保存。Nginx 在跨域方案里常作为同源反向代理：浏览器只访问当前站点，Nginx 转发到真实 API，并可做 TLS 终止、负载均衡、压缩和缓存。正向代理代表客户端访问外部，反向代理代表服务端集群接收外部流量。”

### 点开淘宝网址发现是京东（被劫持），哪里出了问题？不进行劫持如何变回？VPN 原理？

> “输入淘宝却到了京东，我会从 URL、hosts/本机代理、浏览器扩展、DNS、路由器、运营商链路到源站跳转逐层排查；如果地址栏域名没变但内容异常，还要考虑 Service Worker、缓存或 HTTPS 被代理。常见根因是 DNS/HTTP 劫持或恶意扩展。恢复时应切换可信 DNS、清理恶意 hosts/代理/扩展和 DNS 缓存、升级路由器固件并优先使用 HTTPS/HSTS；若是企业网络则先确认合规代理配置。VPN 是在客户端与 VPN 网关之间建立加密隧道并改变路由，让流量经网关转发；它能保护本地到网关的链路，但不等于端到端匿名，也不能替代 HTTPS。”

### 计算机网络的几层协议（OSI 七层 / 五层）？各层作用、与开发相关的层？为什么要分这么多层？文件传输协议（FTP 等）有哪些？

> “OSI 七层从下到上是物理、数据链路、网络、传输、会话、表示、应用；工程中常用五层模型：物理、链路、网络、传输、应用。IP 负责寻址和路由，TCP/UDP/QUIC 负责端到端传输，HTTP、DNS、WebSocket、FTP 位于应用层。分层的价值是职责隔离、协议可替换和互操作，排障时也能按层定位。文件传输除 FTP/FTPS 外还有基于 SSH 的 SFTP、SCP，以及最常见的 HTTP/HTTPS 和对象存储协议；我会优先选择加密且易审计的 HTTPS 或 SFTP。”

### 更新代码发版之后，用户那边显示的还是旧页面，要怎么排查？（涉及哪几层缓存、如何逐层定位与解决）

> “我先确认旧的是 HTML、接口数据还是带 hash 的静态资源，再从浏览器内存/磁盘缓存、Service Worker、CDN、Nginx/反向代理、源站和多机发布版本逐层定位，结合响应头里的 Age、ETag、Cache-Control、Via 和实际资源 hash 判断命中位置。标准发布策略是 HTML 不做长期强缓存，文件名带内容 hash 的 JS/CSS 使用一年强缓存加 immutable；新 HTML 只引用新 hash，旧资源保留一段时间以支持滚动发布。紧急处理可刷新 CDN、修正代理缓存并更新 Service Worker，但不靠让所有用户手动清缓存。”

---

## 跨域与安全

### 什么是跨域？同源策略？浏览器怎么识别是否同源？常见跨域解决方案（CORS / Nginx 反向代理 / JSONP / dev proxy）？详述 CORS 具体配置？预检请求用到什么方法（OPTIONS）？跨域是否携带 cookie？src 与 href 的区别？

> “同源要求协议、主机和端口都相同；同源策略限制脚本读取跨源响应和 DOM，但并不阻止所有跨源请求发送。首选 CORS：服务端按可信白名单返回 `Access-Control-Allow-Origin`，需要凭证时再返回 `Access-Control-Allow-Credentials: true`，此时 Origin 不能是 `*`；预检 OPTIONS 还要允许方法和请求头，并可设置 Max-Age。Nginx 或开发代理通过同源转发规避浏览器跨域，JSONP 只支持 GET 且有注入风险。跨域 Fetch 默认不带凭证，需设置 credentials，服务端也要配合。`src` 表示嵌入或加载资源，`href` 表示当前文档与目标资源的关系，它们都不是任意读取跨域内容的通行证。”

### XSS 是什么、什么情况会发生、怎么防御？CSRF 是什么、怎么发生、防御办法？XSS / CSRF 怎么获取 cookie？React 原生支持转义吗？恶意注入 script 标签怎么办（CSP）？三种 XSS 如何防护？浏览器安全攻击手段与原理、如何检测脚本注入？

> “XSS 是不可信数据被浏览器当代码执行，分反射型、存储型和 DOM 型；核心防线是按输出上下文转义、避免 `innerHTML`/`eval`、富文本使用白名单净化，再用 CSP、Trusted Types 和 HttpOnly Cookie 降低后果。React 默认转义文本插值，但 `dangerouslySetInnerHTML` 仍需净化。CSRF 是攻击者借用受害者已登录的 Cookie 发起非预期请求，防御用 SameSite Cookie、CSRF Token、Origin/Referer 校验和敏感操作二次确认。XSS 可能直接读非 HttpOnly Cookie，CSRF 通常读不到 Cookie，只是让浏览器自动携带。检测上我会做 SAST/依赖扫描、CSP report、运行时监控与渗透测试。”

### 攻击者如何伪装成用户？JWT 是什么？JWT 配置了哪些字段、业内安全隐患（易被逆向解码）如何加固？为什么不用 sessionID、cookie 的安全隐患及解决？AES / RSA 区别、公私钥？单点登录（SSO）/ 小程序授权流程？

> “攻击者可通过窃取凭证、会话固定、XSS、钓鱼或重放来冒充用户。JWT 是带签名的声明载体，常见字段有 iss、sub、aud、exp、nbf、iat、jti；header 指明算法，payload 只是 Base64URL 编码而非加密，不能放秘密。加固要固定允许算法、校验签名及全部关键声明、短有效期、密钥轮换、refresh token 轮换与撤销机制，并用 HTTPS 和安全 Cookie。Session ID 便于服务端撤销，JWT 便于分布式验证，没有绝对优劣。AES 是共享密钥的对称加密，RSA 是公私钥非对称算法。SSO/小程序授权通常基于授权码：客户端拿一次性 code，后端向身份方换令牌并建立自己的会话。”

### cookie 有哪些属性？SameSite 是什么、JS 能否获取 cookie、后端想让 cookie 失效怎么实现？cookie 和 session？

> “Cookie 常见属性包括 Domain、Path、Expires/Max-Age、Secure、HttpOnly、SameSite、Priority；`__Host-` 前缀还能约束 Secure、Path=/ 且无 Domain。SameSite=Strict 最严格，Lax 允许部分顶层导航，None 用于跨站且必须配合 Secure。没有 HttpOnly 的 Cookie 可由 `document.cookie` 读取，有 HttpOnly 则只能由网络请求携带。后端让 Cookie 失效时要用相同 Domain 和 Path 设置 Max-Age=0 或过去时间。Cookie 是浏览器存储与传输机制，Session 是服务端会话状态，通常用一个不可预测的 Cookie 会话 ID 关联。”

### 接口幂等如何实现（前端防重、后端幂等、数据库幂等三层）？自动化脚本向输入框填 1000w 个手机号发验证码，前端如何防范 / 规避刷接口？如何防止用户连续点击造成多次请求、并发请求打断？

> “幂等不能只靠按钮置灰。我会分三层：前端立即禁用、节流并用 AbortController 取消过时请求；接口携带一次性 idempotency key 或业务唯一号；后端原子校验并缓存首次结果，数据库再用唯一索引、状态机条件更新或事务兜底。验证码防刷要以后端为主：按账号、手机号、IP、设备和风险画像限频，加入验证码/人机校验、黑名单、配额和告警，签名不能替代限流。并发搜索类请求用序号或取消机制只接纳最新响应，支付等关键写操作则依赖服务端幂等，前端防重只是体验层。”

### 多级故障（超时、弱网、熔断、宕机）前端如何分层降级、灰度兜底？流量高峰期后端限流、前端节流、队列削峰如何联动？前后端异步链路状态一致性等级与兜底策略？

> “我会先定义可观测的错误分级和用户可接受的一致性。前端设置连接、首字节和总超时，仅对幂等请求做带抖动的有限重试；弱网降级图片、关闭非核心实时功能，服务熔断时展示缓存、只读页或明确的稍后重试。灰度按用户或租户稳定分桶，并准备远程开关和回滚。高峰期前端防抖节流只是减噪，真正限流在网关/服务端，写入可入队削峰并返回任务 ID。异步链路用幂等键、状态机、版本号、轮询/推送和最终对账保证最终一致；金额、库存等强约束由后端事务或预占补偿保证。”

### 前端安全实践（接口加密、token 鉴权、CSP）？Prompt Injection 与越狱的区别；前端如何防止提示词注入？

> “前端安全里 HTTPS、CSP、输入输出编码、依赖治理和安全 Cookie 是基础；接口参数加密不能替代 TLS，公开前端里的密钥也不是真秘密。Token 要最小权限、短时效、可撤销并避免暴露给 XSS。Prompt Injection 是恶意输入诱导模型覆盖原指令或泄露/滥用工具，越狱更侧重绕过模型安全规则，两者有交集。前端无法单独消除注入：我会把外部内容标记为不可信数据，工具使用白名单和结构化参数，高风险动作服务端鉴权与人工确认，隔离秘密、限制出网和写权限，并记录审计；不要把隐藏系统提示词当安全边界。”

### POST 请求一定会触发预检（OPTIONS）请求吗？哪些情况下 POST 仍属于简单请求、不触发预检（如 Content-Type 为 application/x-www-form-urlencoded、multipart/form-data、text/plain）？

> “POST 不一定触发预检。跨源请求若方法是 GET、HEAD 或 POST，手动设置的请求头属于 CORS safelist，且 Content-Type 仅为 `application/x-www-form-urlencoded`、`multipart/form-data` 或 `text/plain` 并满足参数限制，就可能是简单请求，浏览器直接发送。`application/json`、Authorization、自定义头或非简单方法通常会先发 OPTIONS。简单请求只是免预检，响应仍必须有正确的 CORS 头，脚本才能读取；Cookie 是否携带还受 credentials、SameSite 和服务端允许凭证共同约束。”

### URL 参数注入 XSS 的问题：URL 里带上类似 alert、iframe 这类内容就能触发攻击，哪些标签有风险，有什么特征，怎么防护？

> “风险标签主要分三类：一是本身承载脚本或文档的，`script`、`iframe`（`srcdoc`/`javascript:` src）、`object`、`embed`、`applet`、`link`（`rel=import`）、`base`（劫持相对路径）、`meta`（`http-equiv=refresh` 跳转）；二是能挂事件处理器的，`img`、`video`、`audio`、`input`、`details`、`svg`、`marquee`、`body` 等任意元素上的 `onerror`、`onload`、`onclick`、`onfocus`、`onmouseover`；三是能触发 URL 或 JS 执行的，`a[href=javascript:...]`、`form[action=javascript:...]`、`svg[href]`、`use[xlink:href]`。可利用的共同特征是：属性值可被外部数据污染、页面把 URL 参数直接写进 DOM 属性或用 `innerHTML`/`dangerouslySetInnerHTML` 拼接、缺少输出编码、允许 `javascript:` 伪协议、上传或预览链接未校验。防护是分层做的：输入侧用白名单校验参数（只允许枚举值，拒绝 `javascript:`/`data:` 等危险 scheme，参数不落地到可执行上下文）；输出侧按上下文编码，HTML 文本用实体转义、URL 用 `encodeURIComponent` 且校验协议、属性值一律加引号并转义；渲染侧禁止 `innerHTML` 注入未净化内容，富文本用 DOMPurify 之类白名单净化并配置允许的标签与属性白名单；策略侧加 CSP（`script-src` 白名单、禁用 `unsafe-inline`、`object-src 'none'`、`frame-src` 受限），配合 Trusted Types 从类型层面禁止不安全赋值，另外对分享出去的链接要校验落地页参数是否可被脚本执行。”

### div 标签本身看起来没问题，它和 on 类事件属性是什么关系，为什么会产生 XSS 风险？

> “`div` 确实不是可执行标签，但它只是承载容器的元素，风险来自 `on*` 事件属性这条通用能力：HTML 解析器把 `onerror`、`onload`、`onclick`、`onfocus`、`onmouseover` 这类属性注册成事件处理器，只要值是合法脚本字符串，就会在事件触发时执行，等价于内联脚本。所以 `<div onclick="alert(1)">` 只是把脚本换了个宿主，`onclick` 与标签语义无关，`div` 能挂、`img` 也能挂，而 `script` 标签本身才是直接执行。真正决定风险大小的三点是：一，属性值是否能被外部数据拼接进 DOM，字符串拼接的 `innerHTML`、`setAttribute('onclick', ...)`、模板字符串插值都会把不可信内容变成可执行代码；二是事件是否无需交互即可触发，`onerror`、`onload`、`onfocus`（配合 autofocus）、`onmouseover` 加上 `autofocus` 就能在用户毫无感知时执行，DOM 型 XSS 还会因为 `location.hash`、`document.referrer`、历史记录等来源注入；三，是否被 `innerHTML` 解析，浏览器解析 innerHTML 时同样会为 `on*` 建立处理器，而 `textContent` 只会当纯文本。防护上：优先用 `addEventListener` 绑定而不是内联属性，配合 CSP 的 `script-src` 去掉 `unsafe-inline` 彻底禁掉内联处理器；必须拼接时用 DOMPurify 白名单净化并显式移除事件属性；渲染层区分文本与 HTML 上下文，`textContent` 与模板插值默认转义，URL 参数只做白名单映射到已知的相对路径；再补上 CSP、HttpOnly Cookie 与依赖治理，让一次注入拿不到凭证。”

---

## 实时通信与流式

### WebSocket 的完整流程和底层原理？和 SSE 的区别？心跳保活和断线重连（指数退避）怎么实现？还有哪些全双工协议？用 WebSocket 还是 SSE（为什么 AI 对话优先用 SSE 而非轮询 / WebSocket、文本流式输出选 SSE、语音转写选 WebSocket）？SSE 与 HTTP streamable 的区别？SSE 不支持 fetch 为什么不用 fetch-eventsource？

> “WebSocket 先用 HTTP Upgrade 握手，成功后在一条 TCP 连接上以帧双向通信；SSE 是服务端通过 `text/event-stream` 在 HTTP 长连接上单向推送文本事件。AI 文本生成通常只有服务端持续下发，SSE 语义简单、可穿过普通 HTTP 基础设施并支持事件 ID；语音实时上传下载需要双向、低开销帧，更适合 WebSocket 或 WebRTC。心跳用于发现半开连接，重连采用带抖动的指数退避并设置上限。需要纠正的是：原生 EventSource 不能自定义请求头或 POST，但 Fetch 可以读取流；`fetch-event-source` 是为补足这些限制的库。MCP 的 Streamable HTTP 是一套可同时使用普通响应与可选 SSE 的传输约定，不等同于裸 SSE。”

### SSE 原理？SSE 连接过程、前端如何流式响应？断连重连、指数退避、断点续传补丢失文本怎么实现？后端什么时候推送、前端断连怎么处理？大模型返回中断如何处理（断点续传 / 重连）？

> “服务端设置 `Content-Type: text/event-stream`，按 `event`、`id`、`data` 字段和空行持续写入并及时 flush；浏览器 EventSource 解析事件，或用 Fetch 的 ReadableStream 增量解码。重连时我保存最后确认的 event ID，客户端用 `Last-Event-ID` 或业务游标续传，服务端保留短期事件日志并去重；只靠把间隔文本拼起来不能保证不丢。指数退避要加随机抖动、上限和最大次数，超时或鉴权失败要分类处理。LLM 中断时把消息状态标成 stopped/failed，已持久化的 token 或事件可恢复，否则明确重新生成，不能假装无损续写。”

### 打字机逐字输出怎么实现？后端一直吐数据如何保证前端不卡（Web Worker 释放计算线程）？流式场景下 Markdown 表格如何判断"完整解析"再一次性渲染、HTML 标签流式缓冲区处理？前端接收流式数据的方式（服务端 yield、前端增量渲染、处理中断 / 重连 / 超时）？

> “我把网络接收、协议解析、内容聚合和 UI 刷新解耦。字节流先用 TextDecoder 的 stream 模式处理跨 chunk 字符，再解析 SSE/NDJSON 边界；token 写入缓冲区，以 `requestAnimationFrame` 或 30～50ms 批量更新，打字机只是消费缓冲区，不对每个 token 触发重渲染。重 Markdown 解析可放 Web Worker，但 DOM 更新仍在主线程。代码围栏、HTML 标签和表格需要维护增量解析状态；未闭合表格可先作为纯文本或缓冲到完整行，再局部替换。配合 AbortController、超时、游标重连和虚拟列表，才能在长回答下保持流畅。”

### 文本流式输出选用 SSE、语音转写选用 WebSocket 的原因？乐观更新如何实现？

> “文本生成主要是服务器到客户端的有序单向流，SSE 基于 HTTP、实现和代理兼容性较好，还自带事件 ID/重连语义；语音转写要持续上传音频帧并接收部分结果，是双向低延迟场景，因此 WebSocket 或 WebRTC 更合适。乐观更新是先在本地插入带临时 ID 和 pending 状态的数据，再发请求；成功后用服务端版本替换，失败则回滚或标记可重试。并发时要用客户端 mutation ID、版本号和幂等键，避免晚到响应覆盖新状态。”

### 用户点击"停止生成"，后端如何立即终止 LLM 推理？多轮对话 + 流式输出如何保证消息不乱序、上下文不丢失？跨服务流式透传（gRPC streaming / HTTP2 SSE）？

> “点击停止时，前端用 AbortController 关闭读取并向后端发送包含 generationId 的取消指令；后端维护请求到任务的映射，传播 cancellation token 到模型 SDK 或推理服务，并尽力取消尚未完成的下游任务，不能只断开前端连接；取消是否被供应商接受、已处理 token 如何收费，要以供应商协议为准，客户端 abort 不保证停止所有计算或不计费。每轮消息使用 conversationId、messageId、parentId、sequence 和 generationId，服务端先持久化状态，再按序推送带事件 ID 的增量，客户端去重且只更新对应消息。跨服务用支持背压和取消传播的 gRPC streaming 或 HTTP 流式转发，并贯穿 trace ID；重试必须有幂等语义。”

### 轮询、长轮询、SSE、WebSocket 的区别？

> “轮询是客户端按固定间隔发普通 HTTP 请求，服务器立刻返回，服务端无状态、实现最简单，但存在请求浪费、延迟等于间隔加上 RTT、并发时请求量随用户数线性放大。轮询的改良是缩短间隔加 `ETag`/`If-None-Match` 做 304，只减少传输不减少请求。长轮询是请求挂起，服务端有数据或超时才返回，客户端收到后立即再挂，服务器不再空转，但每次请求要占用一个连接和线程，经过多层代理容易被超时切断，且需要维护会话与超时重连策略。SSE 走 HTTP，`text/event-stream` 服务端单向持续推送，浏览器 `EventSource` 自带断线重连和 `Last-Event-ID` 断点续传，天然能穿过 CDN、网关和普通鉴权体系，但只能服务端到客户端、不能自定义请求头（`fetch-event-source` 可以）。WebSocket 通过 HTTP Upgrade 握手后建立全双工长连接，帧级传输、开销小、延迟低，适合双向高频交互，代价是要自己实现心跳保活、指数退避重连、消息顺序与丢包补偿，运维上还要处理网关透传、负载均衡和连接数限制。选型上：单向、低频、文本流式选 SSE；双向、高频、实时协同选 WebSocket；只需简单轮询更新且基础设施受限才用轮询。”

### WebSocket 消息乱序、丢失如何处理？

> “先分清 TCP 层和业务层：WebSocket 基于 TCP，同一条连接内 TCP 保证按序可靠交付，浏览器收到的字节流不会自己乱序；所谓乱序通常是业务层造成的——多个并发任务（如并行请求、多个订阅源）把结果写入同一个发送队列，异步回调完成顺序与逻辑顺序不一致；或者客户端有多个连接、多个房间消息交错到达。丢失更多是连接中断未送达，此时需要重连补齐而不是重发。我的做法是协议层自己加序号：每条消息带单调递增的 seq 或唯一 messageId，服务端按业务顺序写帧，客户端按 seq 排序后渲染，遇到空洞则挂起重试而不是直接跳过，必要时用重排缓冲区等待后续消息补位。幂等侧用 messageId 去重，客户端维护已处理的 ID 集合，重复消息直接丢弃。对于连接级丢失，靠心跳（ping/pong 或应用层 ping）检测半开连接，断线后带 lastSeq 重连，服务端保存消息日志或按游标补发差量；同时在客户端保留未确认消息队列，重连后重发并用 ack 机制确认，配合幂等键避免服务端重复执行。传输层之外，还要限制单条消息大小、分批发送大 payload，并对发送队列做背压控制，避免弱网下缓冲区无限膨胀。”

### 为什么使用 SSE？并行推送机制怎么实现？

> “选 SSE 的理由主要是单向够用且运维成本低：AI 对话、通知、任务进度这类场景只需要服务端到客户端持续下发，SSE 直接复用现有 HTTP 基础设施，能穿过 CDN、Nginx 和鉴权中间件，浏览器原生 `EventSource` 自带重连和续传语义，也便于用 HTTP 状态码和日志体系观测。相比 WebSocket，SSE 少一套握手与心跳协议，更容易被网关和代理正确配置；相比轮询，它没有空请求浪费。并行推送有几种做法：一是单连接多路复用，服务端按 `event:` 字段区分事件类型或用 payload 里的 type 字段，前端用一个订阅中心把事件分发到各自的处理器，这依赖 HTTP/2 或同一连接内的顺序保证，是最省资源的方式；二是每路任务一个独立流，用 `fetch` 加 `ReadableStream` 为不同会话或不同模型并行开流，前端各自消费再汇总到对应的消息气泡，适合多会话并行生成；三是队列加背压，服务端内部并行计算，写入有界队列并按序 flush，避免慢消费者撑爆内存。工程上还要注意浏览器对同一域名 HTTP/1.1 连接数有限制，需要真并行就得配合 HTTP/2；token 不能放在自定义头（原生 EventSource 不支持）时可用 Cookie 或 `fetch-event-source` 走 POST；大 payload 要分片并带序号，断线重连按 `Last-Event-ID` 补齐。”

---

## 其他

### TCP 和 UDP 的区别？TCP 如何实现可靠性传输（拥塞控制、慢启动）？TCP 三次握手、四次挥手，为什么需要三次握手？最后一次 ack 丢失怎么办？TCP 粘包？游戏模块一般用什么协议？

> “TCP 面向连接、提供有序可靠字节流，UDP 无连接、保留报文边界且不保证到达或顺序。TCP 通过序号、确认、超时重传、滑动窗口、流量控制和拥塞控制保证可靠性；慢启动让拥塞窗口从较小值逐步增长。三次握手让双方确认收发能力并同步初始序号，四次挥手是因为两个方向要分别关闭。最后 ACK 丢失时服务端会重传 FIN，客户端在 TIME_WAIT 内再次 ACK。TCP 本身没有消息边界，所谓粘包要靠长度前缀、分隔符或固定长度协议处理。竞技游戏常用 UDP/QUIC 并按业务自定义可靠性，登录和交易仍可能用 TCP/HTTPS。”

### XMLHttpRequest（XHR）的 readyState 有哪些状态码？fetch vs XHR / Ajax 应用场景？ajax 底层原理？

> “XHR 的 readyState 依次是 0 UNSENT、1 OPENED、2 HEADERS_RECEIVED、3 LOADING、4 DONE，最终成功与否还要看 HTTP status。Ajax 是无需整页刷新地异步请求并局部更新页面的模式，早期通常由 XHR 实现。Fetch 基于 Promise，接口更简洁，原生支持 Request/Response、流和 AbortController，但 HTTP 4xx/5xx 不会自动 reject，需要手动判断 `response.ok`；上传进度、某些老环境和细粒度事件监听仍可选择 XHR。二者最终都通过浏览器网络栈发送 HTTP，并受同源策略和 CORS 约束。”

### CDN 怎么做？静态资源（JS/CSS/图片）如何处理？hash 强缓存策略？CDN 与 COS 等对象存储的优势对比？

> “我会把 JS、CSS、字体和图片构建为内容哈希文件，上传对象存储作为可靠源站，再由 CDN 做边缘缓存和就近分发；响应设置长期 `Cache-Control: public, max-age=31536000, immutable`，HTML 保持短缓存并只引用新 hash。CDN 的优势是全球节点、协议优化、回源保护和带宽抗峰值，对象存储的优势是低成本、高持久性和简单的源数据管理，两者通常组合而非二选一。发布要原子化、旧资源延迟删除，并处理跨域、字体 MIME、压缩、图片格式和缓存刷新。”

### 从输入 URL 到页面展示的完整过程（含三次握手/四次挥手、具体重排重绘例子）？浏览器事件从硬件 → 操作系统 → 浏览器进程 → JS 回调的完整链路？

> “输入 URL 后先解析地址，检查 HSTS/缓存/Service Worker，进行 DNS 解析，再建立 TCP 和 TLS 或直接建立 QUIC；发送 HTTP 请求，经 CDN/网关到服务端，收到 HTML 后预加载扫描器和解析器发现资源，构建 DOM、CSSOM、渲染树，完成布局、绘制、分层与合成。读取布局后立即修改样式可能触发强制同步布局；改变宽高会重排并通常重绘，transform/opacity 常可只合成。关闭 TCP 时常见四次挥手。输入事件则由硬件中断到操作系统事件队列，再到浏览器进程命中页面，转发渲染进程做命中测试和分发，最终进入 JS 任务队列执行监听器并触发更新。”

### 浏览器有哪些进程？进程和线程的区别？浏览器渲染进程 / 渲染原理？

> “现代浏览器通常有 Browser 主进程、每站点或页面的渲染进程、网络进程、GPU 进程以及扩展/工具进程。进程拥有独立地址空间、隔离更强但通信成本高；线程共享进程内存、切换更轻但要处理并发安全。渲染进程中主线程负责 HTML/CSS 解析、样式、布局和大部分 JS，合成线程与光栅线程协作生成图块，GPU 进程负责提交显示。多进程架构提升稳定性和安全隔离，代价是内存和 IPC；长 JS 会阻塞同一渲染主线程，所以要拆任务或用 Worker。”

### 客户端服务器重连的策略？实时音频通话跟大模型交互，期间的时延怎么控制？

> “重连策略先区分离线、鉴权失败、服务端限流和瞬时网络错误；只对可恢复错误采用带随机抖动的指数退避，设置最大间隔、最大次数和总时限，网络恢复或页面可见时再触发，并携带会话游标去重补偿。实时音频时延要拆成采集、编码、上行、推理、合成、下行和播放逐段监控；使用流式 ASR/LLM/TTS、较小但不过度的音频帧、WebRTC/WebSocket、就近节点、连接预热和及时打断，配合 jitter buffer、VAD 与自适应码率。不能只追求最低缓冲，否则抖动会让体验更差。”

### 微信登录 / 二维码扫码登录怎么实现的？介绍流程？PC 端怎么感知登录状态并跳转？

> “二维码里通常是短时、一次性的登录会话标识，不直接放长期凭证。PC 创建二维码会话并通过 SSE/WebSocket、长轮询或带退避的轮询等待状态；手机扫码后先展示待确认信息，用户确认时手机端携带自身登录态向服务端授权该会话。服务端把状态从待扫码更新为已扫码、已确认或过期，并签发只给 PC 的一次性交换码；PC 收到确认后换取自己的安全会话并跳转。整个流程要绑定客户端、短过期、防重放、扫码与确认分离，并避免在 URL 暴露 token。”

### 大文件分片上传如何实现？秒传、断点续传（基于 HTTP Range）、进度同步？切片用的什么 API？弱网怎么办？前端如何显示上传进度？大文件拆分上传、断线重连如何实现重传？

> “前端用 File/Blob 的 `slice` 按固定或自适应大小切片，可在 Worker 中计算文件指纹；先向服务端初始化上传，获取 uploadId 和已存在分片列表。各分片带索引、大小和校验值并限制并发上传，失败做指数退避重试；服务端按唯一键幂等落盘，全部完成后校验并合并。秒传本质是服务端确认相同内容已存在，不能只信前端 hash。进度按已确认字节加当前分片进度汇总，状态持久化后可断点续传。HTTP Range 主要用于范围下载；上传续传常由分片协议或 tus/S3 multipart 实现，不能笼统说都靠 Range。”

### 音视频通话：怎么实现码率自适应调整、怎么判断网卡调整码率、交换媒体信息的安全问题？视频编码 H264 与 H265 的区别？

> “实时音视频通常通过 WebRTC 的带宽估计观察丢包、RTT、抖动、接收反馈和队列延迟，动态调整发送码率、分辨率、帧率和编码层；网络恶化时先保音频，再降视频层级，恢复时渐进上调，避免频繁震荡。媒体协商的 SDP/ICE 信令要经鉴权和完整性保护，媒体用 DTLS-SRTP 加密，TURN 凭证短时化并限制房间权限。H.265 在相近画质下通常比 H.264 更省码率，但编码复杂度、授权和浏览器兼容性更差；Web 场景不能只看压缩率，还要看硬件解码与端到端支持。”

### 跨端开发框架（React Native / 小程序 / 公众号）了解？WebAssembly 电子签章 / 跨语言交互（与原生接口）？

> “React Native 用 JS/React 描述原生组件，通过新架构的 JSI 等机制与原生能力交互；小程序运行在平台提供的双线程或多层运行环境，受平台组件和 API 约束；公众号 H5 本质仍是 WebView 页面，通过 JS SDK 获取微信能力。WebAssembly 适合把 C/C++/Rust 的计算密集逻辑编译到浏览器沙箱运行，例如签章图像或密码学处理，但 DOM 和系统能力仍要经 JS 或宿主导入函数调用。选型时我会比较性能、包体、生态、审核、热更新和原生能力，不把跨端理解为零平台适配。”

### JSBridge 是什么、有了解吗？H5 / WebView 与 Native 之间如何互相通信（协议约定、调用与回调机制）？

> “JSBridge 是 WebView 中 JavaScript 与 Native 的受控消息通道。JS 调原生时通常发送包含 method、params、callbackId 的结构化消息，iOS 可用 WKScriptMessageHandler，Android 可用 WebMessage 或谨慎封装的接口；Native 完成后按 callbackId 回传结果。Native 调 JS 则通过消息事件或在主线程执行受控脚本。协议需要版本、超时、错误码、序列化和生命周期管理，安全上必须白名单方法、校验页面来源与参数、限制敏感权限，避免把任意反射或 `eval` 暴露给不可信 H5。”

### WebView 加载慢 / 白屏怎么优化（预加载 / 离线包 / 资源缓存 / 内核复用等）？App 新增蓝牙与硬件连接后，硬件广播的信息前端页面怎么接收与展示？

> “WebView 白屏我会先用分段指标定位是容器创建、DNS/TLS、HTML 首包、资源下载还是 JS 渲染慢。优化手段包括复用或预热 WebView 内核、预连接、骨架屏、本地离线包与增量更新、静态资源缓存、关键资源内联/预加载、减少首屏 JS，并设计离线包签名、版本回滚和缓存失效。蓝牙等硬件能力应由 Native 层申请权限、扫描和解析广播，再通过安全 JSBridge 或事件通道向 H5 推送结构化状态；前端做去重、节流、连接状态机和异常提示，不直接假设浏览器 API 在所有 App 容器可用。”

### 有没有做过响应拦截器和请求拦截器（请求拦截 / 响应拦截分别能做什么：统一鉴权、错误处理、取消重复请求）？

> “做过，通常在 axios 实例上挂 `interceptors.request.use` 和 `interceptors.response.use`。请求拦截器负责发出前的加工：注入 Authorization 与租户、语言等公共头，统一 baseURL 与超时，把 params 做序列化与脱敏日志，附加请求 id 或幂等键，并在 `pending` 队列里做并发去重——同一 key 的重复请求直接复用已有 Promise 或用 AbortController 取消前一个，避免搜索联想、tab 切换这类场景的竞态与资源浪费。响应拦截器负责拿到结果后的统一处理：把业务 code 归一化成成功或异常，401/403 触发刷新 token 或跳登录，token 刷新期间要挂起后续请求并保证只发一次刷新请求，5xx 与网络异常统一转成可识别的错误对象方便上报，必要时对幂等的 GET 做有限重试并带上退避。另外用 `AbortController` 在路由切换、组件卸载、重复提交时取消在途请求，实现真正的请求取消。拦截器里不要吞异常，也不要在里面写业务渲染逻辑，否则调试会很难；跨域时注意预检请求不携带业务头。”

### MQTT 讲一下？

> “MQTT 是面向低带宽、不稳定网络和海量设备的发布/订阅消息协议，模型是 broker 中转：客户端连接 broker，用 topic 发布或订阅，broker 按 topic 把消息扇出给订阅者。它工作在 TCP 之上，特点包括极小的报文头、二进制报文、QoS 三档（0 至多一次、1 至少一次、2 恰好一次）、keepAlive 心跳与遗嘱消息（客户端异常离线时由 broker 代发）、会话保持与 QoS 2 的消息队列，还有共享订阅和主题通配符（`+`、`#`）。Web 端通常用 MQTT over WebSocket（`mqtt.js`，走 `ws://`/`wss://`），浏览器无法直接用原生 TCP，所以 WebSocket 承载是标准做法，鉴权用 CONNECT 包里的 username/password 或 token，注意不要把凭据放在 URL 里并强制 wss。前端落地上我会关注：连接状态机与指数退避重连、订阅在重连后重新订阅、消息去重与 QoS 1 的重复投递、只关心 payload 时用二进制解码减少体积、用 `retain` 做状态同步。选型上，如果场景需要 Broker 中转、海量设备、离线消息和 QoS 保证，MQTT 合适；如果只是单向文本推送，SSE 更轻；如果需要全双工低延迟，WebSocket 更直接。”

### 了解视频流技术吗？

> “了解。视频流的完整链路是采集、编码、封装、传输、分发和播放。协议上直播常用 RTMP/HTTP-FLV（推流到流媒体服务器，再由 CDN 分发），点播常用 HLS（`.m3u8` + 分片）和 DASH（MPD 分片），低延迟直播会用 WebRTC 或 SRT，低延迟 HLS 通过切片时长和 part 传输来压缩延迟。前端播放侧：HLS 在 Safari 上原生支持 `<video>`，Chrome 需要 `hls.js`（用 MSE 喂给 video）或直接用 flv.js 播 flv；WebRTC 用 `RTCPeerConnection` 收流，延迟最低但需要信令服务、STUN/TURN 和 WebRTC 服务端。工程难点在于自适应码率与清晰度切换、首帧与首包时间、弱网下的缓冲策略、卡顿时回退到低码率、多码率切换点的对齐、鉴权（带 token 的 m3u8 或 Referer 校验）、CORS 头配置，以及错误监控与埋点。流媒体指标上我会关注首帧时间、卡顿率、播放失败率、平均码率切换次数。另外要清楚编解码与 DRM 的边界：加密（如 Widevine/ FairPlay）需要授权服务器，前端只负责播放器和许可证获取，服务器转码与切片不属于前端职责。”

### 发起请求后，如何实现请求取消？除了 AbortController，还有哪些取消请求的方案？

> “首选 `AbortController`：`fetch` 传 `signal`，配合 `AbortSignal.timeout()` 做超时、`AbortSignal.any()` 合并多个取消源；axios 新版也支持 `signal`（老版本用 CancelToken），XHR 用 `xhr.abort()`。axios 里还可以在拦截器里为每个请求生成 key，用 `abort` 取消同 key 的前一个请求，或直接复用同一 Promise 实现去重。除信号之外还有几类方案：一是逻辑取消，请求照发但用请求序号或 `latest` 标记丢弃过期响应，这在搜索联想场景很常见，因为服务端已经收到了，节省不了服务端资源；二是忽略型取消，组件卸载后不再 setState，用 `isMounted` 标记或 hook 的 cleanup；三是节流防抖与合并，把高频请求合并成一次，从源头减少并发；四是服务端取消，前端断开后由服务端感知并中止下游任务（如把取消信号透传给推理服务），能真正释放算力；五是超时兜底，`Promise.race` 加定时器强制 reject。实际工程里通常组合使用：能真取消的就 abort，只在渲染层避免竞态的用序号标记，同时统一在路由切换和组件卸载时批量取消在途请求。”

### 项目同时包含 Web 端与 App 内嵌 H5，哪些功能可以复用，哪些无法复用？

> “能复用的主要是纯前端、与宿主无关的部分：业务逻辑层与工具函数、请求层与接口约定、状态管理方案、组件库与设计 token（同一套 UI 规范）、路由与页面结构、埋点与错误监控上报、构建产物与 CDN 静态资源策略、国际化文案与主题体系。难以直接复用的是强依赖宿主能力的部分：登录态与鉴权（App 内嵌 H5 常用 JSBridge 拿原生 token 或走原生 OAuth，Web 用 Cookie/localStorage）、支付（原生支付、鉴权、回调）、推送与后台能力、分享、扫码、定位、相机与相册、剪贴板与文件读写、下载与安装包能力、Biometric 登录、设备信息与权限弹窗，还有 App 的返回键行为、多任务与生命周期、WebView 的 UA 与内核版本差异。工程做法是抽象一层平台适配层：把差异能力定义成接口（如 `platform.pay()`、`platform.auth()`），Web 实现走标准 API 并降级，App 实现走 JSBridge，运行时用 `isNative` 或 UA 能力探测选择分支，并对未支持的平台给出明确降级提示而不是静默失败。另外要注意安全：JSBridge 暴露的方法要白名单校验、参数校验、来源校验，不接受任意 eval 式调用。”

### 如果先完成 Web 端功能，后续需要在 App 内嵌 H5 中接入该能力，部分能力依赖 App 原生接口，如何实现多平台高效迭代、协同上线？

> “核心是先把能力抽象成平台无关的接口，再分别落地实现，而不是把原生调用散落在业务代码里。第一步定义契约：把原生能力抽象为 `PlatformAdapter` 或统一的能力检测层（如 `can('payment')`），定义输入输出、错误码和回调语义，Web 端先用浏览器实现或 mock 跑通流程，让 Web 版可以独立上线。第二步服务端配合：把与端能力相关的配置（灰度开关、最低 App 版本、路由规则）下发到服务端或配置中心，H5 启动时拉取，避免为端差异发多个前端版本。第三步能力探测与降级：运行时检测宿主是否支持某能力，不支持时走 Web 降级路径或提示升级 App，页面不能让用户在无能力的环境里卡死。第四步协同上线：Web 与 App 用同一套埋点和错误上报口径，H5 资源按版本号发布到 CDN，App 通过内置 WebView 加载线上版本或内置离线包，配合最低版本门槛做灰度；发版节奏上让 Web 先上验证业务逻辑，App 侧只需接入适配层代码，Native 能力未就绪时用开关关闭入口。第五步质量保障：为 JSBridge 建立 mock 服务和契约测试，Native 与 H5 联调用统一用例覆盖；关键是要有版本矩阵表，明确哪些 App 版本支持哪些能力，避免出现线上才发现能力缺失。”

### API 从发送到响应分别有哪些时间（耗时环节）？

> “一次 API 调用可以拆成若干可测量的阶段：排队与调度（浏览器连接池排队、代理或服务端负载均衡排队）、DNS 解析、TCP 连接建立、TLS 握手（证书校验、密钥协商，TLS 1.3 更快且支持会话恢复）、请求发出、服务端处理（网关、业务逻辑、缓存、DB、第三方依赖）、首字节到达、响应体下载、以及浏览器解析与渲染。工具上用 DevTools Network 面板看 Timing 瀑布，对应 `PerformanceResourceTiming` 的 `domainLookupStart/End`、`connectStart/End`、`secureConnectionStart`、`requestStart`、`responseStart/End`，以及 TTFB 和 Content Download；页面级还要看 FCP、LCP、INP、CLS 和 DOMContentLoaded。优化上，前端侧能做的是减少请求数（合并接口、预取）、DNS 预解析或 `preconnect`、HTTP/2 多路复用、启用压缩、缓存策略与 CDN 边缘命中、合理设置超时与并发上限；服务端侧是缓存、DB 索引、拆分慢依赖、异步化非关键逻辑；渲染侧要拆分长任务避免阻塞交互。定位顺序是先看瀑布确定瓶颈在连接阶段还是服务端阶段，再对应到具体优化手段，跨域资源默认拿不到完整 Timing，需要服务端返回 `Timing-Allow-Origin`。”

### TCP 连接可以无限建立吗？一台机器最多能建立多少 TCP 连接，受哪些因素限制？

> “不能无限建立。一条 TCP 连接由一个四元组唯一标识（源 IP、源端口、目的 IP、目的端口），只要四元组不重复就能共存，所以理论上限由这些维度共同决定。对客户端而言，连同一个服务端（目的 IP+端口固定）时，上限主要是可用源端口数（约 65535 减去系统保留端口）乘以可用源 IP 数，实际还会被本机文件描述符上限（`ulimit -n`）、内核 `tcp_max_tw_buckets`、TIME_WAIT 堆积、内存（每条连接都要占内核 socket 缓冲区）限制。对服务端而言，监听端口固定，上限由源 IP×源端口的客户端组合数决定，工程上同样卡在 fd 限制和内存。操作系统还会用 `somaxconn`（半连接队列）、`tcp_max_syn_backlog` 等参数限制并发建立速度。所以突破手段是扩容 fd、调内核参数、减少 TIME_WAIT（复用端口、tcp_tw_reuse）、HTTP 长连接与连接池复用连接、必要时横向扩容机器增加 IP。面试要点是把‘四元组唯一决定一条连接’讲清楚，再从端口、fd、内核参数、内存几个层面展开。”

### 用 requestAnimationFrame 时，如果两台显示器刷新率不同、窗口在两块屏幕之间来回切换，会发生什么？

> “`requestAnimationFrame`（rAF）的回调时机由浏览器按照当前显示器的刷新节奏调度，理想情况是每次屏幕重绘前调用一次并与 vsync 对齐，以避免撕裂。当窗口在两块刷新率不同的屏幕（如 60Hz 和 144Hz）间移动时，浏览器会按窗口当前所在显示器的刷新率重新调整 rAF 的调用频率——在 60Hz 屏上约每 16.7ms 一次，切到 144Hz 屏上约每 7ms 一次。这意味着任何‘按帧计数’的逻辑（比如每帧固定位移多少像素、用帧数计时）都会随刷新率变化而表现不一致：动画在 144Hz 屏上会明显变快，所以应基于回调传入的 `timestamp` 计算时间增量，而不是假设固定帧间隔。切换瞬间还可能因显示器同步切换、合成器重建而出现一两帧停顿或抖动（jank）。实践要点：动画进度用 rAF 时间戳做插值，不要假设恒定 60fps；高刷屏、后台标签页、省电模式下频率都会变化，后台标签页里 rAF 甚至会被暂停。这也是 rAF 优于 `setTimeout(fn, 16)` 的原因——它跟随系统 vsync 且能自适应不同刷新率。”

---

## 参考来源

- [牛客网面试经验](https://www.nowcoder.com/discuss)
