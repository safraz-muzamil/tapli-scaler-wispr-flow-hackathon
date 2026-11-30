import { useSyncExternalStore } from 'react'

/** What Ask Tapli just opened: shown as one glass card at the top of that list, and as a highlight on the row. */
export interface VoiceFocus { id: string; kind: 'order' | 'new_customer' | 'old_customer'; name: string; asked: string; answer: string; at: number }

let current: VoiceFocus | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const voiceFocus = {
  get: () => current,
  set(next: VoiceFocus | null) { current = next; emit() },
  patch(p: Partial<VoiceFocus>) { if (current) { current = { ...current, ...p }; emit() } },
  clear() { if (current) { current = null; emit() } },
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } },
}
export const useVoiceFocus = () => useSyncExternalStore(voiceFocus.subscribe, voiceFocus.get, () => null)
