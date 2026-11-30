import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { ExpensesResponse, LeadMachineStats, Stats, Task, VoiceSettings, VoiceSettingsResponse, VoiceStats } from '@/types'

export const useStats = () => useQuery({ queryKey: ['stats'], queryFn: () => api.get<Stats>('/stats') })
export const useTodayTasks = () => useQuery({ queryKey: ['tasks', 'today'], queryFn: () => api.get<{ tasks: Task[] }>('/tasks/today') })
export const useLeadMachineStats = () => useQuery({ queryKey: ['lead-machine'], queryFn: () => api.get<LeadMachineStats>('/lead-machine/stats') })
export const useVoiceSettings = () => useQuery({ queryKey: ['voice-settings'], queryFn: () => api.get<VoiceSettingsResponse>('/voice/settings') })
/** Saves one change at a time and shows it straight away; goes back to the saved value if saving fails. */
export function useSaveVoiceSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: Partial<VoiceSettings>) => api.put<VoiceSettingsResponse>('/voice/settings', patch),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ['voice-settings'] })
      const prev = qc.getQueryData<VoiceSettingsResponse>(['voice-settings'])
      if (prev) qc.setQueryData<VoiceSettingsResponse>(['voice-settings'], { ...prev, settings: { ...prev.settings, ...patch } })
      return { prev }
    },
    onError: (_e, _p, ctx) => { if (ctx?.prev) qc.setQueryData(['voice-settings'], ctx.prev) },
    onSuccess: (data) => qc.setQueryData<VoiceSettingsResponse>(['voice-settings'], (old) => ({ ...old, ...data })),
  })
}
export const useVoiceStats = () => useQuery({ queryKey: ['voice-stats'], queryFn: () => api.get<VoiceStats>('/voice/stats') })
export const useExpenses = (orderId?: string) =>
  useQuery({ queryKey: ['expenses', orderId ?? 'all'], queryFn: () => api.get<ExpensesResponse>(`/expenses${orderId ? `?order_id=${orderId}` : ''}`) })
