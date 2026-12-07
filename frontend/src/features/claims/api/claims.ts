import { ApiError, request } from "../../consultations/api/request"
import type { ClaimDraft, ClaimFormData } from "../types"

export const draftClaim = (form: ClaimFormData) => request<ClaimDraft>("claims/draft", "POST", form)

/** Скачивает претензию файлом .docx через временную ссылку на Blob. */
export async function downloadDocx(text: string): Promise<void> {
  const response = await fetch("/api/claims/docx", {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }),
  }).catch(() => { throw new Error("Не удалось подключиться к серверу.") })
  if (!response.ok) throw new ApiError(response.status, "Не удалось создать файл, скопируйте текст.")
  const filename = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "pretenziya.docx"
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  // Сразу освобождать ссылку нельзя: часть браузеров ещё не начала скачивание.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
