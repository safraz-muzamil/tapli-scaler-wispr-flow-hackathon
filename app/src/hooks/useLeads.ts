import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '@/lib/api'
import type { Lead, LeadDetailData, Order, QuoteDiscount, QuoteItem } from '@/types'

export interface LeadsResponse { leads: Lead[]; total: number; page: number }

export function useLeads(params: { status?: string; search?: string; page?: number } = {}) {
  const status = params.status === 'all' ? undefined : params.status
  return useQuery({
    queryKey: ['leads', { status, search: params.search ?? '', page: params.page ?? 1 }],
    queryFn: () => api.get<LeadsResponse>(`/leads${qs({ status, search: params.search, page: params.page })}`),
    placeholderData: keepPreviousData,
  })
}

export function useLead(id: string | null | undefined) {
  return useQuery({
    queryKey: ['lead', id],
    queryFn: () => api.get<LeadDetailData>(`/leads/${id}`),
    enabled: !!id,
  })
}

export interface QuoteInput { items: { name: string; qty: number; rate: number }[]; discount: QuoteDiscount; notes: string | null }
export interface QuoteCreated { quote_id: string; token: string; total_amount: number; public_url: string; items: QuoteItem[] }

export function useLeadMutations() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries()
  return {
    create: useMutation({
      mutationFn: (b: { name: string; phone: string; service?: string; event_date?: string; notes?: string; status?: 'draft' }) => api.post<Lead>('/leads', b),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: { id: string } & Partial<Pick<Lead, 'status' | 'name' | 'phone' | 'service' | 'event_date' | 'notes' | 'follow_up_date'>>) =>
        api.patch<Lead>(`/leads/${id}`, b),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: string) => api.delete(`/leads/${id}`), onSuccess: refresh }),
    convert: useMutation({
      mutationFn: (id: string) => api.post<Order & { order_id: string }>(`/leads/${id}/convert`),
      onSuccess: refresh,
    }),
    createQuote: useMutation({
      mutationFn: ({ id, ...b }: { id: string } & QuoteInput) => api.post<QuoteCreated>(`/leads/${id}/quotes`, b),
      onSuccess: refresh,
    }),
  }
}
