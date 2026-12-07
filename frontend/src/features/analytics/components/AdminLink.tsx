import { Link } from "react-router-dom"
import { useMe } from "../../consultations/hooks/useMe"

export default function AdminLink() {
  const me = useMe()
  if (me.data?.role !== "admin") return null
  return <Link className="text-teal-800 underline" to="/admin">Администрирование</Link>
}
