/**
 * Procedural Web Audio synthesizer for Indian Railways locomotive horn,
 * traction/wheel-rail cadence, and air-brake release.
 */
export class TrainAudioEngine {
  private ctx: AudioContext | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private rumbleOsc: OscillatorNode | null = null;
  private rumbleGain: GainNode | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopHorn();
      if (this.rumbleGain && this.ctx) {
        this.rumbleGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }
  }

  startHorn(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.hornOsc1) return;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.06);
    gain.connect(ctx.destination);

    // Classic Indian Railways dual-tone air horn (D#4 + G4 approx)
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(311.13, ctx.currentTime);

    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(392.0, ctx.currentTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, ctx.currentTime);

    o1.connect(filter);
    o2.connect(filter);
    filter.connect(gain);

    o1.start();
    o2.start();

    this.hornOsc1 = o1;
    this.hornOsc2 = o2;
    this.hornGain = gain;
  }

  stopHorn(): void {
    if (!this.ctx || !this.hornOsc1 || !this.hornOsc2 || !this.hornGain) return;
    const t = this.ctx.currentTime;
    this.hornGain.gain.setTargetAtTime(0.0001, t, 0.05);
    const o1 = this.hornOsc1;
    const o2 = this.hornOsc2;
    setTimeout(() => {
      try {
        o1.stop();
        o2.stop();
      } catch {
        // ignore if already stopped
      }
    }, 140);
    this.hornOsc1 = null;
    this.hornOsc2 = null;
    this.hornGain = null;
  }

  updateMotion(speedMs: number, throttleNotch: number): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;

    if (!this.rumbleOsc) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(48, ctx.currentTime);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, ctx.currentTime);
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      this.rumbleOsc = o;
      this.rumbleGain = g;
    }

    if (this.rumbleOsc && this.rumbleGain) {
      const speedAbs = Math.abs(speedMs);
      const targetFreq = 42 + speedAbs * 1.6 + throttleNotch * 2.5;
      const targetVol = speedAbs > 0.2 || throttleNotch > 0 ? Math.min(0.06, 0.015 + speedAbs * 0.0014) : 0;
      this.rumbleOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.1);
      this.rumbleGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.1);
    }
  }

  dispose(): void {
    this.stopHorn();
    if (this.rumbleOsc) {
      try {
        this.rumbleOsc.stop();
      } catch {
        // ignore
      }
      this.rumbleOsc = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
