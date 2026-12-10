export type DemandType = "replace" | "repair" | "refund" | "price_reduction" | "other"

export interface ClaimFormData {
  full_name: string
  contact: string
  seller_name: string
  seller_address: string
  product: string
  purchase_date: string
  problem: string
  demand: DemandType
  demand_text?: string
}

export interface ClaimDraft {
  text: string
  sources: { title: string; excerpt: string }[]
  justification_generated: boolean
}

/** Подсказка о сроке под карточкой требования (ст. 20–22 Закона). */
export const DEMAND_HINTS: Record<DemandType, string> = {
  replace: "Срок — 7 дней",
  repair: "Срок — до 45 дней",
  refund: "Срок — 10 дней",
  price_reduction: "Срок — 10 дней",
  other: "Опишите своими словами",
}

export const DEMAND_LABELS: Record<DemandType, string> = {
  replace: "Заменить товар",
  repair: "Бесплатно отремонтировать",
  refund: "Вернуть деньги",
  price_reduction: "Уменьшить цену",
  other: "Иное требование",
}
