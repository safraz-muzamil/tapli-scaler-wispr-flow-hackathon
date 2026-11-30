import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '@/lib/api'
import type { Order, OrderDetailData, OrdersResponse, Payment, PaymentLinkResponse, PaymentMethod, Expense } from '@/types'

export function useOrders(params: { status?: string; search?: string; page?: number } = {}) {
  const status = params.status === 'all' ? undefined : params.status
  return useQuery({
    queryKey: ['orders', { status, search: params.search ?? '', page: params.page ?? 1 }],
    queryFn: () => api.get<OrdersResponse>(`/orders${qs({ status, search: params.search, page: params.page })}`),
    placeholderData: keepPreviousData,
  })
}

export function useOrder(id: string | null | undefined) {
  return useQuery({
    queryKey: ['order', id],
    queryFn: () => api.get<OrderDetailData>(`/orders/${id}`),
    enabled: !!id,
  })
}

export function useOrderMutations() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries()
  return {
    update: useMutation({
      mutationFn: ({ id, ...b }: { id: string; status?: Order['status']; next_payment_date?: string | null; notes?: string | null }) =>
        api.patch<Order>(`/orders/${id}`, b),
      onSuccess: refresh,
    }),
    addPayment: useMutation({
      mutationFn: ({ id, ...b }: { id: string; amount: number; method: Exclude<PaymentMethod, 'pine_labs'>; date?: string; notes?: string }) =>
        api.post<Payment & { payment_id: string }>(`/orders/${id}/payments`, b),
      onSuccess: refresh,
    }),
    createPaymentLink: useMutation({
      mutationFn: ({ id, ...b }: { id: string; amount?: number; description?: string }) =>
        api.post<PaymentLinkResponse>(`/orders/${id}/payment-link`, b),
      onSuccess: refresh,
    }),
    addExpense: useMutation({
      mutationFn: ({ id, ...b }: { id: string; description: string; amount: number; date?: string }) =>
        api.post<Expense & { expense_id: string }>(`/orders/${id}/expenses`, b),
      onSuccess: refresh,
    }),
    /** DEMO ONLY — stands in for the Pine Labs webhook/poll marking a link as paid. */
    settleLink: useMutation({ mutationFn: (paymentId: string) => api.post(`/mock/payments/${paymentId}/settle`), onSuccess: refresh }),
  }
}
