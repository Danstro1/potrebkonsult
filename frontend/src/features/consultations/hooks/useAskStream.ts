import { useEffect, useRef, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { streamConsultation } from "../api/stream"
import type { Consultation } from "../types"

/** Вопрос с потоковым ответом: text растёт по мере генерации, stop() прерывает её на сервере. */
export function useAskStream(onDone: (item: Consultation) => Promise<void> | void) {
  const [text, setText] = useState("")
  const controller = useRef<AbortController | null>(null)
  const ask = useMutation({
    mutationFn: (question: string) => {
      controller.current = new AbortController()
      setText("")
      return streamConsultation(question, part => setText(previous => previous + part), controller.current.signal,
        () => setText(""))
    },
    onSuccess: onDone,
  })
  // Уход со страницы закрывает соединение: сервер прерывает генерацию и не сохраняет ответ.
  useEffect(() => () => controller.current?.abort(), [])
  return { ...ask, text, stop: () => controller.current?.abort() }
}
