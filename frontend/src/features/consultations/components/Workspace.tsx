import { useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ApiError, request } from "../api/request"
import { useAskStream } from "../hooks/useAskStream"
import { historyKey, useHistory } from "../hooks/useHistory"
import { useMe } from "../hooks/useMe"
import AnswerCard from "./AnswerCard"
import AuthForm from "./AuthForm"
import QuestionTemplates from "./QuestionTemplates"
import ClaimForm from "../../claims/components/ClaimForm"
import { isUnfinishedTemplate } from "../templates"

export default function Workspace() {
  const [question, setQuestion] = useState("")
  const [asked, setAsked] = useState("")
  const input = useRef<HTMLTextAreaElement>(null)
  const cache = useQueryClient()
  const me = useMe()
  const history = useHistory(me.data?.username)
  const resetOnUnauthorized = (error: Error) => { if (error instanceof ApiError && error.status === 401) cache.clear() }
  const edit = useMutation({
    mutationFn: (op: {path: string; method: string; body?: unknown}) => request(op.path, op.method, op.body),
    onSuccess: async (_, op) => {
      if (op.path === "auth/logout") { setQuestion(""); cache.clear(); return }
      await cache.invalidateQueries({ queryKey: historyKey(me.data?.username) })
    },
    onError: resetOnUnauthorized,
  })
  const ask = useAskStream(async () => {
    setQuestion("")
    await cache.invalidateQueries({ queryKey: historyKey(me.data?.username) })
  })
  const busy = edit.isPending || ask.isPending
  if (me.isPending) return <p role="status">Проверяем сессию…</p>
  if (me.error instanceof ApiError && me.error.status === 401) return <AuthForm/>
  if (me.error) return <p role="alert">{me.error.message} <button onClick={() => me.refetch()}>Повторить</button></p>
  const stopped = ask.error?.name === "AbortError"
  const unfinished = isUnfinishedTemplate(question)
  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-3xl font-semibold">Мои консультации</h1>
      <button disabled={busy} onClick={() => edit.mutate({path:"auth/logout", method:"POST"})}>Выйти · {me.data?.username}</button></header>
    <form className="space-y-3 rounded-xl border bg-white p-5" onSubmit={e => {
      e.preventDefault()
      setAsked(question.trim())
      ask.mutate(question.trim(), { onError: resetOnUnauthorized })
    }}>
      <QuestionTemplates disabled={busy} onPick={text => {
        setQuestion(text)
        // Курсор — в конец подставленного начала, чтобы сразу дописывать свою ситуацию.
        requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(text.length, text.length) })
      }}/>
      <label className="block font-medium">Опишите вашу ситуацию<textarea ref={input} className="mt-2" rows={3} value={question}
        onChange={e => setQuestion(e.target.value)} maxLength={2000} disabled={busy}
        placeholder="Что произошло и чего вы хотите добиться?"/></label>
      {unfinished && <p className="text-sm text-slate-700">Допишите после двоеточия, что произошло: товар, дата покупки, в чём проблема.</p>}
      <button className="bg-teal-800 text-white" disabled={busy || unfinished || question.trim().length < 10}>Получить консультацию</button>
    </form>
    {ask.isPending && <article aria-busy="true" className="rounded-xl border bg-white p-5 shadow-sm md:p-7">
      <h2 className="break-words text-xl font-semibold">{asked}</h2>
      {ask.text ? <p className="mt-4 whitespace-pre-wrap break-words" aria-live="polite">{ask.text.replaceAll("**", "")}</p>
        : <p role="status" className="mt-4 text-slate-600">Ищу в законе подходящие статьи…</p>}
      <p className="mt-3 text-sm text-slate-600">Ссылки на статьи проверяются, когда ответ готов.</p>
      <button className="mt-3 bg-stone-100" onClick={ask.stop}>Остановить</button>
    </article>}
    {stopped && <p role="status">Ответ остановлен и не сохранён. Вопрос остался в поле ввода.</p>}
    {ask.error && !stopped && <p role="alert">{ask.error.message}</p>}
    {edit.error && <p role="alert">{edit.error.message}</p>}
    {history.isPending && <p>Загружаем историю…</p>}
    {history.error && <p role="alert">{history.error.message} <button onClick={() => history.refetch()}>Повторить</button></p>}
    {history.data?.length === 0 && !ask.isPending && <p>Здесь появится ваша первая консультация.</p>}
    {history.data?.map(item => <AnswerCard key={item.id} item={item} busy={busy}
      onVote={vote => edit.mutate({path:"consultations/"+item.id, method:"PATCH", body:vote})}
      onDelete={() => edit.mutate({path:"consultations/"+item.id, method:"DELETE"})}
      claim={<ClaimForm problem={item.question}/>}/>)}
  </div>
}
