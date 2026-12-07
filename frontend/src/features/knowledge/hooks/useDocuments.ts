import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  applyEdition, checkDocument, fetchDocuments, rejectEdition, setAmendmentStatus, uploadEdition,
} from "../api/documents"

const documentsKey = ["admin-documents"] as const

export const useDocuments = () => useQuery({ queryKey: documentsKey, queryFn: fetchDocuments })

/** Все действия над базой знаний после успеха перечитывают список документов. */
export function useDocumentActions() {
  const cache = useQueryClient()
  const refresh = () => cache.invalidateQueries({ queryKey: documentsKey })
  return {
    check: useMutation({ mutationFn: checkDocument, onSuccess: refresh }),
    setStatus: useMutation({
      mutationFn: (v: { id: string; status: "new" | "dismissed" }) => setAmendmentStatus(v.id, v.status),
      onSuccess: refresh,
    }),
    upload: useMutation({
      mutationFn: (v: { key: string; text: string; editionDate: string }) => uploadEdition(v.key, v.text, v.editionDate),
      onSuccess: refresh,
    }),
    apply: useMutation({ mutationFn: applyEdition, onSuccess: refresh }),
    reject: useMutation({ mutationFn: rejectEdition, onSuccess: refresh }),
  }
}
