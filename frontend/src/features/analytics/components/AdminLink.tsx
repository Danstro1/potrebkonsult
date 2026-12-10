import { NavLink } from "react-router-dom"
import { useMe } from "../../consultations/hooks/useMe"

export default function AdminLink() {
  const me = useMe()
  if (me.data?.role !== "admin") return null
  return <NavLink to="/admin" className={({ isActive }) =>
    `rounded-lg px-3 py-1.5 hover:bg-stone-100 ${isActive ? "font-semibold text-teal-800" : "text-slate-700"}`}>
    Администрирование</NavLink>
}
