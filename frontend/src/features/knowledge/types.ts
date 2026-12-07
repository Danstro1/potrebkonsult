export type ActKind = "law" | "court" | "other"

export interface Amendment {
  id: string
  eo_number: string
  title: string
  kind: ActKind
  published_at: string
  articles: string[]
  status: "new" | "applied" | "dismissed"
  url: string
}

export interface ArticleChange {
  article: string
  kind: "added" | "removed" | "changed"
  summary: string | null
  old_text: string | null
  new_text: string | null
}

export interface Edition {
  id: string
  edition_date: string
  created_at: string
  status: "pending" | "applied" | "rejected"
  changes: ArticleChange[]
}

export interface DocumentState {
  key: string
  title: string
  edition_date: string
  chunks_count: number
  watched: boolean
  checked_at: string | null
  check_error: string | null
  amendments: Amendment[]
  pending_edition: Edition | null
}

export const ACT_LABELS: Record<ActKind, string> = { law: "Закон", court: "Суд", other: "Акт" }
