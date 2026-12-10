export type RefusalReason = "no_context" | "model_refused" | "no_citations" | "bad_citation" | "wrong_language"
export type FeedbackReason = "off_topic" | "wrong" | "unclear" | "incomplete"

export interface Vote {
  helpful: boolean
  reason?: FeedbackReason
  comment?: string
}

export interface Consultation {
  id: string
  question: string
  answer: {
    text: string
    refusal: boolean
    refusal_reason?: RefusalReason | null
    sources: { title: string; excerpt: string }[]
  }
  helpful: boolean | null
  feedback_reason?: FeedbackReason | null
  feedback_comment?: string | null
  law_changes?: { article: string; act_title: string; kind: "law" | "court" | "other"; published_at: string }[]
}

export interface Identity {
  username: string
  role: "user" | "admin"
}
