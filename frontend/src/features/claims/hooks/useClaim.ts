import { useMutation } from "@tanstack/react-query"
import { downloadDocx, draftClaim } from "../api/claims"

export const useDraftClaim = () => useMutation({ mutationFn: draftClaim })
export const useDownloadDocx = () => useMutation({ mutationFn: downloadDocx })
