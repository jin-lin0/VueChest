import type { InterviewSource, QuestionLink } from '@/types/interview'

export function rankQuestions(sources: InterviewSource[]) {
  const stats = new Map<
    number,
    QuestionLink & { count: number; companies: Set<string>; latest: string }
  >()
  for (const { questions, company, date } of sources) {
    for (const question of questions) {
      const stat = stats.get(question.id) ?? {
        ...question,
        count: 0,
        companies: new Set<string>(),
        latest: '',
      }
      stat.count++
      if (company) stat.companies.add(company)
      if (date && date > stat.latest) stat.latest = date
      stats.set(question.id, stat)
    }
  }
  return [...stats.values()].sort(
    (a, b) => b.count - a.count || b.latest.localeCompare(a.latest) || a.id - b.id,
  )
}

export function withinDays(date: string | null, days: number, now = new Date()) {
  if (!days) return true
  if (!date) return false
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = today - Date.parse(date)
  return diff >= 0 && diff < days * 86400000
}
