import * as React from 'react'
import { cn } from '@/lib/utils'
import { useFieldControl } from './label'

export const inputClass =
  'w-full rounded-sm border border-ink-200 bg-surface px-3 py-2.5 text-md text-navy-900 placeholder:text-ink-600 transition-colors duration-150 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-error aria-[invalid=true]:ring-error/10'

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    const f = useFieldControl()
    return <input ref={ref} type={type} id={props.id ?? f?.id} aria-describedby={props['aria-describedby'] ?? f?.describedBy} className={cn(inputClass, 'h-12', className)} {...props} />
  },
)
Input.displayName = 'Input'

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => {
    const f = useFieldControl()
    return <textarea ref={ref} id={props.id ?? f?.id} aria-describedby={props['aria-describedby'] ?? f?.describedBy} className={cn(inputClass, 'min-h-[88px] resize-y', className)} {...props} />
  },
)
Textarea.displayName = 'Textarea'
