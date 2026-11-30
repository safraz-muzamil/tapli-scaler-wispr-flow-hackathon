import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { setAccountKind, start, trackPage } from '@/lib/analytics'
import { gaPage, startGoogleAnalytics } from '@/lib/googleAnalytics'

/** Tells the visitor analytics which page is open and whether this is the guest demo or a real account. Draws nothing. */
export function Tracker() {
  const { pathname } = useLocation()
  const { vendor, loading } = useAuth()
  useEffect(() => { start(); startGoogleAnalytics() }, [])
  useEffect(() => { trackPage(pathname); gaPage(pathname) }, [pathname])
  useEffect(() => { if (!loading) setAccountKind(vendor ? (vendor.is_guest ? 'guest' : 'vendor') : 'none') }, [vendor, loading])
  return null
}
