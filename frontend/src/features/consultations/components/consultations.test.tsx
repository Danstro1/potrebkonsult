import { afterEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import AnswerCard from "./AnswerCard"
import AuthForm from "./AuthForm"
import Demo from "./Demo"
import QuestionTemplates from "./QuestionTemplates"
import Workspace from "./Workspace"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("показывает раскрываемый источник и черновик", () => {
  render(<Demo/>)
  fireEvent.click(screen.getByRole("link", {name: "Открыть источник 1"}))
  expect(screen.getByText(/Отсутствие у потребителя/).closest("details")?.open).toBe(true)
  fireEvent.click(screen.getByText("Черновик претензии"))
  expect(screen.getByRole("textbox")).toHaveProperty("value", expect.stringContaining("ПРЕТЕНЗИЯ"))
})

it("отображает выбранную оценку", () => {
  render(<Demo/>)
  fireEvent.click(screen.getByText("Полезно"))
  expect(screen.getByText("Полезно").getAttribute("aria-pressed")).toBe("true")
})

it("при отказе показывает причину", () => {
  render(<AnswerCard item={{id:"1",question:"Можно уточнить?",helpful:null,
    answer:{refusal:true,text:"Нет контекста",sources:[]}}} busy={false} onVote={() => {}}/>)
  expect(screen.getByText("Нет контекста")).toBeTruthy()
  expect(screen.queryByText("Черновик претензии")).toBeNull()
})

it("показывает ошибку входа от API", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({detail:"Неверное имя или пароль"}), {status:401})))
  render(<QueryClientProvider client={new QueryClient()}><AuthForm/></QueryClientProvider>)
  fireEvent.submit(screen.getByText("Войти").closest("form")!)
  expect((await screen.findByRole("alert")).textContent).toBe("Неверное имя или пароль")
})

it("после «Не помогло» собирает причину и комментарий", () => {
  const onVote = vi.fn()
  const item = {id: "2", question: "Вопрос про возврат", helpful: false,
    answer: {refusal: false, text: "Ответ [1]", sources: [{title: "ст. 18", excerpt: "Текст"}]}}
  render(<AnswerCard item={item} busy={false} onVote={onVote}/>)
  const send = screen.getByText("Отправить отзыв")
  expect(send).toHaveProperty("disabled", true)
  fireEvent.click(screen.getByLabelText("Непонятно написано"))
  fireEvent.change(screen.getByLabelText("Комментарий (необязательно)"), {target: {value: "  Про сроки  "}})
  fireEvent.click(send)
  expect(onVote).toHaveBeenCalledWith({helpful: false, reason: "unclear", comment: "Про сроки"})
})

it("форма отзыва скрыта, пока ответ не оценён как бесполезный", () => {
  render(<Demo/>)
  expect(screen.queryByText("Что не так с ответом?")).toBeNull()
  fireEvent.click(screen.getByText("Не помогло"))
  expect(screen.getByText("Что не так с ответом?")).toBeTruthy()
})

it("подставляет начало типового вопроса", () => {
  const onPick = vi.fn()
  render(<QuestionTemplates disabled={false} onPick={onPick}/>)
  fireEvent.click(screen.getByText("Навязали услугу"))
  expect(onPick).toHaveBeenCalledWith(expect.stringContaining("навязали платную"))
})

it("показывает ответ по мере генерации и обновляет историю", async () => {
  const saved = {id: "c1", question: "Можно ли вернуть телефон?", helpful: null,
    answer: {text: "Можно [1].", refusal: false, sources: [{title: "ст. 18", excerpt: "Текст"}]}}
  let release: () => void = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode('event: token\ndata: {"text": "Можно "}\n\n'))
      await gate
      controller.enqueue(encoder.encode(`event: done\ndata: ${JSON.stringify(saved)}\n\n`))
      controller.close()
    },
  })
  let historyCalls = 0
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => {
    if (url === "/api/auth/me") return Promise.resolve(new Response(JSON.stringify({username: "ivan", role: "user"})))
    if (url === "/api/consultations/stream") return Promise.resolve(new Response(body))
    historyCalls += 1
    return Promise.resolve(new Response(JSON.stringify(historyCalls > 1 ? [saved] : [])))
  }))
  render(<QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}><Workspace/></QueryClientProvider>)
  fireEvent.change(await screen.findByLabelText("Опишите вашу ситуацию"), {target: {value: "Можно ли вернуть телефон?"}})
  fireEvent.click(screen.getByText("Получить консультацию"))
  expect(await screen.findByText("Можно")).toBeTruthy()
  expect(screen.getByText("Остановить")).toBeTruthy()
  release()
  expect(await screen.findByText("Ответ ассистента")).toBeTruthy()
  expect(screen.queryByText("Остановить")).toBeNull()
  expect(screen.getByLabelText("Опишите вашу ситуацию")).toHaveProperty("value", "")
})

it("не отправляет шаблон, пока его не дописали", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => Promise.resolve(new Response(
    JSON.stringify(url === "/api/auth/me" ? {username: "ivan", role: "user"} : [])))))
  render(<QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}><Workspace/></QueryClientProvider>)
  fireEvent.click(await screen.findByText("Хочу вернуть товар"))
  expect(screen.getByText("Получить консультацию")).toHaveProperty("disabled", true)
  expect(screen.getByText(/Допишите после двоеточия/)).toBeTruthy()
  const input = screen.getByLabelText("Опишите вашу ситуацию") as HTMLTextAreaElement
  fireEvent.change(input, {target: {value: input.value + "кроссовки, 3 дня назад"}})
  expect(screen.getByText("Получить консультацию")).toHaveProperty("disabled", false)
})
