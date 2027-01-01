export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private turbineOsc: OscillatorNode | null = null;
  private turbineSubOsc: OscillatorNode | null = null;
  private turbineGain: GainNode | null = null;
  private jetNoiseGain: GainNode | null = null;
  private jetNoiseFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private turbGain: GainNode | null = null;
  private turbFilter: BiquadFilterNode | null = null;
  private wingmanGain: GainNode | null = null;
  private wingmanOsc: OscillatorNode | null = null;

  private muted = false;
  private volume = 0.7;
  private initialized = false;
  private stallBeepTimer = 0;
  private modTime = 0;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Create shared white noise buffer
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      // 1. Turbine whistle oscillators
      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 95;
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 190;

      const oscFilter = ctx.createBiquadFilter();
      oscFilter.type = 'lowpass';
      oscFilter.frequency.value = 650;

      const tGain = ctx.createGain();
      tGain.gain.value = 0;

      osc1.connect(oscFilter);
      osc2.connect(oscFilter);
      oscFilter.connect(tGain);
      tGain.connect(master);
      osc1.start();
      osc2.start();

      this.turbineOsc = osc1;
      this.turbineSubOsc = osc2;
      this.turbineGain = tGain;

      // 2. Jet exhaust roar (bandpass/lowpass noise)
      const jetSrc = ctx.createBufferSource();
      jetSrc.buffer = noiseBuffer;
      jetSrc.loop = true;

      const jFilter = ctx.createBiquadFilter();
      jFilter.type = 'lowpass';
      jFilter.frequency.value = 320;
      const jGain = ctx.createGain();
      jGain.gain.value = 0;

      jetSrc.connect(jFilter);
      jFilter.connect(jGain);
      jGain.connect(master);
      jetSrc.start();

      this.jetNoiseFilter = jFilter;
      this.jetNoiseGain = jGain;

      // 3. Airflow / wind rush
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuffer;
      windSrc.loop = true;

      const wFilter = ctx.createBiquadFilter();
      wFilter.type = 'bandpass';
      wFilter.frequency.value = 500;
      wFilter.Q.value = 0.7;
      const wGain = ctx.createGain();
      wGain.gain.value = 0;

      windSrc.connect(wFilter);
      wFilter.connect(wGain);
      wGain.connect(master);
      windSrc.start();

      this.windFilter = wFilter;
      this.windGain = wGain;

      // 4. Environmental rain patter / hiss
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = noiseBuffer;
      rainSrc.loop = true;

      const rFilter = ctx.createBiquadFilter();
      rFilter.type = 'highpass';
      rFilter.frequency.value = 1800;
      const rGain = ctx.createGain();
      rGain.gain.value = 0;

      rainSrc.connect(rFilter);
      rFilter.connect(rGain);
      rGain.connect(master);
      rainSrc.start();
      this.rainGain = rGain;

      // 5. Runway tire rollout rumble
      const rollSrc = ctx.createBufferSource();
      rollSrc.buffer = noiseBuffer;
      rollSrc.loop = true;

      const rlFilter = ctx.createBiquadFilter();
      rlFilter.type = 'lowpass';
      rlFilter.frequency.value = 135;
      const rlGain = ctx.createGain();
      rlGain.gain.value = 0;

      rollSrc.connect(rlFilter);
      rlFilter.connect(rlGain);
      rlGain.connect(master);
      rollSrc.start();
      this.rollFilter = rlFilter;
      this.rollGain = rlGain;

      // 6. Atmospheric turbulence & wind buffeting rumble
      const turbSrc = ctx.createBufferSource();
      turbSrc.buffer = noiseBuffer;
      turbSrc.loop = true;

      const tbFilter = ctx.createBiquadFilter();
      tbFilter.type = 'lowpass';
      tbFilter.frequency.value = 95;
      const tbGain = ctx.createGain();
      tbGain.gain.value = 0;

      turbSrc.connect(tbFilter);
      tbFilter.connect(tbGain);
      tbGain.connect(master);
      turbSrc.start();
      this.turbFilter = tbFilter;
      this.turbGain = tbGain;

      // 7. Distant companion wingman jet hum
      const wmOsc = ctx.createOscillator();
      wmOsc.type = 'sawtooth';
      wmOsc.frequency.value = 112;
      const wmFilter = ctx.createBiquadFilter();
      wmFilter.type = 'lowpass';
      wmFilter.frequency.value = 280;
      const wmGain = ctx.createGain();
      wmGain.gain.value = 0;

      wmOsc.connect(wmFilter);
      wmFilter.connect(wmGain);
      wmGain.connect(master);
      wmOsc.start();
      this.wingmanOsc = wmOsc;
      this.wingmanGain = wmGain;

      this.initialized = true;
    } catch {
      // Web Audio blocked or unavailable
    }
  }

  public setSettings(volume: number, muted: boolean): void {
    this.volume = volume;
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : volume, this.ctx.currentTime, 0.05);
    }
  }

  public update(
    dt: number,
    rpm: number,
    airspeedKts: number,
    stallWarning: boolean,
    isCockpit: boolean,
    paused: boolean,
    env?: {
      rainIntensity?: number;
      windSpeedKts?: number;
      onGround?: boolean;
      groundSpeedKts?: number;
      turbulenceLevel?: number;
      wingmanEnabled?: boolean;
      wingmanDistM?: number;
    }
  ): void {
    if (!this.initialized || !this.ctx) return;

    this.modTime += dt;
    const now = this.ctx.currentTime;
    const pauseMul = paused ? 0.08 : 1.0;
    const cockpitDamp = isCockpit ? 0.62 : 1.0;
    const rainIntensity = env?.rainIntensity ?? 0;
    const windKts = env?.windSpeedKts ?? 0;
    const onGround = env?.onGround ?? false;
    const gsKts = env?.groundSpeedKts ?? 0;
    const turb = env?.turbulenceLevel ?? 0;
    const wmOn = env?.wingmanEnabled ?? false;
    const wmDist = env?.wingmanDistM ?? 200;

    // Slow non-harmonic drift prevents monotonous static noise loops
    const drift = 1 + Math.sin(this.modTime * 0.43) * 0.07 + Math.cos(this.modTime * 1.13) * 0.05;

    if (this.turbineOsc && this.turbineSubOsc && this.turbineGain) {
      const baseFreq = 65 + rpm * 165;
      this.turbineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
      this.turbineSubOsc.frequency.setTargetAtTime(baseFreq * 2.02, now, 0.06);
      this.turbineGain.gain.setTargetAtTime(rpm * 0.065 * cockpitDamp * pauseMul, now, 0.08);
    }

    if (this.jetNoiseFilter && this.jetNoiseGain) {
      this.jetNoiseFilter.frequency.setTargetAtTime((180 + rpm * 980) * drift, now, 0.08);
      this.jetNoiseGain.gain.setTargetAtTime(Math.pow(rpm, 1.4) * 0.24 * cockpitDamp * pauseMul, now, 0.08);
    }

    if (this.windFilter && this.windGain) {
      const speedNorm = Math.min(1, (airspeedKts + windKts * 0.6) / 450);
      this.windFilter.frequency.setTargetAtTime((280 + speedNorm * 1150) * drift, now, 0.08);
      const ambientWind = Math.min(0.03, (windKts / 45) * 0.03);
      this.windGain.gain.setTargetAtTime((speedNorm * speedNorm * 0.14 + ambientWind) * cockpitDamp * pauseMul, now, 0.08);
    }

    if (this.rainGain) {
      const rainDamp = isCockpit ? 0.58 : 0.88;
      this.rainGain.gain.setTargetAtTime(rainIntensity * 0.095 * rainDamp * pauseMul, now, 0.12);
    }

    if (this.rollFilter && this.rollGain) {
      const rollNorm = onGround ? Math.min(1, gsKts / 110) : 0;
      this.rollFilter.frequency.setTargetAtTime(95 + rollNorm * 95, now, 0.06);
      this.rollGain.gain.setTargetAtTime(rollNorm * 0.14 * (isCockpit ? 1.0 : 0.65) * pauseMul, now, 0.06);
    }

    if (this.turbFilter && this.turbGain) {
      const tActive = !onGround ? turb : 0;
      this.turbFilter.frequency.setTargetAtTime(70 + tActive * 95 * drift, now, 0.12);
      this.turbGain.gain.setTargetAtTime(tActive * 0.12 * pauseMul, now, 0.14);
    }

    if (this.wingmanOsc && this.wingmanGain) {
      const prox = wmOn && !onGround ? Math.max(0, 1 - wmDist / 160) : 0;
      this.wingmanOsc.frequency.setTargetAtTime(88 + rpm * 115 + Math.sin(this.modTime * 0.8) * 3, now, 0.12);
      this.wingmanGain.gain.setTargetAtTime(prox * prox * 0.028 * (isCockpit ? 0.45 : 1.0) * pauseMul, now, 0.16);
    }

    if (stallWarning && !paused) {
      this.stallBeepTimer -= dt;
      if (this.stallBeepTimer <= 0) {
        this.stallBeepTimer = 0.42;
        this.playTone(880, 0.09, 0.11, 'square');
      }
    } else {
      this.stallBeepTimer = 0;
    }
  }

  public playGearSound(extending: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(extending ? 110 : 170, now);
    osc.frequency.exponentialRampToValueAtTime(extending ? 165 : 95, now + 0.35);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playTouchdown(intensity: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const vol = Math.min(0.35, 0.08 + intensity * 0.04);
    this.playTone(72, 0.16, vol, 'triangle');
  }

  public playWaypointChime(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    this.playTone(587.33, 0.12, 0.12, 'sine');
    setTimeout(() => this.playTone(880, 0.22, 0.12, 'sine'), 85);
  }

  public playAutopilotChime(engaging: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    if (engaging) {
      this.playTone(740, 0.09, 0.09, 'triangle');
      setTimeout(() => this.playTone(988, 0.14, 0.09, 'triangle'), 75);
    } else {
      this.playTone(620, 0.1, 0.09, 'triangle');
      setTimeout(() => this.playTone(440, 0.16, 0.09, 'triangle'), 75);
    }
  }

  public playModeClick(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    this.playTone(520, 0.045, 0.06, 'sine');
  }

  private playTone(freq: number, duration: number, volume: number, type: OscillatorType): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
