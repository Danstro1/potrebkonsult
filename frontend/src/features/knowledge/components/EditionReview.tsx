import { useState } from "react"
import type { ArticleChange, Edition } from "../types"

interface Props {
  edition: Edition
  busy: boolean
  onApply: () => void
  onReject: () => void
}

const KIND_LABELS: Record<ArticleChange["kind"], string> = {
  added: "добавлена", changed: "изменена", removed: "удалена",
}

const articleName = (article: string) => (article === "преамбула" ? "Преамбула" : `Статья ${article}`)

export default function EditionReview({ edition, busy, onApply, onReject }: Props) {
  const [confirm, setConfirm] = useState(false)
  const count = (kind: ArticleChange["kind"]) => edition.changes.filter(c => c.kind === kind).length
  return <section className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
    <h3 className="font-semibold">Новая редакция от {new Date(edition.edition_date).toLocaleDateString("ru-RU", { timeZone: "UTC" })} ждёт проверки</h3>
    <p className="mt-1">Добавлено статей: {count("added")}, изменено: {count("changed")}, удалено: {count("removed")}.</p>
    {edition.changes.length === 0 && <p className="mt-1">Тексты статей не отличаются от действующей редакции.</p>}
    {count("changed") > 0 && <p className="mt-1 text-sm text-slate-700">Краткие описания составлены языковой моделью
      по двум текстам статьи. Перед применением сверьтесь с текстом.</p>}
    <ul className="mt-3 space-y-2">
      {edition.changes.map(change => <li key={`${change.kind}-${change.article}`} className="rounded-md bg-surface p-3">
        <p className="font-medium">{articleName(change.article)} — {KIND_LABELS[change.kind]}</p>
        {change.summary && <p className="mt-1">{change.summary}</p>}
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-teal-800">Текст статьи</summary>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            {change.old_text !== null && <div><p className="font-medium">Было</p>
              <p className="whitespace-pre-wrap break-words">{change.old_text}</p></div>}
            {change.new_text !== null && <div><p className="font-medium">Стало</p>
              <p className="whitespace-pre-wrap break-words">{change.new_text}</p></div>}
          </div>
        </details>
      </li>)}
    </ul>
    <div className="mt-4 flex flex-wrap gap-2">
      {confirm
        ? <><button className="bg-teal-700 text-white" disabled={busy} onClick={onApply}>Подтвердить: заменить редакцию</button>
          <button disabled={busy} onClick={() => setConfirm(false)}>Отмена</button></>
        : <><button className="bg-teal-700 text-white" disabled={busy} onClick={() => setConfirm(true)}>Применить редакцию</button>
          <button className="bg-stone-100" disabled={busy} onClick={onReject}>Отклонить</button></>}
    </div>
    {busy && <p role="status" className="mt-2">Переиндексируем документ…</p>}
  </section>
}
