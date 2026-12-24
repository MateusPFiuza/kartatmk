// Web Audio chiptune player and sound effects. Nothing starts before the first user gesture (unlock()).
import { SONGS } from './songs.js';

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createAudio({ muted = false } = {}) {
  let ac = null, master = null, musicBus = null, sfxBus = null, noise = null;
  let isMuted = muted, song = null, tempo = 1, motor = null, step = 0, nextTime = 0, timer = null;
  const leadState = { osc: null, gain: null }, bassState = { osc: null, gain: null };

  function unlock() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = isMuted ? 0 : 0.22; master.connect(ac.destination);
    musicBus = ac.createGain(); musicBus.gain.value = 0.55; musicBus.connect(master);
    sfxBus = ac.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const ch = noise.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    if (song) startScheduler();
  }

  function setMuted(m) {
    isMuted = m;
    if (master) master.gain.setTargetAtTime(m ? 0 : 0.22, ac.currentTime, 0.02);
  }

  function tone(freq, t, dur, wave, vol, bus, slideTo = 0) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = wave; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function hit(t, dur, vol, bus, hp = 0) {
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = noise;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (hp) { const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; s.connect(f); f.connect(g); }
    else s.connect(g);
    g.connect(bus); s.start(t); s.stop(t + dur + 0.02);
  }

  // music: notes are scheduled ~120 ms ahead on a 25 ms timer
  function scheduleStep(t) {
    const S = song, dur = 60 / S.bpm / 4 / tempo;
    const L = S.lead[step % S.lead.length];
    if (L > 0) {
      let len = 1; while (S.lead[(step + len) % S.lead.length] === -1 && len < 16) len++;
      tone(midiHz(L), t, dur * len * 0.95, S.leadWave, 0.16, musicBus);
    }
    const B = S.bass[step % S.bass.length];
    if (B > 0) tone(midiHz(B), t, dur * 0.9, S.bassWave, S.bassWave === 'triangle' ? 0.32 : 0.12, musicBus);
    if (S.chords) {   // arpejo de fundo, com a terça e a quinta passeando em uma oitava acima
      const c = S.chords[Math.floor(step / 16) % S.chords.length], i = step % 4;
      tone(midiHz(c[i === 3 ? 1 : i] + 12), t, dur * 0.8, 'square', step % 16 ? 0.028 : 0.04, musicBus);
    }
    const D = S.drums[step % S.drums.length];
    if (D === 'k') tone(150, t, 0.12, 'sine', 0.5, musicBus, 45);
    else if (D === 's') hit(t, 0.12, 0.22, musicBus, 1200);
    else if (D === 'h') hit(t, 0.03, 0.07, musicBus, 6000);
    step++;
  }
  function startScheduler() {
    if (!ac || !song || timer) return;
    step = 0; nextTime = ac.currentTime + 0.06;
    timer = setInterval(() => {
      if (!song) return;
      const dur = 60 / song.bpm / 4 / tempo;
      while (nextTime < ac.currentTime + 0.12) { scheduleStep(nextTime); nextTime += dur; }
    }, 25);
  }
  function playMusic(id) {
    const s = SONGS[id] || null;
    if (s === song && timer) return;
    stopMusic();
    song = s;
    if (ac && song) startScheduler();
  }
  function stopMusic() { if (timer) clearInterval(timer); timer = null; song = null; }

  // motor: duas ondas graves que sobem com a velocidade; pneus: ruído filtrado que só aparece na derrapagem
  function buildMotor() {
    const a = ac.createOscillator(), b = ac.createOscillator(), lp = ac.createBiquadFilter(), g = ac.createGain();
    a.type = 'sawtooth'; b.type = 'square'; lp.type = 'lowpass'; lp.frequency.value = 420; g.gain.value = 0;
    a.connect(lp); b.connect(lp); lp.connect(g); g.connect(sfxBus); a.start(); b.start();
    const n = ac.createBufferSource(), bp = ac.createBiquadFilter(), ng = ac.createGain();
    n.buffer = noise; n.loop = true; bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 5; ng.gain.value = 0;
    n.connect(bp); bp.connect(ng); ng.connect(sfxBus); n.start();
    return { a, b, lp, g, bp, ng };
  }
  function engine(speed, boost, skid, rough) {
    if (!ac) return;
    if (!motor) { if (speed <= 0) return; motor = buildMotor(); }
    const t = ac.currentTime, f = 42 + 74 * speed + (boost ? 26 : 0);
    motor.a.frequency.setTargetAtTime(f, t, 0.06); motor.b.frequency.setTargetAtTime(f * 0.502, t, 0.06);
    motor.lp.frequency.setTargetAtTime(300 + 420 * speed + (boost ? 500 : 0), t, 0.08);
    motor.g.gain.setTargetAtTime(speed > 0 ? 0.085 : 0, t, 0.08);
    motor.bp.frequency.setTargetAtTime(skid ? 1750 : 480, t, 0.03);
    motor.ng.gain.setTargetAtTime(skid ? 0.16 : rough ? 0.22 : 0, t, 0.04);
  }
  function setTempo(v) { tempo = v; }

  const SFX = {
    click: (t) => tone(660, t, 0.06, 'square', 0.12, sfxBus),
    count: (t) => tone(440, t, 0.16, 'square', 0.2, sfxBus),
    go: (t) => { tone(880, t, 0.35, 'square', 0.22, sfxBus); tone(1320, t, 0.35, 'triangle', 0.15, sfxBus); },
    startboost: (t) => tone(300, t, 0.4, 'sawtooth', 0.12, sfxBus, 1200),
    pickup: (t) => { tone(660, t, 0.07, 'square', 0.14, sfxBus); tone(880, t + 0.06, 0.07, 'square', 0.14, sfxBus); tone(1320, t + 0.12, 0.1, 'square', 0.14, sfxBus); },
    boxbreak: (t) => hit(t, 0.08, 0.12, sfxBus, 3000),
    turbo: (t) => tone(220, t, 0.5, 'sawtooth', 0.13, sfxBus, 900),
    pad: (t) => tone(500, t, 0.25, 'square', 0.1, sfxBus, 1000),
    shield: (t) => { tone(1046, t, 0.3, 'triangle', 0.16, sfxBus); tone(1568, t + 0.05, 0.3, 'triangle', 0.12, sfxBus); },
    shieldblock: (t) => { tone(1568, t, 0.15, 'triangle', 0.18, sfxBus, 784); hit(t, 0.06, 0.1, sfxBus, 4000); },
    comet: (t) => { tone(1200, t, 0.3, 'square', 0.1, sfxBus, 400); hit(t, 0.2, 0.06, sfxBus, 2500); },
    blackhole: (t) => tone(300, t, 0.45, 'triangle', 0.2, sfxBus, 60),
    pulse: (t) => { tone(880, t, 0.5, 'square', 0.1, sfxBus, 220); tone(660, t, 0.5, 'square', 0.08, sfxBus, 165); },
    pulsed: (t) => tone(330, t, 0.3, 'square', 0.1, sfxBus, 160),
    hit: (t) => { hit(t, 0.25, 0.3, sfxBus); tone(400, t, 0.35, 'square', 0.14, sfxBus, 90); },
    spark1: (t) => tone(620, t, 0.1, 'square', 0.09, sfxBus, 820),
    spark2: (t) => tone(820, t, 0.11, 'square', 0.1, sfxBus, 1100),
    spark3: (t) => { tone(1100, t, 0.12, 'square', 0.11, sfxBus, 1500); tone(1650, t + 0.05, 0.12, 'triangle', 0.1, sfxBus); },
    driftboost: (t) => { tone(260, t, 0.4, 'sawtooth', 0.14, sfxBus, 1050); hit(t, 0.3, 0.12, sfxBus, 900); },
    jump: (t) => tone(300, t, 0.35, 'triangle', 0.22, sfxBus, 900),
    trick: (t) => { [784, 988, 1318].forEach((f, i) => tone(f, t + i * 0.055, 0.09, 'square', 0.12, sfxBus)); },
    splash: (t) => { hit(t, 0.5, 0.35, sfxBus, 900); hit(t + 0.06, 0.35, 0.22, sfxBus, 2600); },
    slip: (t) => { hit(t, 0.45, 0.2, sfxBus, 1500); tone(420, t, 0.4, 'triangle', 0.14, sfxBus, 1100); },
    // as luzes sobem de nota conforme o medidor enche
    light: (t, v) => { const n = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][Math.min(10, Math.floor(v * 10))]; tone(midiHz(74 + n), t, 0.09, 'square', 0.09, sfxBus); tone(midiHz(86 + n), t + 0.03, 0.1, 'triangle', 0.07, sfxBus); },
    nearmiss: (t) => tone(1500, t, 0.16, 'triangle', 0.14, sfxBus, 700),
    powerready: (t) => { [72, 79, 84, 88].forEach((m, i) => tone(midiHz(m), t + i * 0.07, 0.16, 'triangle', 0.17, sfxBus)); },
    power: (t) => { [60, 67, 72, 76, 79, 84].forEach((m, i) => tone(midiHz(m), t + i * 0.045, 0.5, 'square', 0.08, sfxBus)); tone(180, t, 0.9, 'sawtooth', 0.13, sfxBus, 1300); hit(t, 0.5, 0.14, sfxBus, 700); },
    combo: (t, n) => { [0, 4, 7].forEach((q, i) => tone(midiHz(67 + n * 2 + q), t + i * 0.04, 0.12, 'square', 0.1, sfxBus)); },
    ring: (t) => { tone(1200, t, 0.35, 'triangle', 0.16, sfxBus, 200); hit(t, 0.3, 0.1, sfxBus, 1800); },
    dissolve: (t) => { [96, 91, 88].forEach((m, i) => tone(midiHz(m), t + i * 0.05, 0.2, 'triangle', 0.1, sfxBus)); },
    powerhit: (t) => { tone(260, t, 0.22, 'square', 0.13, sfxBus, 70); hit(t, 0.18, 0.22, sfxBus, 900); },
    triple: (t) => { for (let i = 0; i < 3; i++) tone(1200 + i * 160, t + i * 0.07, 0.28, 'square', 0.09, sfxBus, 400); hit(t, 0.3, 0.08, sfxBus, 2500); },
    magnet: (t) => { for (let i = 0; i < 6; i++) tone(180 + (i & 1) * 90, t + i * 0.06, 0.07, 'sawtooth', 0.1, sfxBus); tone(240, t, 0.8, 'triangle', 0.12, sfxBus, 720); },
    nova: (t) => { [60, 64, 67, 72, 76, 79, 84, 88].forEach((m, i) => tone(midiHz(m), t + i * 0.05, 0.3, 'square', 0.09, sfxBus)); },
    // assinatura de cada poder, por cima do acorde de `power`
    p_rays: (t) => { [72, 79, 84, 91].forEach((m) => tone(midiHz(m), t + 0.1, 1.6, 'triangle', 0.07, sfxBus)); },
    p_serve: (t) => { [76, 79, 83, 88].forEach((m, i) => tone(midiHz(m), t + 0.15 + i * 0.12, 0.35, 'triangle', 0.12, sfxBus)); },
    p_giant: (t) => { tone(55, t + 0.1, 0.9, 'sawtooth', 0.22, sfxBus, 90); hit(t + 0.1, 0.5, 0.25, sfxBus, 200); },
    p_flight: (t) => { for (let i = 0; i < 5; i++) hit(t + 0.1 + i * 0.11, 0.07, 0.13, sfxBus, 1500); tone(700, t + 0.1, 0.8, 'sine', 0.1, sfxBus, 1500); },
    p_rocket: (t) => { hit(t, 1.4, 0.3, sfxBus, 400); tone(90, t, 1.4, 'sawtooth', 0.18, sfxBus, 320); },
    p_tornado: (t) => { hit(t, 0.5, 0.2, sfxBus, 700); hit(t + 0.25, 0.7, 0.22, sfxBus, 1300); },
    p_orbit: (t) => { for (let i = 0; i < 8; i++) tone(320 + (i % 4) * 110, t + i * 0.08, 0.1, 'square', 0.08, sfxBus); },
    p_tide: (t) => { hit(t, 0.9, 0.28, sfxBus, 500); hit(t + 0.35, 0.9, 0.2, sfxBus, 1600); },
    lastlap: (t) => { [79, 79, 84].forEach((m, i) => tone(midiHz(m), t + i * 0.13, i === 2 ? 0.35 : 0.1, 'square', 0.14, sfxBus)); },
    bump: (t) => hit(t, 0.07, 0.15, sfxBus, 300),
    finish: (t) => { [72, 76, 79, 84].forEach((m, i) => tone(midiHz(m), t + i * 0.1, 0.18, 'square', 0.15, sfxBus)); },
    victory: (t) => {
      const seq = [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36], [79, 0.6], [84, 0.72]];
      for (const [m, dt] of seq) { tone(midiHz(m), t + dt, 0.22, 'square', 0.15, sfxBus); tone(midiHz(m - 12), t + dt, 0.22, 'triangle', 0.2, sfxBus); }
    },
  };
  function sfx(name, v = 0) {
    if (!ac || isMuted) return;
    const f = SFX[name];
    if (f) f(ac.currentTime + 0.005, v);
  }

  return { unlock, engine, setTempo, setMuted, isMuted: () => isMuted, playMusic, stopMusic, sfx, unlocked: () => !!ac };
}
