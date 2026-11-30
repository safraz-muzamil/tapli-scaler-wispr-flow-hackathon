import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/hooks/useAuth'
import { errorText } from '@/lib/apiError'
import { normalizePhone } from '@/lib/formatPhone'
import { AuthShell } from './LoginPage'

export default function SignupPage() {
  const { t } = useTranslation()
  const { vendor, signup } = useAuth()
  const nav = useNavigate()
  const [f, setF] = useState({ business_name: '', phone: '', email: '', password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  if (vendor) return <Navigate to="/" replace />
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (f.business_name.trim().length < 2) err.business_name = t('validation.business')
    if (!normalizePhone(f.phone)) err.phone = t('validation.phone')
    if (!/^\S+@\S+\.\S+$/.test(f.email)) err.email = t('validation.email')
    if (f.password.length < 6) err.password = t('validation.password')
    setErrors(err)
    if (Object.keys(err).length) return
    setBusy(true)
    try { await signup(f); nav('/') } catch (e2) { setErrors({ email: errorText(e2) }) } finally { setBusy(false) }
  }
  return (
    <AuthShell tab="signup" title={t('auth.createTitle')} subtitle={t('auth.createSub')}>
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <Field label={t('auth.businessName')} required error={errors.business_name}><Input value={f.business_name} onChange={set('business_name')} placeholder={t('auth.businessPlaceholder')} autoFocus aria-invalid={!!errors.business_name} /></Field>
        <Field label={t('auth.phone')} required error={errors.phone}><Input value={f.phone} onChange={set('phone')} inputMode="tel" placeholder="98450 12345" aria-invalid={!!errors.phone} /></Field>
        <Field label={t('auth.email')} required error={errors.email}><Input type="email" value={f.email} onChange={set('email')} aria-invalid={!!errors.email} /></Field>
        <Field label={t('auth.password')} required error={errors.password}><Input type="password" value={f.password} onChange={set('password')} autoComplete="new-password" aria-invalid={!!errors.password} /></Field>
        <Button type="submit" size="lg" disabled={busy}>{busy ? t('auth.creating') : t('auth.createButton')}</Button>
      </form>
    </AuthShell>
  )
}
