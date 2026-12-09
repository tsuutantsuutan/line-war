'use strict';
/* Procedural BGM (WebAudio only, no files). One track per map; drums + lead join when the match starts. N = toggle. */
let AC = null;
const MUS = (() => {
  let on = true, map = 0, step = 0, bar = 0, next = 0, timer = null, inten = 0, master = null, nbuf = null, started = false;
  const fq = n => 440 * Math.pow(2, (n - 69) / 12);
  const TR = [
    { bpm: 130, root: 33, prog: [0, 0, -2, -4], scale: [0, 3, 7, 10], bw: 'sawtooth', lw: 'sawtooth', bass: [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0], lead: [0, -1, 1, -1, 2, -1, 1, -1, 3, -1, 2, -1, 1, -1, 0, 1], kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14], pad: 0, lo: 1 },
    { bpm: 108, root: 45, prog: [0, -4, 3, -2], scale: [0, 4, 7, 12], bw: 'sawtooth', lw: 'square', bass: [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1], lead: [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 1, 0, -1], kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14], pad: 1, lo: 0 },
    { bpm: 92, root: 48, prog: [0, 5, 7, 2], scale: [0, 4, 7, 9, 12], bw: 'triangle', lw: 'triangle', bass: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0], lead: [0, -1, -1, 2, -1, -1, 4, -1, 3, -1, -1, 1, -1, -1, 2, -1], kick: [0, 8], snare: [], hat: [4, 12], pad: 1, lo: 0 },
    { bpm: 100, root: 40, prog: [0, -2, -5, -7], scale: [0, 3, 7, 10, 14, 19], bw: 'sine', lw: 'triangle', bass: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], lead: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 5, 4, 2, 1, 2], kick: [0, 8], snare: [], hat: [], pad: 1, lo: 0 }
  ];
  function ctx() { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); if (!master) { master = AC.createGain(); master.gain.value = on ? 0.5 : 0; master.connect(AC.destination); const n = AC.createBuffer(1, AC.sampleRate * 0.4, AC.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; nbuf = n; } return AC; }
  function osc(f, t, dur, type, vol, lp) { const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f; let out = o; if (lp) { const fl = AC.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); out = fl; } out.connect(g); g.connect(master); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.start(t); o.stop(t + dur + 0.05); }
  function pad(f, t, dur, vol) { const o = AC.createOscillator(), o2 = AC.createOscillator(), g = AC.createGain(), fl = AC.createBiquadFilter(); o.type = o2.type = 'sawtooth'; o.frequency.value = f; o2.frequency.value = f * 1.006; fl.type = 'lowpass'; fl.frequency.value = 900; o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(master); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); }
  function noise(t, dur, f, q, vol, type) { const s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = nbuf; fl.type = type || 'highpass'; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(g); g.connect(master); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.start(t, Math.random() * 0.2); s.stop(t + dur + 0.02); }
  function kick(t, v) { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); o.connect(g); g.connect(master); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.start(t); o.stop(t + 0.25); }
  function sched(t) {
    const T0 = TR[map], s = step % 16, b = bar % 4, root = T0.root + T0.prog[b], sd = 60 / T0.bpm / 4;
    if (s === 0 && T0.pad) { [0, 7, T0.scale[1] || 4].forEach((iv, i) => pad(fq(root + 24 + iv + (i === 2 ? 12 : 0)), t, sd * 16, inten ? 0.035 : 0.05)); }
    if (T0.bass[s]) osc(fq(root + (s % 8 === 6 ? 12 : 0)), t, sd * 1.6, T0.bw, map === 3 ? 0.16 : 0.12, 500);
    const li = T0.lead[s]; if (li >= 0 && (inten > 0 || map >= 2)) { const iv = T0.scale[li % T0.scale.length] + (li >= T0.scale.length ? 12 : 0); osc(fq(root + 36 + iv), t, sd * (map === 2 ? 3 : 1.3), T0.lw, inten ? 0.05 : 0.03, map === 0 ? 1800 : 3500); }
    if (inten > 0) { if (T0.kick.includes(s)) kick(t, 0.5); if (T0.snare.includes(s)) { noise(t, 0.12, 1500, 0.7, 0.18, 'bandpass'); } if (T0.hat.includes(s) || (inten > 1 && s % 2 === 0)) noise(t, 0.04, 7000, 1, 0.1); }
    else if (map >= 2 && s === 0) kick(t, 0.18);
  }
  function tick() { if (!AC) return; while (next < AC.currentTime + 0.25) { sched(next); next += 60 / TR[map].bpm / 4; step++; if (step % 16 === 0) bar++; } }
  return {
    start() { ctx(); if (started) return; started = true; next = AC.currentTime + 0.1; timer = setInterval(tick, 60); },
    setMap(id) { map = id; step = 0; bar = 0; },
    setIntensity(v) { inten = v; },
    toggle() { on = !on; if (master) master.gain.value = on ? 0.5 : 0; return on; },
    get on() { return on; }
  };
})();
