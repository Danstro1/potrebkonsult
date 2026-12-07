import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { fetchStats } from "../api/stats"

export function useStats(days: number) {
  return useQuery({
    queryKey: ["admin-stats", days],
    queryFn: () => fetchStats(days),
    // При смене периода графики держат прошлые данные, а не мигают пустотой.
    placeholderData: keepPreviousData,
  })
}
