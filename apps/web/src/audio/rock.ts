/** Rock and metal: hand-written riffs, power-chord choruses and pentatonic leads. */
import type { Note, Song } from "./compose";

/** Two bars of sixteenths: a hex digit is a power chord that many semitones up, p a palm mute. */
const RIFFS: Record<string, string[]> = {
  Rock: [
    "0.p.p.0.p.p.3.5.0.p.p.0.p.7.5.3.",
    "0...p.p.a...5...0...p.p.3...5...",
    "0.p.3.p.5.p.3.p.0.p.3.p.a...7...",
    "0..0..3.5.....p.0..0..7.5.....3.",
    "p.p.5.p.p.7.p.5.p.p.3.p.5...a...",
  ],
  Metal: [
    "p.ppp.ppp.pp1.3.p.ppp.ppp.pp6.5.",
    "0.ppp.1.ppp.3.p.0.ppp.1.ppp.6.5.",
    "p.pp3.p.pp5.p.pp6.5.3.1.pppp0...",
    "pp.pp.pp.8..7...pp.pp.pp.3..1...",
    "0..ppp0..ppp1.3.0..ppp0..ppp6...",
  ],
};
const PROGS: Record<string, number[][]> = {
  Rock: [
    [0, 10, 5, 0],
    [0, 8, 10, 0],
    [0, 5, 7, 5],
    [8, 10, 0, 0],
  ],
  Metal: [
    [0, 8, 10, 0],
    [0, 1, 0, 10],
    [5, 3, 1, 0],
    [0, 8, 3, 10],
  ],
};
/** Four long notes a phrase, in the minor pentatonic. */
const HOOKS = [
  [12, 10, 7, 10],
  [7, 10, 12, 15],
  [15, 12, 10, 7],
  [12, 15, 17, 15],
  [19, 17, 15, 12],
];
/** Solo licks in eighths; "." lets the note ring. */
const LICKS = [
  "12 15 17 15 12 10 12 .",
  "19 17 15 12 15 12 10 7",
  "12 . 15 . 17 19 17 15",
  "7 10 12 10 7 5 7 .",
];

export function rock(genre: "Rock" | "Metal", seed: number): Song {
  let s = seed;
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]!;
  const metal = genre === "Metal";
  const base = 40 + Math.floor(rand() * 6);
  const [riffA = "", riffB = ""] = [...RIFFS[genre]!].sort(() => rand() - 0.5);
  const prog = pick(PROGS[genre]!);
  const hook = pick(HOOKS),
    answer = pick(HOOKS);
  const licks = [pick(LICKS), pick(LICKS), pick(LICKS), pick(LICKS)];
  const notes: Note[] = [];
  let start = 0;
  const add = (inst: string, step: number, midi: number, len: number, vel: number) =>
    notes.push({ beat: (start + step) / 4, inst, midi, dur: len / 4, vel });
  const drum = (step: number, midi: number, vel: number) => add("rockkit", step, midi, 2, vel);
  /** Two rhythm guitars, one on each side, a hair apart. */
  const guitar = (inst: string, step: number, midi: number, len: number, vel: number) => {
    add(inst, step, midi, len, vel);
    add(inst + "R", step + 0.07, midi, len, vel * 0.95);
  };
  const form = pick(["I V V C V C S C C", "I V C V C B S C C", "I C V V C B C C"]).split(" ");
  let verse = 0;
  for (const part of form) {
    if (part === "V") verse++;
    const bars = part === "I" || part === "B" ? 4 : 8;
    const riff = part === "B" || (part === "V" && verse === 2) ? riffB : riffA;
    for (let bar = 0; bar < bars; bar++) {
      const chorus = part === "C";
      const root = base + (chorus ? prog[bar % 4]! : 0);
      if (chorus) {
        // Open chords, then driving eighths.
        const pattern = metal ? "0...pp0.pp0.pppp" : "0.......0.0.0.0.";
        [...pattern].forEach((c, i) => {
          if (c === ".") return;
          const len = pattern === "0.......0.0.0.0." && i === 0 ? 8 : 2;
          guitar(c === "p" ? "chug" : "pchord", i, root, c === "p" ? 0.9 : len, 0.85);
          add("ebass", i, root - 12, len * 0.9, 0.8);
        });
        const phrase = bar % 4 < 2 ? hook : answer;
        for (const half of [0, 1])
          add("leadgtr", half * 8, base + 12 + phrase[(bar % 2) * 2 + half]!, 7.5, 0.8);
      } else {
        const cells = riff.slice((bar % 2) * 16, (bar % 2) * 16 + 16);
        [...cells].forEach((c, i) => {
          if (c === ".") return;
          let len = 1;
          while (cells[i + len] === ".") len++;
          const palm = c === "p";
          const midi = base + (palm ? 0 : parseInt(c, 16));
          guitar(palm ? "chug" : "pchord", i, midi, palm ? 0.9 : len, palm ? 0.75 : 0.9);
          if (part !== "I") add("ebass", i, midi - 12, Math.min(len, 3), 0.8);
          if (metal && part !== "I" && part !== "B") drum(i, 36, 0.7);
        });
      }
      if (part === "S") {
        const lick = licks[bar % 4]!.split(" ");
        lick.forEach((n, i) => {
          if (n !== ".") add("leadgtr", i * 2, base + 12 + +n, lick[i + 1] === "." ? 4 : 2, 0.9);
        });
      }
      if (part === "I" && bar < 2) {
        start += 16;
        continue;
      }
      const half = part === "B";
      for (const i of half ? [0] : [0, 8, 10]) if (!metal || chorus || half) drum(i, 36, 0.9);
      for (const i of half ? [8] : [4, 12]) drum(i, 38, 0.95);
      for (let i = 0; i < 16; i += 2)
        drum(i, chorus ? 51 : half ? 42 : metal ? 46 : 42, i % 4 ? 0.3 : 0.45);
      if (chorus && metal) for (let i = 0; i < 16; i++) drum(i, 36, i % 2 ? 0.45 : 0.65);
      if (bar === 0) drum(0, 49, 0.75);
      if (bar === bars - 1) [45, 45, 48, 48].forEach((m, i) => drum(12 + i, m, 0.6 + i * 0.1));
      start += 16;
    }
  }
  guitar("pchord", 0, base, 16, 0.9);
  add("ebass", 0, base - 12, 16, 0.85);
  drum(0, 49, 0.8);
  drum(0, 36, 0.9);
  notes.sort((a, b) => a.beat - b.beat);
  const bpm = metal ? 140 + Math.floor(rand() * 36) : 112 + Math.floor(rand() * 30);
  return {
    name: `${genre} #${seed}`,
    genre,
    menu: false,
    bpm,
    beats: 4,
    notes,
    total: (start + 16) / 4,
  };
}
