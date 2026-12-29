export const STORAGE = {
  operations: 'dev-toolbox:operations',
  presets: 'dev-toolbox:presets',
  history: 'dev-toolbox:history',
  input: 'dev-toolbox:input',
  privacy: 'dev-toolbox:pipeline:privacy',
} as const

export const TOOLBOX_LOCAL_STORAGE_KEYS = [
  'dev-toolbox:realtime',
  'dev-toolbox:pinned',
  'dev-toolbox:collapsed',
  STORAGE.presets,
  STORAGE.operations,
]
