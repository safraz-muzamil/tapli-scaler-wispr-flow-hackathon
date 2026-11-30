import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { LanguageDropdown } from '@/components/shared/LanguageDropdown'
import { useAuth } from '@/hooks/useAuth'
import { errorText } from '@/lib/apiError'
import whiteLogo from '@/assets/tapli-F-horizontal-white.svg'
import logo from '@/assets/tapli-F-horizontal.svg'

export function AuthShell({ tab, title, subtitle, children }: { tab: 'signin' | 'signup'; title: string; subtitle: string; children: React.ReactNode }) {
  const { t } = useTranslation()
  const tabClass = (active: boolean) =>
    cn('flex min-h-[52px] items-center justify-center rounded-lg text-md font-semibold transition-all duration-150 ease-tap', active ? 'bg-white text-navy-900 shadow-sm' : 'text-navy-700 hover:text-navy-900')
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-blue-600 p-12 text-white lg:flex">
        <Link to="/" aria-label="tapli" className="flex min-h-[48px] items-center self-start"><img src={whiteLogo} alt="tapli" className="h-10" /></Link>
        <div className="relative z-10 max-w-md">
          <p className="font-brand text-[40px] font-semibold leading-tight">{t('auth.asideTitle')}</p>
          <p className="mt-4 text-xl text-blue-100">{t('auth.asideText')}</p>
          <ul className="mt-5 sm:mt-8 space-y-3 text-lg text-white">
            <li>✓ {t('auth.asideP1')}</li><li>✓ {t('auth.asideP2')}</li><li>✓ {t('auth.asideP3')}</li>
          </ul>
        </div>
        <div aria-hidden="true" className="absolute -bottom-32 -right-32 h-96 w-96 rounded-full border-[36px] border-amber-500/90" />
      </aside>
      <main id="main" className="flex items-center justify-center bg-white p-6 sm:p-8">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
            <Link to="/" className="inline-flex min-h-[48px] items-center gap-2 rounded-sm text-md font-medium text-navy-700 transition-colors hover:text-navy-900">
              <ArrowLeft className="h-5 w-5" aria-hidden="true" /> {t('common.back_home')}
            </Link>
            <LanguageDropdown />
          </div>
          <Link to="/" aria-label="tapli" className="mb-6 flex min-h-[44px] items-center lg:hidden"><img src={logo} alt="tapli" className="h-8" /></Link>
          <nav aria-label={t('auth.tabsLabel')} className="mb-7 grid grid-cols-2 gap-1 rounded-xl bg-surface p-1">
            <Link to="/login" aria-current={tab === 'signin' ? 'page' : undefined} className={tabClass(tab === 'signin')}>{t('auth.signIn')}</Link>
            <Link to="/signup" aria-current={tab === 'signup' ? 'page' : undefined} className={tabClass(tab === 'signup')}>{t('auth.signUp')}</Link>
          </nav>
          <h1 className="font-brand text-2xl font-semibold text-navy-900">{title}</h1>
          <p className="mb-6 mt-1 text-md text-muted">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  )
}

export default function LoginPage() {
  const { t } = useTranslation()
  const { vendor, login, guest } = useAuth()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'login' | 'guest' | null>(null)
  if (vendor) return <Navigate to="/" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy('login'); setError('')
    try { await login(email, password); nav('/') } catch (err) { setError(errorText(err)) } finally { setBusy(null) }
  }
  const enterAsGuest = async () => {
    setBusy('guest'); setError('')
    try { await guest(); nav('/') } catch (err) { setError(errorText(err)) } finally { setBusy(null) }
  }
  return (
    <AuthShell tab="signin" title={t('auth.welcome')} subtitle={t('auth.welcomeSub')}>
      <Button type="button" size="lg" className="w-full" onClick={enterAsGuest} disabled={busy !== null}>{busy === 'guest' ? t('auth.guestOpening') : t('auth.guest')}</Button>
      <p className="mt-2 text-center text-base text-muted">{busy === 'guest' ? t('auth.guestWait') : t('auth.guestNote')}</p>
      <div className="my-5 flex items-center gap-3 text-base text-muted"><span aria-hidden="true" className="h-px flex-1 bg-ink-200" />{t('auth.orSignIn')}<span aria-hidden="true" className="h-px flex-1 bg-ink-200" /></div>
      <form onSubmit={submit} className="grid gap-4">
        <Field label={t('auth.emailOrUser')} required><Input type="text" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder={t('auth.emailPlaceholder')} autoFocus /></Field>
        <Field label={t('auth.password')} required error={error}><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" aria-invalid={!!error} /></Field>
        <Button type="submit" size="lg" disabled={busy !== null}>{busy === 'login' ? t('auth.signingIn') : t('auth.signIn')}</Button>
      </form>
    </AuthShell>
  )
}
