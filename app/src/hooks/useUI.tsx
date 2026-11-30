import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Lead } from '@/types'
import type { ConfirmOptions } from '@/components/shared/ConfirmDialog'

export type Panel = { type: 'lead' | 'order' | 'client'; id: string }

interface UICtx {
  panels: Panel[]
  openLead: (id: string) => void
  openOrder: (id: string) => void
  openClient: (id: string) => void
  closePanels: () => void
  backPanel: () => void

  newLeadOpen: boolean
  openNewLead: () => void
  closeNewLead: () => void
  editLead: Lead | null
  openEditLead: (l: Lead) => void
  closeEditLead: () => void

  followUpLead: Lead | null
  openFollowUp: (l: Lead) => void
  closeFollowUp: () => void

  payment: { orderId?: string } | null
  openPayment: (orderId?: string) => void
  closePayment: () => void

  expense: { orderId?: string } | null
  openExpense: (orderId?: string) => void
  closeExpense: () => void

  confirmOptions: ConfirmOptions | null
  confirm: (o: ConfirmOptions) => void
  closeConfirm: () => void
}

const Ctx = createContext<UICtx | null>(null)

export function UIProvider({ children }: { children: ReactNode }) {
  const [panels, setPanels] = useState<Panel[]>([])
  const [newLeadOpen, setNewLead] = useState(false)
  const [editLead, setEditLead] = useState<Lead | null>(null)
  const [followUpLead, setFollowUp] = useState<Lead | null>(null)
  const [payment, setPayment] = useState<{ orderId?: string } | null>(null)
  const [expense, setExpense] = useState<{ orderId?: string } | null>(null)
  const [confirmOptions, setConfirm] = useState<ConfirmOptions | null>(null)

  const push = useCallback((p: Panel) => setPanels((s) => (s.at(-1)?.id === p.id && s.at(-1)?.type === p.type ? s : [...s, p])), [])

  const value = useMemo<UICtx>(() => ({
    panels,
    openLead: (id) => push({ type: 'lead', id }),
    openOrder: (id) => push({ type: 'order', id }),
    openClient: (id) => push({ type: 'client', id }),
    closePanels: () => setPanels([]),
    backPanel: () => setPanels((s) => s.slice(0, -1)),
    newLeadOpen, openNewLead: () => setNewLead(true), closeNewLead: () => setNewLead(false),
    editLead, openEditLead: setEditLead, closeEditLead: () => setEditLead(null),
    followUpLead, openFollowUp: setFollowUp, closeFollowUp: () => setFollowUp(null),
    payment, openPayment: (orderId) => setPayment({ orderId }), closePayment: () => setPayment(null),
    expense, openExpense: (orderId) => setExpense({ orderId }), closeExpense: () => setExpense(null),
    confirmOptions, confirm: setConfirm, closeConfirm: () => setConfirm(null),
  }), [panels, newLeadOpen, editLead, followUpLead, payment, expense, confirmOptions, push])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useUI() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useUI must be used inside <UIProvider>')
  return c
}
