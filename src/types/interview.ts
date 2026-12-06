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
  options: string[] | null
  answer: string
  analysis: string | null
  difficulty: Difficulty
  categoryId: number
  tags: string[]
  heat: number
  sourceUrls: string[] | null
  createdAt?: string
}

export interface QuestionWithNeighbors extends Question {
  previousQuestionId: number | null
  nextQuestionId: number | null
}
