import { useSyncExternalStore } from "react"

/**
 * Совпадает ли медиазапрос. Нужен, когда раскладки отличаются разметкой, а не только стилями:
 * скрытая через CSS копия осталась бы в DOM и читалась экранным диктором дважды.
 * Без matchMedia (тесты в jsdom) считается, что запрос не совпал — мобильная раскладка.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    notify => {
      if (typeof window.matchMedia !== "function") return () => {}
      const media = window.matchMedia(query)
      media.addEventListener("change", notify)
      return () => media.removeEventListener("change", notify)
    },
    () => typeof window.matchMedia === "function" && window.matchMedia(query).matches,
  )
}
