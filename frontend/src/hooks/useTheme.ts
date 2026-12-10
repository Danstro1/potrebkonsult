import { useLayoutEffect, useState } from "react"
import { useMediaQuery } from "./useMediaQuery"

export type Theme = "light" | "dark"

/** Ключ localStorage; тот же читает скрипт в index.html, чтобы тема ставилась до загрузки React. */
export const THEME_KEY = "theme"

// Хранилище бывает запрещено (строгий приватный режим) и бросает SecurityError: тогда тема
// просто не запоминается между визитами, а не роняет шапку.
function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_KEY)
    return value === "light" || value === "dark" ? value : null
  } catch { return null }
}

function storeTheme(theme: Theme): void {
  try { localStorage.setItem(THEME_KEY, theme) } catch { /* см. storedTheme */ }
}

/**
 * Тема интерфейса: явный выбор пользователя, а без него — как в системе.
 *
 * Returns:
 *   Текущая тема и переключатель; выбор запоминается в браузере.
 */
export function useTheme(): [Theme, () => void] {
  const system: Theme = useMediaQuery("(prefers-color-scheme: dark)") ? "dark" : "light"
  const [choice, setChoice] = useState<Theme | null>(storedTheme)
  const theme = choice ?? system
  useLayoutEffect(() => { document.documentElement.classList.toggle("dark", theme === "dark") }, [theme])
  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark"
    storeTheme(next)
    setChoice(next)
  }
  return [theme, toggle]
}
