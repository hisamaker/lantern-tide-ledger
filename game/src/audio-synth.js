// Lantern Tide Ledger — every sound is synthesized with WebAudio.
// No audio files, no network: oscillators and filtered noise only.

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambientNodes = null;
  }

  // Browsers require a user gesture before audio can start.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startAmbient();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone(freq, { type = "sine", seconds = 0.18, gain = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(gain, start + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(amp).connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  noise({ seconds = 0.3, gain = 0.15, filterFreq = 900, delay = 0, type = "bandpass" } = {}) {
    if (!this.ctx || this.muted) return;
    const start = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    source.connect(filter).connect(amp).connect(this.master);
    source.start(start);
  }

  startAmbient() {
    if (!this.ctx || this.ambientNodes) return;
    // Slow filtered-noise waves under everything, very quiet.
    const length = this.ctx.sampleRate * 4;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      last = last * 0.98 + (Math.random() * 2 - 1) * 0.02;
      data[i] = last * 3;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const amp = this.ctx.createGain();
    amp.gain.value = 0.05;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain).connect(amp.gain);
    source.connect(filter).connect(amp).connect(this.master);
    source.start();
    lfo.start();
    this.ambientNodes = { source, lfo };
  }

  cast() {
    this.noise({ seconds: 0.45, gain: 0.12, filterFreq: 1600 });
    this.tone(520, { type: "triangle", seconds: 0.3, gain: 0.05, slideTo: 180 });
  }

  splash(big = false) {
    this.noise({ seconds: big ? 0.6 : 0.35, gain: big ? 0.3 : 0.18, filterFreq: 700, type: "lowpass" });
    this.tone(big ? 220 : 330, { seconds: 0.25, gain: 0.08, slideTo: 90 });
  }

  bite() {
    this.tone(1180, { type: "square", seconds: 0.09, gain: 0.08 });
    this.tone(1560, { type: "square", seconds: 0.12, gain: 0.08, delay: 0.1 });
    this.splash(false);
  }

  hook() {
    this.tone(740, { type: "triangle", seconds: 0.16, gain: 0.16, slideTo: 1180 });
  }

  reelClick() {
    this.noise({ seconds: 0.03, gain: 0.05, filterFreq: 2600 });
  }

  surgeWarn() {
    this.tone(196, { type: "sawtooth", seconds: 0.22, gain: 0.07, slideTo: 147 });
  }

  caught(rarity) {
    const base = 523 + rarity * 40;
    [0, 4, 7, 12].forEach((step, i) => {
      this.tone(base * Math.pow(2, step / 12), {
        type: "triangle",
        seconds: 0.34,
        gain: 0.16,
        delay: i * 0.11,
      });
    });
    this.splash(true);
  }

  lost() {
    this.tone(392, { type: "triangle", seconds: 0.5, gain: 0.14, slideTo: 174 });
    this.noise({ seconds: 0.2, gain: 0.1, filterFreq: 3000 });
  }

  buy() {
    this.tone(880, { type: "triangle", seconds: 0.12, gain: 0.14 });
    this.tone(1318, { type: "triangle", seconds: 0.22, gain: 0.14, delay: 0.09 });
  }

  denied() {
    this.tone(185, { type: "square", seconds: 0.16, gain: 0.07 });
  }

  uiClick() {
    this.tone(660, { type: "triangle", seconds: 0.07, gain: 0.07 });
  }

  dayEnd(grade) {
    const notes = grade === "S" || grade === "A" ? [0, 4, 7, 12, 16] : [0, 4, 7];
    notes.forEach((step, i) => {
      this.tone(440 * Math.pow(2, step / 12), {
        type: "triangle",
        seconds: 0.5,
        gain: 0.15,
        delay: i * 0.16,
      });
    });
  }
}
