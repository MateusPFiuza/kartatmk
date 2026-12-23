// Web Audio chiptune player and sound effects. Nothing starts before the first user gesture (unlock()).
import { SONGS } from './songs.js';

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createAudio({ muted = false } = {}) {
  let ac = null, master = null, musicBus = null, sfxBus = null, noise = null;
  let isMuted = muted, song = null, step = 0, nextTime = 0, timer = null;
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
    const S = song, dur = 60 / S.bpm / 4;
    const L = S.lead[step % S.lead.length];
    if (L > 0) {
      let len = 1; while (S.lead[(step + len) % S.lead.length] === -1 && len < 16) len++;
      tone(midiHz(L), t, dur * len * 0.95, S.leadWave, 0.16, musicBus);
    }
    const B = S.bass[step % S.bass.length];
    if (B > 0) tone(midiHz(B), t, dur * 0.9, S.bassWave, S.bassWave === 'triangle' ? 0.32 : 0.12, musicBus);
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
      const dur = 60 / song.bpm / 4;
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
    bump: (t) => hit(t, 0.07, 0.15, sfxBus, 300),
    finish: (t) => { [72, 76, 79, 84].forEach((m, i) => tone(midiHz(m), t + i * 0.1, 0.18, 'square', 0.15, sfxBus)); },
    victory: (t) => {
      const seq = [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36], [79, 0.6], [84, 0.72]];
      for (const [m, dt] of seq) { tone(midiHz(m), t + dt, 0.22, 'square', 0.15, sfxBus); tone(midiHz(m - 12), t + dt, 0.22, 'triangle', 0.2, sfxBus); }
    },
  };
  function sfx(name) {
    if (!ac || isMuted) return;
    const f = SFX[name];
    if (f) f(ac.currentTime + 0.005);
  }

  return { unlock, setMuted, isMuted: () => isMuted, playMusic, stopMusic, sfx, unlocked: () => !!ac };
}
