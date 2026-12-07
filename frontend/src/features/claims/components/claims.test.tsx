import { afterEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import ClaimForm from "./ClaimForm"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const draft = { text: "Кому: ООО\n\nПРЕТЕНЗИЯ\n\nТекст", sources: [], justification_generated: false }

function renderForm() {
  render(<QueryClientProvider client={new QueryClient()}><ClaimForm problem="Чайник протекает с первого дня"/></QueryClientProvider>)
}

function fill() {
  const values: Record<string, string> = {
    "Ваши фамилия, имя, отчество": "Петров Пётр", "Ваш адрес или e-mail для ответа": "petrov@example.com",
    "Продавец или исполнитель (название)": "ООО Ромашка", "Адрес продавца": "Москва, ул. Продавцов, 5",
    "Товар или услуга": "Чайник", "Дата покупки": "2026-11-01",
  }
  for (const [label, value] of Object.entries(values)) fireEvent.change(screen.getByLabelText(label), {target: {value}})
}

it("отправляет форму и показывает редактируемый черновик с предупреждением", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(draft), {status: 200}))
  vi.stubGlobal("fetch", fetch)
  renderForm()
  expect(screen.getByLabelText("Что случилось")).toHaveProperty("value", "Чайник протекает с первого дня")
  fill()
  fireEvent.click(screen.getByLabelText("Заменить товар"))
  fireEvent.submit(screen.getByText("Составить претензию").closest("form")!)
  expect(await screen.findByRole("note")).toBeTruthy()
  expect(screen.getByLabelText(/Текст можно отредактировать/)).toHaveProperty("value", draft.text)
  const body = JSON.parse(fetch.mock.calls[0][1].body)
  expect(body).toMatchObject({full_name: "Петров Пётр", demand: "replace", purchase_date: "2026-11-01"})
  expect(body.demand_text).toBeUndefined()

  fireEvent.click(screen.getByText("Изменить данные"))
  expect(screen.getByLabelText("Ваши фамилия, имя, отчество")).toHaveProperty("value", "Петров Пётр")
})

it("для иного требования просит описать его", () => {
  renderForm()
  expect(screen.queryByLabelText("Опишите требование")).toBeNull()
  fireEvent.click(screen.getByLabelText("Иное требование"))
  expect(screen.getByLabelText("Опишите требование")).toHaveProperty("required", true)
})

it("скачивает .docx и сообщает об ошибке файла", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify(draft), {status: 200}))
    .mockResolvedValueOnce(new Response("PK", {status: 200,
      headers: {"Content-Disposition": 'attachment; filename="pretenziya_2026-12-07.docx"'}}))
    .mockResolvedValueOnce(new Response("{}", {status: 500}))
  vi.stubGlobal("fetch", fetch)
  const createObjectURL = vi.fn().mockReturnValue("blob:1")
  vi.stubGlobal("URL", Object.assign(URL, {createObjectURL, revokeObjectURL: vi.fn()}))
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
  renderForm()
  fill()
  fireEvent.submit(screen.getByText("Составить претензию").closest("form")!)
  fireEvent.click(await screen.findByText("Скачать .docx"))
  await waitFor(() => expect(click).toHaveBeenCalled())
  expect(fetch.mock.calls[1][0]).toBe("/api/claims/docx")
  fireEvent.click(screen.getByText("Скачать .docx"))
  expect((await screen.findByRole("alert")).textContent).toBe("Не удалось создать файл, скопируйте текст.")
  click.mockRestore()
})
