import { forwardRef } from 'react'
import { Button, type ButtonProps } from '@/components/ui/button'
import { WhatsAppIcon } from './BrandIcons'
import { openWhatsApp } from '@/lib/waLink'

interface Props extends Omit<ButtonProps, 'onClick' | 'variant'> {
  phone: string
  message: string | (() => string | Promise<string>)
  /** Visible text. Icons always come with words. */
  label: string
  variant?: 'whatsapp' | 'outline-wa'
  beforeOpen?: () => Promise<void> | void
}

export const WhatsAppButton = forwardRef<HTMLButtonElement, Props>(
  ({ phone, message, label, variant = 'whatsapp', beforeOpen, ...props }, ref) => (
    <Button
      ref={ref}
      variant={variant}
      onClick={async () => {
        await beforeOpen?.()
        openWhatsApp(phone, typeof message === 'function' ? await message() : message)
      }}
      {...props}
    >
      <WhatsAppIcon className="h-5 w-5" />
      {label}
    </Button>
  ),
)
WhatsAppButton.displayName = 'WhatsAppButton'
