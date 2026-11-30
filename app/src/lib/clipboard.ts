import { toast } from 'sonner'
import i18n from '@/i18n'
import { waShareLink } from './waLink'

export async function copyText(text: string, msg = i18n.t('common.copied')) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove()
  }
  toast.success(msg)
}

/** Native share sheet where available, otherwise WhatsApp's share link. `text` should not repeat the link. */
export async function shareLink(url: string, text: string) {
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ text, url }); return } catch (e) { if ((e as DOMException).name === 'AbortError') return }
  }
  window.open(waShareLink(`${text} ${url}`), '_blank', 'noopener')
}
