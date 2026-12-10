import type { Consultation } from "../types"
const shortDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" })

interface Props {
  item: Consultation
  onOpen: () => void
  /** Строка боковой панели: компактнее, выбранная подсвечена. */
  compact?: boolean
  active?: boolean
}

/** Свёрнутая консультация в истории: вопрос, дата и статус; нажатие открывает ответ. */
export default function HistoryRow({ item, onOpen, compact = false, active = false }: Props) {
  const refusal = item.answer.refusal
  const meta = [
    item.created_at ? shortDate.format(new Date(item.created_at)) : null,
    refusal ? "нет ответа в базе" : null,
    item.law_changes && item.law_changes.length > 0 ? "закон менялся" : null,
  ].filter(Boolean).join(" · ")
  if (compact) return <button onClick={onOpen} aria-current={active ? "true" : undefined}
    className={`flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
      active ? "bg-surface shadow-sm" : "hover:bg-surface/60"}`}>
    <span className="min-w-0 flex-1">
      <span className={`line-clamp-2 block text-[15px] leading-snug ${active ? "text-slate-900" : "text-slate-600"}`}>{item.question}</span>
      {item.created_at && <span className="mt-0.5 block text-xs text-slate-400">{shortDate.format(new Date(item.created_at))}</span>}
    </span>
    {refusal && <span aria-label="нет ответа в базе" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-400"/>}
  </button>
  return <button onClick={onOpen} aria-expanded={false}
    className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface px-4 py-3 text-left transition-colors hover:border-teal-400">
    <span className="min-w-0 flex-1">
      <span className="line-clamp-2 block text-slate-800">{item.question}</span>
      <span className="mt-0.5 block text-sm text-slate-400">{meta}</span>
    </span>
    <span aria-hidden="true" className="shrink-0 text-slate-400">›</span>
  </button>
}
