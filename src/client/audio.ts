/** Sons sintetizados em tempo real (WebAudio). Nenhum arquivo de áudio externo. */

type SfxKind = 'click' | 'select' | 'fire' | 'explosion' | 'move' | 'hit' | 'win' | 'lose' | 'buy';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;
let noiseBuffer: AudioBuffer | null = null;

interface AudioCtor {
  new (): AudioContext;
}

function getCtor(): AudioCtor | null {
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function ensureContext(): AudioContext | null {
  if (!enabled) return null;
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    return ctx;
  }
  const Ctor = getCtor();
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return ctx;
  } catch {
    ctx = null;
    return null;
  }
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

export function unlockAudio(): void {
  ensureContext();
}

function noise(): AudioBuffer | null {
  const c = ctx;
  if (!c) return null;
  if (noiseBuffer) return noiseBuffer;
  try {
    const len = Math.floor(c.sampleRate * 1.2);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x1234567;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648 - 1) * (1 - i / len);
    }
    noiseBuffer = buf;
    return buf;
  } catch {
    return null;
  }
}

function tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0): void {
  const c = ctx;
  const m = master;
  if (!c || !m) return;
  try {
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.02, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(m);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch {
    // Sem áudio: segue em silêncio.
  }
}

function burst(dur: number, gain: number, filterHz: number, type: BiquadFilterType = 'lowpass', delay = 0): void {
  const c = ctx;
  const m = master;
  const buf = noise();
  if (!c || !m || !buf) return;
  try {
    const t0 = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(filterHz, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, filterHz * 0.25), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(m);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  } catch {
    // Sem áudio: segue em silêncio.
  }
}

/** Toca um efeito sonoro curto. Ignora chamadas antes de existir contexto de áudio. */
export function playSfx(kind: SfxKind, power = 0.5): void {
  const c = ensureContext();
  if (!c) return;
  if (c.state === 'suspended') void c.resume().catch(() => undefined);
  switch (kind) {
    case 'click':
      tone('triangle', 520, 380, 0.06, 0.08);
      break;
    case 'select':
      tone('triangle', 660, 880, 0.09, 0.1);
      break;
    case 'move':
      tone('sawtooth', 110, 70, 0.09, 0.05);
      burst(0.08, 0.05, 500, 'lowpass');
      break;
    case 'fire':
      burst(0.3, 0.32, 1800, 'bandpass');
      tone('sine', 180, 50, 0.32, 0.28);
      break;
    case 'explosion':
      burst(0.9, 0.5 + 0.2 * power, 600, 'lowpass');
      tone('sine', 90, 28, 0.7, 0.4);
      tone('sine', 55, 24, 1.0, 0.28, 0.05);
      break;
    case 'hit':
      tone('square', 300, 150, 0.12, 0.1);
      burst(0.1, 0.12, 1200, 'highpass');
      break;
    case 'win':
      tone('triangle', 440, 440, 0.16, 0.14, 0);
      tone('triangle', 660, 660, 0.16, 0.14, 0.14);
      tone('triangle', 880, 880, 0.34, 0.16, 0.28);
      break;
    case 'lose':
      tone('sawtooth', 330, 220, 0.24, 0.11, 0);
      tone('sawtooth', 220, 130, 0.42, 0.11, 0.22);
      break;
    case 'buy':
      tone('triangle', 720, 960, 0.1, 0.12, 0);
      tone('triangle', 960, 1280, 0.16, 0.12, 0.09);
      break;
  }
}
