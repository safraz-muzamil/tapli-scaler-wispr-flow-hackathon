import * as React from 'react'
import * as DM from '@radix-ui/react-dropdown-menu'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Non-modal: the page behind stays readable by screen readers (a menu is not a dialog). */
export const DropdownMenu = (props: React.ComponentProps<typeof DM.Root>) => <DM.Root modal={false} {...props} />
export const DropdownMenuTrigger = DM.Trigger
export const DropdownMenuRadioGroup = DM.RadioGroup

export const DropdownMenuContent = React.forwardRef<React.ElementRef<typeof DM.Content>, React.ComponentPropsWithoutRef<typeof DM.Content>>(
  ({ className, sideOffset = 6, ...props }, ref) => (
    <DM.Portal>
      <DM.Content
        ref={ref}
        sideOffset={sideOffset}
        className={cn('z-[100] min-w-[13rem] overflow-hidden rounded-sm border border-ink-200 bg-white p-1 shadow data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95', className)}
        {...props}
      />
    </DM.Portal>
  ),
)
DropdownMenuContent.displayName = 'DropdownMenuContent'

export const DropdownMenuItem = React.forwardRef<
  React.ElementRef<typeof DM.Item>,
  React.ComponentPropsWithoutRef<typeof DM.Item> & { destructive?: boolean }
>(({ className, destructive, ...props }, ref) => (
  <DM.Item
    ref={ref}
    className={cn(
      'relative flex min-h-[48px] cursor-pointer select-none items-center gap-3 rounded-xs px-3 py-2.5 text-md outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:h-5 [&_svg]:w-5 [&_svg]:shrink-0',
      destructive ? 'text-error data-[highlighted]:bg-error/10' : 'text-navy-900 data-[highlighted]:bg-blue-50',
      className,
    )}
    {...props}
  />
))
DropdownMenuItem.displayName = 'DropdownMenuItem'

export const DropdownMenuSeparator = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof DM.Separator>) => (
  <DM.Separator className={cn('-mx-1 my-1 h-px bg-ink-200', className)} {...p} />
)
export const DropdownMenuLabel = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof DM.Label>) => (
  <DM.Label className={cn('px-3 py-1.5 text-xs font-medium uppercase tracking-wide text-ink-600', className)} {...p} />
)

export const DropdownMenuRadioItem = React.forwardRef<React.ElementRef<typeof DM.RadioItem>, React.ComponentPropsWithoutRef<typeof DM.RadioItem>>(
  ({ className, children, ...props }, ref) => (
    <DM.RadioItem
      ref={ref}
      className={cn(
        'relative flex min-h-[48px] cursor-pointer select-none items-center gap-3 rounded-xs py-2.5 pl-9 pr-3 text-md text-navy-900 outline-none transition-colors data-[disabled]:cursor-not-allowed data-[disabled]:opacity-70 data-[highlighted]:bg-blue-50 data-[state=checked]:font-semibold',
        className,
      )}
      {...props}
    >
      <span className="absolute left-3 flex h-5 w-5 items-center justify-center">
        <DM.ItemIndicator><Check className="h-5 w-5 text-blue-700" aria-hidden="true" /></DM.ItemIndicator>
      </span>
      {children}
    </DM.RadioItem>
  ),
)
DropdownMenuRadioItem.displayName = 'DropdownMenuRadioItem'
