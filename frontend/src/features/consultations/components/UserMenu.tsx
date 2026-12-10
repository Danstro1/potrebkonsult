import { useMutation, useQueryClient } from "@tanstack/react-query"
import { request } from "../api/request"
import { useMe } from "../hooks/useMe"

export default function UserMenu() {
  const me = useMe()
  const cache = useQueryClient()
  // resetQueries, а не clear: clear не уведомляет смонтированные useQuery, и страница остаётся в старом аккаунте.
  const logout = useMutation({ mutationFn: () => request("auth/logout", "POST"), onSuccess: () => cache.resetQueries() })
  if (!me.data) return null
  return <button title={me.data.username} className="px-3 py-1.5 text-slate-600 hover:bg-stone-100 hover:text-slate-900"
    disabled={logout.isPending} onClick={() => logout.mutate()}>Выйти</button>
}
