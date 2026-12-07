import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import AdminDashboard from "./AdminDashboard"
import { countOf, niceStep } from "../format"
import type { AdminStats } from "../types"

const stats: AdminStats = {
  days: 30, consultations: 4, refusals: 1, refusal_rate: 0.25, active_users: 2, total_users: 3, new_users: 1,
  rated: 2, helpful: 1, helpful_rate: 0.5, with_metrics: 3, latency_p50_ms: 4200, latency_p95_ms: 9000,
  daily: [{day: "2026-12-06", consultations: 1, refusals: 0}, {day: "2026-12-07", consultations: 3, refusals: 1}],
  refusal_reasons: [{label: "no_context", count: 1}], top_articles: [{label: "18", count: 2}],
  models: [{label: "qwen3.5:9b", count: 3}],
  score_histogram: [{start: 0.45, end: 0.5, count: 1}, {start: 0.5, end: 0.55, count: 2}], threshold: 0.45,
  feedback_reasons: [{label: "unclear", count: 1}],
  recent_comments: [{comment: "Не понял про сроки", reason: "unclear", created_at: "2026-12-06T22:30:00Z"}],
}

class FixedResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe() { this.callback([{contentRect: {width: 640}} as ResizeObserverEntry], this as unknown as ResizeObserver) }
  disconnect() {}
  unobserve() {}
}

function mockApi(status: number, body: unknown) {
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body), {status})))
  vi.stubGlobal("fetch", fetch)
  return fetch
}

function renderDashboard() {
  render(<QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}>
    <MemoryRouter><AdminDashboard/></MemoryRouter></QueryClientProvider>)
}

beforeEach(() => vi.stubGlobal("ResizeObserver", FixedResizeObserver))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("показывает сводку, графики и пометку о неполных метриках", async () => {
  mockApi(200, stats)
  renderDashboard()
  expect(await screen.findByText("25 %")).toBeTruthy()
  expect(screen.getByText("4,2 с")).toBeTruthy()
  expect(screen.getByText(/по 3 из 4 консультаций/)).toBeTruthy()
  expect(screen.getByText("В базе нет подходящих статей")).toBeTruthy()
  expect(screen.getByText("Статья 18")).toBeTruthy()
  expect(screen.getByText("порог 0.45")).toBeTruthy()
  expect(screen.getByText("Непонятно написано")).toBeTruthy()
  expect(screen.getByText("Не понял про сроки")).toBeTruthy()
  // 22:30 UTC 6 декабря — уже 7 декабря по Москве.
  expect(screen.getByText(/7 дек\., 01:30/)).toBeTruthy()
  fireEvent.focus(screen.getByLabelText(/7 дек.: 3 консультации, из них 1 отказ/))
  expect(screen.getByText("7 дек.: 3 консультации, из них 1 отказ")).toBeTruthy()
})

it("сообщает об отсутствии данных за период", async () => {
  mockApi(200, {...stats, consultations: 0, refusals: 0, with_metrics: 0, daily: [], refusal_reasons: [],
    top_articles: [], models: [], score_histogram: []})
  renderDashboard()
  expect(await screen.findByText("Нет данных за выбранный период.")).toBeTruthy()
})

it("запрещает доступ без роли администратора", async () => {
  mockApi(403, {detail: "Недостаточно прав"})
  renderDashboard()
  expect((await screen.findByRole("alert")).textContent).toContain("Недостаточно прав")
})

it("перезапрашивает статистику при смене периода", async () => {
  const fetch = mockApi(200, stats)
  renderDashboard()
  await screen.findByText("25 %")
  fireEvent.click(screen.getByText("7 дней"))
  expect(screen.getByText("7 дней").getAttribute("aria-pressed")).toBe("true")
  expect(fetch).toHaveBeenLastCalledWith("/api/admin/stats?days=7", expect.anything())
})

it("подбирает круглый шаг шкалы", () => {
  expect([niceStep(0), niceStep(3), niceStep(7), niceStep(40), niceStep(130)]).toEqual([1, 1, 5, 20, 50])
})

it("склоняет счётчики", () => {
  const forms: [string, string, string] = ["отказ", "отказа", "отказов"]
  expect([1, 3, 5, 11, 21, 1000].map(n => countOf(n, forms))).toEqual(
    ["1 отказ", "3 отказа", "5 отказов", "11 отказов", "21 отказ", "1\u00a0000 отказов"])
})
