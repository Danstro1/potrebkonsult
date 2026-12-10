import { NavLink } from "react-router-dom"
import { useMe } from "../hooks/useMe"

/** Пример консультации нужен тем, кто ещё не вошёл; вошедшим он только мешает в шапке. */
export default function DemoLink() {
  const me = useMe()
  if (me.data) return null
  return <NavLink to="/demo" className={({ isActive }) =>
    `rounded-lg px-3 py-1.5 hover:bg-stone-100 ${isActive ? "font-semibold text-teal-800" : "text-slate-700"}`}>Пример</NavLink>
}
