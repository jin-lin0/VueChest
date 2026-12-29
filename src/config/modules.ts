export interface AppModule {
  id: number
  name: string
  icon: string
  route: string
  description: string
  /** 工作台短描述，全文仍用于搜索。 */
  summary?: string
  devOnly?: boolean
  defaultHidden?: boolean
}

// 这里只保留纯元数据。不要从各应用的 index.ts 导入定义，否则首页入口会把
// Three.js、图表、编辑器和游戏引擎全部拉进首屏依赖图。
export const APP_MODULES: AppModule[] = [
  { id: 18, name: '游戏中心', icon: '🎮', route: '/games', summary: '游戏挑战与成就', description: '集中查看游戏、挑战、成绩与本机成就' },
  { id: 19, name: '尾崎八项', icon: '🛶', route: '/ozaki', summary: '3D 极限运动 · 八项连闯', description: '从峡谷漂流到悬崖跳水，连续挑战八项极限运动', defaultHidden: true },
  { id: 17, name: '星渊幸存者', icon: '🚀', route: '/neon-survivor', summary: '肉鸽生存射击', description: '六分钟星际远征，搭配进化武器、争夺补给与异变，击破三阶段 Boss', defaultHidden: true },
  { id: 16, name: '音游', icon: '🎹', route: '/rhythm', summary: '跟随音乐节拍演奏', description: '自动分析音乐节拍生成谱面，4 键下落式音游', defaultHidden: true },
  { id: 14, name: 'B站字幕', icon: '📝', route: '/bilibili-subtitle', summary: '提取 B 站视频字幕', description: '粘贴 B站视频链接，一键提取字幕文本用于分析' },
  { id: 13, name: 'PK贪吃蛇', icon: '🐍', route: '/snake', summary: '双人或人机对战', description: '贪吃蛇双人对战 & 人机对战，在方块中一决高下', defaultHidden: true },
  { id: 15, name: '开发工具箱', icon: '🧰', route: '/dev-toolbox', summary: '编码、时间戳与 JSON 转换', description: 'Base64 编解码、时间戳转换、文本/JSON 转换等常用开发小工具集合' },
  { id: 12, name: '面试题库', icon: '📚', route: '/interview', summary: '分类刷题与参考答案', description: '按分类和难度浏览面试题，查阅参考答案与收藏' },
  { id: 11, name: '3D赛车', icon: '🏎️', route: '/racing', summary: '双人分屏竞速', description: '3D赛车竞速：AI对手、漂移氮气、道具技能，支持本地双人分屏', defaultHidden: true },
  { id: 9, name: '股票研究', icon: '📈', route: '/stock', summary: '行情、自选与个股分析', description: '查看沪深行情，管理自选分组，对比走势并记录研究笔记' },
  { id: 10, name: '音乐播放', icon: '🎵', route: '/music', summary: '在线听歌与同步歌词', description: '搜索歌曲，在线播放，歌词同步显示' },
  { id: 8, name: 'AI 对话', icon: '🤖', route: '/ai-chat', summary: '与大模型对话', description: '基于大模型的智能对话助手' },
  { id: 1, name: 'API 工作台', icon: '🔗', route: '/api-manager', summary: '发现与调试 API', description: '发现实用 API，配置请求并在线调试响应' },
]
