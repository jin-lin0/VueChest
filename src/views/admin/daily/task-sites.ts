export interface TaskSite {
  href: string
  manualCheckin?: boolean
  credentialTitle?: string
  credentialHref?: string
}

const workbuddy = { href: 'https://www.workbuddy.cn/profile/growth-center' }

export const taskSites: Record<string, TaskSite> = {
  'workbuddy-cn': workbuddy,
  'workbuddy-travel': workbuddy,
  modelscope: {
    href: 'https://modelscope.cn/',
    credentialTitle: '获取访问令牌',
    credentialHref: 'https://modelscope.cn/my/access/token',
  },
  apifuli: { href: 'https://apifuli.com/checkin', credentialTitle: '打开签到页' },
  xingchi: { href: 'https://xingchiapi.com/dashboard', credentialTitle: '打开星驰控制台' },
  minimax: { href: 'https://agent.minimax.cn/' },
  'wps-lingxi': { href: 'https://lingxi.wps.cn/', credentialTitle: '打开 WPS 灵犀' },
  lobsterai: { href: 'https://lobsterai.youdao.com/' },
  teleagent: { href: 'https://agent.teleai.com.cn/teleagent', credentialTitle: '打开天翼 AI' },
  juejin: { href: 'https://juejin.cn/user/center/signin' },
}
