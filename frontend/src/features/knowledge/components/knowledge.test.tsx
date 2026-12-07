import { afterEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import KnowledgeBase from "./KnowledgeBase"
import AnswerCard from "../../consultations/components/AnswerCard"
import type { DocumentState } from "../types"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const base: DocumentState = {
  key: "zozpp", title: "Закон о защите прав потребителей", edition_date: "2025-12-28", chunks_count: 130,
  watched: true, checked_at: "2026-12-07T12:00:00Z", check_error: null,
  amendments: [{id: "a1", eo_number: "0001202607260025", title: "Федеральный закон № 266-ФЗ", kind: "law",
    published_at: "2026-07-26", articles: ["6"], status: "new", url: "http://publication.pravo.gov.ru/document/0001202607260025"}],
  pending_edition: null,
}

function mockApi(documents: DocumentState[]) {
  const fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) =>
    Promise.resolve(init?.method && init.method !== "GET"
      ? new Response(null, {status: 204}) : new Response(JSON.stringify(documents), {status: 200})))
  vi.stubGlobal("fetch", fetch)
  return fetch
}

function renderPage() {
  render(<QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}>
    <MemoryRouter><KnowledgeBase/></MemoryRouter></QueryClientProvider>)
}

it("показывает найденные акты и предупреждает о неучтённом законе", async () => {
  const fetch = mockApi([base])
  renderPage()
  expect(await screen.findByText(/Опубликованы изменения, которых нет в базе/)).toBeTruthy()
  expect(screen.getByText("Федеральный закон № 266-ФЗ").getAttribute("href")).toBe(base.amendments[0].url)
  expect(screen.getByText(/статьи: 6/)).toBeTruthy()
  fireEvent.click(screen.getByText("Скрыть"))
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/admin/amendments/a1", expect.objectContaining({method: "PATCH"})))
  fireEvent.click(screen.getByText("Проверить сейчас"))
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/admin/documents/zozpp/check", expect.objectContaining({method: "POST"})))
})

it("применяет редакцию только после подтверждения", async () => {
  const fetch = mockApi([{...base, pending_edition: {id: "e1", edition_date: "2026-08-01", created_at: "2026-12-07T12:00:00Z",
    status: "pending", changes: [{article: "6", kind: "changed", summary: "Уточнены требования к информации.",
      old_text: "Было", new_text: "Стало"}]}}])
  renderPage()
  expect(await screen.findByText("Уточнены требования к информации.")).toBeTruthy()
  expect(screen.getByText(/изменено: 1/)).toBeTruthy()
  fireEvent.click(screen.getByText("Применить редакцию"))
  expect(fetch).not.toHaveBeenCalledWith("/api/admin/editions/e1/apply", expect.anything())
  fireEvent.click(screen.getByText("Подтвердить: заменить редакцию"))
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/admin/editions/e1/apply", expect.objectContaining({method: "POST"})))
})

it("закрывает раздел для не-администратора", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({detail: "Недостаточно прав"}), {status: 403})))
  renderPage()
  expect((await screen.findByRole("alert")).textContent).toContain("только администратору")
})

it("помечает ответ, по статьям которого позже вышли изменения", () => {
  render(<AnswerCard busy={false} onVote={() => {}} item={{id: "1", question: "Вопрос про информацию о товаре",
    helpful: null, answer: {refusal: false, text: "Ответ [1]", sources: [{title: "ст. 6", excerpt: "т"}]},
    law_changes: [{article: "6", act_title: "Федеральный закон № 266-ФЗ", kind: "law", published_at: "2026-07-26"}]}}/>)
  expect(screen.getByRole("note").textContent).toContain("Статья 6: Федеральный закон № 266-ФЗ (опубликован 26.07.2026)")
})
