import { useState, type ReactNode } from "react"
import { parseAnswer } from "../answer"

interface Props {
  text: string
  /** Ссылка на источник по номеру; null — номер показывается как обычный текст. */
  citation?: (number: number, key: number) => ReactNode | null
  /** Прятать пояснение под кнопку, если есть вывод или шаги (готовый ответ, а не поток). */
  collapsible?: boolean
}

function Cited({ text, citation }: Pick<Props, "text" | "citation">) {
  return <>{text.split(/(\[\d+\])/g).map((part, index) => {
    const match = /^\[(\d+)\]$/.exec(part)
    return (match && citation?.(Number(match[1]), index)) || part
  })}</>
}

/** Ответ: вывод и шаги видны сразу, пояснение — по запросу. */
export default function AnswerBody({ text, citation, collapsible = false }: Props) {
  const [open, setOpen] = useState(false)
  const { summary, details, steps } = parseAnswer(text.replaceAll("**", ""))
  const hideDetails = collapsible && Boolean(summary || steps.length) && !open
  return <div className="space-y-6">
    {summary && <p className="text-xl font-semibold leading-snug text-slate-900 dark:font-medium md:text-[1.375rem]">
      <Cited text={summary} citation={citation}/></p>}
    {steps.length > 0 && <ol className="space-y-3">{steps.map((step, index) => <li key={index} className="flex gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-700 text-sm font-semibold text-white">{index + 1}</span>
      <span className="pt-0.5 leading-relaxed"><Cited text={step} citation={citation}/></span>
    </li>)}</ol>}
    {details && (hideDetails
      ? <button className="px-0 py-0 font-medium text-teal-800 underline decoration-teal-800/30 underline-offset-4 hover:decoration-teal-800"
        onClick={() => setOpen(true)}>Почему так — подробнее</button>
      : <div className="space-y-3 leading-relaxed text-slate-700">
        {details.split(/\n\s*\n|\n/).filter(paragraph => paragraph.trim()).map((paragraph, index) =>
          <p key={index} className="break-words"><Cited text={paragraph} citation={citation}/></p>)}
      </div>)}
  </div>
}
