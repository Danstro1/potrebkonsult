import { useState } from "react"
import AnswerCard from "./AnswerCard"
import type { Consultation } from "../types"

const example: Consultation = {
  id: "demo", question: "В магазине сказали, что без чека претензию не примут. Что делать?",
  answer: { refusal: false, text: "Укажите в претензии обстоятельства покупки. Отсутствие чека само по себе не служит основанием для отказа в требованиях по поводу недостатка товара [1].",
    sources: [{title: "Закон о защите прав потребителей · ст. 18, п. 5",
      excerpt: "Отсутствие у потребителя кассового или товарного чека либо иного документа, удостоверяющих факт и условия покупки товара, не является основанием для отказа в удовлетворении его требований."}] },
  helpful: null,
}

export default function Demo() {
  const [item, setItem] = useState(example)
  return <div className="mx-auto max-w-3xl space-y-6">
    <div><h1 className="font-display text-4xl">Пример консультации</h1>
      <p className="mt-2 text-slate-600">Так выглядит ответ ассистента: нажмите на номер в квадратных скобках, чтобы открыть
        текст статьи, или на «Претензия продавцу», чтобы увидеть шаблон.</p></div>
    <AnswerCard item={item} busy={false} onVote={vote => setItem({...item, helpful: vote.helpful,
      feedback_reason: vote.reason ?? null, feedback_comment: vote.comment ?? null})}/></div>
}
