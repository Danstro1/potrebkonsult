import { useQuery } from "@tanstack/react-query"
import { request } from "../api/request"
import type { Identity } from "../types"

export const meKey = ["me"] as const

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: () => request<Identity>("auth/me"), retry: false })
}
