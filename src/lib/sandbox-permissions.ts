export * from '@vuechest/market/permissions'

export function addedNetworkPermissions(previous?: string[], next?: string[]): string[] {
  const approved = new Set((previous || []).map((item) => item.trim().toLowerCase()))
  return [...new Set((next || []).map((item) => item.trim()).filter(Boolean))].filter(
    (item) => !approved.has(item.toLowerCase()),
  )
}
