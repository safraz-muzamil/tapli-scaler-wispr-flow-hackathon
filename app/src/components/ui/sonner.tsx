import { Toaster as Sonner } from 'sonner'

export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: '!rounded-sm !border-ink-200 !font-brand !shadow',
          title: '!text-navy-900 !font-medium',
          description: '!text-muted',
        },
      }}
    />
  )
}
