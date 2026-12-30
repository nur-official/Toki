import { sanitizeTextForSpeech } from './speechText';

/**
 * Encode Float32 mic samples (16kHz mono) to little-endian 16-bit PCM base64 for Gemini Live API.
 */
export function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function computeRmsLevel(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) * 3.8);
}

/**
 * Gapless 24kHz PCM playback queue with real-time AnalyserNode metering for Gemini Live API.
 */
export class LivePcmPlayer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private muted = false;
  private volume = 0.85;
  private freqBuffer: Uint8Array<ArrayBuffer> | null = null;
  private onSpeakingChange?: (speaking: boolean) => void;

  constructor(onSpeakingChange?: (speaking: boolean) => void) {
    this.onSpeakingChange = onSpeakingChange;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ sampleRate: 24000 });
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.72;
      this.freqBuffer = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.nextStartTime = this.ctx.currentTime;
    }
    return this.ctx;
  }

  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setValueAtTime(muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.gainNode && this.ctx && !this.muted) {
      this.gainNode.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  enqueueBase64Pcm24k(base64: string): void {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const bytes = base64ToUint8Array(base64);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount === 0) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      float32[i] = view.getInt16(i * 2, true) / 32768;
    }

    const buffer = ctx.createBuffer(1, sampleCount, 24000);
    buffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gainNode!);

    const startAt = Math.max(ctx.currentTime + 0.02, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    if (this.activeSources.size === 1) {
      this.onSpeakingChange?.(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.onSpeakingChange?.(false);
      }
    };

    source.start(startAt);
  }

  getLevel(): number {
    if (!this.analyser || !this.freqBuffer || this.activeSources.size === 0) return 0;
    this.analyser.getByteFrequencyData(this.freqBuffer);
    let sum = 0;
    for (let i = 0; i < this.freqBuffer.length; i++) {
      sum += this.freqBuffer[i];
    }
    return Math.min(1, (sum / this.freqBuffer.length / 255) * 1.9);
  }

  getFrequencyBins(count = 28): number[] {
    if (!this.analyser || !this.freqBuffer || this.activeSources.size === 0) {
      return new Array(count).fill(0);
    }
    this.analyser.getByteFrequencyData(this.freqBuffer);
    const out: number[] = [];
    const step = Math.max(1, Math.floor(this.freqBuffer.length / count));
    for (let i = 0; i < count; i++) {
      const idx = Math.min(this.freqBuffer.length - 1, i * step);
      out.push(this.freqBuffer[idx] / 255);
    }
    return out;
  }

  stop(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    }
    this.activeSources.clear();
    if (this.ctx) {
      this.nextStartTime = this.ctx.currentTime;
    }
    this.onSpeakingChange?.(false);
  }

  dispose(): void {
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
    this.ctx = null;
    this.analyser = null;
    this.gainNode = null;
    this.freqBuffer = null;
  }
}

/**
 * Browser SpeechSynthesis fallback tailored for Bangla (bn-BD / bn-IN) with clean pause/resume/stop control.
 */
export function speakWithBrowserTts(
  text: string,
  options: {
    rate?: number;
    muted?: boolean;
    volume?: number;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options.onError?.();
    return false;
  }

  const cleanText = sanitizeTextForSpeech(text);
  if (!cleanText) {
    options.onEnd?.();
    return false;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(cleanText);
  const voices = window.speechSynthesis.getVoices();
  const banglaVoice =
    voices.find((v) => v.lang.toLowerCase() === 'bn-bd') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('bn'));

  if (banglaVoice) {
    utterance.voice = banglaVoice;
    utterance.lang = banglaVoice.lang;
  } else {
    utterance.lang = 'bn-BD';
  }

  utterance.rate = Math.max(0.75, Math.min(1.35, options.rate ?? 1.0));
  const safeVol =
    typeof options.volume === 'number' && Number.isFinite(options.volume)
      ? Math.max(0, Math.min(1, options.volume))
      : 1;
  utterance.volume = options.muted ? 0 : safeVol;

  utterance.onstart = () => options.onStart?.();
  utterance.onend = () => options.onEnd?.();
  utterance.onerror = (ev) => {
    const errCode = ev?.error || '';
    // Cancel/interruption fires onerror in Chromium/WebKit; treat as intentional stop
    if (errCode === 'canceled' || errCode === 'interrupted') {
      return;
    }
    options.onError?.();
  };

  try {
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    options.onError?.();
    return false;
  }
}

export function pauseBrowserTts(): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
    window.speechSynthesis.pause();
    return true;
  }
  return false;
}

export function resumeBrowserTts(): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  if (window.speechSynthesis.paused) {
    window.speechSynthesis.resume();
    return true;
  }
  return false;
}

export function stopBrowserTts(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Plays a soft tactile chime via Web Audio API for standby sleep ("goodbye tap") and wake feedback.
 */
export function playStatusChime(kind: 'sleep' | 'wake'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = kind === 'sleep' ? [523.25, 392.0] : [440.0, 587.33];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.11 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.18);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.2);
    });

    window.setTimeout(() => {
      if (ctx.state !== 'closed') {
        void ctx.close();
      }
    }, 500);
  } catch {
    // Ignore autoplay or Web Audio restrictions
  }
}

/**
 * Plays a clear, bright 3-note chime + subtle vibration when a friend message arrives.
 */
export function playMessageNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([120, 60, 120]);
    }
  } catch {
    // Ignore vibrate restrictions
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime;
    // Ascending E5 - G#5 - B5 bell chime so anyone notices immediately
    const notes = [
      { freq: 659.25, delay: 0, dur: 0.36, peak: 0.2 },
      { freq: 830.61, delay: 0.11, dur: 0.36, peak: 0.22 },
      { freq: 987.77, delay: 0.22, dur: 0.55, peak: 0.24 },
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const gain = ctx.createGain();
      const hGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.delay);
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(n.freq * 2, now + n.delay);

      gain.gain.setValueAtTime(0.0001, now + n.delay);
      gain.gain.exponentialRampToValueAtTime(n.peak, now + n.delay + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur);

      hGain.gain.setValueAtTime(0.0001, now + n.delay);
      hGain.gain.exponentialRampToValueAtTime(n.peak * 0.18, now + n.delay + 0.012);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur * 0.5);

      osc.connect(gain);
      harmonic.connect(hGain);
      hGain.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + n.delay);
      harmonic.start(now + n.delay);
      osc.stop(now + n.delay + n.dur + 0.04);
      harmonic.stop(now + n.delay + n.dur * 0.6 + 0.04);
    }

    window.setTimeout(() => {
      if (ctx.state !== 'closed') {
        void ctx.close();
      }
    }, 1050);
  } catch {
    // Ignore autoplay or Web Audio restrictions
  }
}


