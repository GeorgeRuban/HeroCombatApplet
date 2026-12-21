/**
 * Sound effects, synthesized with the Web Audio API (no audio files). Each
 * takes a stereo position from -1 (left of the strip) to 1 (right) and,
 * where it lasts, a duration matching its animation.
 */

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null

/** The audio context, created on first use. Browsers allow sound only after
 * the user has clicked something; the Fight and Auto buttons are such clicks. */
function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (typeof AudioContext === 'undefined') return null
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = 0.35
    master.connect(ctx.destination)
    // a second of white noise, for whooshes and impacts
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return { ctx, out: master! }
}

/** A gain envelope (quick attack, then a decay to silence) feeding a panner. */
function voice(pan: number, peak: number, start: number, length: number) {
  const a = audio()!
  const gain = a.ctx.createGain()
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.02, length / 4))
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  const panner = a.ctx.createStereoPanner()
  panner.pan.value = Math.max(-1, Math.min(1, pan))
  gain.connect(panner).connect(a.out)
  return gain
}

function tone(type: OscillatorType, from: number, to: number, seconds: number, pan: number, peak: number, delay = 0) {
  const a = audio()
  if (!a) return
  const start = a.ctx.currentTime + delay
  const osc = a.ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(from, start)
  osc.frequency.exponentialRampToValueAtTime(to, start + seconds)
  osc.connect(voice(pan, peak, start, seconds))
  osc.start(start)
  osc.stop(start + seconds + 0.05)
}

function hiss(filter: BiquadFilterType, from: number, to: number, seconds: number, pan: number, peak: number, delay = 0) {
  const a = audio()
  if (!a || !noise) return
  const start = a.ctx.currentTime + delay
  const src = a.ctx.createBufferSource()
  src.buffer = noise
  src.loop = true
  const f = a.ctx.createBiquadFilter()
  f.type = filter
  f.Q.value = 1.2
  f.frequency.setValueAtTime(from, start)
  f.frequency.exponentialRampToValueAtTime(to, start + seconds)
  src.connect(f).connect(voice(pan, peak, start, seconds))
  src.start(start)
  src.stop(start + seconds + 0.05)
}

const sec = (ms: number) => Math.max(0.05, ms / 1000)

export const sounds = {
  /** Running, flying or leaping: a soft rush of air. */
  move(ms: number, pan: number) {
    hiss('bandpass', 300, 1200, sec(ms), pan, 0.25)
  },
  /** Thrown back: a heavier rush, and a thud on landing. */
  knockback(ms: number, pan: number) {
    hiss('bandpass', 900, 250, sec(ms), pan, 0.4)
    tone('sine', 110, 40, 0.3, pan, 0.6, sec(ms) * 0.9)
  },
  /** An energy ray: a falling electric zap. */
  ray(ms: number, pan: number) {
    tone('sawtooth', 1500, 250, sec(ms), pan, 0.18)
    tone('square', 760, 130, sec(ms), pan, 0.07)
  },
  /** A thrown or fired missile: a whistle through the air. */
  missile(ms: number, pan: number) {
    tone('sine', 1100, 520, sec(ms), pan, 0.18)
    hiss('highpass', 2500, 1500, sec(ms), pan, 0.08)
  },
  /** A punch or kick: a quick swish. */
  swing(ms: number, pan: number) {
    hiss('bandpass', 700, 3000, Math.min(0.25, sec(ms) * 0.6), pan, 0.35)
  },
  /** Taking damage: a hard impact, deeper and longer if it stuns. */
  hit(pan: number, stunned: boolean) {
    tone('sine', stunned ? 160 : 200, 45, stunned ? 0.4 : 0.25, pan, 0.8)
    hiss('lowpass', 3000, 300, 0.15, pan, 0.6)
    if (stunned) tone('triangle', 900, 600, 0.5, pan, 0.08, 0.1)
  },
  /** Knocked down: a low thump. */
  knockdown(pan: number) {
    tone('sine', 90, 35, 0.35, pan, 0.7)
  },
  /** Shaking off a stun: a rising two-note chime. */
  unstun(pan: number) {
    tone('sine', 660, 660, 0.18, pan, 0.15)
    tone('sine', 990, 990, 0.25, pan, 0.15, 0.12)
  },
  /** Someone has won. */
  victory() {
    ;[523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, i === 3 ? 0.6 : 0.16, 0, 0.18, i * 0.13))
  },
}
