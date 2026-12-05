export const MAX_QUESTION_HEAT = 2_147_483_647
export const MAX_QUESTION_SOURCE_LENGTH = 2048

export function parseQuestionSourceUrl(value?: string | null): URL | null {
  const source = value?.trim()
  if (!source || source.length > MAX_QUESTION_SOURCE_LENGTH || !/^https?:\/\//i.test(source)) {
    return null
  }
  try {
    const url = new URL(source)
    return url.username || url.password ? null : url
  } catch {
    return null
  }
}
