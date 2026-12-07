import { useState } from "react"
import { useDownloadDocx, useDraftClaim } from "../hooks/useClaim"
import { DEMAND_LABELS, type ClaimFormData, type DemandType } from "../types"

type TextField = "full_name" | "contact" | "seller_name" | "seller_address" | "product"

const FIELDS: { name: TextField; label: string; min: number; max: number; autoComplete?: string }[] = [
  { name: "full_name", label: "Ваши фамилия, имя, отчество", min: 2, max: 200, autoComplete: "name" },
  { name: "contact", label: "Ваш адрес или e-mail для ответа", min: 5, max: 300 },
  { name: "seller_name", label: "Продавец или исполнитель (название)", min: 2, max: 200 },
  { name: "seller_address", label: "Адрес продавца", min: 5, max: 300 },
  { name: "product", label: "Товар или услуга", min: 2, max: 200 },
]

/** Сегодняшняя дата в часовом поясе пользователя в формате YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("sv-SE")

export default function ClaimForm({ problem }: { problem: string }) {
  const [demand, setDemand] = useState<DemandType>("refund")
  const [text, setText] = useState("")
  // Последние отправленные данные: после «Изменить данные» поля заполняются заново.
  const [values, setValues] = useState<ClaimFormData | null>(null)
  const [copied, setCopied] = useState("")
  const draft = useDraftClaim()
  const download = useDownloadDocx()

  if (draft.data) return <section className="mt-4 space-y-3 rounded-lg bg-stone-50 p-4">
    <h3 className="font-semibold">Черновик претензии</h3>
    {!draft.data.justification_generated && <p role="note" className="rounded-md bg-amber-50 p-3">
      Подходящих статей для подробного обоснования не нашлось: в претензии только стандартные нормы закона.
      Проверьте текст и при необходимости дополните его.</p>}
    <label className="block">Текст можно отредактировать перед отправкой
      <textarea className="mt-1 font-serif" rows={16} value={text} onChange={e => setText(e.target.value)}/></label>
    <div className="flex flex-wrap items-center gap-2">
      <button className="bg-teal-800 text-white" disabled={download.isPending || !text.trim()}
        onClick={() => download.mutate(text)}>Скачать .docx</button>
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(text); setCopied("Скопировано") }
        catch { setCopied("Выделите текст и скопируйте вручную") }
      }}>Скопировать</button>
      <button onClick={() => { draft.reset(); setCopied("") }}>Изменить данные</button>
      <span role="status">{copied}</span>
    </div>
    {download.error && <p role="alert">{download.error.message}</p>}
    <p className="text-sm text-slate-600">Это черновик, а не юридическая консультация. Сохраните копию претензии
      с отметкой продавца о получении или отправьте её заказным письмом с описью вложения.</p>
  </section>

  return <form className="mt-4 space-y-3 rounded-lg bg-stone-50 p-4" onSubmit={e => {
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
    <h3 className="font-semibold">Претензия продавцу</h3>
    <p className="text-sm text-slate-600">Имя, адреса и название продавца подставляются в шаблон: они не передаются
      языковой модели и не сохраняются на сервере.</p>
    <div className="grid gap-3 md:grid-cols-2">
      {FIELDS.map(field => <label key={field.name} className="block">{field.label}
        <input name={field.name} required minLength={field.min} maxLength={field.max} autoComplete={field.autoComplete}
          defaultValue={values?.[field.name]} disabled={draft.isPending}/></label>)}
      <label className="block">Дата покупки
        <input name="purchase_date" type="date" required max={today()} defaultValue={values?.purchase_date}
          disabled={draft.isPending}/></label>
    </div>
    <label className="block">Что случилось
      <textarea name="problem" rows={4} required minLength={20} maxLength={2000} defaultValue={values?.problem ?? problem}
        disabled={draft.isPending}/></label>
    <fieldset>
      <legend>Ваше требование</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {(Object.keys(DEMAND_LABELS) as DemandType[]).map(value => <label key={value}
          className={`cursor-pointer rounded-md border px-3 py-2 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-teal-700 ${demand === value ? "border-teal-800 bg-teal-50" : "bg-white"}`}>
          <input type="radio" name="demand" value={value} checked={demand === value} onChange={() => setDemand(value)}
            className="sr-only" disabled={draft.isPending}/>{DEMAND_LABELS[value]}</label>)}
      </div>
    </fieldset>
    {demand !== "other" && <p className="text-sm text-slate-600">Шаблон рассчитан на товар с недостатком:
      сроки и неустойку подставим по статьям 20–23 Закона о защите прав потребителей. Для услуг выберите «Иное требование».</p>}
    {demand === "other" && <label className="block">Опишите требование
      <textarea name="demand_text" rows={2} required maxLength={500} defaultValue={values?.demand_text}
        disabled={draft.isPending}/></label>}
    {draft.error && <p role="alert">{draft.error.message}</p>}
    <button className="bg-teal-800 text-white" disabled={draft.isPending}>Составить претензию</button>
    {draft.isPending && <span role="status" className="ml-3">Подбираем статьи и составляем текст…</span>}
  </form>
}
