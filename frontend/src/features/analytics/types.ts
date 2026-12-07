export interface LabelCount {
  label: string
  count: number
}

export interface AdminStats {
  days: number
  consultations: number
  refusals: number
  refusal_rate: number | null
  active_users: number
  total_users: number
  new_users: number
  rated: number
  helpful: number
  helpful_rate: number | null
  with_metrics: number
  latency_p50_ms: number | null
  latency_p95_ms: number | null
  daily: { day: string; consultations: number; refusals: number }[]
  refusal_reasons: LabelCount[]
  top_articles: LabelCount[]
  models: LabelCount[]
  score_histogram: { start: number; end: number; count: number }[]
  threshold: number
  feedback_reasons: LabelCount[]
  recent_comments: { comment: string; reason: string | null; created_at: string }[]
}
