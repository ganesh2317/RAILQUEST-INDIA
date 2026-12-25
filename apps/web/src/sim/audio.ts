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
  private ambience?: GainNode;
  private compressor?: GainNode;
  private lastPipe = 5;
  private lastJoint = 0;
  private releaseUntil = 0;

  initialize(muted: boolean) {
    this.setMuted(muted);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.frequency.value = 1250;
    this.ambience = ctx.createGain();
    this.ambience.gain.value = 0;
    noise.connect(filter).connect(this.ambience).connect(ctx.destination);
    noise.start();
    const pump = ctx.createOscillator();
    pump.type = 'triangle';
    pump.frequency.value = 84;
    this.compressor = ctx.createGain();
    this.compressor.gain.value = 0;
    pump.connect(this.compressor).connect(ctx.destination);
    pump.start();
  }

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
      void this.ctx?.suspend();
      this.stopHorn();
      if (this.rumbleGain && this.ctx) {
        this.rumbleGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }
  }

  pause(paused: boolean) {
    if (paused) {
      this.stopHorn();
      void this.ctx?.suspend();
    } else if (!this.muted) {
      if (!this.ctx) this.initialize(false);
      else void this.ctx.resume();
    }
  }

  feedback(frequency = 480, duration = 0.045) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const tone = ctx.createOscillator();
    const envelope = ctx.createGain();
    tone.frequency.value = frequency;
    envelope.gain.setValueAtTime(0.07, ctx.currentTime);
    envelope.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    tone.connect(envelope).connect(ctx.destination);
    tone.start();
    tone.stop(ctx.currentTime + duration);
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

  updateMotion(speedMs: number, throttleNotch: number, distance: number, pipe: number, cab: boolean, station: boolean): void {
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
      const attenuation = cab ? 0.42 : 1;
      const time = ctx.currentTime;
      const applying = pipe < this.lastPipe;
      if (pipe > this.lastPipe) this.releaseUntil = time + 0.35;
      this.lastPipe = pipe;
      const releasing = time < this.releaseUntil;
      const volume = (station ? 0.018 : 0.008) + speedAbs * 0.002 + (releasing || applying ? 0.12 : 0);
      this.ambience?.gain.setTargetAtTime(volume * attenuation, time, 0.08);
      this.compressor?.gain.setTargetAtTime(releasing ? 0.032 * attenuation : 0, time, 0.12);
      const joint = Math.floor(distance / 13);
      if (joint !== this.lastJoint && speedAbs > 0.5 && this.ambience) {
        this.ambience.gain.setValueAtTime(0.21 * attenuation, time);
        this.ambience.gain.setTargetAtTime(volume * attenuation, time, 0.018);
      }
      this.lastJoint = joint;
      const targetFreq = 42 + speedAbs * 1.6 + throttleNotch * 2.5;
      const targetVol = speedAbs > 0.2 || throttleNotch > 0 ? Math.min(0.06, 0.015 + speedAbs * 0.0014) : 0;
      this.rumbleOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.1);
      this.rumbleGain.gain.setTargetAtTime(targetVol * attenuation, ctx.currentTime, 0.1);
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
