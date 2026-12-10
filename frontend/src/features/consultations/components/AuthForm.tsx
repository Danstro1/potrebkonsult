import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import { request } from "../api/request"
import { meKey } from "../hooks/useMe"
import type { Identity } from "../types"
import Button from "../../../components/ui/Button"
import Icon from "../../../components/ui/Icon"

const FEATURES = [
  "Ответ простыми словами со ссылками на статьи закона",
  "Черновик претензии продавцу — скачать в Word",
  "История ваших консультаций сохраняется",
]

export default function AuthForm() {
  const [register, setRegister] = useState(false)
  const cache = useQueryClient()
  const auth = useMutation({
    mutationFn: (values: {username: string; password: string}) =>
      request<Identity>("auth/" + (register ? "register" : "login"), "POST", values),
    onSuccess: identity => cache.setQueryData(meKey, identity),
  })
  const tab = (active: boolean) => `flex-1 rounded-lg py-2 ${active ? "bg-surface text-teal-800 shadow-sm" : "bg-transparent text-slate-600"}`
  return <div className="mx-auto grid max-w-5xl items-center gap-8 md:grid-cols-2 md:gap-14 md:py-6">
    <section>
      <h1 className="font-display text-4xl leading-tight md:text-5xl">Разберёмся с вашими правами покупателя</h1>
      <p className="mt-4 text-lg text-slate-600">Опишите ситуацию своими словами — ассистент найдёт подходящие статьи
        Закона «О защите прав потребителей» и подскажет, что делать.</p>
      <ul className="mt-6 space-y-3">{FEATURES.map(feature => <li key={feature} className="flex gap-3">
        <span className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-teal-100 text-teal-700"><Icon name="check" className="h-4 w-4"/></span>
        {feature}</li>)}</ul>
      <Link to="/demo" className="mt-6 inline-flex items-center gap-2 font-medium text-teal-800 underline">
        Посмотреть пример консультации <Icon name="arrow" className="h-4 w-4"/></Link>
    </section>
    <form className="rounded-2xl border border-stone-200 bg-surface p-6 shadow-sm md:p-8" onSubmit={e => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      auth.mutate({ username: String(data.get("username")), password: String(data.get("password")) })
    }}>
      <div className="flex gap-1 rounded-xl bg-stone-100 p-1" role="group" aria-label="Вход или регистрация">
        <button type="button" className={tab(!register)} aria-pressed={!register} onClick={() => { auth.reset(); setRegister(false) }}>Вход</button>
        <button type="button" className={tab(register)} aria-pressed={register} onClick={() => { auth.reset(); setRegister(true) }}>Регистрация</button>
      </div>
      <h2 className="mt-6 font-display text-2xl">{register ? "Создайте аккаунт" : "Вход в личный кабинет"}</h2>
      <label className="mt-5 block font-medium">Имя пользователя
        <input className="mt-1.5" name="username" required pattern="[A-Za-z0-9_\-]{3,64}" autoComplete="username"/></label>
      <p className="mt-1 text-sm text-slate-500">От 3 до 64 латинских букв, цифр, дефисов или подчёркиваний.</p>
      <label className="mt-4 block font-medium">Пароль
        <input className="mt-1.5" name="password" type="password" required minLength={10} maxLength={128}
          autoComplete={register ? "new-password" : "current-password"}/></label>
      {register && <p className="mt-1 text-sm text-slate-500">Минимум 10 символов.</p>}
      {auth.error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-800">{auth.error.message}</p>}
      <Button type="submit" variant="primary" size="lg" className="mt-6 w-full" disabled={auth.isPending}>
        {register ? "Зарегистрироваться" : "Войти"}</Button>
    </form>
  </div>
}
