import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import ThemeToggle from "./ThemeToggle"

// Node 25 подменяет jsdom-овский localStorage своим экспериментальным, без файла он undefined.
beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.documentElement.classList.remove("dark") })

it("переключает тему и запоминает выбор", () => {
  render(<ThemeToggle/>)
  expect(document.documentElement.classList.contains("dark")).toBe(false)
  fireEvent.click(screen.getByRole("button", {name: "Включить тёмную тему"}))
  expect(document.documentElement.classList.contains("dark")).toBe(true)
  expect(localStorage.getItem("theme")).toBe("dark")
  fireEvent.click(screen.getByRole("button", {name: "Включить светлую тему"}))
  expect(document.documentElement.classList.contains("dark")).toBe(false)
  expect(localStorage.getItem("theme")).toBe("light")
})

it("берёт сохранённый выбор при запуске", () => {
  localStorage.setItem("theme", "dark")
  render(<ThemeToggle/>)
  expect(document.documentElement.classList.contains("dark")).toBe(true)
  expect(screen.getByRole("button", {name: "Включить светлую тему"})).toBeTruthy()
})
