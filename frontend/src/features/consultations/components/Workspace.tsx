import { useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ApiError, request } from "../api/request"
import { useAskStream } from "../hooks/useAskStream"
import { historyKey, useHistory } from "../hooks/useHistory"
import { useMe } from "../hooks/useMe"
import { useMediaQuery } from "../../../hooks/useMediaQuery"
import type { Consultation } from "../types"
import AnswerBody from "./AnswerBody"
import AnswerCard from "./AnswerCard"
import HistoryRow from "./HistoryRow"
import AuthForm from "./AuthForm"
import QuestionTemplates from "./QuestionTemplates"
import ClaimForm from "../../claims/components/ClaimForm"
import { isUnfinishedTemplate } from "../templates"
import Button from "../../../components/ui/Button"
import Icon from "../../../components/ui/Icon"

const MAX_LENGTH = 2000

/** Лист с печатью — пустая история. */
function EmptyIllustration() {
  return <svg viewBox="0 0 120 96" className="mx-auto h-24 w-28" aria-hidden="true">
    <rect x="28" y="8" width="56" height="74" rx="6" className="fill-surface stroke-stone-300" strokeWidth="2"/>
    <path d="M40 26h32M40 36h32M40 46h20" className="stroke-stone-300" strokeWidth="3" strokeLinecap="round"/>
    <circle cx="80" cy="70" r="16" className="fill-teal-50 stroke-teal-600" strokeWidth="2"/>
    <path d="M73 70l5 5 9-10" fill="none" className="stroke-teal-700" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
}

function Thinking() {
  return <span className="inline-flex gap-1" aria-hidden="true">
    {["", "[animation-delay:150ms]", "[animation-delay:300ms]"].map(delay =>
      <span key={delay} className={`h-2 w-2 animate-bounce rounded-full bg-teal-600 ${delay}`}/>)}
  </span>
}

export default function Workspace() {
  const [question, setQuestion] = useState("")
  const [asked, setAsked] = useState("")
  // Узкий экран: раскрыта ли консультация в списке; по умолчанию раскрыта только самая новая.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  // Широкий экран: открытая справа консультация; null — режим новой консультации с полем вопроса.
  const [selected, setSelected] = useState<string | null>(null)
  const wide = useMediaQuery("(min-width: 1024px)")
  const input = useRef<HTMLTextAreaElement>(null)
  const cache = useQueryClient()
  const me = useMe()
  const history = useHistory(me.data?.username)
  const resetOnUnauthorized = (error: Error) => { if (error instanceof ApiError && error.status === 401) void cache.resetQueries() }
  const edit = useMutation({
    mutationFn: (op: {path: string; method: string; body?: unknown}) => request(op.path, op.method, op.body),
    onSuccess: () => cache.invalidateQueries({ queryKey: historyKey(me.data?.username) }),
    onError: resetOnUnauthorized,
  })
  const ask = useAskStream(async item => {
    setQuestion("")
    // Сначала обновляем историю: иначе новой консультации ещё нет в списке и мелькнёт пустой экран.
    await cache.invalidateQueries({ queryKey: historyKey(me.data?.username) })
    setSelected(item.id)
  })
  const busy = edit.isPending || ask.isPending
  if (me.isPending) return <p role="status" className="text-slate-600">Проверяем сессию…</p>
  if (me.error instanceof ApiError && me.error.status === 401) return <AuthForm/>
  if (me.error) return <p role="alert">{me.error.message} <button onClick={() => me.refetch()}>Повторить</button></p>
  const stopped = ask.error?.name === "AbortError"
  const unfinished = isUnfinishedTemplate(question)
  const canSend = !busy && !unfinished && question.trim().length >= 10
  const send = () => {
    if (!canSend) return
    setAsked(question.trim())
    ask.mutate(question.trim(), { onError: resetOnUnauthorized })
  }
  const items = history.data ?? []
  const count = items.length
  // Удалённая консультация не находится — тогда справа снова форма нового вопроса.
  const selectedItem = selected === null ? undefined : items.find(item => item.id === selected)
  const newConsultation = () => {
    setSelected(null)
    window.scrollTo({ top: 0, behavior: "smooth" })
    // Форма появляется только после перерисовки, до неё фокусировать нечего.
    requestAnimationFrame(() => input.current?.focus())
  }
  const card = (item: Consultation, onCollapse?: () => void) => <AnswerCard key={item.id} item={item} busy={busy}
    onCollapse={onCollapse}
    onVote={vote => edit.mutate({path:"consultations/"+item.id, method:"PATCH", body:vote})}
    onDelete={() => edit.mutate({path:"consultations/"+item.id, method:"DELETE"})}
    claim={<ClaimForm problem={item.question}/>}/>
  const empty = <div className="rounded-2xl border border-dashed border-stone-300 px-6 py-10 text-center">
    <EmptyIllustration/>
    <p className="mt-4 font-display text-lg">Здесь появятся ваши консультации</p>
    <p className="mt-1 text-slate-500">Начните с частой ситуации выше или опишите свою.</p></div>
  const showEmpty = count === 0 && !history.isPending && !ask.isPending
  const historyState = <>
    {history.isPending && <p className="px-3 text-slate-600">Загружаем историю…</p>}
    {history.error && <p role="alert">{history.error.message} <button onClick={() => history.refetch()}>Повторить</button></p>}
  </>

  const main = <>
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); send() }}>
      <h1 className="font-display text-3xl leading-tight md:text-4xl">Что случилось?</h1>
      <label className="sr-only" htmlFor="question">Опишите вашу ситуацию</label>
      <div className="rounded-2xl border border-stone-200 bg-surface shadow-sm transition-colors focus-within:border-teal-600">
        <textarea id="question" ref={input} rows={4} value={question} maxLength={MAX_LENGTH} disabled={busy}
          className="resize-none rounded-2xl border-0 bg-transparent px-5 pt-5 text-lg leading-relaxed focus-visible:outline-none"
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send() } }}
          placeholder="Опишите своими словами: что купили, когда и что случилось"/>
        <div className="flex items-center justify-between gap-3 px-4 pb-4">
          {/* Счётчик нужен, только когда текст подбирается к лимиту. */}
          <span className="text-sm tabular-nums text-slate-400">{question.length > MAX_LENGTH * 0.8 ? `${question.length} / ${MAX_LENGTH}` : ""}</span>
          <Button type="submit" variant="primary" disabled={!canSend}>Получить ответ <Icon name="arrow" className="h-4 w-4"/></Button>
        </div>
      </div>
      {unfinished && <p className="text-amber-800">Допишите после двоеточия: товар, дата покупки, в чём проблема.</p>}
      <QuestionTemplates disabled={busy} onPick={text => {
        setQuestion(text)
        // Курсор — в конец подставленного начала, чтобы сразу дописывать свою ситуацию.
        requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(text.length, text.length) })
      }}/>
    </form>

    {ask.isPending && <article aria-busy="true" className="rounded-2xl border border-teal-300 bg-surface p-5 shadow-sm md:p-8">
      <h2 className="break-words leading-snug text-slate-500">{asked}</h2>
      {ask.text ? <div className="mt-6" aria-live="polite"><AnswerBody text={ask.text}/></div>
        : <p role="status" className="mt-6 flex items-center gap-3 text-slate-600"><Thinking/> Ищу в законе подходящие статьи…</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
        <p className="text-sm text-slate-500">Ссылки на статьи проверяются, когда ответ готов.</p>
        <Button variant="secondary" onClick={ask.stop}><Icon name="stop" className="h-4 w-4"/> Остановить</Button>
      </div>
    </article>}
    {stopped && <p role="status" className="rounded-xl bg-stone-100 p-4">Ответ остановлен и не сохранён. Вопрос остался в поле ввода.</p>}
    {ask.error && !stopped && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{ask.error.message}</p>}
    {edit.error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{edit.error.message}</p>}
  </>

  if (wide) return <div className="mx-auto grid max-w-7xl grid-cols-[280px_minmax(0,820px)] justify-center gap-10 xl:gap-16">
    <aside aria-label="Мои консультации" className="sticky top-24 flex max-h-[calc(100vh-8rem)] flex-col self-start">
      <Button variant="secondary" aria-current={selectedItem ? undefined : "page"} onClick={newConsultation}
        className={`w-full ${selectedItem ? "" : "border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-300"}`}>
        <Icon name="edit" className="h-4 w-4"/>Новая консультация</Button>
      <h2 className="mt-8 px-3 text-sm font-medium text-slate-500">История</h2>
      <div className="mt-2 space-y-0.5 overflow-y-auto pr-1">
        {historyState}
        {count === 0 && !history.isPending && <p className="px-3 text-sm text-slate-500">Пока пусто: ваши вопросы появятся здесь.</p>}
        {items.map(item => <HistoryRow key={item.id} item={item} compact active={item.id === selectedItem?.id}
          onOpen={() => setSelected(item.id)}/>)}
      </div>
    </aside>
    <div className="min-w-0 space-y-8">
      {selectedItem && !ask.isPending ? card(selectedItem) : <>{main}{showEmpty && empty}</>}
    </div>
  </div>

  return <div className="mx-auto max-w-3xl space-y-10">
    {main}
    <section className="space-y-5">
      <h2 className="flex items-center gap-3 font-display text-2xl">Мои консультации
        {count > 0 && <span className="rounded-full bg-stone-200 px-2.5 py-0.5 font-sans text-sm font-medium text-slate-700">{count}</span>}</h2>
      {historyState}
      {showEmpty && empty}
      {items.map((item, index) => (expanded[item.id] ?? index === 0)
        ? card(item, count > 1 ? () => setExpanded({...expanded, [item.id]: false}) : undefined)
        : <HistoryRow key={item.id} item={item} onOpen={() => setExpanded({...expanded, [item.id]: true})}/>)}
    </section>
  </div>
}
