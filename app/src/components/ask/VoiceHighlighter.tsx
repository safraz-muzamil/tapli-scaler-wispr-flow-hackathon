import { useEffect } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'

const SHOW_MS = 5000

/** When the address has ?highlight=<id>, find that row, scroll to it and give it the amber ring for about 5 seconds. Rows may still be loading, so it looks for a few seconds. */
export function VoiceHighlighter() {
  const [params, setParams] = useSearchParams()
  const { pathname } = useLocation()
  const id = params.get('highlight')

  useEffect(() => {
    if (!id) return
    let el: Element | null = null
    let removeTimer = 0
    let tries = 0
    const find = window.setInterval(() => {
      el = document.querySelector(`[data-row-id="${CSS.escape(id)}"]`)
      if (el || ++tries > 30) {
        window.clearInterval(find)
        if (!el) return
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
        el.classList.add('voice-highlight')
        removeTimer = window.setTimeout(() => {
          el?.classList.remove('voice-highlight')
          const next = new URLSearchParams(window.location.search); next.delete('highlight')
          setParams(next, { replace: true })
        }, SHOW_MS)
      }
    }, 150)
    return () => { window.clearInterval(find); window.clearTimeout(removeTimer); el?.classList.remove('voice-highlight') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, pathname])

  return null
}
