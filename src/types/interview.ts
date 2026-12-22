export interface Category {
  id: number
  name: string
  description?: string
  Questions?: Array<{ id: number }>
}

export type Difficulty = 'easy' | 'medium' | 'hard'

export interface QuestionCodeSnippet {
  source: string
  language: string
}

export interface Question {
  id: number
  title: string
  codeSnippet: QuestionCodeSnippet | null
  followUps?: QuestionLink[]
  practice?: CodePractice | null
  options: string[] | null
  answer: string
  analysis: string | null
  difficulty: Difficulty
  categoryId: number
  tags: string[]
  heat: number
  sourceUrls: string[] | null
  createdAt?: string
  updatedAt?: string | null
}

export interface QuestionWithNeighbors extends Question {
  previousQuestionId: number | null
  nextQuestionId: number | null
}

export interface PracticeTest {
  expression: string
  expected: string
}

export interface CodePractice {
  mode: 'implement' | 'debug'
  starter: string
  tests: PracticeTest[]
}

export type QuestionLink = Pick<Question, 'id' | 'title'>

export interface InterviewSource {
  url: string
  company: string
  position: string
  round: string
  date: string | null
  questions: QuestionLink[]
}

export interface FollowUpChat {
  conversationId: string
  open: boolean
  draft: string
  messages: { role: 'user' | 'assistant'; content: string }[]
}
