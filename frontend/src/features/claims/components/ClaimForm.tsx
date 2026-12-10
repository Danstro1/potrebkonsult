import { useState } from "react"
import { useDownloadDocx, useDraftClaim } from "../hooks/useClaim"
import { DEMAND_HINTS, DEMAND_LABELS, type ClaimFormData, type DemandType } from "../types"
import Button from "../../../components/ui/Button"
import Icon from "../../../components/ui/Icon"

type TextField = "full_name" | "contact" | "seller_name" | "seller_address" | "product"

interface Field { name: TextField; label: string; min: number; max: number; autoComplete?: string; placeholder?: string }

const GROUPS: { title: string; fields: Field[] }[] = [
  { title: "О вас", fields: [
    { name: "full_name", label: "Ваши фамилия, имя, отчество", min: 2, max: 200, autoComplete: "name", placeholder: "Иванов Иван Иванович" },
    { name: "contact", label: "Ваш адрес или e-mail для ответа", min: 5, max: 300, placeholder: "г. Москва, ул. Ленина, д. 1, кв. 2" },
  ] },
  { title: "Продавец", fields: [
    { name: "seller_name", label: "Продавец или исполнитель (название)", min: 2, max: 200, placeholder: "ООО «Ромашка»" },
    { name: "seller_address", label: "Адрес продавца", min: 5, max: 300, placeholder: "Адрес магазина или юридический адрес из чека" },
  ] },
]

const STEPS = ["Данные", "Проверка и скачивание"]

/** Сегодняшняя дата в часовом поясе пользователя в формате YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("sv-SE")

function Steps({ current }: { current: number }) {
  return <ol className="flex flex-wrap items-center gap-2 text-sm">
    {STEPS.map((step, index) => <li key={step} className="flex items-center gap-2">
      {index > 0 && <span className="h-px w-6 bg-stone-300" aria-hidden="true"/>}
      <span aria-current={index === current ? "step" : undefined} className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
        index < current ? "bg-teal-600 text-white" : index === current ? "bg-teal-700 text-white" : "bg-stone-200 text-slate-600"}`}>
        {index < current ? <Icon name="check" className="h-3.5 w-3.5"/> : index + 1}</span>
      <span className={index === current ? "font-medium text-slate-900" : "text-slate-500"}>{step}</span>
    </li>)}
  </ol>
}

export default function ClaimForm({ problem }: { problem: string }) {
  const [demand, setDemand] = useState<DemandType>("refund")
  const [text, setText] = useState("")
  // Последние отправленные данные: после «Изменить данные» поля заполняются заново.
  const [values, setValues] = useState<ClaimFormData | null>(null)
  const [copied, setCopied] = useState("")
  const draft = useDraftClaim()
  const download = useDownloadDocx()

  if (draft.data) return <section className="mt-5 space-y-4">
    <Steps current={1}/>
    <h3 className="font-display text-2xl">Претензия готова — проверьте текст</h3>
    {!draft.data.justification_generated && <p role="note" className="flex gap-3 rounded-xl bg-amber-50 p-4 text-amber-950">
      <Icon name="info" className="mt-0.5 h-5 w-5 text-amber-700"/>
      <span>Подходящих статей для подробного обоснования не нашлось: в претензии только стандартные нормы закона.
        Проверьте текст и при необходимости дополните его.</span></p>}
    <label className="block text-sm font-medium text-slate-600">Текст можно отредактировать перед отправкой
      <textarea className="mt-2 rounded-lg border-stone-200 bg-surface p-6 font-serif text-base leading-relaxed text-slate-900 shadow-md md:p-10"
        rows={18} value={text} onChange={e => setText(e.target.value)}/></label>
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" size="lg" disabled={download.isPending || !text.trim()} onClick={() => download.mutate(text)}>
        <Icon name="download"/>Скачать .docx</Button>
      <Button onClick={async () => {
        try { await navigator.clipboard.writeText(text); setCopied("Скопировано") }
        catch { setCopied("Выделите текст и скопируйте вручную") }
      }}><Icon name="copy" className="h-4 w-4"/>Скопировать</Button>
      <Button variant="ghost" onClick={() => { draft.reset(); setCopied("") }}><Icon name="edit" className="h-4 w-4"/>Изменить данные</Button>
      <span role="status" className="text-teal-800">{copied}</span>
    </div>
    {download.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{download.error.message}</p>}
    <p className="text-sm text-slate-500">Это черновик, а не юридическая консультация. Вручите претензию продавцу и попросите отметку
      о получении на вашем экземпляре или отправьте заказным письмом с описью вложения.</p>
  </section>

  return <form className="mt-5 space-y-6" onSubmit={e => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const get = (name: string) => String(form.get(name) ?? "")
    const data: ClaimFormData = {
      full_name: get("full_name"), contact: get("contact"), seller_name: get("seller_name"),
      seller_address: get("seller_address"), product: get("product"), purchase_date: get("purchase_date"),
      problem: get("problem"), demand, demand_text: demand === "other" ? get("demand_text") : undefined,
    }
    setValues(data)
    draft.mutate(data, { onSuccess: result => setText(result.text) })
  }}>
    <div className="space-y-3">
      <Steps current={0}/>
      <h3 className="font-display text-2xl">Претензия продавцу</h3>
      <p className="text-slate-600">Заполните данные — мы подставим их в шаблон, подберём статьи закона и подготовим
        документ, который можно скачать в Word.</p>
      <p className="flex gap-2 text-sm text-slate-500"><Icon name="lock" className="h-4 w-4"/>
        Имя, адреса и название продавца подставляются в шаблон: они не передаются языковой модели и не сохраняются на сервере.</p>
    </div>
    {GROUPS.map(group => <fieldset key={group.title} className="rounded-xl border border-stone-200 bg-surface p-4">
      <legend className="px-1 font-semibold">{group.title}</legend>
      <div className="grid gap-4 md:grid-cols-2">{group.fields.map(field =>
        <label key={field.name} className="block text-[15px] font-medium">{field.label}
          <input className="mt-1.5 font-normal" name={field.name} required minLength={field.min} maxLength={field.max}
            autoComplete={field.autoComplete} placeholder={field.placeholder}
            defaultValue={values?.[field.name]} disabled={draft.isPending}/></label>)}</div>
    </fieldset>)}
    <fieldset className="rounded-xl border border-stone-200 bg-surface p-4">
      <legend className="px-1 font-semibold">Покупка</legend>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-[15px] font-medium">Товар или услуга
          <input className="mt-1.5 font-normal" name="product" required minLength={2} maxLength={200} placeholder="Смартфон Model X"
            defaultValue={values?.product} disabled={draft.isPending}/></label>
        <label className="block text-[15px] font-medium">Дата покупки
          <input className="mt-1.5 font-normal" name="purchase_date" type="date" required max={today()}
            defaultValue={values?.purchase_date} disabled={draft.isPending}/></label>
      </div>
      <label className="mt-4 block text-[15px] font-medium">Что случилось
        <textarea className="mt-1.5 font-normal" name="problem" rows={4} required minLength={20} maxLength={2000}
          defaultValue={values?.problem ?? problem} disabled={draft.isPending}/></label>
      <p className="mt-1 text-sm text-slate-500">Не указывайте здесь ФИО и контакты — эта часть уходит языковой модели.</p>
    </fieldset>
    <fieldset>
      <legend className="font-semibold">Ваше требование</legend>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {(Object.keys(DEMAND_LABELS) as DemandType[]).map(value => <label key={value}
          className={`cursor-pointer rounded-xl border-2 p-3 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-teal-600 ${
            demand === value ? "border-teal-600 bg-teal-50" : "border-stone-200 bg-surface hover:border-teal-300"}`}>
          <input type="radio" name="demand" value={value} checked={demand === value} onChange={() => setDemand(value)}
            aria-label={DEMAND_LABELS[value]} className="sr-only" disabled={draft.isPending}/>
          <span className="block font-medium">{DEMAND_LABELS[value]}</span>
          <span className="mt-0.5 block text-sm text-slate-500">{DEMAND_HINTS[value]}</span></label>)}
      </div>
    </fieldset>
    {demand !== "other" && <p className="text-sm text-slate-500">Шаблон рассчитан на товар с недостатком:
      сроки и неустойку подставим по статьям 20–23 Закона о защите прав потребителей. Для услуг выберите «Иное требование».</p>}
    {demand === "other" && <label className="block text-[15px] font-medium">Опишите требование
      <textarea className="mt-1.5 font-normal" name="demand_text" rows={2} required maxLength={500} defaultValue={values?.demand_text}
        disabled={draft.isPending}/></label>}
    {draft.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{draft.error.message}</p>}
    <div className="flex flex-wrap items-center gap-4">
      <Button type="submit" variant="primary" size="lg" disabled={draft.isPending}><Icon name="document"/>Составить претензию</Button>
      {draft.isPending && <span role="status" className="text-slate-600">Подбираем статьи и составляем текст — это 10–30 секунд…</span>}
    </div>
  </form>
}
