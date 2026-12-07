import { request } from "../../consultations/api/request"
import type { AdminStats } from "../types"

export const fetchStats = (days: number) => request<AdminStats>(`admin/stats?days=${days}`)
