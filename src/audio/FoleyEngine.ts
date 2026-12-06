import { SurfaceType, ToolId } from '../game/types';

/**
 * Pure non-musical Foley & Nature Ambience Engine (100% Salaf-compliant).
 * Uses layered filtered noise & physical impulse envelopes — zero musical instruments or melodies.
 */
export class FoleyEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Continuous spray layer (dual-band noise + turbo rotary LFO)
  private sprayGain: GainNode | null = null;
  private sprayFilterLow: BiquadFilterNode | null = null;
  private sprayFilterHigh: BiquadFilterNode | null = null;
  private turboLfoGain: GainNode | null = null;

  // Gentle outdoor courtyard breeze ambient
  private breezeGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.8;
  private userMuted = false;
  private adMuted = false;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.effectiveVolume();
      master.connect(ctx.destination);
      this.masterGain = master;

      // Create 2.5 seconds of smooth pink-tinted noise buffer
      const length = Math.floor(ctx.sampleRate * 2.5);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const out = buffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
        b6 = white * 0.115926;
      }
      this.noiseBuffer = buffer;

      // Continuous pressurized spray stream
      const spraySrc = ctx.createBufferSource();
      spraySrc.buffer = buffer;
      spraySrc.loop = true;

      const filterLow = ctx.createBiquadFilter();
      filterLow.type = 'bandpass';
      filterLow.frequency.value = 1100;
      filterLow.Q.value = 0.7;

      const filterHigh = ctx.createBiquadFilter();
      filterHigh.type = 'highpass';
      filterHigh.frequency.value = 1800;

      const sprayGain = ctx.createGain();
      sprayGain.gain.value = 0.0001;

      // Rotary pressure LFO for Turbo Jet whirring feel
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 24;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0;
      lfo.connect(lfoGain);
      lfoGain.connect(sprayGain.gain);
      lfo.start();

      spraySrc.connect(filterLow);
      filterLow.connect(filterHigh);
      filterHigh.connect(sprayGain);
      sprayGain.connect(master);
      spraySrc.start();

      this.sprayGain = sprayGain;
      this.sprayFilterLow = filterLow;
      this.sprayFilterHigh = filterHigh;
      this.turboLfoGain = lfoGain;

      // Very gentle sunlit courtyard breeze ambience
      const breezeSrc = ctx.createBufferSource();
      breezeSrc.buffer = buffer;
      breezeSrc.loop = true;
      const breezeFilter = ctx.createBiquadFilter();
      breezeFilter.type = 'lowpass';
      breezeFilter.frequency.value = 280;
      const breezeGain = ctx.createGain();
      breezeGain.gain.value = 0.08;
      breezeSrc.connect(breezeFilter);
      breezeFilter.connect(breezeGain);
      breezeGain.connect(master);
      breezeSrc.start();
      this.breezeGain = breezeGain;

      this.initialized = true;
    } catch {
      // AudioContext unavailable
    }
  }

  private effectiveVolume(): number {
    if (this.userMuted || this.adMuted) return 0;
    return this.volume;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.applyGain();
  }

  public setUserMuted(muted: boolean): void {
    this.userMuted = muted;
    this.applyGain();
  }

  public setAdMuted(muted: boolean): void {
    this.adMuted = muted;
    this.applyGain();
  }

  private applyGain(): void {
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.gain.setTargetAtTime(this.effectiveVolume(), this.ctx.currentTime, 0.03);
  }

  public updateSpray(
    active: boolean,
    tool: ToolId,
    hittingSurface: boolean,
    surface: SurfaceType | null,
    surgeActive: boolean
  ): void {
    if (!this.ctx || !this.sprayGain || !this.sprayFilterLow || !this.sprayFilterHigh || !this.turboLfoGain) {
      return;
    }
    const now = this.ctx.currentTime;

    if (!active) {
      this.sprayGain.gain.setTargetAtTime(0.0001, now, 0.05);
      this.turboLfoGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    let baseFreq = 1600;
    let highFreq = 1100;
    let targetVol = hittingSurface ? 0.34 : 0.16;
    let lfoAmt = 0;

    if (tool === 'foam') {
      // Soft bubbly fizz
      baseFreq = hittingSurface ? 980 : 760;
      highFreq = 620;
      targetVol = hittingSurface ? 0.28 : 0.14;
    } else if (tool === 'turbo') {
      // Intense spinning jet
      baseFreq = hittingSurface ? 2250 : 1750;
      highFreq = 1400;
      targetVol = hittingSurface ? 0.42 : 0.22;
      lfoAmt = 0.09;
    } else if (tool === 'polish') {
      // Soft cloth buffing friction
      baseFreq = hittingSurface ? 640 : 420;
      highFreq = 320;
      targetVol = hittingSurface ? 0.20 : 0.05;
    } else {
      // Water jet modulated subtly by real surface material resonance!
      if (hittingSurface) {
        if (surface === 'metal' || surface === 'glass') {
          baseFreq = 2650;
          highFreq = 1650;
        } else if (surface === 'ceramic' || surface === 'stone') {
          baseFreq = 1850;
          highFreq = 1100;
        } else {
          baseFreq = 1150;
          highFreq = 720;
        }
      } else {
        baseFreq = 2100;
        highFreq = 1550;
      }
    }

    if (surgeActive) {
      baseFreq *= 1.18;
      targetVol *= 1.18;
    }

    this.sprayFilterLow.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.sprayFilterHigh.frequency.setTargetAtTime(highFreq, now, 0.04);
    this.sprayGain.gain.setTargetAtTime(targetVol, now, 0.035);
    this.turboLfoGain.gain.setTargetAtTime(lfoAmt, now, 0.04);

    if (this.breezeGain) {
      this.breezeGain.gain.setTargetAtTime(0.05, now, 0.2);
    }
  }

  /** Crisp mechanical brass switch click (UI / tool change) */
  public playClick(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    filter.Q.value = 3.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.045);
  }

  /** Crisp droplet pop + tactile gleam burst when a part hits 100% spotless (non-musical) */
  public playPartCleanPop(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 1. Watery droplet splash burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(900, now);
    filt.frequency.exponentialRampToValueAtTime(3400, now + 0.14);
    filt.Q.value = 4.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.19);
  }

  /** Satisfying double-spray steam hiss + mechanical latch when entire relic completes */
  public playContractComplete(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Pneumatic steam release whoosh
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1400, now);
    filt.frequency.exponentialRampToValueAtTime(3800, now + 0.25);
    filt.frequency.exponentialRampToValueAtTime(1100, now + 0.55);
    filt.Q.value = 1.8;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.38, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.62);
  }

  /** Subtle radar sonar air-pulse (pure filtered noise sweep) */
  public playRadarPulse(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(650, now);
    filt.frequency.exponentialRampToValueAtTime(2200, now + 0.22);
    filt.Q.value = 6.0;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.28);
  }

  /** Heavy oak-and-steel thud when a new relic lands onto the hydraulic turntable */
  public playLandingThud(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(240, now);
    filt.frequency.exponentialRampToValueAtTime(65, now + 0.16);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  /** Delicate realistic water droplet plop hitting the steel drainage basin */
  public playWaterDrip(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    const startF = 1100 + Math.random() * 500;
    filt.frequency.setValueAtTime(startF, now);
    filt.frequency.exponentialRampToValueAtTime(startF * 2.1, now + 0.045);
    filt.Q.value = 9.0;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.065);
  }

  /** Crisp non-musical metallic coin tick on 10% milestone payout */
  public playCoinTick(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 3800 + Math.random() * 600;
    filt.Q.value = 6.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.055);
  }
}
