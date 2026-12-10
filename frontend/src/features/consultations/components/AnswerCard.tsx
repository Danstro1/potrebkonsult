import { useState, type ReactNode } from "react"
import type { Consultation, Vote } from "../types"
import AnswerBody from "./AnswerBody"
import FeedbackForm from "./FeedbackForm"
import Button from "../../../components/ui/Button"
import Icon from "../../../components/ui/Icon"

interface Props {
  item: Consultation
  busy: boolean
  onVote: (vote: Vote) => void
  onDelete?: () => void
  /** Свернуть карточку в строку истории. */
  onCollapse?: () => void
  /** Форма претензии; без неё показывается статичный шаблон (демонстрация без сервера). */
  claim?: ReactNode
}

export const askedAt = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
const published = (isoDate: string) => new Date(isoDate).toLocaleDateString("ru-RU", { timeZone: "UTC" })

/** «Статья 35. Выполнение работы…» → «ст. 35»; старый формат «Закон … · ст. 15» → «ст. 15». */
export function shortTitle(title: string): string {
  const article = /(?:Статья|ст\.)\s*([\d.]+\d)/.exec(title)
  return article ? `ст. ${article[1]}` : title.split(".")[0]
}

function Refusal({ text }: { text: string }) {
  return <div className="space-y-3">
    <p className="text-xl font-semibold leading-snug text-slate-900">{text}</p>
    <p className="text-slate-600">Попробуйте описать подробнее: что купили, когда и что случилось. Или обратитесь
      на <a className="text-teal-800 underline" href="https://www.rospotrebnadzor.ru/" target="_blank" rel="noopener noreferrer">сайт Роспотребнадзора</a>.</p>
  </div>
}

export default function AnswerCard({ item, busy, onVote, onDelete, onCollapse, claim }: Props) {
  const [draft, setDraft] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [copied, setCopied] = useState("")
  // Открытая статья; несколько фрагментов одной статьи показываются вместе под одной меткой.
  const [openTitle, setOpenTitle] = useState<string | null>(null)
  const refusal = item.answer.refusal
  const sources = item.answer.sources
  const template = ["Кому: __________________", "От: __________________", "ПРЕТЕНЗИЯ",
    item.question, "Моё требование: __________________", "Приложения: __________________",
    "Дата и подпись: __________________"].join("\n\n")
  const groups = [...new Set(sources.map(s => s.title))].map(title => ({ title, items: sources.filter(s => s.title === title) }))
  const citation = (number: number, key: number) => sources[number - 1]
    ? <button key={key} aria-label={`Открыть источник ${number}`} onClick={() => setOpenTitle(sources[number - 1].title)}
      className="ml-0.5 rounded bg-teal-100 px-1 py-0 align-baseline text-[0.75em] font-semibold text-teal-900 hover:bg-teal-200">{number}</button>
    : null
  const open = groups.find(group => group.title === openTitle)
  return <article className="rounded-2xl border border-stone-200 bg-surface shadow-sm">
    <div className="p-6 md:p-10">
      <div className="flex items-start justify-between gap-4">
        <h2 className="break-words leading-snug text-slate-500">{item.question}</h2>
        <div className="flex shrink-0 items-center text-slate-400">
          {onDelete && !confirm && <button aria-label="Удалить" className="p-1.5 hover:text-red-700" disabled={busy}
            onClick={() => setConfirm(true)}><Icon name="trash" className="h-5 w-5"/></button>}
          {onCollapse && !confirm && <button aria-label="Свернуть" className="p-1.5 hover:text-slate-900" onClick={onCollapse}>
            <Icon name="collapse" className="h-5 w-5"/></button>}
        </div>
      </div>
      {confirm && onDelete && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-3">
        <span className="text-red-900">Удалить эту консультацию?</span>
        <Button variant="danger" className="px-3 py-1.5" disabled={busy} onClick={onDelete}>Подтвердить удаление</Button>
        <Button variant="ghost" className="px-3 py-1.5" onClick={() => setConfirm(false)}>Отмена</Button></div>}
      {item.created_at && <p className="mt-1 text-sm text-slate-400">{askedAt.format(new Date(item.created_at))}</p>}
      {item.law_changes && item.law_changes.length > 0 && <div role="note" className="mt-4 rounded-xl bg-amber-50 p-4 text-amber-950">
        <p className="font-medium">После этого ответа закон менялся — ответ мог устареть.</p>
        <ul className="mt-1 list-disc pl-5 text-sm">{item.law_changes.map(change =>
          <li key={`${change.article}-${change.act_title}`}>Статья {change.article}: {change.act_title}
            {" "}(опубликован {published(change.published_at)})</li>)}</ul>
      </div>}

      <div className="mt-6">{refusal ? <Refusal text={item.answer.text}/>
        : <AnswerBody text={item.answer.text} citation={citation} collapsible/>}</div>

      {sources.length > 0 && <div className="mt-8 border-t border-stone-100 pt-5">
        <p className="flex flex-wrap items-center gap-2 text-sm text-slate-500">Основания:
          {groups.map(group => <button key={group.title} aria-pressed={openTitle === group.title} aria-label={`Открыть ${group.title}`}
            onClick={() => setOpenTitle(openTitle === group.title ? null : group.title)}
            className={`rounded-full border px-3 py-0.5 text-sm ${openTitle === group.title
              ? "border-teal-600 bg-teal-50 text-teal-900" : "border-stone-200 text-slate-700 hover:border-teal-400"}`}>
            {shortTitle(group.title)}</button>)}</p>
        {open && <div className="mt-3 rounded-xl bg-stone-50 p-4">
          <p className="font-medium">{open.title}</p>
          {open.items[0].document && <p className="text-sm text-slate-500">{open.items[0].document}</p>}
          {open.items.map((s, i) => <p key={i} className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-700">
            {i > 0 && <span aria-hidden="true" className="mb-2 block text-slate-400">…</span>}{s.excerpt}</p>)}
        </div>}
      </div>}
    </div>

    {!refusal && <div className="mx-6 mb-6 flex flex-col gap-4 rounded-xl bg-teal-50/70 p-5 sm:flex-row sm:items-center md:mx-10">
      <div className="flex-1">
        <p className="font-semibold text-slate-900">Магазин отказал или не отвечает?</p>
        <p className="mt-1 text-[15px] leading-relaxed text-slate-600">Письменная претензия фиксирует ваше требование и дату.
          Она пригодится, если дело дойдёт до Роспотребнадзора или суда.</p>
      </div>
      <Button variant={draft ? "secondary" : "primary"} aria-expanded={draft} className="shrink-0" onClick={() => setDraft(!draft)}>
        <Icon name="document"/>{draft ? "Скрыть претензию" : "Составить претензию"}</Button>
    </div>}
    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-stone-100 px-6 py-3 md:px-10">
      <div className="flex items-center gap-1 text-sm text-slate-500">
        <span className="mr-1">Ответ помог?</span>
        {[true, false].map(value => <button key={String(value)} disabled={busy} aria-pressed={item.helpful === value}
          aria-label={value ? "Полезно" : "Не помогло"} onClick={() => onVote({ helpful: value })}
          className={`rounded-lg p-2 ${item.helpful === value ? "bg-teal-100 text-teal-900" : "text-slate-500 hover:bg-stone-100 hover:text-slate-900"}`}>
          <Icon name={value ? "thumbUp" : "thumbDown"} className="h-5 w-5"/></button>)}
      </div>
    </div>
    {item.helpful === false && <div className="border-t border-stone-100 px-6 pb-6 md:px-10">
      <FeedbackForm key={item.id} item={item} busy={busy} onSubmit={onVote}/></div>}
    {draft && <div className="border-t border-stone-100 bg-paper/60 px-6 pb-8 md:px-10">
      {claim ?? <section className="mt-4"><label className="font-medium">Текст для заполнения
        <textarea className="mt-2 font-serif" rows={9} readOnly value={template}/></label>
        <div className="mt-3 flex items-center gap-3"><Button onClick={async () => {
          try { await navigator.clipboard.writeText(template); setCopied("Скопировано") }
          catch { setCopied("Выделите текст и скопируйте вручную") }
        }}><Icon name="copy" className="h-4 w-4"/>Скопировать</Button><span role="status">{copied}</span></div></section>}
    </div>}
  </article>
}
