import * as React from 'react'
import * as AD from '@radix-ui/react-alert-dialog'
import { cn } from '@/lib/utils'
import { buttonVariants } from './button'

export const AlertDialog = AD.Root
export const AlertDialogContent = React.forwardRef<React.ElementRef<typeof AD.Content>, React.ComponentPropsWithoutRef<typeof AD.Content>>(
  ({ className, ...props }, ref) => (
    <AD.Portal>
      <AD.Overlay className="fixed inset-0 z-[60] bg-navy-900/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
      <AD.Content
        ref={ref}
        className={cn('fixed left-1/2 top-1/2 z-[60] grid w-[calc(100%-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-md border border-ink-200 bg-white p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 max-sm:inset-x-0 max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-lg max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=open]:zoom-in-100', className)}
        {...props}
      />
    </AD.Portal>
  ),
)
AlertDialogContent.displayName = 'AlertDialogContent'
export const AlertDialogTitle = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof AD.Title>) => (
  <AD.Title className={cn('font-brand text-lg font-semibold text-navy-900', className)} {...p} />
)
export const AlertDialogDescription = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof AD.Description>) => (
  <AD.Description className={cn('text-base text-muted', className)} {...p} />
)
export const AlertDialogFooter = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end', className)} {...p} />
)
export const AlertDialogCancel = React.forwardRef<React.ElementRef<typeof AD.Cancel>, React.ComponentPropsWithoutRef<typeof AD.Cancel>>(
  ({ className, ...p }, ref) => <AD.Cancel ref={ref} className={cn(buttonVariants({ variant: 'secondary' }), className)} {...p} />,
)
AlertDialogCancel.displayName = 'AlertDialogCancel'
export const AlertDialogAction = React.forwardRef<
  React.ElementRef<typeof AD.Action>,
  React.ComponentPropsWithoutRef<typeof AD.Action> & { variant?: 'primary' | 'destructive' }
>(({ className, variant = 'destructive', ...p }, ref) => <AD.Action ref={ref} className={cn(buttonVariants({ variant }), className)} {...p} />)
AlertDialogAction.displayName = 'AlertDialogAction'
