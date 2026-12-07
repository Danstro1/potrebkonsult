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

export const DEMAND_LABELS: Record<DemandType, string> = {
  replace: "Заменить товар",
  repair: "Бесплатно отремонтировать",
  refund: "Вернуть деньги",
  price_reduction: "Уменьшить цену",
  other: "Иное требование",
}
