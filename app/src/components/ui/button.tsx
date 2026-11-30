import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-full text-center font-semibold leading-tight transition-all duration-150 ease-tap disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-blue-600 text-white hover:bg-blue-700',
        secondary: 'bg-white text-navy-900 shadow-sm ring-1 ring-ink-100 hover:bg-surface-2',
        outline: 'border border-blue-600 text-blue-600 bg-white hover:bg-blue-50',
        ghost: 'text-blue-600 hover:bg-blue-50',
        destructive: 'bg-error text-white hover:opacity-90',
        whatsapp: 'bg-wa text-navy-900 hover:brightness-95',
        'outline-wa': 'border border-[#128C4A] text-[#0B6B38] bg-white hover:bg-[#25D366]/10',
      },
      size: {
        sm: 'min-h-[44px] px-5 py-2 text-md',
        default: 'min-h-[48px] px-6 py-2.5 text-md',
        lg: 'min-h-[48px] px-6 py-2.5 text-md', // same height as default: no button is bigger than another
        icon: 'h-11 w-11',
      },
    },
    defaultVariants: { variant: 'primary', size: 'default' },
  },
)

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button'
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
})
Button.displayName = 'Button'

export { Button, buttonVariants }
