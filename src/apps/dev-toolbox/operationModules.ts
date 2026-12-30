// 选择器和运行器共用同一份模块清单，只有执行时才加载对应的包。
function dependency(
  label: string,
  binding: string,
  load: () => Promise<unknown>,
  kind: 'namespace' | 'default' | 'named' = 'namespace',
) {
  return { label, binding, load, kind }
}

const modules = {
  'change-case': dependency('命名转换', 'changeCase', () => import('change-case')),
  entities: dependency('HTML 实体', 'entities', () => import('entities')),
  papaparse: dependency('CSV', 'Papa', () => import('papaparse'), 'default'),
  colord: dependency('颜色转换', 'colors', () => import('colord')),
  'colord/plugins/names': dependency(
    '颜色名称',
    'names',
    () => import('colord/plugins/names'),
    'default',
  ),
  'core-js-pure/actual/json/index.js': dependency(
    'JSON 精度',
    'json',
    () => import('core-js-pure/actual/json/index.js'),
    'default',
  ),
  'spark-md5': dependency('MD5', 'SparkMD5', () => import('spark-md5'), 'default'),
  fflate: dependency('压缩与解压', 'fflate', () => import('fflate')),
  'js-yaml': dependency('YAML', 'yaml', () => import('js-yaml')),
  'fast-xml-parser': dependency('XML', 'xml', () => import('fast-xml-parser')),
  ini: dependency('INI', 'ini', () => import('ini')),
  'smol-toml': dependency('TOML', 'toml', () => import('smol-toml')),
  turndown: dependency('HTML 转 Markdown', 'Turndown', () => import('turndown'), 'default'),
  'punycode/punycode.js': dependency(
    '国际化域名',
    'punycode',
    () => import('punycode/punycode.js'),
    'default',
  ),
  'ua-parser-js': dependency('User-Agent', 'UAParser', () => import('ua-parser-js'), 'named'),
  'cron-parser': dependency(
    'Cron 表达式',
    'CronExpressionParser',
    () => import('cron-parser'),
    'named',
  ),
  acorn: dependency('JavaScript 解析', 'acorn', () => import('acorn')),
  marked: dependency('Markdown 转 HTML', 'marked', () => import('marked'), 'named'),
  dompurify: dependency('HTML 清理', 'DOMPurify', () => import('dompurify'), 'default'),
}

export type ModuleName = keyof typeof modules
export const availableModules = (Object.keys(modules) as ModuleName[]).sort().map((name) => {
  const { label, binding } = modules[name]
  return { name, label, binding }
})

export function moduleImport(name: ModuleName, bindings?: ReadonlySet<string>) {
  const { binding, kind } = modules[name]
  let local = binding
  for (let i = 2; bindings?.has(local); i++) local = binding + i
  const specifier =
    kind === 'namespace'
      ? '* as ' + local
      : kind === 'named'
        ? '{ ' + (local === binding ? binding : binding + ' as ' + local) + ' }'
        : local
  return 'import ' + specifier + " from '" + name + "'"
}

export function resolveModule(name: string): ModuleName | undefined {
  // 接受包名，插入时用 npm 子路径，避免在 Node 项目中引用已废弃的内置模块。
  if (name === 'punycode') return 'punycode/punycode.js'
  if (Object.prototype.hasOwnProperty.call(modules, name)) return name as ModuleName
}

export function isModuleUrl(name: string) {
  return /^(?:https?:\/\/|blob:|data:)/i.test(name)
}

export function unsupportedModule(name: string) {
  return '站内不支持导入“' + name + '”，请从“可用依赖”中选择'
}

export async function loadModule(name: string, loadUrl?: () => Promise<unknown>) {
  const key = resolveModule(name)
  if (key) return modules[key].load()
  if (loadUrl && isModuleUrl(name)) return loadUrl()
  throw Error(unsupportedModule(name))
}
