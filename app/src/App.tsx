import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { DemoSplash } from '@/components/shared/DemoSplash'
import { hasEnteredDemo, useAuth } from '@/hooks/useAuth'
import { DB_STORAGE_KEY } from '@/mocks/db'
import { IS_NATIVE_APP, hasSignedOut } from '@/lib/native'
import LeadsPage from '@/pages/LeadsPage'
import OrdersPage from '@/pages/OrdersPage'
import ClientsPage from '@/pages/ClientsPage'
import HomePage from '@/pages/HomePage'
import SharePage from '@/pages/SharePage'
import VoicePage from '@/pages/VoicePage'
import ProfitsPage from '@/pages/ProfitsPage'
import SettingsPage from '@/pages/SettingsPage'
import LandingPage from '@/pages/LandingPage'
import LoginPage from '@/pages/LoginPage'
import SignupPage from '@/pages/SignupPage'
import BookNowPage from '@/pages/public/BookNowPage'
import QuotePage from '@/pages/public/QuotePage'
import OrderPage from '@/pages/public/OrderPage'

// The owner's portal is its own chunk, loaded only on /mouadh, so the public site never ships its code.
const AdminPortal = lazy(() => import('@/pages/admin/AdminPortal'))

/** Every new page opens at its top; the visitor scrolls down if they want more. Links to a spot on the same page (#how) are left alone. */
function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => { if (!hash) window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior }) }, [pathname, hash])
  return null
}

/**
 * The Android app opens the way the Phone view does: the blue tapli screen plays, then it lands on Home in the demo shop.
 * Nobody is asked to sign in first. If the demo cannot open (no connection to the server), the sign-in screen is shown instead.
 */
function NativeLaunch() {
  const { guest } = useAuth()
  const navigate = useNavigate()
  useEffect(() => { guest().catch(() => navigate('/login', { replace: true })) }, [guest, navigate])
  return <div aria-hidden="true" className="fixed inset-0 bg-blue-600" />
}

function RequireAuth() {
  const { t } = useTranslation()
  const { vendor, loading } = useAuth()
  const loc = useLocation()
  if (loading) return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
      <LoadingSpinner />
      <p className="font-brand text-lg font-semibold text-navy-900">{t('auth.guestOpening')}</p>
      <p className="text-md text-muted">{t('auth.guestWait')}</p>
    </div>
  )
  // Signed-out visitors get the landing page at "/"; any other private page sends them to sign in.
  // The Android app has no marketing page: it opens straight into the demo, or the sign-in screen after a sign-out.
  if (!vendor && IS_NATIVE_APP) return hasSignedOut() ? <Navigate to="/login" replace /> : <NativeLaunch />
  if (!vendor) return loc.pathname === '/' ? <LandingPage /> : <Navigate to="/login" state={{ from: loc }} replace />
  // Someone who opens the link fresh always sees the landing page first, even if this browser still holds an old demo session.
  // A real signed-in shop owner goes straight to the app. Pressing "Continue as Guest" marks this tab as inside.
  if (!IS_NATIVE_APP && vendor.is_guest && loc.pathname === '/' && !hasEnteredDemo()) return <LandingPage />
  return <AppLayout />
}

/** When another tab (e.g. a customer-facing /b/:slug page) writes to the mock db, refresh this tab's data. */
function MockSync() {
  const qc = useQueryClient()
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === DB_STORAGE_KEY) qc.invalidateQueries() }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [qc])
  return null
}

export default function App() {
  return (
    <>
      <MockSync />
      <DemoSplash />
      <ScrollToTop />
      <Routes>
        <Route path="/welcome" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/b/:slug" element={<BookNowPage />} />
        <Route path="/q/:token" element={<QuotePage />} />
        <Route path="/o/:token" element={<OrderPage />} />
        <Route path="/mouadh/*" element={<Suspense fallback={null}><AdminPortal /></Suspense>} />
        <Route element={<RequireAuth />}>
          <Route index element={<Navigate to="/home" replace />} />
          <Route path="leads" element={<LeadsPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="home" element={<HomePage />} />
          <Route path="lead-machine" element={<Navigate to="/home" replace />} />
          <Route path="clients" element={<ClientsPage />} />
          <Route path="share" element={<SharePage />} />
          <Route path="call-assistant" element={<VoicePage />} />
          <Route path="auto-voice" element={<Navigate to="/call-assistant" replace />} />
          <Route path="ad-links" element={<Navigate to="/share" replace />} />
          <Route path="expenses" element={<Navigate to="/profits" replace />} />
          <Route path="profits" element={<ProfitsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
