import { afterEach, expect, it, vi } from "vitest"
import { streamConsultation } from "./stream"

afterEach(() => vi.unstubAllGlobals())

const consultation = { id: "c1", question: "Вопрос про возврат", helpful: null,
  answer: { text: "Ответ [1]", refusal: false, sources: [] } }

/** Поток, который режет текст на куски по 7 байт: события приходят разорванными. */
function chunkedResponse(body: string, status = 200): Response {
  const bytes = new TextEncoder().encode(body)
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
      controller.close()
    },
  })
  return new Response(stream, { status, headers: { "Content-Type": "text/event-stream" } })
}

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

it("собирает токены и возвращает сохранённую консультацию", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(chunkedResponse(
    sse("token", { text: "Ответ " }) + sse("token", { text: "[1]" }) + sse("done", consultation))))
  const tokens: string[] = []
  const result = await streamConsultation("Вопрос про возврат", t => tokens.push(t), new AbortController().signal)
  expect(tokens).toEqual(["Ответ ", "[1]"])
  expect(result.id).toBe("c1")
})

it("сообщает об ошибке модели из потока", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(chunkedResponse(
    sse("token", { text: "Нач" }) + sse("error", { message: "Сервис модели недоступен. Повторите позже." }))))
  await expect(streamConsultation("Вопрос", () => {}, new AbortController().signal))
    .rejects.toThrow("Сервис модели недоступен. Повторите позже.")
})

it("считает обрыв без события done ошибкой", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(chunkedResponse(sse("token", { text: "Нач" }))))
  await expect(streamConsultation("Вопрос", () => {}, new AbortController().signal)).rejects.toThrow("Ответ прервался")
})

it("передаёт HTTP-ошибку до начала потока", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "Войдите в аккаунт" }), { status: 401 })))
  await expect(streamConsultation("Вопрос", () => {}, new AbortController().signal))
    .rejects.toMatchObject({ status: 401, message: "Войдите в аккаунт" })
})

it("стирает показанный текст, когда сервер начинает ответ заново", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(chunkedResponse(
    sse("token", { text: "Согласно " }) + sse("reset", {}) + sse("token", { text: "Можно [1]." }) + sse("done", consultation))))
  let shown = ""
  await streamConsultation("Вопрос", t => { shown += t }, new AbortController().signal, () => { shown = "" })
  expect(shown).toBe("Можно [1].")
})
