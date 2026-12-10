import { useState } from "react"
import { Link } from "react-router-dom"
import { ApiError } from "../../consultations/api/request"
import { formatMoment } from "../../analytics/format"
import AdminTabs from "../../analytics/components/AdminTabs"
import { useDocumentActions, useDocuments } from "../hooks/useDocuments"
import { ACT_LABELS, type Amendment, type DocumentState } from "../types"
import EditionReview from "./EditionReview"

const formatDate = (isoDate: string) => new Date(isoDate).toLocaleDateString("ru-RU", { timeZone: "UTC" })
const today = () => new Date().toLocaleDateString("sv-SE")

function AmendmentItem({ item, busy, onStatus }: { item: Amendment; busy: boolean; onStatus: (status: "new" | "dismissed") => void }) {
  return <li className={`border-t pt-3 first:border-t-0 first:pt-0 ${item.status === "dismissed" ? "opacity-60" : ""}`}>
    <p className="text-sm text-slate-600">{ACT_LABELS[item.kind]} · опубликован {formatDate(item.published_at)}
      {item.articles.length > 0 && ` · статьи: ${item.articles.join(", ")}`}</p>
    <a className="mt-1 block break-words text-teal-800 underline" href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a>
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      {item.status === "applied" && <span>Учтён в редакции базы</span>}
      {item.status === "new" && <button className="bg-stone-100" disabled={busy} onClick={() => onStatus("dismissed")}>Скрыть</button>}
      {item.status === "dismissed" && <><span>Скрыт</span>
        <button className="bg-stone-100" disabled={busy} onClick={() => onStatus("new")}>Вернуть</button></>}
    </div>
  </li>
}

function DocumentCard({ doc }: { doc: DocumentState }) {
  const actions = useDocumentActions()
  const [file, setFile] = useState<File | null>(null)
  const [editionDate, setEditionDate] = useState(today())
  const pending = doc.pending_edition
  const pendingLaws = doc.amendments.filter(a => a.status === "new" && a.kind === "law")
  const busy = actions.check.isPending || actions.setStatus.isPending || actions.upload.isPending
    || actions.apply.isPending || actions.reject.isPending
  const error = actions.check.error ?? actions.setStatus.error ?? actions.upload.error ?? actions.apply.error ?? actions.reject.error
  return <article className="rounded-xl border bg-surface p-5">
    <h2 className="text-xl font-semibold">{doc.title}</h2>
    <p className="mt-1 text-slate-700">Редакция от {formatDate(doc.edition_date)} · фрагментов в поиске: {doc.chunks_count}</p>
    {doc.watched ? <div className="mt-3 flex flex-wrap items-center gap-3">
      <span className="text-sm text-slate-600">{doc.checked_at ? `Проверено на портале опубликования ${formatMoment(doc.checked_at)}`
        : "Портал опубликования ещё не проверялся"}</span>
      <button className="bg-stone-100" disabled={busy} onClick={() => actions.check.mutate(doc.key)}>Проверить сейчас</button>
    </div> : <p className="mt-3 text-sm text-slate-600">Для этого документа автоматический поиск изменений не настроен.</p>}
    {doc.check_error && <p role="alert" className="mt-2">Последняя проверка не удалась: {doc.check_error}</p>}
    {pendingLaws.length > 0 && <p className="mt-3 rounded-md bg-amber-50 p-3">
      Опубликованы изменения, которых нет в базе. Загрузите редакцию документа с их учётом — ответы ассистента
      по затронутым статьям могут быть устаревшими.</p>}
    {doc.amendments.length > 0 && <section className="mt-4">
      <h3 className="font-semibold">Найденные акты после редакции базы</h3>
      <ul className="mt-2 space-y-3">{doc.amendments.map(item => <AmendmentItem key={item.id} item={item} busy={busy}
        onStatus={status => actions.setStatus.mutate({ id: item.id, status })}/>)}</ul>
    </section>}
    {pending ? <EditionReview edition={pending} busy={busy}
      onApply={() => actions.apply.mutate(pending.id)} onReject={() => actions.reject.mutate(pending.id)}/>
      : <form className="mt-4 space-y-3 rounded-lg bg-stone-50 p-4" onSubmit={async e => {
        e.preventDefault()
        if (file) actions.upload.mutate({ key: doc.key, text: await file.text(), editionDate })
      }}>
        <h3 className="font-semibold">Загрузить новую редакцию</h3>
        <p className="text-sm text-slate-600">Текстовый файл (.txt, UTF-8) с полным текстом документа в той же разметке,
          что и исходный: «Статья N. Название». До применения ничего не меняется.</p>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block">Файл редакции
            <input type="file" accept=".txt,text/plain" required onChange={e => setFile(e.target.files?.[0] ?? null)}/></label>
          <label className="block">Дата редакции
            <input type="date" required max={today()} value={editionDate} onChange={e => setEditionDate(e.target.value)}/></label>
        </div>
        <button className="bg-teal-700 text-white" disabled={busy || !file}>Сравнить с действующей</button>
        {actions.upload.isPending && <span role="status" className="ml-3">Сравниваем статьи и описываем изменения…</span>}
      </form>}
    {error && <p role="alert" className="mt-3">{error.message}</p>}
  </article>
}

export default function KnowledgeBase() {
  const documents = useDocuments()
  if (documents.error instanceof ApiError && [401, 403].includes(documents.error.status))
    return <p role="alert">Раздел доступен только администратору. <Link className="text-teal-800 underline" to="/">На главную</Link></p>
  return <div className="space-y-5">
    <AdminTabs/>
    <h1 className="text-3xl font-semibold">База знаний</h1>
    {documents.isPending && <p role="status">Загружаем документы…</p>}
    {documents.error && !(documents.error instanceof ApiError && [401, 403].includes(documents.error.status)) &&
      <p role="alert">{documents.error.message} <button onClick={() => documents.refetch()}>Повторить</button></p>}
    {documents.data?.length === 0 && <p>Документов пока нет: проиндексируйте закон командой из README.</p>}
    {documents.data?.map(doc => <DocumentCard key={doc.key} doc={doc}/>)}
  </div>
}
