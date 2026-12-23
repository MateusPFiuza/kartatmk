// Original chiptune loops (composed for this game). Steps are 16th notes: MIDI number, 0 = rest, -1 = hold previous note.
// drums: k = kick, s = snare, h = hi-hat, . = nothing.
const bassBar = (r, alt) => alt
  ? [r, r, r + 12, r, r, r, r + 12, r, r, r, r + 12, r, r, r + 7, r + 12, r]
  : [r, 0, r + 12, 0, r, 0, r + 12, 0, r, 0, r + 12, 0, r, 0, r + 7, 0];

export const SONGS = {
  orbita: {
    bpm: 132, leadWave: 'square', bassWave: 'triangle',
    lead: [
      72, -1, 76, -1, 79, -1, 76, -1, 81, -1, 79, -1, 76, -1, -1, 0,
      77, -1, 76, -1, 74, -1, 72, -1, 74, -1, 76, -1, 79, -1, -1, 0,
      72, -1, 76, -1, 79, -1, 84, -1, 83, -1, 79, -1, 76, -1, 77, -1,
      76, -1, 74, -1, 72, -1, 71, -1, 72, -1, -1, -1, 0, 0, 0, 0,
    ],
    bass: [...bassBar(48), ...bassBar(45), ...bassBar(41), ...bassBar(43)],
    drums: 'k.h.s.h.k.h.s.h.'.repeat(4),
  },
  nebulosa: {
    bpm: 112, leadWave: 'triangle', bassWave: 'square',
    lead: [
      69, -1, -1, 72, -1, 76, -1, -1, 74, -1, 72, -1, 71, -1, -1, 0,
      69, -1, 72, -1, 77, -1, -1, 76, 74, -1, -1, -1, 72, -1, 0, 0,
      76, -1, -1, 79, -1, 76, -1, 72, 74, -1, 76, -1, 72, -1, -1, 0,
      71, -1, -1, 72, -1, 74, -1, -1, 68, -1, -1, -1, 0, 0, 0, 0,
    ],
    bass: [...bassBar(45), ...bassBar(41), ...bassBar(48), ...bassBar(40)],
    drums: 'k...h...s.k.h...'.repeat(4),
  },
  asteroides: {
    bpm: 152, leadWave: 'square', bassWave: 'sawtooth',
    lead: [
      76, 0, 79, 0, 83, -1, 81, 79, 78, -1, 76, 0, 74, 76, -1, 0,
      72, 0, 76, 0, 79, -1, 78, 76, 74, -1, 72, 0, 71, 72, -1, 0,
      74, 0, 78, 0, 81, -1, 79, 78, 76, -1, 74, 0, 78, 81, -1, 0,
      83, -1, -1, 81, -1, 79, -1, 78, 75, -1, -1, -1, 71, -1, -1, 0,
    ],
    bass: [...bassBar(40, true), ...bassBar(36, true), ...bassBar(38, true), ...bassBar(35, true)],
    drums: 'khhhshhhkhkhshhh'.repeat(4),
  },
  titulo: {
    bpm: 100, leadWave: 'triangle', bassWave: 'triangle',
    lead: [
      72, -1, -1, -1, 79, -1, -1, -1, 76, -1, 77, -1, 79, -1, -1, -1,
      81, -1, -1, -1, 79, -1, 77, -1, 76, -1, -1, -1, 74, -1, -1, -1,
      72, -1, -1, -1, 76, -1, 79, -1, 84, -1, -1, -1, 83, -1, 81, -1,
      79, -1, -1, -1, 77, -1, 74, -1, 72, -1, -1, -1, 0, 0, 0, 0,
    ],
    bass: [...bassBar(48), ...bassBar(41), ...bassBar(45), ...bassBar(43)],
    drums: 'k.......s.......'.repeat(4),
  },
};
