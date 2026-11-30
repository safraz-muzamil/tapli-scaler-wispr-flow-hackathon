/** True inside the Android app (the Capacitor shell), false in a browser. Read from the bridge Capacitor adds to the page. */
type CapacitorBridge = { isNativePlatform?: () => boolean }
export const IS_NATIVE_APP =
  typeof window !== 'undefined' && !!(window as unknown as { Capacitor?: CapacitorBridge }).Capacitor?.isNativePlatform?.()

/** Set when someone presses Sign Out, so the app shows the sign-in screen instead of reopening the demo. */
export const hasSignedOut = () => { try { return localStorage.getItem('tapli.signedOut') === '1' } catch { return false } }
