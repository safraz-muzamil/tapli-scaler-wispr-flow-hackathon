import { useTranslation } from 'react-i18next'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from '@/components/ui/alert-dialog'

export interface ConfirmOptions {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => void | Promise<void>
}

export function ConfirmDialog({ options, onClose }: { options: ConfirmOptions | null; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <AlertDialog open={!!options} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogTitle>{options?.title}</AlertDialogTitle>
        <AlertDialogDescription>{options?.description}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.keep')}</AlertDialogCancel>
          <AlertDialogAction variant={options?.destructive === false ? 'primary' : 'destructive'} onClick={() => options?.onConfirm()}>
            {options?.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
