// ElevenLabs Conversational AI over the Vobiz SIP trunk (India data-residency host by default).
//   POST /v1/convai/sip-trunk/outbound-call   {agent_id, agent_phone_number_id, to_number, conversation_initiation_client_data}
//   POST /v1/speech-to-text                   multipart {file, model_id}
import { config } from '../config'
import { ApiError } from '../lib/errors'
import { displayPhone } from '../lib/phone'

export interface OutboundCallResult { success: boolean; message: string; conversation_id: string | null; sip_call_id: string | null }

export async function startOutboundCall(opts: { toPhone: string; dynamicVariables: Record<string, string> }): Promise<OutboundCallResult> {
  const c = config.elevenlabs
  const res = await fetch(`${c.baseUrl}/v1/convai/sip-trunk/outbound-call`, {
    method: 'POST',
    headers: { 'xi-api-key': c.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agent_id: c.agentId,
      agent_phone_number_id: c.phoneNumberId,
      to_number: `+91${displayPhone(opts.toPhone)}`,
      conversation_initiation_client_data: { dynamic_variables: opts.dynamicVariables },
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const body = (await res.json().catch(() => ({}))) as Partial<OutboundCallResult> & { detail?: unknown }
  if (!res.ok || body.success === false) {
    console.error('ElevenLabs outbound call failed', res.status, JSON.stringify(body).slice(0, 300))
    throw new ApiError(502, 'Could not start the AI callback', 'callback_failed')
  }
  return { success: true, message: body.message ?? '', conversation_id: body.conversation_id ?? null, sip_call_id: body.sip_call_id ?? null }
}

/** Speech-to-text for call recordings (PRD "Integrations → ElevenLabs"). */
export async function transcribeAudio(audio: Blob, filename = 'call.mp3'): Promise<string> {
  const form = new FormData()
  form.append('file', audio, filename)
  form.append('model_id', 'scribe_v1')
  const res = await fetch(`${config.elevenlabs.baseUrl}/v1/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': config.elevenlabs.apiKey }, body: form, signal: AbortSignal.timeout(120_000) })
  const body = (await res.json().catch(() => ({}))) as { text?: string }
  if (!res.ok) throw new ApiError(502, 'Transcription failed', 'transcription_failed')
  return body.text ?? ''
}
