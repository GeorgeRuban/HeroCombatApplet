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

/** Rushing air that swells and fades as it passes from one side to another. */
function whoosh(from: number, to: number, seconds: number, panFrom: number, panTo: number, peak: number) {
  const a = audio()
  if (!a || !noise) return
  const start = a.ctx.currentTime
  const src = a.ctx.createBufferSource()
  src.buffer = noise
  src.loop = true
  const f = a.ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.Q.value = 1.5
  f.frequency.setValueAtTime(from, start)
  f.frequency.exponentialRampToValueAtTime(to, start + seconds)
  const panner = a.ctx.createStereoPanner()
  panner.pan.setValueAtTime(panFrom, start)
  panner.pan.linearRampToValueAtTime(panTo, start + seconds)
  const gain = a.ctx.createGain()
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(peak, start + seconds * 0.45)
  gain.gain.linearRampToValueAtTime(0, start + seconds)
  src.connect(f).connect(gain).connect(panner).connect(a.out)
  src.start(start)
  src.stop(start + seconds + 0.05)
}

/** Feet tapping along the ground: about eight steps a second. */
function footsteps(seconds: number, panFrom: number, panTo: number) {
  const steps = Math.max(2, Math.round(seconds * 8))
  for (let i = 0; i < steps; i++) {
    const pan = panFrom + ((panTo - panFrom) * i) / (steps - 1)
    const at = (seconds * i) / steps
    // left and right feet sound a little different
    tone('sine', i % 2 ? 170 : 200, 80, 0.06, pan, 0.13, at)
    hiss('bandpass', i % 2 ? 1500 : 1900, 900, 0.035, pan, 0.16, at)
  }
}

const sec = (ms: number) => Math.max(0.05, ms / 1000)

export const sounds = {
  /** Moving `by` a movement power, more quietly than any attack. */
  move(by: string, ms: number, panFrom: number, panTo: number) {
    const s = sec(ms)
    switch (by) {
      case 'Flight':
      case 'Gliding':
        whoosh(350, 1300, s, panFrom, panTo, by === 'Flight' ? 0.3 : 0.18)
        break
      case 'Swinging': // down through the arc and up again, after a twang of the line
        tone('triangle', 500, 900, 0.08, panFrom, 0.1)
        whoosh(1100, 400, s, panFrom, panTo, 0.25)
        break
      case 'Superleap': // a spring up, and a light landing
        tone('sine', 140, 420, s * 0.5, panFrom, 0.08)
        whoosh(400, 900, s, panFrom, panTo, 0.12)
        tone('sine', 120, 60, 0.1, panTo, 0.15, s * 0.95)
        break
      case 'Teleport': // a shimmer out, and in again
        tone('sine', 500, 2000, s * 0.45, panFrom, 0.08)
        tone('sine', 2000, 500, s * 0.45, panTo, 0.08, s * 0.5)
        break
      default:
        footsteps(s, panFrom, panTo)
    }
  },
  /** Thrown back: a falling rush of air, and a thump on landing. */
  knockback(ms: number, panFrom: number, panTo: number) {
    const s = sec(ms)
    whoosh(1000, 250, s, panFrom, panTo, 0.35)
    tone('sine', 110, 40, 0.3, panTo, 0.65, s * 0.95)
    hiss('lowpass', 700, 150, 0.12, panTo, 0.4, s * 0.95)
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
    hiss('bandpass', 700, 3000, Math.min(0.25, sec(ms) * 0.6), pan, 0.8)
  },
  /** Taking damage: a hard impact, deeper and longer if it stuns. */
  hit(pan: number, stunned: boolean) {
    tone('sine', stunned ? 160 : 200, 45, stunned ? 0.4 : 0.25, pan, 0.8)
    hiss('lowpass', 3000, 300, 0.15, pan, 0.6)
    if (stunned) tone('triangle', 900, 600, 0.5, pan, 0.08, 0.1)
  },
  /** An explosion: a deep boom, with a long roar after it. */
  blast(pan: number) {
    tone('sine', 120, 28, 0.9, pan, 1)
    hiss('lowpass', 1800, 90, 1.4, pan, 1)
  },
  /** Knocked down: a low thump. */
  knockdown(pan: number) {
    tone('sine', 90, 35, 0.35, pan, 0.7)
  },
  /** Tumbling to land on one's feet: a light roll, and a tap. */
  breakfall(ms: number, pan: number) {
    const s = sec(ms)
    hiss('lowpass', 500, 1100, s * 0.7, pan, 0.35)
    tone('sine', 220, 150, 0.08, pan, 0.25, s * 0.75)
  },
  /** Getting up: a short scuff. */
  stand(ms: number, pan: number) {
    hiss('lowpass', 400, 900, sec(ms) * 0.6, pan, 0.25)
  },
  /** Dodging: two quick, light swishes, one to each side. */
  dodge(ms: number, pan: number) {
    const s = sec(ms)
    hiss('bandpass', 900, 2200, s * 0.45, pan - 0.25, 0.4)
    hiss('bandpass', 2000, 800, s * 0.45, pan + 0.25, 0.4, s * 0.45)
  },
  /** Shaking off a stun: a rising two-note chime. */
  unstun(pan: number) {
    tone('sine', 660, 660, 0.18, pan, 0.15)
    tone('sine', 990, 990, 0.25, pan, 0.15, 0.12)
  },
  /** A Recovery coming through: a long breath in, and out. */
  recover(ms: number, pan: number) {
    const s = sec(ms)
    hiss('bandpass', 500, 1300, s * 0.5, pan, 0.3)
    hiss('bandpass', 1100, 350, s * 0.5, pan, 0.3, s * 0.5)
  },
  /** Someone has won. */
  victory() {
    ;[523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, i === 3 ? 0.6 : 0.16, 0, 0.18, i * 0.13))
  },
}
