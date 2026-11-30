import { currentLocale } from '@/i18n'

// Text-to-speech with the browser's built-in voices (speechSynthesis). Free, nothing leaves the device,
// and it speaks in whichever language the app is showing (en-IN, hi-IN, ta-IN) if the device has that voice.

export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'

/** Whole rupees as plain digits, so every voice reads the number the same way ("₹1,350" is read badly). */
export const spokenRupees = (paise: number) => String(Math.round(paise / 100))

function pickVoice(locale: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  const lang = locale.toLowerCase()
  const base = lang.split('-')[0]
  return (
    voices.find((v) => v.lang.toLowerCase().replace('_', '-') === lang) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(base)) ??
    null
  )
}

/** Voices load a moment after the page opens on some browsers. Resolves once the list is there (or after 1s). */
function voicesReady(): Promise<void> {
  const synth = window.speechSynthesis
  if (synth.getVoices().length) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => { synth.removeEventListener('voiceschanged', done); resolve() }
    synth.addEventListener('voiceschanged', done)
    setTimeout(done, 1000)
  })
}

export interface SpeakHandlers { onEnd?: () => void; onNoVoice?: () => void }

/** Read `text` aloud, replacing anything already being read. Returns a stop function. */
export function speak(text: string, h: SpeakHandlers = {}): () => void {
  if (!ttsSupported() || !text.trim()) { h.onEnd?.(); return () => {} }
  const synth = window.speechSynthesis
  synth.cancel()
  let cancelled = false
  void voicesReady().then(() => {
    if (cancelled) return
    const locale = currentLocale()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = locale
    const voice = pickVoice(locale)
    if (voice) u.voice = voice
    else if (synth.getVoices().length) h.onNoVoice?.() // voices exist, but none for this language: it will sound wrong
    u.rate = 0.95
    u.onend = () => h.onEnd?.()
    u.onerror = () => h.onEnd?.()
    synth.speak(u)
  })
  return () => { cancelled = true; synth.cancel(); h.onEnd?.() }
}

export const stopSpeaking = () => { if (ttsSupported()) window.speechSynthesis.cancel() }
