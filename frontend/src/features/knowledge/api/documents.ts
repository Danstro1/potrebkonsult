import { request } from "../../consultations/api/request"
import type { DocumentState } from "../types"

export const fetchDocuments = () => request<DocumentState[]>("admin/documents")
export const checkDocument = (key: string) => request<DocumentState>(`admin/documents/${key}/check`, "POST")
export const setAmendmentStatus = (id: string, status: "new" | "dismissed") =>
  request<void>(`admin/amendments/${id}`, "PATCH", { status })
export const uploadEdition = (key: string, text: string, editionDate: string) =>
  request<DocumentState>(`admin/documents/${key}/editions`, "POST", { text, edition_date: editionDate })
export const applyEdition = (id: string) => request<DocumentState>(`admin/editions/${id}/apply`, "POST")
export const rejectEdition = (id: string) => request<void>(`admin/editions/${id}/reject`, "POST")
