import { afterEach, expect, it, vi } from "vitest"
import UserMenu from "./UserMenu"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import AnswerCard, { shortTitle } from "./AnswerCard"
import AuthForm from "./AuthForm"
import Demo from "./Demo"
import QuestionTemplates from "./QuestionTemplates"
import Workspace from "./Workspace"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("показывает раскрываемый источник и черновик", () => {
  render(<Demo/>)
  expect(screen.queryByText(/Отсутствие у потребителя/)).toBeNull()
  fireEvent.click(screen.getByRole("button", {name: "Открыть источник 1"}))
  expect(screen.getByText(/Отсутствие у потребителя/)).toBeTruthy()
  fireEvent.click(screen.getByText("Составить претензию"))
  expect(screen.getByRole("textbox")).toHaveProperty("value", expect.stringContaining("ПРЕТЕНЗИЯ"))
})

it("отображает выбранную оценку", () => {
  render(<Demo/>)
  fireEvent.click(screen.getByRole("button", {name: "Полезно"}))
  expect(screen.getByRole("button", {name: "Полезно"}).getAttribute("aria-pressed")).toBe("true")
})

it("при отказе показывает причину", () => {
  render(<AnswerCard item={{id:"1",question:"Можно уточнить?",helpful:null,
    answer:{refusal:true,text:"Нет контекста",sources:[]}}} busy={false} onVote={() => {}}/>)
  expect(screen.getByText("Нет контекста")).toBeTruthy()
  expect(screen.queryByText("Составить претензию")).toBeNull()
})

it("показывает ошибку входа от API", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({detail:"Неверное имя или пароль"}), {status:401})))
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthForm/></MemoryRouter></QueryClientProvider>)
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
  fireEvent.click(screen.getByRole("button", {name: "Не помогло"}))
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
  fireEvent.click(screen.getByText("Получить ответ"))
  expect(await screen.findByText("Можно")).toBeTruthy()
  expect(screen.getByText("Остановить")).toBeTruthy()
  release()
  expect(await screen.findByRole("button", {name: "Открыть источник 1"})).toBeTruthy()
  await waitFor(() => expect(screen.queryByText("Остановить")).toBeNull())
  expect(screen.getByLabelText("Опишите вашу ситуацию")).toHaveProperty("value", "")
})

it("не отправляет шаблон, пока его не дописали", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => Promise.resolve(new Response(
    JSON.stringify(url === "/api/auth/me" ? {username: "ivan", role: "user"} : [])))))
  render(<QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}><Workspace/></QueryClientProvider>)
  fireEvent.click(await screen.findByText("Хочу вернуть товар"))
  expect(screen.getByText("Получить ответ")).toHaveProperty("disabled", true)
  expect(screen.getByText(/Допишите после двоеточия/)).toBeTruthy()
  const input = screen.getByLabelText("Опишите вашу ситуацию") as HTMLTextAreaElement
  fireEvent.change(input, {target: {value: input.value + "кроссовки, 3 дня назад"}})
  expect(screen.getByText("Получить ответ")).toHaveProperty("disabled", false)
})

it("на широком экране: история сбоку, просмотр консультации скрывает форму нового вопроса", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query,
    addEventListener: () => {}, removeEventListener: () => {} }))
  const history = [
    {id: "new", question: "Свежий вопрос про возврат телефона", helpful: null, created_at: "2026-12-10T12:00:00Z",
      answer: {refusal: false, text: "Коротко: Можно вернуть [1].", sources: [{title: "Статья 18", excerpt: "т"}]}},
    {id: "old", question: "Старый вопрос про химчистку пальто", helpful: null, created_at: "2026-12-07T12:00:00Z",
      answer: {refusal: false, text: "Коротко: Исполнитель отвечает [1].", sources: [{title: "Статья 35", excerpt: "т"}]}},
  ]
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => Promise.resolve(new Response(
    JSON.stringify(url === "/api/auth/me" ? {username: "ivan", role: "user"} : history)))))
  render(<QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}><Workspace/></QueryClientProvider>)
  const sidebar = await screen.findByRole("complementary", {name: "Мои консультации"})
  expect(await within(sidebar).findByText("Старый вопрос про химчистку пальто")).toBeTruthy()
  expect(screen.getByLabelText("Опишите вашу ситуацию")).toBeTruthy()
  expect(screen.queryByText(/Можно вернуть/)).toBeNull()

  fireEvent.click(within(sidebar).getByText("Свежий вопрос про возврат телефона"))
  expect(await screen.findByText(/Можно вернуть/)).toBeTruthy()
  expect(screen.queryByLabelText("Опишите вашу ситуацию")).toBeNull()

  fireEvent.click(within(sidebar).getByText("Старый вопрос про химчистку пальто"))
  expect(await screen.findByText(/Исполнитель отвечает/)).toBeTruthy()
  expect(screen.queryByText(/Можно вернуть/)).toBeNull()

  fireEvent.click(screen.getByText("Новая консультация"))
  expect(screen.getByLabelText("Опишите вашу ситуацию")).toBeTruthy()
  expect(screen.queryByText(/Исполнитель отвечает/)).toBeNull()
})

it("показывает вывод и шаги сразу, а пояснение — по кнопке", () => {
  render(<AnswerCard busy={false} onVote={() => {}} item={{id: "3", question: "Вопрос про ремонт пальто", helpful: null,
    answer: {refusal: false, sources: [{title: "Статья 35. Выполнение работы из материала потребителя", excerpt: "Текст статьи"}],
      text: "Коротко: Можно требовать ремонт [1].\nПодробнее: Исполнитель отвечает за вещь.\nЧто делать:\n1. Напишите претензию."}}}/>)
  expect(screen.getByText(/Можно требовать ремонт/)).toBeTruthy()
  expect(screen.getByText("Напишите претензию.")).toBeTruthy()
  expect(screen.queryByText("Исполнитель отвечает за вещь.")).toBeNull()
  fireEvent.click(screen.getByText("Почему так — подробнее"))
  expect(screen.getByText("Исполнитель отвечает за вещь.")).toBeTruthy()
  expect(screen.getByText("ст. 35")).toBeTruthy()
})

it("сокращает названия источников", () => {
  expect(shortTitle("Статья 26.1. Дистанционный способ продажи товара")).toBe("ст. 26.1")
  expect(shortTitle("Закон РФ «О защите прав потребителей» · ст. 15")).toBe("ст. 15")
  expect(shortTitle("Преамбула")).toBe("Преамбула")
})

it("склеивает фрагменты одной статьи в одну метку", () => {
  const title = "Статья 25. Право потребителя на обмен товара надлежащего качества"
  render(<AnswerCard busy={false} onVote={() => {}} item={{id: "4", question: "Можно ли вернуть куртку?", helpful: null,
    answer: {refusal: false, text: "Коротко: Можно [1][2].", sources: [{title, excerpt: "Первый фрагмент"}, {title, excerpt: "Второй фрагмент"}]}}}/>)
  expect(screen.getAllByText("ст. 25")).toHaveLength(1)
  fireEvent.click(screen.getByText("ст. 25"))
  expect(screen.getByText(/Первый фрагмент/)).toBeTruthy()
  expect(screen.getByText(/Второй фрагмент/)).toBeTruthy()
})

it("после выхода сразу показывает форму входа без перезагрузки", async () => {
  let loggedIn = true
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string, init?: RequestInit) => {
    if (url === "/api/auth/logout" && init?.method === "POST") { loggedIn = false; return Promise.resolve(new Response(null, {status: 204})) }
    if (!loggedIn) return Promise.resolve(new Response(JSON.stringify({detail: "Требуется вход"}), {status: 401}))
    return Promise.resolve(new Response(JSON.stringify(url === "/api/auth/me" ? {username: "ivan", role: "user"} : [])))
  }))
  render(<QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}>
    <MemoryRouter><UserMenu/><Workspace/></MemoryRouter></QueryClientProvider>)
  fireEvent.click(await screen.findByText("Выйти"))
  expect(await screen.findByText("Вход в личный кабинет")).toBeTruthy()
  expect(screen.queryByText("Выйти")).toBeNull()
})
