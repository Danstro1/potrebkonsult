import type { FeedbackReason } from "./types"

export const FEEDBACK_LABELS: Record<FeedbackReason, string> = {
  off_topic: "Ответ не по моему вопросу",
  wrong: "Похоже на ошибку",
  unclear: "Непонятно написано",
  incomplete: "Не хватает подробностей",
}

export const FEEDBACK_REASONS = Object.keys(FEEDBACK_LABELS) as FeedbackReason[]
