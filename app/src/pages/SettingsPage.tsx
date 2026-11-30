import { useEffect, useRef, useState } from 'react'
import { Camera, Check, RotateCcw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/label'
import { Input, Textarea } from '@/components/ui/input'
import { PageHeader } from '@/components/layout/PageHeader'
import { PublicHeader } from '@/components/shared/PublicShell'
import { Avatar } from '@/components/shared/Avatar'
import { useAuth } from '@/hooks/useAuth'
import { api } from '@/lib/api'
import { errorText } from '@/lib/apiError'
import { formatPhone } from '@/lib/formatPhone'
import { toPaise } from '@/lib/formatMoney'
import { cn } from '@/lib/utils'
import { readableOn } from '@/lib/color'

const SWATCHES = [
  { hex: '#2547E8', key: 'blue' }, { hex: '#0B1B4D', key: 'navy' }, { hex: '#0F7B4A', key: 'green' }, { hex: '#C42B2B', key: 'red' },
  { hex: '#F59E0B', key: 'amber' }, { hex: '#7C3AED', key: 'purple' }, { hex: '#0E7490', key: 'teal' },
]

function Card({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink-100 bg-white shadow-sm">
      <header className="border-b border-ink-200 px-5 py-4"><h2 className="font-brand text-xl font-semibold text-navy-900">{title}</h2></header>
      <div className="p-5">{children}</div>
      {footer && <footer className="flex justify-end gap-2 border-t border-ink-200 bg-surface/60 px-5 py-3">{footer}</footer>}
    </section>
  )
}


const MAX_PHOTO_BYTES = 1024 * 1024
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Shrinks the picture to a small square so it loads fast everywhere. The file the person picks must be under 1 MB. */
function toSmallSquare(file: File, side = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = side; c.height = side
      const ctx = c.getContext('2d'); if (!ctx) { URL.revokeObjectURL(url); reject(new Error('canvas')); return }
      const m = Math.min(img.width, img.height)
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, side, side)
      ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, side, side)
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')) }
    img.src = url
  })
}

function PhotoCard({ name, photo, onSave, busy }: { name: string; photo: string | null; onSave: (v: string | null) => Promise<void>; busy: boolean }) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const pick = async (file?: File) => {
    if (!file) return
    if (!PHOTO_TYPES.includes(file.type)) { toast.error(t('settings.photo.wrongType')); return }
    if (file.size > MAX_PHOTO_BYTES) { toast.error(t('settings.photo.tooBig')); return }
    try { await onSave(await toSmallSquare(file)) } catch { toast.error(t('settings.photo.wrongType')) }
    if (input.current) input.current.value = ''
  }
  return (
    <Card title={t('settings.photo.title')}>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar name={name} src={photo} alt={t('settings.photo.alt')} size={72} className="rounded-full" />
        <div className="min-w-0 flex-1 basis-56">
          <p className="mb-3 text-md text-muted">{t('settings.photo.help')}</p>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="photo-input" onChange={(e) => void pick(e.target.files?.[0])} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => input.current?.click()}><Camera className="h-5 w-5" aria-hidden="true" /> {photo ? t('settings.photo.change') : t('settings.photo.choose')}</Button>
            {photo && <Button type="button" variant="secondary" disabled={busy} onClick={() => void onSave(null)}><Trash2 className="h-5 w-5" aria-hidden="true" /> {t('settings.photo.remove')}</Button>}
          </div>
        </div>
      </div>
    </Card>
  )
}

export default function SettingsPage() {
  const { t } = useTranslation()
  const { vendor, refresh } = useAuth()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [color, setColor] = useState('#2547E8')
  const [welcome, setWelcome] = useState('')
  const [services, setServices] = useState<{ name: string; rate: string }[]>([])
  const [saving, setSaving] = useState('')

  useEffect(() => {
    if (!vendor) return
    setName(vendor.business_name); setPhone(formatPhone(vendor.phone)); setColor(vendor.brand_color); setWelcome(vendor.welcome_message ?? '')
    setServices(vendor.services.map((s) => ({ name: s.name, rate: String(s.default_rate / 100) })))
  }, [vendor])

  const save = async (section: string, body: Record<string, unknown>) => {
    setSaving(section)
    try { await api.patch('/auth/me', body); await refresh(); qc.invalidateQueries(); toast.success(t('common.saved')) }
    catch (e) { toast.error(errorText(e)) }
    finally { setSaving('') }
  }

  if (!vendor) return null
  return (
    <>
      <PageHeader title={t('settings.title')} />
      <div className="mx-auto max-w-4xl space-y-6">
        {!vendor.is_guest && <PhotoCard name={vendor.business_name} photo={vendor.logo_url} busy={saving === 'photo'} onSave={async (v) => {
          setSaving('photo')
          try { await api.patch('/auth/me', { logo_url: v }); await refresh(); toast.success(t(v ? 'settings.photo.saved' : 'settings.photo.removed')) }
          catch (e) { toast.error(errorText(e)) } finally { setSaving('') }
        }} />}
        <Card title={t('settings.businessTitle')} footer={<Button disabled={saving === 'profile' || name.trim().length < 2} onClick={() => save('profile', { business_name: name.trim(), phone })}>{t('common.save')}</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('settings.businessName')} required><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label={t('settings.businessPhone')} required><Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
            <Field label={t('settings.email')}><Input value={vendor.email} disabled /></Field>
            <Field label={t('settings.address')} hint={t('settings.addressHint')}><Input value={`/b/${vendor.slug}`} disabled className="font-mono" dir="ltr" /></Field>
          </div>
        </Card>

        <Card title={t('settings.servicesTitle')} footer={<Button disabled={saving === 'services'} onClick={() => save('services', { services: services.filter((s) => s.name.trim()).map((s) => ({ name: s.name.trim(), default_rate: toPaise(s.rate) })) })}>{t('common.save')}</Button>}>
          <ul className="space-y-3">
            {services.map((s, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <Input aria-label={t('settings.serviceName')} className="min-w-[180px] flex-1" value={s.name} placeholder={t('settings.serviceName')} onChange={(e) => setServices(services.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <div className="relative w-36 shrink-0">
                  <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">₹</span>
                  <Input aria-label={t('settings.serviceRate')} type="number" min={0} inputMode="decimal" value={s.rate} className="pl-7" onChange={(e) => setServices(services.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))} />
                </div>
                <Button variant="secondary" size="sm" className="shrink-0 text-error" onClick={() => setServices(services.filter((_, j) => j !== i))}><Trash2 className="h-5 w-5" aria-hidden="true" /> {t('common.delete')}<span className="sr-only"> {s.name}</span></Button>
              </li>
            ))}
          </ul>
          <Button variant="secondary" className="mt-4" onClick={() => setServices([...services, { name: '', rate: '' }])}>{t('settings.addService')}</Button>
        </Card>

        <Card title={t('settings.pageTitle')} footer={<Button disabled={saving === 'design'} onClick={() => save('design', { brand_color: color, welcome_message: welcome })}>{t('common.save')}</Button>}>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-5">
              <fieldset>
                <legend className="mb-2 text-base font-medium text-navy-800">{t('settings.colorLabel')}</legend>
                <div className="flex flex-wrap items-start gap-3">
                  {SWATCHES.map((c) => {
                    const on = color.toLowerCase() === c.hex.toLowerCase()
                    return (
                      <button key={c.hex} type="button" aria-pressed={on} onClick={() => setColor(c.hex)} className="flex min-h-[44px] min-w-[64px] flex-col items-center gap-1 rounded-sm px-1 py-1 text-base text-navy-800 hover:bg-surface">
                        <span aria-hidden="true" className={cn('flex h-10 w-10 items-center justify-center rounded-full border-2 transition-transform', on ? 'border-navy-900 ring-2 ring-navy-900/30' : 'border-white ring-1 ring-ink-300')} style={{ background: c.hex }}>{on && <Check className="h-5 w-5" style={{ color: readableOn(c.hex) }} />}</span>
                        {t(`settings.color.${c.key}`)}
                      </button>
                    )
                  })}
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-sm border border-ink-300 px-3 text-base text-navy-800">
                    <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-7 w-7 cursor-pointer border-0 bg-transparent p-0" /> {t('settings.customColor')}
                  </label>
                </div>
              </fieldset>
              <Field label={t('settings.welcome')}>
                <Textarea value={welcome} maxLength={160} onChange={(e) => setWelcome(e.target.value)} />
              </Field>
            </div>
            <div className="overflow-hidden rounded-md border border-ink-200 bg-surface" role="img" aria-label={t('settings.preview')}>
              <div className="origin-top scale-[.8]">
                <PublicHeader name={name || vendor.business_name} color={color} subtitle={t('settings.previewSub')} />
                <div className="mx-4 -mt-2 rounded-2xl border border-ink-100 bg-white shadow-sm p-5 shadow">
                  <p className="mb-3 text-md text-navy-800">{welcome || t('settings.previewWelcome')}</p>
                  <div className="space-y-2"><div className="h-9 rounded-sm bg-surface" /><div className="h-9 rounded-sm bg-surface" /><div className="h-10 rounded-sm bg-blue-600" /></div>
                </div>
              </div>
            </div>
          </div>
          <p className="mt-4 text-md text-muted">{t('settings.payText')}</p>
        </Card>

        {/* only the shared guest demo has sample data to reset */}
        {vendor.is_guest && <Card title={t('settings.demoTitle')}>
          <p className="mb-4 text-md text-navy-800">{t('settings.demoText')}</p>
          <Button variant="secondary" onClick={async () => { try { await api.post('/mock/reset'); qc.clear(); await refresh(); toast.success(t('settings.resetDone')); window.location.reload() } catch (e) { toast.error(errorText(e)) } }}><RotateCcw className="h-5 w-5" aria-hidden="true" /> {t('settings.reset')}</Button>
        </Card>}
      </div>
    </>
  )
}
