import { NavLink } from "react-router-dom"

const tab = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-4 py-2 font-medium ${isActive ? "bg-teal-800 text-white" : "bg-stone-100"}`

export default function AdminTabs() {
  return <nav aria-label="Администрирование" className="flex flex-wrap gap-2">
    <NavLink end to="/admin" className={tab}>Аналитика</NavLink>
    <NavLink to="/admin/knowledge" className={tab}>База знаний</NavLink>
  </nav>
}
