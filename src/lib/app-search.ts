import type { AppModule } from '@/config'

export interface WorkspaceApp extends AppModule {
  appKey: string
}

export function filterApps<T extends Pick<AppModule, 'name' | 'summary' | 'description'>>(
  apps: T[],
  query: string,
) {
  const tokens = query.toLowerCase().trim().split(/\s+/)
  if (!tokens[0]) return apps
  return apps.filter(({ name, summary, description }) => {
    const text = `${name} ${summary ?? ''} ${description ?? ''}`.toLowerCase()
    return tokens.every((token) => text.includes(token))
  })
}
