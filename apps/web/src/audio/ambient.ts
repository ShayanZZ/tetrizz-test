/** Modern ambient: slow synth pads, deep bass, echoing plucks, a sparse theme and a soft beat. */
import type { Note, Song } from "./compose";

/** Chord roots in semitones above the key; 0 and 5 are minor. Each chord lasts two bars. */
const PROGS = [
  [0, 8, 3, 10],
  [0, 10, 8, 8],
  [8, 10, 0, 3],
  [0, 3, 8, 5],
  [8, 3, 10, 0],
];
/** Sections of eight bars: P pad and bass, A arpeggio, M theme, B beat. */
const FORMS = ["P PA PAM PAMB AM PAMB PA", "PM PMA PAB PAMB P PAMB PM", "A PA PAB PAMB PM PAMB P"];

export function ambient(seed: number): Song {
  let s = seed;
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]!;
  const key = Math.floor(rand() * 12);
  const prog = pick(PROGS);
  const shape = pick([
    [0, 1, 2, 3, 2, 1],
    [0, 2, 1, 3],
    [3, 2, 1, 0, 1, 2],
    [0, 2, 3, 2],
  ]);
  const gap = pick([2, 3, 4]);
  const lead = pick(["piano", "celesta", "kalimba", "flute", "~pluck"]);
  const arp = pick(["~pluck", "harp", "piano"]);
  const theme = pick([
    [0, 6, 10, 16, 24],
    [4, 8, 16, 22, 28],
    [0, 12, 16, 28],
  ]).map((step) => ({
    step,
    semi: pick([0, 3, 5, 7, 10, 12, 15]),
  }));
  const notes: Note[] = [];
  let start = 0;
  const add = (inst: string, step: number, midi: number, len: number, vel: number) =>
    notes.push({ beat: (start + step) / 4, inst, midi, dur: len / 4, vel });
  /** A note with two fading repeats. */
  const echo = (inst: string, step: number, midi: number, len: number, vel: number) =>
    [1, 0.45, 0.2].forEach((fade, i) => add(inst, step + i * 3, midi, len, vel * fade));
  pick(FORMS)
    .split(" ")
    .forEach((layers, section) => {
      for (let bar = 0; bar < 8; bar++) {
        const chord = prog[Math.floor(bar / 2) % 4]!;
        const root = (chord + key) % 12;
        const voicing = [0, chord === 0 || chord === 5 ? 3 : 4, 7, 14].map(
          (i) => 55 + ((root + i + 5) % 12),
        );
        if (layers.includes("P") && bar % 2 === 0) {
          for (const v of voicing) add("~pad", 0, v, 32, 0.9);
          add("~sub", 0, 33 + ((root + 3) % 12), 30, 0.55);
          if (section > 2) add("choir", 0, voicing[0]! + 12, 32, 0.35);
        }
        if (layers.includes("A"))
          for (let i = 0, n = 0; i < 16; i += gap, n++)
            echo(arp, i, voicing[shape[n % shape.length]!]! + 12, 2, 0.4);
        if (layers.includes("M"))
          for (const { step, semi } of theme)
            if (Math.floor(step / 16) === bar % 2)
              echo(lead, step % 16, 60 + key + semi - (key > 6 ? 12 : 0), 5, 0.6);
        if (layers.includes("B")) {
          add("~softkick", 0, 36, 1, 0.7);
          add("~softkick", 10, 36, 1, 0.45);
          add("~softsnare", 8, 38, 1, 0.5);
          for (let i = 2; i < 16; i += 4) add("~hat", i, 42, 1, 0.2);
        }
        start += 16;
      }
    });
  for (const i of [0, 3, 7, 14]) add("~pad", 0, 55 + ((key + i + 5) % 12), 32, 0.9);
  notes.sort((a, b) => a.beat - b.beat);
  return {
    name: `Ambient #${seed}`,
    genre: "Ambient",
    menu: true,
    bpm: 72 + Math.floor(rand() * 15),
    beats: 4,
    notes,
    total: (start + 32) / 4,
  };
}
