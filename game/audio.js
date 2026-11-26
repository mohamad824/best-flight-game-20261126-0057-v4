// audio.js — procedural sound, no audio files: engine hum, gun bursts,
// missile whoosh, explosions and UI clicks, all synthesized with WebAudio.
export function buildAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      // Engine: two detuned saws through a lowpass, pitch follows throttle.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 82;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      osc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      osc2.start();
      buildAudio._osc2 = osc2;
    } catch (e) {
      ctx = null;
      return false;
    }
    return true;
  }

  function noiseBurst(dur, filterFreq, gainVal, type = 'bandpass') {
    if (!ctx || muted) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.value = gainVal;
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start();
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
    },
    isMuted() {
      return muted;
    },
    setEngine(throttle01, burner) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const base = 48 + throttle01 * 90 + (burner ? 45 : 0);
      engineOsc.frequency.setTargetAtTime(base, t, 0.08);
      buildAudio._osc2.frequency.setTargetAtTime(base * 1.5, t, 0.08);
      engineFilter.frequency.setTargetAtTime(240 + throttle01 * 900 + (burner ? 700 : 0), t, 0.1);
      engineGain.gain.setTargetAtTime(0.05 + throttle01 * 0.075, t, 0.1);
    },
    gun() {
      noiseBurst(0.09, 1800, 0.22);
    },
    missile() {
      noiseBurst(0.7, 900, 0.3, 'highpass');
    },
    explosion(big) {
      noiseBurst(big ? 1.4 : 0.8, 220, big ? 0.7 : 0.45, 'lowpass');
      if (!ctx || muted) return;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(90, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(28, ctx.currentTime + 0.7);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.8);
      o.connect(g);
      g.connect(master);
      o.start();
      o.stop(ctx.currentTime + 0.85);
    },
    ring() {
      if (!ctx || muted) return;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(660, ctx.currentTime);
      o.frequency.setValueAtTime(990, ctx.currentTime + 0.09);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.25, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
      o.connect(g);
      g.connect(master);
      o.start();
      o.stop(ctx.currentTime + 0.32);
    },
    click() {
      noiseBurst(0.05, 2400, 0.15);
    },
    lock() {
      if (!ctx || muted) return;
      for (let i = 0; i < 3; i++) {
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = 1200;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.12);
        g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.12 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.12 + 0.1);
        o.connect(g);
        g.connect(master);
        o.start(ctx.currentTime + i * 0.12);
        o.stop(ctx.currentTime + i * 0.12 + 0.12);
      }
    },
  };
}
