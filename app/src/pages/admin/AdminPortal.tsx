import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { Activity, LogOut, ShieldCheck, Users, UserCog, Lock, MapPin, Lightbulb } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { adminAvailable, adminLogin, adminSignOut, adminSignedIn } from './adminApi'
import { Loading, Problem } from './parts'
import { setTrackingOff } from '@/lib/analytics'

const AdminOverview = lazy(() => import('./AdminOverview'))
const AdminVisitors = lazy(() => import('./AdminVisitors').then((m) => ({ default: m.AdminVisitors })))
const AdminVisitor = lazy(() => import('./AdminVisitors').then((m) => ({ default: m.AdminVisitor })))
const AdminLocations = lazy(() => import('./AdminInsights').then((m) => ({ default: m.AdminLocations })))
const AdminInsights = lazy(() => import('./AdminInsights').then((m) => ({ default: m.AdminInsights })))
const AdminAccounts = lazy(() => import('./AdminSystem').then((m) => ({ default: m.AdminAccounts })))
const AdminSystem = lazy(() => import('./AdminSystem').then((m) => ({ default: m.AdminSystem })))

function useNoIndex() {
  useEffect(() => {
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex,nofollow,noarchive'; document.head.appendChild(m)
    const prev = document.title; document.title = 'Tapli owner portal'
    return () => { m.remove(); document.title = prev }
  }, [])
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [code, setCode] = useState('')
  const [skipMe, setSkipMe] = useState(true)
  const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try {
      await adminLogin(email.trim(), password, code.trim())
      if (skipMe) setTrackingOff(true) // the owner's own visits are not counted
      setPassword(''); onDone()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not sign in'); setPassword('') } finally { setBusy(false) }
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <form onSubmit={submit} className="w-full max-w-[400px] space-y-4 rounded-lg border border-ink-200 bg-white p-6 shadow-md" autoComplete="off">
        <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-md bg-navy-900 text-white"><Lock className="h-5 w-5" aria-hidden="true" /></span><div><h1 className="font-brand text-xl font-semibold text-navy-900">Owner sign in</h1><p className="text-md text-muted">Only the owner can enter.</p></div></div>
        {!adminAvailable() && <Problem error="The portal needs the real API. This site is running on demo data." />}
        <label className="grid gap-1 text-md font-medium text-navy-900">Username or email<input className={cn(inputClass, 'h-11')} type="text" required autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="grid gap-1 text-md font-medium text-navy-900">Password<input className={cn(inputClass, 'h-11')} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <label className="grid gap-1 text-md font-medium text-navy-900">Code from your authenticator app <span className="font-normal text-muted">(only if you set one up)</span><input className={cn(inputClass, 'h-11 tracking-widest')} inputMode="numeric" pattern="[0-9]*" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="flex min-h-[44px] items-center gap-2 text-md text-navy-800"><input type="checkbox" className="h-5 w-5" checked={skipMe} onChange={(e) => setSkipMe(e.target.checked)} /> Do not count my own visits on this browser</label>
        {error && <Problem error={error} />}
        <Button type="submit" className="w-full" disabled={busy || !adminAvailable()}>{busy ? 'Checking…' : 'Sign in'}</Button>
      </form>
    </main>
  )
}

const NAV = [
  { to: '/mouadh', end: true, label: 'Overview', icon: Activity },
  { to: '/mouadh/visitors', end: false, label: 'Visitors', icon: Users },
  { to: '/mouadh/locations', end: false, label: 'Locations', icon: MapPin },
  { to: '/mouadh/insights', end: false, label: 'Insights', icon: Lightbulb },
  { to: '/mouadh/accounts', end: false, label: 'Accounts', icon: UserCog },
  { to: '/mouadh/system', end: false, label: 'Safety and system', icon: ShieldCheck },
]

export default function AdminPortal() {
  useNoIndex()
  const nav = useNavigate()
  const [signedIn, setSignedIn] = useState(adminSignedIn())
  // Notice an expired session even if the tab sits idle.
  useEffect(() => { if (!signedIn) return; const id = window.setInterval(() => { if (!adminSignedIn()) setSignedIn(false) }, 15_000); return () => window.clearInterval(id) }, [signedIn])
  if (!signedIn) return <Login onDone={() => setSignedIn(true)} />
  const out = () => { adminSignOut(); setSignedIn(false); nav('/mouadh', { replace: true }) }
  return (
    <div className="min-h-screen bg-surface">
      <header className="sticky top-0 z-20 border-b border-ink-200 bg-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2">
          <p className="font-brand text-lg font-semibold text-navy-900">Tapli owner portal</p>
          <nav aria-label="Owner portal" className="flex flex-1 flex-wrap gap-1">
            {NAV.map(({ to, end, label, icon: I }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('inline-flex min-h-[44px] items-center gap-2 rounded-sm px-3 text-md font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600', isActive ? 'bg-blue-100 text-blue-700' : 'text-navy-800 hover:bg-surface')}><I className="h-5 w-5" aria-hidden="true" />{label}</NavLink>
            ))}
          </nav>
          <Button variant="secondary" size="sm" onClick={out}><LogOut className="h-5 w-5" aria-hidden="true" /> Sign out</Button>
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-4 py-6">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route index element={<AdminOverview />} />
            <Route path="visitors" element={<AdminVisitors />} />
            <Route path="visitors/:id" element={<AdminVisitor />} />
            <Route path="locations" element={<AdminLocations />} />
            <Route path="insights" element={<AdminInsights />} />
            <Route path="accounts" element={<AdminAccounts />} />
            <Route path="system" element={<AdminSystem />} />
            <Route path="*" element={<Navigate to="/mouadh" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  )
}
