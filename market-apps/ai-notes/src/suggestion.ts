export type TextDraft = { title: string; body: string }
export type Suggestion = {
  noteId: string
  original: TextDraft
  field: keyof TextDraft
  text: string
}
export function canApply(result: Suggestion, id: string, draft: TextDraft) {
  return (
    result.noteId === id &&
    result.original.body === draft.body &&
    result.original.title === draft.title
  )
}
