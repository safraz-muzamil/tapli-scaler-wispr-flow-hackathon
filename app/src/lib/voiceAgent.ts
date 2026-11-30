import { getToken } from '@/lib/api'
/**
 * Live voice receptionist: the phone or browser side of the Tapli voice agent.
 * It captures the microphone, decides when the person is speaking, sends each spoken turn to the
 * voice computer over a WebSocket, plays the spoken reply, and stops the reply the moment the person talks over it.
 * The speech models themselves run on the voice computer (see the tapli-voice project), not in this app.
 */

export type VoiceState = 'idle' | 'connecting' | 'listening' | 'hearing' | 'thinking' | 'speaking'
export type VoiceErrorKind = 'mic' | 'connect' | 'closed' | 'browser' | 'server' | 'busy'
/** What the receptionist saved during the call (the server checked it first). */
export interface SavedLead { name: string; phone: string; service: string | null; notes: string | null; amount_paise?: number | null; date?: string | null }
export interface VoiceLine { id: number; who: 'user' | 'agent'; text: string }
export interface VoiceEvents {
  onState: (state: VoiceState) => void
  onLines: (lines: VoiceLine[]) => void
  onError: (kind: VoiceErrorKind | null, detail?: string) => void
  onLeadSaved?: (lead: SavedLead) => void
  /** Ask Tapli: the voice server wants the app to run a search or a save (the data is behind the login). The answer goes back to the model. */
  onToolRequest?: (req: { name: string; args: Record<string, unknown> }) => Promise<unknown>
}

/** The voice server address comes from the build (VITE_VOICE_URL). In development it falls back to the local server. */
export const VOICE_ADDRESS: string = (import.meta.env.VITE_VOICE_URL as string | undefined)?.trim() || (import.meta.env.DEV ? 'localhost:8080' : '')

/** Accepts "localhost:8080", "http://host" or a full wss:// address and returns the WebSocket address. */
export function voiceSocketUrl(address: string): string {
  let a = address.trim().replace(/\/+$/, '')
  let secure = false
  const m = a.match(/^(wss?|https?):\/\//i)
  if (m) { secure = /^(wss|https)$/i.test(m[1]); a = a.slice(m[0].length) }
  a = a.replace(/\/ws$/i, '')
  return `${secure ? 'wss' : 'ws'}://${a}/ws`
}

// How the app decides someone is speaking. One frame is 20 ms of sound.
const START_FRAMES = 6        // 120 ms of sound starts a turn
const BARGE_FRAMES = 20       // 400 ms of sound interrupts the receptionist (the reply's own echo is short and weaker)
const END_FRAMES = 25         // 500 ms of quiet ends the turn
const PREROLL_FRAMES = 15     // keep 300 ms from before the person started
const MIN_SPEECH_FRAMES = 12  // ignore anything shorter than 240 ms
const PLAY_LEAD = 0.3         // wait for 300 ms of reply before the first sound, so the next pieces arrive in time
const PLAY_LEAD_MAX = 0.8     // if the network stalls mid-reply, wait longer next time (up to this)
const MAX_FRAMES = 1500       // 30 s safety limit per turn
const MIN_THRESHOLD = 0.012
const BARGE_FACTOR = 3.0      // must be clearly louder than the reply's echo to interrupt

const WORKLET = `
class Capture extends AudioWorkletProcessor {
  constructor(options) { super(); this.size = options.processorOptions.frameSize; this.buffer = new Float32Array(this.size); this.filled = 0 }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0]
    if (channel) for (let i = 0; i < channel.length; i++) {
      this.buffer[this.filled++] = channel[i]
      if (this.filled === this.size) { this.port.postMessage(this.buffer.slice(0)); this.filled = 0 }
    }
    return true
  }
}
registerProcessor('capture', Capture)
`

type ServerMessage =
  | { type: 'ready' }
  | { type: 'transcript'; text: string }
  | { type: 'turn_start'; turn: number }
  | { type: 'reply_text'; turn: number; text: string }
  | { type: 'done'; turn: number }
  | { type: 'ignored' }
  | { type: 'metrics' }
  | { type: 'lead_saved'; lead: SavedLead }
  | { type: 'tool_request'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'error'; message: string }

export class VoiceAgent {
  private running = false
  private serverTold = false // the server already said why it is closing (busy, error): do not also say "the call ended"
  private ws: WebSocket | null = null
  private stream: MediaStream | null = null
  private micCtx: AudioContext | null = null
  private playCtx: AudioContext | null = null
  private state: VoiceState = 'idle'

  private noise = 0.004
  private above = 0
  private quiet = 0
  private inSpeech = false
  private speechFrames = 0
  private preroll: Float32Array[] = []
  private utterance: Float32Array[] = []

  private currentTurn = 0
  private deadTurn = 0
  private turnDone = true
  private nextPlayTime = 0
  private lead = PLAY_LEAD
  private replyChunks = 0
  private playing = new Set<AudioBufferSourceNode>()

  private lines: VoiceLine[] = []
  private lineId = 0
  private agentLineTurn = 0

  constructor(private address: string, private events: VoiceEvents, private mode: 'call' | 'entry' | 'assistant' | 'maintenance' = 'call', private callerPhone = '', private extra: Record<string, unknown> = {}) {}

  get active() { return this.running }

  async start(): Promise<void> {
    if (this.running) return
    this.events.onError(null)
    this.setState('connecting')
    try {
      const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!navigator.mediaDevices?.getUserMedia || !AC || typeof AudioWorkletNode === 'undefined') throw Object.assign(new Error('unsupported'), { kind: 'browser' as const })

      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      })
      try { this.micCtx = new AC({ sampleRate: 16000 }) } catch { this.micCtx = new AC() }
      this.playCtx = new AC()
      await this.micCtx.resume()
      await this.playCtx.resume()

      const moduleUrl = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
      await this.micCtx.audioWorklet.addModule(moduleUrl)
      URL.revokeObjectURL(moduleUrl)
      const frameSize = Math.round(this.micCtx.sampleRate * 0.02)
      const node = new AudioWorkletNode(this.micCtx, 'capture', { processorOptions: { frameSize } })
      node.port.onmessage = (e: MessageEvent<Float32Array>) => this.onFrame(e.data)
      const silent = this.micCtx.createGain()
      silent.gain.value = 0
      this.micCtx.createMediaStreamSource(this.stream).connect(node)
      node.connect(silent).connect(this.micCtx.destination)

      const ws = new WebSocket(voiceSocketUrl(this.address), ['tapli', getToken() ?? 'unauthenticated'])
      ws.binaryType = 'arraybuffer'
      this.ws = ws
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(Object.assign(new Error('timeout'), { kind: 'connect' as const })), 8000)
        ws.onopen = () => { window.clearTimeout(timer); resolve() }
        ws.onerror = () => { window.clearTimeout(timer); reject(Object.assign(new Error('unreachable'), { kind: 'connect' as const })) }
      })
      ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => this.onServer(e.data)
      ws.onerror = null
      ws.onclose = () => { if (this.running) { const told = this.serverTold; this.stop(); if (!told) this.events.onError('closed') } }

      this.noise = 0.004; this.above = 0; this.quiet = 0; this.inSpeech = false; this.speechFrames = 0
      this.preroll = []; this.utterance = []
      this.currentTurn = 0; this.deadTurn = 0; this.turnDone = true; this.nextPlayTime = 0; this.lead = PLAY_LEAD; this.replyChunks = 0
      this.lines = []; this.lineId = 0; this.agentLineTurn = 0
      this.events.onLines([])
      this.running = true
      this.serverTold = false
      ws.send(JSON.stringify({ type: 'start', mode: this.mode, caller_phone: this.callerPhone, language: document.documentElement.lang || 'en', ...this.extra, sample_rate: this.micCtx.sampleRate }))
      this.setState('listening')
    } catch (err) {
      this.stop()
      const e = err as { name?: string; kind?: VoiceErrorKind }
      if (e.kind) this.events.onError(e.kind)
      else if (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'NotFoundError') this.events.onError('mic')
      else this.events.onError('connect')
    }
  }

  stop() {
    this.running = false
    this.stopPlayback()
    const ws = this.ws
    this.ws = null
    if (ws) {
      ws.onclose = null; ws.onmessage = null; ws.onerror = null
      try { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'stop' })) } catch { /* already closed */ }
      try { ws.close() } catch { /* already closed */ }
    }
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.micCtx?.close().catch(() => undefined)
    this.playCtx?.close().catch(() => undefined)
    this.micCtx = null
    this.playCtx = null
    this.inSpeech = false
    this.setState('idle')
  }

  // ---- state and transcript

  private setState(next: VoiceState) {
    if (this.state === next) return
    this.state = next
    this.events.onState(next)
  }

  private addLine(who: VoiceLine['who'], text: string) {
    this.lines = [...this.lines, { id: ++this.lineId, who, text }]
    this.events.onLines(this.lines)
  }

  private extendLastLine(text: string) {
    const last = this.lines[this.lines.length - 1]
    if (!last) return
    this.lines = [...this.lines.slice(0, -1), { ...last, text: `${last.text} ${text}` }]
    this.events.onLines(this.lines)
  }

  // ---- playback

  private stopPlayback() {
    for (const source of this.playing) { try { source.onended = null; source.stop() } catch { /* not started */ } }
    this.playing.clear()
    this.nextPlayTime = 0
    this.replyChunks = 0
  }

  private playChunk(data: ArrayBuffer) {
    const ctx = this.playCtx
    if (!ctx || data.byteLength < 10) return
    const view = new DataView(data)
    const turn = view.getUint32(0, true)
    const rate = view.getUint32(4, true)
    if (turn <= this.deadTurn) return
    const pcm = new Int16Array(data, 8, Math.floor((data.byteLength - 8) / 2))
    const audio = ctx.createBuffer(1, pcm.length, rate)
    const channel = audio.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768
    const source = ctx.createBufferSource()
    source.buffer = audio
    source.connect(ctx.destination)
    // gapless: each piece starts exactly where the last one ends. If we ran dry (or this is the first piece), buffer a little first.
    const now = ctx.currentTime
    const ranDry = this.nextPlayTime <= now
    // a stall in the middle of a reply (not the first piece): keep a bigger cushion from now on, so it does not repeat
    if (ranDry && this.replyChunks > 0) this.lead = Math.min(PLAY_LEAD_MAX, this.lead + 0.15)
    const when = ranDry ? now + this.lead : this.nextPlayTime
    this.replyChunks++
    source.start(when)
    this.nextPlayTime = when + audio.duration
    this.playing.add(source)
    source.onended = () => { this.playing.delete(source); this.settle() }
    if (!this.inSpeech) this.setState('speaking')
  }

  private settle() {
    if (!this.running || this.inSpeech) return
    if (this.playing.size === 0 && this.turnDone) this.setState('listening')
  }

  // ---- deciding when the person is speaking

  private interrupt() {
    this.deadTurn = this.currentTurn
    this.turnDone = true
    this.stopPlayback()
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'interrupt' }))
  }

  private sendUtterance(frames: Float32Array[]) {
    let total = 0
    for (const f of frames) total += f.length
    const pcm = new Int16Array(total)
    let offset = 0
    for (const f of frames) for (let i = 0; i < f.length; i++) {
      const s = Math.max(-1, Math.min(1, f[i]))
      pcm[offset++] = s < 0 ? s * 32768 : s * 32767
    }
    if (this.ws?.readyState === WebSocket.OPEN) { this.ws.send(pcm.buffer); this.setState('thinking') }
  }

  private onFrame(frame: Float32Array) {
    if (!this.running) return
    let sum = 0
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i]
    const rms = Math.sqrt(sum / frame.length)
    const busy = this.playing.size > 0
    const base = Math.max(MIN_THRESHOLD, this.noise * 3)
    const threshold = busy ? base * BARGE_FACTOR : base

    if (!this.inSpeech) {
      if (!busy && rms < base) this.noise = this.noise * 0.97 + rms * 0.03
      this.preroll.push(frame)
      if (this.preroll.length > PREROLL_FRAMES) this.preroll.shift()
      this.above = rms > threshold ? this.above + 1 : 0
      if (this.above >= (busy ? BARGE_FRAMES : START_FRAMES)) {
        this.inSpeech = true; this.quiet = 0; this.speechFrames = this.above; this.above = 0
        this.utterance = this.preroll; this.preroll = []
        if (busy || this.state === 'thinking' || !this.turnDone) this.interrupt()
        this.setState('hearing')
      }
      return
    }

    this.utterance.push(frame)
    if (rms > base * 0.7) { this.quiet = 0; this.speechFrames++ } else this.quiet++
    if (this.quiet >= END_FRAMES || this.utterance.length >= MAX_FRAMES) {
      const frames = this.utterance
      const spoke = this.speechFrames >= MIN_SPEECH_FRAMES
      this.inSpeech = false; this.utterance = []; this.quiet = 0; this.speechFrames = 0
      if (spoke) this.sendUtterance(frames)
      else this.setState(this.playing.size > 0 ? 'speaking' : 'listening')
    }
  }

  // ---- messages from the voice computer

  private onServer(data: string | ArrayBuffer) {
    if (typeof data !== 'string') { this.playChunk(data); return }
    let msg: ServerMessage
    try { msg = JSON.parse(data) as ServerMessage } catch { return }
    switch (msg.type) {
      case 'transcript': this.addLine('user', msg.text); break
      case 'turn_start': this.currentTurn = msg.turn; this.turnDone = false; break
      case 'reply_text':
        if (msg.turn <= this.deadTurn) break
        if (this.agentLineTurn === msg.turn && this.lines[this.lines.length - 1]?.who === 'agent') this.extendLastLine(msg.text)
        else { this.addLine('agent', msg.text); this.agentLineTurn = msg.turn }
        break
      case 'done': if (msg.turn === this.currentTurn) { this.turnDone = true; this.replyChunks = 0; this.settle() } break
      case 'ignored': this.turnDone = true; this.settle(); break
      case 'tool_request': {
        const ws = this.ws
        const reply = (result: unknown) => { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'tool_result', id: msg.id, result })) }
        if (!this.events.onToolRequest) { reply({ error: 'not supported' }); break }
        this.events.onToolRequest({ name: msg.name, args: msg.args }).then(reply, () => reply({ error: 'The app could not do it.' }))
        break
      }
      case 'lead_saved': this.events.onLeadSaved?.(msg.lead); break
      case 'error': this.serverTold = true; this.events.onError(msg.message === 'busy' ? 'busy' : 'server', msg.message === 'busy' ? undefined : msg.message); this.turnDone = true; this.settle(); break
      default: break
    }
  }
}
