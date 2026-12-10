import { useTheme } from "../../hooks/useTheme"
import Icon from "./Icon"

export default function ThemeToggle() {
  const [theme, toggle] = useTheme()
  const label = theme === "dark" ? "Включить светлую тему" : "Включить тёмную тему"
  return <button aria-label={label} title={label} onClick={toggle}
    className="rounded-lg p-2 text-slate-600 hover:bg-stone-100 hover:text-slate-900">
    <Icon name={theme === "dark" ? "sun" : "moon"}/></button>
}
