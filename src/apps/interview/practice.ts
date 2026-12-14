import type { CodePractice, Question } from '@/types/interview'

export const modeNames = { implement: '手写实现', debug: '代码纠错' }

export function defaultPractice(): CodePractice {
  return { mode: 'implement', starter: '', tests: [] }
}

export function practiceFor(question: Question) {
  return question.practice ?? (question.title.includes('手写') ? defaultPractice() : null)
}
