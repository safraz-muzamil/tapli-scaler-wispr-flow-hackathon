import * as React from 'react'
import * as LabelPrimitive from '@radix-ui/react-label'
import { cn } from '@/lib/utils'

const FieldContext = React.createContext<{ id: string; describedBy?: string } | null>(null)
/** The id (and hint/error id) that the surrounding <Field> gave this control, so its label is really attached. */
export const useFieldControl = () => React.useContext(FieldContext)

export const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root ref={ref} className={cn('text-base font-medium text-navy-800', className)} {...props} />
))
Label.displayName = 'Label'

/** Label + control + inline error/hint. The label is linked to the control, so screen readers read it out. */
export function Field({ label, error, hint, required, children, className }: {
  label: string; error?: string | null; hint?: string; required?: boolean; children: React.ReactNode; className?: string
}) {
  const id = React.useId()
  const msgId = `${id}-msg`
  return (
    <FieldContext.Provider value={{ id, describedBy: error || hint ? msgId : undefined }}>
      <div className={cn('space-y-1.5', className)}>
        <Label htmlFor={id}>{label}{required && <span aria-hidden="true" className="text-error"> *</span>}</Label>
        {children}
        {error ? <p id={msgId} role="alert" className="text-base font-medium text-error">{error}</p> : hint ? <p id={msgId} className="text-base text-muted">{hint}</p> : null}
      </div>
    </FieldContext.Provider>
  )
}
