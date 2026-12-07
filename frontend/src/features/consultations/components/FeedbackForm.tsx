import { useState } from "react"
import { FEEDBACK_LABELS, FEEDBACK_REASONS } from "../feedback"
import type { Consultation, FeedbackReason, Vote } from "../types"

interface Props {
  item: Consultation
  busy: boolean
  onSubmit: (vote: Vote) => void
}

export default function FeedbackForm({ item, busy, onSubmit }: Props) {
  const [reason, setReason] = useState<FeedbackReason | undefined>(item.feedback_reason ?? undefined)
  const [comment, setComment] = useState(item.feedback_comment ?? "")
  const saved = Boolean(item.feedback_reason || item.feedback_comment)
  return <form className="mt-4 space-y-3 rounded-lg bg-stone-50 p-4" onSubmit={e => {
    e.preventDefault()
    onSubmit({ helpful: false, reason, comment: comment.trim() || undefined })
  }}>
    <fieldset>
      <legend className="font-medium">Что не так с ответом?</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {FEEDBACK_REASONS.map(value => <label key={value}
          className={`cursor-pointer rounded-md border px-3 py-2 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-teal-700 ${reason === value ? "border-teal-800 bg-teal-50" : "bg-white"}`}>
          <input type="radio" name={`reason-${item.id}`} value={value} checked={reason === value}
            onChange={() => setReason(value)} className="sr-only"/>{FEEDBACK_LABELS[value]}</label>)}
      </div>
    </fieldset>
    <label className="block">Комментарий (необязательно)
      <textarea className="mt-1" rows={2} maxLength={500} value={comment} onChange={e => setComment(e.target.value)}/>
    </label>
    <p className="text-sm text-slate-600">Комментарий прочитает администратор. Не указывайте имя, телефон и другие личные данные.</p>
    <div className="flex flex-wrap items-center gap-3">
      <button className="bg-teal-800 text-white" disabled={busy || (!reason && !comment.trim())}>Отправить отзыв</button>
      {saved && <span role="status">Спасибо, отзыв сохранён.</span>}
    </div>
  </form>
}
