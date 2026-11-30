import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '@/lib/api'
import type { Client, ClientDetailData } from '@/types'

export function useClients(params: { search?: string; sort?: string; page?: number; filter?: string; old?: number } = {}) {
  return useQuery({
    queryKey: ['clients', { search: params.search ?? '', sort: params.sort ?? 'recent', page: params.page ?? 1, filter: params.filter ?? '', old: params.old ?? 0 }],
    queryFn: () => api.get<{ clients: Client[]; total: number; page: number; counts?: { due: number; soon: number; all: number } }>(`/clients${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useClient(id: string | null | undefined) {
  return useQuery({ queryKey: ['client', id], queryFn: () => api.get<ClientDetailData>(`/clients/${id}`), enabled: !!id })
}

export function useClientMutations() {
  const qc = useQueryClient()
  return {
    /** The worker called: set the next call date, or switch the reminder off. */
    called: useMutation({
      mutationFn: ({ id, ...b }: { id: string; next_date?: string; off?: boolean }) => api.post<Client>(`/clients/${id}/called`, b),
      onSuccess: () => qc.invalidateQueries(),
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: { id: string; name?: string; phone?: string; address?: string; notes?: string; call_again_date?: string | null; reminder_off?: boolean; repeat_after_months?: number }) => api.patch<Client>(`/clients/${id}`, b),
      onSuccess: () => qc.invalidateQueries(),
    }),
  }
}
