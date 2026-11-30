import * as React from 'react'
import { Mic, Square, Volume2 } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { currentLocale } from '@/i18n'
import { speak, ttsSupported } from '@/lib/speak'
import { Input, Textarea } from './input'

// The browser's built-in speech recognition (Chrome, Edge, Safari). Not in every browser, so the mic only
// shows where it works. Typing always still works.
interface RecognitionResultLike { 0: { transcript: string }; isFinal: boolean }
interface RecognitionLike {
  lang: string; continuous: boolean; interimResults: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecognitionResultLike> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void; stop: () => void; abort: () => void
}
type RecognitionCtor = new () => RecognitionLike

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/** Listen once; call `onText` with each finished phrase. */
export function useSpeech(onText: (text: string) => void) {
  const { t } = useTranslation()
  const [listening, setListening] = React.useState(false)
  const [problem, setProblem] = React.useState('')
  const ref = React.useRef<RecognitionLike | null>(null)
  const cb = React.useRef(onText)
  cb.current = onText
  const supported = recognitionCtor() !== null

  const stop = React.useCallback(() => { ref.current?.stop() }, [])
  const start = React.useCallback(() => {
    const Ctor = recognitionCtor()
    setProblem('')
    if (!Ctor || ref.current) return
    const rec = new Ctor()
    rec.lang = currentLocale() // en-IN, hi-IN or ta-IN: matches the language the app is showing
    rec.continuous = false
    rec.interimResults = false
    let heard = false
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) { heard = true; cb.current(r[0].transcript.trim()) }
      }
    }
    rec.onerror = (e) => {
      if (e.error === 'aborted') return
      const message = e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? "Allow microphone access for localhost in Chrome’s site settings and for Google Chrome in macOS System Settings → Privacy & Security → Microphone."
        : e.error === 'audio-capture' ? 'No microphone input was available. Check the selected input in System Settings → Sound → Input.'
        : e.error === 'network' ? 'Chrome could not reach its speech recognition service. Check your internet connection and retry.'
        : e.error === 'no-speech' ? t('voice.noSpeech') : t('voice.failed') + ' (' + e.error + ')'
      setProblem(message)
      toast.error(message)
      heard = true
    }
    rec.onend = () => { setListening(false); ref.current = null; if (!heard) setProblem(t('voice.noSpeech')) }
    ref.current = rec
    try { rec.start(); setListening(true) } catch { ref.current = null; setListening(false); setProblem(t('voice.failed')); toast.error(t('voice.failed')) }
  }, [t])

  React.useEffect(() => () => ref.current?.abort(), [])
  return { supported, listening, start, stop, problem }
}

/** Round mic button. Tap, speak, tap again (or just stop talking) to finish. */
export function MicButton({ onText, className }: { onText: (text: string) => void; className?: string }) {
  const { t } = useTranslation()
  const { supported, listening, start, stop } = useSpeech(onText)
  if (!supported) return null
  return (
    <>
      <button
        type="button"
        aria-pressed={listening}
        onClick={listening ? stop : start}
        className={cn(
          'inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-base font-semibold text-navy-800 transition-colors duration-150 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600',
          listening && 'bg-error text-white hover:bg-error',
          className,
        )}
      >
        {listening ? <Square className="h-5 w-5" aria-hidden="true" /> : <Mic className="h-5 w-5" aria-hidden="true" />}
        {listening ? t('voice.stop') : t('voice.start')}
      </button>
      <span role="status" className="sr-only">{listening ? t('voice.listening') : ''}</span>
    </>
  )
}

type VoiceProps<T> = Omit<T, 'onChange' | 'value'> & { value: string; onValueChange: (v: string) => void }

const join = (cur: string, add: string) => (cur.trim() ? `${cur.trimEnd()} ${add}` : add)

/** A text box with a mic inside it. Spoken words are added to what is already typed. */
export const VoiceInput = React.forwardRef<HTMLInputElement, VoiceProps<React.InputHTMLAttributes<HTMLInputElement>>>(
  ({ value, onValueChange, className, ...props }, ref) => (
    <div className="relative">
      <Input ref={ref} value={value} onChange={(e) => onValueChange(e.target.value)} className={cn('pr-28', className)} {...props} />
      <MicButton className="absolute right-1 top-1/2 -translate-y-1/2" onText={(s) => onValueChange(join(value, s.replace(/[.।]+$/, '')))} />
    </div>
  ),
)
VoiceInput.displayName = 'VoiceInput'

export const VoiceTextarea = React.forwardRef<HTMLTextAreaElement, VoiceProps<React.TextareaHTMLAttributes<HTMLTextAreaElement>>>(
  ({ value, onValueChange, className, maxLength, ...props }, ref) => (
    <div className="relative">
      <Textarea ref={ref} value={value} maxLength={maxLength} onChange={(e) => onValueChange(e.target.value)} className={cn('pr-28', className)} {...props} />
      <MicButton className="absolute right-1 top-1" onText={(s) => onValueChange(join(value, s).slice(0, maxLength))} />
    </div>
  ),
)
VoiceTextarea.displayName = 'VoiceTextarea'

/** "Listen" button: reads `text` aloud in the app's language. Tap again to stop. Hidden where the browser cannot speak. */
export function ListenButton({ text, className }: { text: string; className?: string }) {
  const { t } = useTranslation()
  const [speaking, setSpeaking] = React.useState(false)
  const stopRef = React.useRef<(() => void) | null>(null)
  React.useEffect(() => () => stopRef.current?.(), [])
  if (!ttsSupported()) return null
  const toggle = () => {
    if (speaking) { stopRef.current?.(); return }
    setSpeaking(true)
    stopRef.current = speak(text, {
      onEnd: () => { setSpeaking(false); stopRef.current = null },
      onNoVoice: () => toast.info(t('voice.noVoice')),
    })
  }
  return (
    <button
      type="button"
      aria-pressed={speaking}
      onClick={toggle}
      className={cn(
        'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-ink-200 bg-white px-4 text-base font-semibold text-navy-800 transition-colors duration-150 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600',
        speaking && 'border-blue-600 bg-blue-50 text-blue-800',
        className,
      )}
    >
      {speaking ? <Square className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
      {speaking ? t('voice.stop') : t('voice.listen')}
    </button>
  )
}
