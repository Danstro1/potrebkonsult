import { apiError } from "./request"
import type { Consultation } from "../types"

interface ServerEvent {
  event: string
  data: { text?: string; message?: string } & Partial<Consultation>
}

function parseEvent(block: string): ServerEvent {
  let event = "message"
  let data = ""
  for (const line of block.split("\n")) {
    if (line.startsWith("event: ")) event = line.slice(7)
    else if (line.startsWith("data: ")) data += line.slice(6)
  }
  return { event, data: JSON.parse(data) }
}

/**
 * Задаёт вопрос и читает ответ потоком SSE. Нативный EventSource не умеет POST,
 * поэтому поток читается через fetch и ReadableStream.
 */
export async function streamConsultation(
  question: string, onToken: (text: string) => void, signal: AbortSignal, onReset: () => void = () => {},
): Promise<Consultation> {
  const response = await fetch("/api/consultations/stream", {
    method: "POST", credentials: "same-origin", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }).catch(error => {
    if (signal.aborted) throw error
    throw new Error("Не удалось подключиться к серверу.")
  })
  if (!response.ok) throw await apiError(response)
  if (!response.body) throw new Error("Браузер не поддерживает потоковые ответы.")
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let end: number
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const { event, data } = parseEvent(buffer.slice(0, end))
      buffer = buffer.slice(end + 2)
      if (event === "token" && data.text) onToken(data.text)
      // Сервер начал ответ заново (модель перешла на другой язык) — показанный текст стирается.
      else if (event === "reset") onReset()
      else if (event === "error") throw new Error(data.message ?? "Ошибка сервера. Повторите позже.")
      else if (event === "done") return data as Consultation
    }
  }
  throw new Error("Ответ прервался. Повторите запрос.")
}
