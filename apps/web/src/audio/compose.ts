/** Song generator: form, harmony, phrased melody and an arrangement for each genre. */

import { ambient } from "./ambient";
import { rock } from "./rock";

/** One note or drum hit; `beat` and `dur` are in beats. */
export type Note = {
  beat: number;
  inst: string;
  midi: number;
  dur: number;
  vel: number;
  mod?: number | undefined;
};
/** A finished song, ready to play. */
export type Song = {
  name: string;
  genre: string;
  menu: boolean;
  bpm: number;
  beats: number;
  notes: Note[];
  total: number;
};

const SCALE: Record<string, number[]> = {
  maj: [0, 2, 4, 5, 7, 9, 11],
  min: [0, 2, 3, 5, 7, 8, 10],
  dor: [0, 2, 3, 5, 7, 9, 10],
  mix: [0, 2, 4, 5, 7, 9, 10],
  lyd: [0, 2, 4, 6, 7, 9, 11],
  phr: [0, 1, 4, 5, 7, 8, 10],
};
/** Verse, chorus and bridge progressions by scale degree. M, m and d force major, minor, dominant. */
const PROG: Record<string, [string, string, string]> = {
  pop: ["1 5 6 4|1 6 4 5|6 4 1 5", "4 5 3 6|1 4 5 5|4 1 5 6", "2 4 1 5|6 5 4 5"],
  minor: ["1 6 3 7|1 4 6 5M|1 7 6 7", "6 7 1 1|1 6 7 5M|4 1 5M 1", "4 5M 6 7|6 3 4 5M"],
  jazz: ["2 5 1 6|1 6 2 5|3 6 2 5", "4 4m 3 6M|1 6M 2 5", "3M 6M 2M 5"],
  blues: [
    "1d 1d 1d 1d 4d 4d 1d 1d 5d 4d 1d 5d",
    "1d 4d 1d 1d 4d 4d 1d 1d 5d 4d 1d 5d",
    "4d 4d 1d 1d 2 5d 1d 5d",
  ],
  modal: ["1 4 1 4|1 7 1 4|1 1 7 7", "3 7 1 4|4 3 7 1", "6 7 1 1|4 4 5 5"],
  east: ["1 2 1 2|1 1 7 1", "4 3 2 1|2 2 1 1", "6 7 2 1"],
  epic: ["1 6 3 7|1 6 7 5M", "6 7 1 1|1 3 7 4|1 6 4 5M", "4 6 7 5M"],
  classic: ["1 4 5 1|1 6 2 5", "6 3 4 1|4 1 2 5", "6 2 5 1|3 6 4 5M"],
};
/** Drum voices, as General MIDI drum notes. */
const DRUM: Record<string, number> = {
  k: 36,
  m: 37,
  s: 38,
  c: 39,
  h: 42,
  o: 46,
  r: 51,
  t: 54,
  g: 63,
  l: 64,
  x: 70,
};
const GROOVE: Record<string, string> = {
  rock: "k:x.......x.x..... s:....x.......x... h:x.x.x.x.x.x.x.x.",
  pop: "k:x......x.x...... s:....x.......x... h:x.x.x.x.x.x.x.x.",
  four: "k:x...x...x...x... c:....x.......x... o:..x...x...x...x.",
  swing: "r:x...x.x.x...x.x. h:....x.......x... k:x.......x.......",
  bossa: "k:x..xx..xx..xx..x m:x..x..x...x..x.. h:x.x.x.x.x.x.x.x.",
  salsa: "g:..x...xx..x...xx l:......x.......x. x:x.xxx.xxx.xxx.xx k:...x.......x....",
  reggae: "k:........x....... m:........x....... h:..x...x...x...x.",
  funk: "k:x.x.......xx.... s:....x..x.x..x..x h:xxxxxxxxxxxxxxxx",
  dnb: "k:x.........x..... s:....x.......x... h:x.x.x.x.x.x.x.x.",
  hop: "k:x......x..x..... s:....x.......x... h:x.x.x.xxx.x.x.x.",
  train: "k:x.......x....... m:....x.......x... h:x.xxx.xxx.xxx.xx",
  metal: "k:x.xxx.x.x.xxx.x. s:....x.......x... r:x...x...x...x...",
  waltz: "k:x........... h:....x...x...",
  frame: "g:x.....x.x....... l:...x......x.x... t:..x...x...x...x.",
  half: "k:x.........x..... s:........x....... h:x.x.x.x.x.x.x.x.",
  four2: "k:x...x...x...x... c:....x.......x... h:x.xxx.xxx.xxx.xx o:..x...x...x...x.",
  four3: "k:x...x...x...x... c:....x.......x... h:xxxxxxxxxxxxxxxx",
  dnb2: "k:x.x.......x..... s:....x..x.x..x... h:x.x.x.x.x.x.x.x.",
  half2: "k:x.....x......... s:........x....... h:x.x.x.x.x.x.xxxx",
  none: "",
};
/** R root, F fifth, O octave, A approach to the next chord, W walking. */
const BASS: Record<string, string> = {
  root: "R.......R.......",
  drive: "R.R.R.R.R.R.R.R.",
  oct: "R.O.R.O.R.O.R.O.",
  funk: "R..R.O..R.F..R.A",
  walk: "R...W...W...A...",
  bossa: "R.....RF......F.",
  reggae: "....R..R....F...",
  off: "..R...R...R...R.",
  long: "R...............",
  latin: "...R..F.....R...",
  roll: ".RRR.RRR.RRR.RRR",
  synco: "R..R..R...R.R...",
  two: "R.......F.......",
  waltz: "R...........",
  none: "",
};
/** x is a chord, a is the next note of an arpeggio. */
const COMP: Record<string, string> = {
  pad: "x...............",
  beat: "x...x...x...x...",
  off: "..x...x...x...x.",
  stab: "..x..x.....x..x.",
  gate: "x..x..x.x..x..x.",
  jazz: "x.....x.........",
  strum: "x...x.x...x.x.x.",
  bossa: "x..x..x...x..x..",
  arp8: "a.a.a.a.a.a.a.a.",
  arp16: "aaaaaaaaaaaaaaaa",
  waltz: "....x...x...",
  chug: "x.x.x.x.x.x.x.x.",
};
/** name|bpm|scale|kit|groove|bass,pattern|chord instrument,pattern|lead instruments|progression|flags */
/** The playing range of each instrument; notes outside it move by octaves. */
const RANGE: Record<string, [number, number]> = {
  flute: [62, 96],
  violin: [55, 93],
  fiddle: [55, 88],
  cello: [36, 72],
  clarinet: [52, 86],
  oboe: [60, 86],
  sax: [52, 81],
  tenor: [46, 76],
  trumpet: [55, 82],
  trombone: [40, 70],
  horn: [43, 77],
  bassoon: [36, 67],
  panflute: [60, 88],
  shakuhachi: [60, 86],
  harmonica: [55, 84],
  koto: [55, 86],
  sitar: [48, 79],
  banjo: [50, 81],
  brass: [45, 79],
  choir: [48, 81],
  strings: [40, 88],
  accordion: [52, 84],
  vibes: [53, 89],
  marimba: [48, 84],
  kalimba: [55, 84],
  bass: [28, 55],
  ebass: [28, 55],
  pbass: [28, 55],
  slap: [28, 55],
  contrabass: [28, 55],
  leadgtr: [52, 82],
  clean: [40, 82],
  nylon: [40, 79],
  steel: [40, 79],
  jazzgtr: [40, 79],
};
const STRUM = ["nylon", "steel", "clean", "jazzgtr", "muted", "banjo", "harp", "piano", "epiano"];
const GENRES =
  `Pop|96-124|maj|std|pop/four/hop|ebass/pbass,root/two/funk|piano/steel/epiano/clean,beat/strum/arp8/pad|sax,piano,flute,nylon,vibes,violin,clean,trumpet|pop|
Rock|108-144|maj/mix/min|power|rock/pop|pbass,drive|crunch,chug|leadgtr,rockorgan,harmonica,tenor|pop|r
Metal|136-180|phr/min|power|metal|pbass,drive|crunch,chug|leadgtr|minor|r
Jazz swing|100-176|dor/maj|brush|swing|bass,walk/two|piano/vibes/jazzgtr,jazz/stab/beat|sax,tenor,trumpet,vibes,clarinet,trombone,piano,jazzgtr|jazz|s7
Blues|72-120|mix|std/brush|pop/swing/train|bass/ebass,walk/root|piano/organ/jazzgtr,jazz/off/beat|harmonica,tenor,sax,trumpet,leadgtr|blues|sp
Bossa nova|112-140|maj/dor|brush|bossa|bass,bossa/two|nylon/epiano,bossa/strum|flute,sax,vibes,nylon,tenor,trombone|jazz|7
Salsa|150-190|min/dor|std|salsa|bass,latin|piano,stab/off|trumpet,flute,trombone,brass,marimba|minor/modal|
Reggae|66-92|maj/dor|std|reggae|ebass,reggae/root|muted/organ,off|organ,sax,trombone,trumpet,harmonica|pop/modal|
Funk|92-112|dor/mix|std|funk|slap,funk|muted,stab|brass,tenor,organ,clav,trumpet|modal|f7
Disco|110-128|min/maj|std|four|ebass/pbass,oct/funk|muted/clav/piano,off/stab|strings,brass,flute,sax,epiano|minor|P
R&B soul|64-92|maj/dor|std|hop|ebass,root/funk|epiano/piano,jazz/pad/arp8|sax,vibes,epiano,tenor,clean,flute|jazz|7P
Lo-fi hip hop|68-90|dor/min|brush|hop|bass,root/two|epiano/piano/nylon/jazzgtr,beat/jazz/arp8|vibes,nylon,flute,sax,marimba,kalimba|jazz/modal|s7
Synthwave|90-116|min/dor|~|four/pop/rock|~saw8,oct/drive|~brass/~pad,pad/stab|~wave,~pluck,sax|minor|e
House|118-128|min/dor|~|four/four2|~pluckbass,off/synco/funk|piano/epiano/~organ,stab/off|~pluck,~organ,sax,vibes|modal/minor|e7
Techno|126-138|phr/min|~|four2/four3|~rumble,roll/synco/off|~stab,stab/off/gate|~acid,~pluck,marimba|east/minor|e
Trance|134-142|min/dor|~|four/four3|~roll,roll/off|~saw,gate/pad|~lead,~pluck|minor|e
Drum and bass|168-178|min/dor|~|dnb/dnb2|~reese,long/synco|~pad,pad|~pluck,flute,epiano,sax|minor|e7
Dubstep|138-146|min/phr|~|half/half2|~wob,synco/funk/long|~pad,pad|~pluck,bells,strings|east/minor|e
Country|92-136|maj|std|train/pop|bass/ebass,two|steel,strum/beat|fiddle,banjo,steel,harmonica,clean|pop|p
Celtic folk|100-140|dor/mix|std|frame/train|bass,two/root|steel/harp,strum/arp8|fiddle,flute,accordion,panflute,violin|modal|
Classical|72-132|maj/min|std|none|cello/contrabass,two/root|piano/strings/harp/pizz,arp8/pad/beat|violin,flute,clarinet,piano,horn,oboe,bassoon|classic|P
Waltz|120-180|maj/min|brush|waltz|bass/cello,waltz|piano/strings/accordion/harp,waltz|violin,accordion,flute,clarinet,oboe,celesta|classic|w
Cinematic|110-140|min/phr|std|none|contrabass,long|strings,pad|horn|epic|c
Middle Eastern|84-124|phr|std|frame|bass,root/two|nylon/sitar,strum/arp8|clarinet,violin,oboe,flute,sitar|east|
East Asian|66-104|maj/lyd|std|frame/none|bass,two/long|harp/koto,arp8/beat|koto,flute,shakuhachi,panflute,kalimba|pop|p
Indian raga fusion|76-112|phr|std|frame|bass,long|sitar,arp8/strum|sitar,flute,violin,shakuhachi|east|
Chillout|52-70|lyd/dor|std|none|cello/contrabass,long|pad/strings/choir,pad|celesta,flute,harp,bells,panflute,horn|modal|m7P
Ambient|52-70|lyd/dor|std|none|cello/contrabass,long|pad/strings/choir,pad|celesta,flute,harp,bells,panflute,horn|modal|m7P
Calm piano|60-86|maj/min|std|none|bass/cello,long/two|piano,arp8/beat/pad|piano,violin,cello,oboe,flute|pop/classic|m
Night lounge|62-88|dor/maj|brush|swing|bass,two/root|epiano/piano/jazzgtr,jazz/beat|vibes,clarinet,sax,tenor,trumpet|jazz|ms7`.split(
    "\n",
  );

/** Genre names, menu genres apart from the ones played in game. */
export const genreNames = (menu: boolean) =>
  GENRES.filter((g) => g.split("|")[9]!.includes("m") === menu).map((g) => g.split("|")[0]!);

/** Rhythms for one bar, as onset steps, from sparse to busy. */
const CELLS = [
  [
    [0, 8],
    [0, 6, 8],
    [0, 4, 8],
    [0, 10, 12],
  ],
  [
    [0, 4, 6, 8, 12],
    [0, 3, 6, 8, 12],
    [0, 2, 4, 8],
    [2, 4, 8, 10, 12],
    [0, 6, 10, 12, 14],
  ],
  [
    [0, 2, 4, 6, 8, 12],
    [0, 3, 6, 10, 12, 14],
    [0, 2, 3, 4, 8, 10, 11, 12],
    [2, 3, 6, 8, 10, 14],
  ],
];
/** Melodic shapes in scale steps: mostly stepwise, a leap answered by steps back. */
const SHAPES = [
  [0, 1, 1, 1, -1, -1, 1, -1],
  [0, -1, -1, -1, 1, 1, -1, 1],
  [0, 2, -1, -1, 1, -1, -1, 1],
  [0, 3, -1, -1, -1, 1, 1, -1],
  [0, 0, 1, -1, 2, -1, -1, -1],
  [0, -2, 1, 1, 1, -1, -1, 0],
];

/** Composes a song of the genre; the same seed gives the same song. */
export function compose(genre: string, seed: number): Song {
  if (genre === "Ambient") return ambient(seed);
  if (genre === "Rock" || genre === "Metal") return rock(genre, seed);
  let s = seed;
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]!;
  const line = GENRES.find((g) => g.startsWith(genre + "|")) ?? GENRES[0]!;
  const [name, tempo, modes, kits, grooves, low, comp, leads, families, flags] = line.split(
    "|",
  ) as [string, string, string, string, string, string, string, string, string, string];
  const alt = (x: string) => pick(x.split("/"));
  const [from = 100, to = 120] = tempo.split("-").map(Number);
  const [bassInsts, bassKeys] = low.split(",") as [string, string];
  const bassInst = alt(bassInsts),
    bassKey = alt(bassKeys),
    groove = alt(grooves);
  const [compInsts, compKeys] = comp.split(",") as [string, string];
  const compInst = alt(compInsts),
    compKey = alt(compKeys);
  const mode = alt(modes),
    family = alt(families);
  const kit = alt(kits),
    scale = SCALE[mode]!;
  let lift = 0;
  const steps = flags.includes("w") ? 12 : 16;
  const key = Math.floor(rand() * 12);
  const notes: Note[] = [];
  let barStart = 0;
  const add = (
    inst: string,
    step: number,
    midi: number,
    len: number,
    vel: number,
    mod?: number,
  ) => {
    const late = flags.includes("s") && step % 4 === 2 ? 1 / 6 : 0;
    // The synth kit has one voice for each drum.
    if (inst === "~")
      inst =
        ({ 36: "~kick", 38: "~clap", 46: "~ohat", 49: "~boom" } as Record<number, string>)[midi] ??
        "~hat";
    const drum = inst === kit || inst === "taiko";
    notes.push({
      beat: (barStart + step) / 4 + late,
      inst,
      midi: drum ? midi : midi + lift,
      dur: len / 4,
      vel,
      mod,
    });
  };
  /** Pitch classes of a chord such as "5M", stacked from the scale. */
  const chordOf = (token: string) => {
    const degree = +token[0]! - 1;
    const size = flags.includes("7") ? 4 : 3;
    let tones = [0, 2, 4, 6].slice(0, size).map((i) => scale[(degree + i) % 7]!);
    const forced = { M: [0, 4, 7], m: [0, 3, 7], d: [0, 4, 7, 10] }[token[1] as "M" | "m" | "d"];
    if (forced) tones = forced.map((i) => (scale[degree]! + i) % 12);
    return tones.map((t) => (t + key) % 12);
  };
  const near = (pcs: number[], target: number) => {
    for (let d = 0; d < 12; d++) {
      if (pcs.includes((target + d) % 12)) return target + d;
      if (pcs.includes((target - d + 120) % 12)) return target - d;
    }
    return target;
  };
  const scalePcs = (flags.includes("p") ? [0, 1, 2, 4, 5].map((i) => scale[i]!) : scale).map(
    (t) => (t + key) % 12,
  );
  const stepBy = (from: number, count: number) => {
    let midi = from;
    for (let left = Math.abs(count); left > 0; midi += Math.sign(count))
      if (scalePcs.includes((midi + Math.sign(count) + 120) % 12)) left--;
    return midi;
  };
  /** A section's tune idea: two one-bar motifs, each a rhythm with a shape. */
  const idea = (busy: number) => {
    const bar = () => ({
      onsets: pick(CELLS[busy]!).filter((o) => o < steps),
      shape: pick(SHAPES),
    });
    return { a: bar(), b: bar() };
  };
  const calm = flags.includes("m");
  const progs = PROG[family]!.map((p) => pick(p.split("|")).split(" "));
  const [verses, choruses, bridges] = progs as [string[], string[], string[]];
  type Part = { chords: string[]; idea: ReturnType<typeof idea>; centre: number };
  const V: Part = {
    chords: verses,
    idea: idea(calm ? 0 : pick([0, 1, 1])),
    centre: pick([64, 67]),
  };
  const C: Part = { chords: choruses, idea: idea(calm ? 0 : pick([1, 2])), centre: pick([71, 74]) };
  const B: Part = { chords: bridges, idea: idea(pick([0, 1])), centre: 70 };
  const lead = pick(leads.split(","));
  const second = pick(
    leads
      .split(",")
      .filter((l) => l !== lead)
      .concat(lead),
  );
  const solos = leads.split(",").sort(() => rand() - 0.5);
  const order = pick(["aba", "aab", "abb"]);
  let prev = near(chordOf("1"), 67);

  const eachBar = (
    tokens: string[],
    bars: number,
    play: (bar: number, chord: number[], voices: number[], next: number[]) => void,
  ) => {
    for (let bar = 0; bar < bars; bar++) {
      const chord = chordOf(tokens[bar % tokens.length]!);
      const voices = chord.map((pc) => 55 + ((pc - 55 + 144) % 12));
      play(bar, chord, voices, chordOf(tokens[(bar + 1) % tokens.length]!));
      barStart += steps;
    }
  };
  const drums = (style: string, skip: string, fill: boolean, gain = 1) => {
    for (const entry of GROOVE[style]!.split(" ").filter(Boolean)) {
      const [voice, hits] = entry.split(":") as [string, string];
      if (skip.includes(voice)) continue;
      const synth = { k: "~kick", s: "~clap", c: "~clap", h: "~hat", o: "~ohat" }[voice as "k"];
      [...hits.slice(0, steps)].forEach((c, i) => {
        if (c !== "x" || (fill && i >= steps - 4)) return;
        const vel = (voice === "k" ? 0.8 : 0.55) * gain;
        add(kit === "~" ? (synth ?? "~hat") : kit, i, DRUM[voice]!, 2, vel);
      });
    }
    if (fill)
      [45, 48, 38, 38].forEach((m, i) =>
        add(kit === "~" ? "~clap" : kit, steps - 4 + i, m, 1, (0.4 + i * 0.1) * gain),
      );
  };
  const bass = (inst: string, pattern: string, chord: number[], next: number[]) => {
    const root = (inst[0] === "~" ? 33 : 36) + ((chord[0]! - (inst[0] === "~" ? 9 : 0) + 12) % 12);
    const to = 36 + next[0]!;
    let walk = root;
    [...BASS[pattern]!.slice(0, steps)].forEach((c, i, all) => {
      if (c === ".") return;
      if (c === "W") walk = near(chord.concat(scalePcs), walk + (to > root ? 3 : -3));
      const midi = { R: root, F: root + 7, O: root + 12, A: to - 1, W: walk }[c as "R"];
      const len = pattern === "long" ? steps : all[i + 1] === "R" ? 0.85 : 2.4;
      add(
        inst === "~wob" ? pick(["~wob", "~wob", "~growl", "~yoi", "~screech"]) : inst,
        i,
        midi,
        len,
        0.8,
        pick([2.33, 4.67, 7, 9.33]),
      );
    });
  };
  const chordsBar = (inst: string, pattern: string, voices: number[], gain = 1) => {
    let turn = 0;
    const line = COMP[pattern]!.slice(0, steps);
    for (let i = 0; i < steps; i++) {
      if (line[i] === ".") continue;
      let end = i + 1;
      while (end < steps && line[end] === ".") end++;
      if (line[i] === "a") {
        const up = [...voices].sort((x, y) => x - y);
        up.push(up[0]! + 12);
        add(inst, i, up[[0, 2, 1, 3, 2, 3, 1, 2][turn++ % 8]! % up.length]!, 4, 0.5 * gain);
      } else
        voices.forEach((v, k) =>
          add(
            inst,
            i + (STRUM.includes(inst) ? k * 0.14 : 0),
            v,
            end - i,
            (pattern === "pad" ? 0.35 : 0.45) * gain,
          ),
        );
    }
  };
  /** Phrases of four bars: three motif bars, then a bar that comes to rest on a chord tone. */
  const tune = (inst: string, part: Part, bar: number, bars: number, chord: number[], vel = 1) => {
    if (bar % 4 === 3) {
      const target = near(bar === bars - 1 ? [chord[0]!] : chord.slice(1), prev);
      add(inst, 0, stepBy(target, 1), 4, 0.8 * vel);
      add(inst, 4, target, steps - 8, 0.9 * vel);
      prev = target;
      return;
    }
    const motif = order[bar % 4] === "b" ? part.idea.b : part.idea.a;
    const flip = bar % 8 === 6 ? -1 : 1;
    motif.onsets.forEach((onset, i) => {
      let midi = stepBy(prev, motif.shape[i % 8]! * flip);
      if (onset % 8 === 0) midi = near(chord, i ? midi : prev);
      if (midi > part.centre + 8) midi -= 12;
      if (midi < part.centre - 8) midi += 12;
      const length = (motif.onsets[i + 1] ?? steps) - onset;
      add(inst, onset, midi, length, (onset % 4 === 0 ? 0.9 : 0.72) * vel);
      prev = midi;
    });
  };

  if (flags.includes("c")) {
    // Film score: a quiet pulse grows through ostinato and theme to two climaxes.
    const cells = [
      [0, 0, 7, 0, 12, 0, 7, 0],
      [0, 7, 12, 7, 0, 7, 10, 7],
      [0, 0, 12, 0, 0, 12, 0, 7],
    ];
    const cell = pick(cells);
    const war = pick(["x..x..x.x..x..x.", "x.....x.x.....xx", "x..xx.x.x..xx.xx"]);
    const shape = pick(["I O T U K Q K", "O T U K Q T K", "I T O U K Q K"]);
    let climax = 0;
    for (const kind of shape.split(" ")) {
      const big = kind === "K",
        quiet = kind === "I" || kind === "Q";
      if (big) lift = climax++ ? 2 : 0;
      eachBar(
        kind === "Q" ? B.chords : big || kind === "U" ? C.chords : V.chords,
        8,
        (bar, chord, voices) => {
          const low = 36 + chord[0]!;
          add("contrabass", 0, low, steps, quiet ? 0.5 : 0.9);
          add("choir", 0, voices[0]!, steps, kind === "I" ? 0.3 : 0);
          if (big || kind === "U")
            for (const v of voices) add("choir", 0, v + (big ? 12 : 0), steps, 0.7);
          if (!quiet)
            for (let i = 0; i < 16; i++) {
              const midi = low + 12 + cell[i % 8]!;
              add("cello", i, midi, 0.9, i % 8 === 0 || i % 8 === 3 || i % 8 === 6 ? 0.9 : 0.5);
              if (kind !== "O") add("violin", i, midi + 12, 0.9, i % 4 === 0 ? 0.6 : 0.35);
            }
          else
            chordsBar(
              kind === "Q" ? "piano" : "strings",
              kind === "Q" ? "arp8" : "pad",
              voices,
              0.7,
            );
          if (kind === "I" && bar % 2 === 0) add("timpani", 0, low, 8, 0.5);
          if (kind === "Q") tune("cello", B, bar, 8, chord, 0.8);
          if (kind === "T" || kind === "U") tune("horn", C, bar, 8, chord);
          if (kind === "T" || kind === "U" || big)
            [...war].forEach((c, i) => {
              if (c === "x") add("taiko", i, 40, 3, big ? 1 : 0.6);
            });
          if (big) {
            const from = notes.length;
            tune("trumpet", C, bar, 8, chord);
            for (const n of notes.slice(from))
              notes.push(
                { ...n, inst: "horn", midi: n.midi - 12 },
                { ...n, inst: "violin", midi: n.midi > 79 ? n.midi : n.midi + 12, vel: 0.5 },
              );
            for (const v of voices) add("trombone", 0, v - 12, 6, 0.8);
            add("timpani", 0, low, 6, 1);
            if (bar % 4 === 0) add(kit, 0, 49, 8, 0.6);
            if (bar % 2 === 0) add("bells", 0, voices[0]! + 12, 8, 0.4);
          }
          if (bar === 7 && !quiet)
            for (let i = 8; i < 16; i++) add("timpani", i, low, 1, 0.3 + (i - 8) * 0.09);
        },
      );
    }
  } else if (flags.includes("r") || flags.includes("f")) {
    // Riff genres: the song stands on repeating guitar and bass figures.
    const funk = flags.includes("f"),
      metal = name === "Metal";
    const base = 40 + ((chordOf("1")[0]! + 8) % 12);
    const cells = funk
      ? ["x..x", "..xx", "x.x.", "...x", "x...", ".x.x"]
      : metal
        ? ["x.xx", "xx.x", "xxxx", "x.x.", "x..x"]
        : ["x.x.", "x...", "..x.", "x.xx"];
    const degrees = funk
      ? [0, 0, 12, 10, 7, 5, 3]
      : mode === "phr"
        ? [0, 0, 1, 3, 5, 6, 7]
        : [0, 0, 3, 5, 7, 8, 10];
    const beatOf = () => {
      const semi = pick(degrees);
      return [...pick(cells)].flatMap((c, i) =>
        c === "x" ? [{ i, semi: i ? pick([0, semi]) : semi, hit: i === 0 && semi !== 0 }] : [],
      );
    };
    const riff = () => {
      const a = beatOf(),
        b = beatOf(),
        c = beatOf(),
        d = beatOf();
      return [
        [a, b, a, c],
        [a, b, d, c],
      ];
    };
    const riffA = riff(),
      riffB = riff();
    const figure = (r: ReturnType<typeof riff>, bar: number) =>
      r[bar % 2]!.forEach((beat, at) =>
        beat.forEach((n) => {
          const step = at * 4 + n.i,
            midi = base + n.semi;
          if (funk) {
            add("slap", step, midi - 12 + (n.i === 2 ? 12 : 0), n.i ? 0.7 : 1.6, 0.9);
            if (n.i % 2) add("muted", step, midi + 12, 0.5, 0.5);
          } else {
            for (const up of n.hit ? [0, 7, 12] : [0, 7])
              add("crunch", step, midi + up, n.hit ? 2.5 : 0.7, n.hit ? 0.9 : 0.65);
            add("pbass", step, midi - 12, n.hit ? 2 : 0.9, 0.85);
          }
        }),
      );
    const form = pick(["I V V C V C B S C", "I V C V C S B C C", "I C V C B V S C"]);
    const soloist = funk
      ? "tenor"
      : metal
        ? "leadgtr"
        : pick(["leadgtr", "rockorgan", "harmonica"]);
    let verseNo = 0;
    for (const kind of form.split(" ")) {
      if (kind === "V") verseNo++;
      const chords = kind === "C" ? C.chords : kind === "B" ? B.chords : V.chords;
      eachBar(chords, kind === "I" ? 4 : 8, (bar, chord, voices) => {
        const root = 40 + ((chord[0]! + 8) % 12);
        if (kind === "I") {
          figure(riffA, bar);
          if (bar >= 2) drums(groove, "", bar === 3);
          return;
        }
        drums(kind === "B" ? "half" : groove, "", bar === 7);
        if (funk) for (const i of [3, 7, 9, 15]) if (rand() < 0.6) add(kit, i, 38, 1, 0.16);
        if (kind === "C") {
          if (bar === 0) add(kit, 0, 49, 8, 0.6);
          if (funk) {
            figure(riffB, bar);
            tune("brass", C, bar, 8, chord);
            for (const v of voices) add("organ", 0, v, steps, 0.3);
          } else {
            for (let i = 0; i < 16; i += 2) {
              const open = i % 8 === 0;
              for (const up of [0, 7, 12])
                add("crunch", i, root + up, open ? 5.5 : 1, open ? 0.85 : 0.55);
              add("pbass", i, root - 12, 1.8, 0.85);
              if (metal) add(kit, i + 1, 36, 1, 0.6);
            }
            tune("leadgtr", C, bar, 8, chord);
            if (metal) for (const v of voices) add("choir", 0, v, steps, 0.3);
          }
          return;
        }
        figure(kind === "B" ? riffB : riffA, bar);
        if (kind === "B")
          for (const v of voices) add(funk ? "epiano" : "strings", 0, v, steps, 0.35);
        if (kind === "V" && verseNo > 1)
          tune(solos[verseNo % solos.length]!, V, bar, 8, chord, 0.8);
        if (kind === "S") {
          const len = bar % 4 < 2 ? 2 : 1;
          for (let i = 0; i < (bar % 4 === 3 ? 8 : 16); i += len) {
            prev = stepBy(prev, pick([1, 1, -1, -1, 2, -2]));
            if (prev > 79) prev -= 12;
            if (prev < 60) prev += 12;
            add(soloist, i, prev, len, i % 4 ? 0.7 : 0.9);
          }
        }
      });
    }
  } else {
    const form = pick([
      "V C V C B C",
      "V V C V C B C",
      "C V C B V C C",
      "V C B V C",
      "V V C B C C",
    ]);
    const introKind = pick(["chords", "drums", "groove", "teaser", "swell", "riff"]);
    const introBars = introKind === "drums" ? 2 : introKind === "riff" ? 8 : 4;
    eachBar(V.chords, introBars, (bar, chord, voices, next) => {
      if (introKind === "drums" && groove !== "none") drums(groove, "", bar === 1);
      else if (introKind === "swell") chordsBar("pad", "pad", voices, 0.4 + bar * 0.2);
      else chordsBar(compInst, compKey, voices);
      if (introKind === "groove" || (introKind === "riff" && bar > 3)) {
        bass(bassInst, bassKey, chord, next);
        drums(groove, "s", bar === introBars - 1);
      }
      if (introKind === "teaser") tune(second, C, bar, 4, chord, 0.7);
    });
    const counter = pick(
      kit === "~"
        ? ["~pad", "~pluck", "strings"]
        : ["cello", "horn", "strings", "vibes", "oboe", "clarinet", "choir", "tenor", "epiano"],
    );
    let verseNo = 0,
      chorusNo = 0;
    const kinds = form.split(" ");
    kinds.forEach((kind, at) => {
      const part = kind === "V" ? V : kind === "C" ? C : B;
      if (kind === "V") verseNo++;
      if (kind === "C") chorusNo++;
      if (at === kinds.length - 1 && rand() < 0.45) lift = 2;
      const thin = kind === "V" && rand() < 0.4;
      const verseComp =
        verseNo > 1 && compKey !== "waltz" ? pick([compKey, "arp8", "beat"]) : compKey;
      const voice =
        solos[
          (kind === "C" ? (chorusNo > 2 ? 1 : 0) : verseNo + (kind === "B" ? 2 : 0)) % solos.length
        ]!;
      const bars = part.chords.length === 12 ? 12 : steps === 12 ? 16 : 8;
      eachBar(part.chords, bars, (bar, chord, voices, next) => {
        if (!thin || bar >= bars / 2)
          chordsBar(compInst, kind === "V" ? verseComp : compKey, voices);
        if (flags.includes("P") && kind !== "V")
          for (const v of voices) add("strings", 0, v + 12, steps, 0.25);
        bass(bassInst, kind === "B" ? "long" : bassKey, chord, next);
        drums(groove, kind === "B" ? "k" : "", bar === bars - 1 && !calm && groove !== "waltz");
        if (bar === 0 && kind === "C" && groove !== "none") add(kit, 0, 49, 8, 0.5);
        if (chorusNo > 1 && kind === "C" && !calm && steps === 16)
          for (let i = 2; i < 16; i += 4) add(kit, i, 70, 1, 0.3);
        const mark = notes.length;
        tune(voice, part, bar, bars, chord);
        if (!calm) {
          if (kind === "C") {
            add(counter, 0, near(chord.slice(1, 2), 60), steps, 0.35);
            if (chorusNo > 1 && bar % 4 !== 3)
              for (const n of notes.slice(mark))
                notes.push({
                  ...n,
                  inst: second,
                  midi: stepBy(n.midi - lift, -2) + lift,
                  vel: n.vel * 0.45,
                });
          } else if (bar % 4 === 1) add(counter, 8, near(chord, 64), 6, 0.35);
          if (steps === 16 && verseNo > 1 && kind === "V")
            for (let i = 0; i < 16; i += 2) add(kit, i, 70, 1, i % 4 ? 0.25 : 0.15);
          if (steps === 16 && kind === "V" && bar === bars - 1 && kinds[at + 1] === "C")
            for (let i = 8; i < 16; i++) add(kit, i, 38, 1, 0.15 + (i - 8) * 0.06);
        }
        if (kind === "C" && bar % 2 === 0)
          add(chorusNo > 1 ? "strings" : "pad", 0, near(chord.slice(1), 64), steps * 2, 0.3);
      });
    });
  }
  // A real ending: the home chord, held.
  eachBar(["1"], 1, (_bar, chord, voices) => {
    const home = [0, 7, 12].map((i) => 40 + ((chord[0]! + 8) % 12) + i);
    for (const v of compInst === "crunch" ? home : voices) add(compInst, 0, v, steps, 0.6);
    add(flags.includes("c") ? "choir" : "strings", 0, voices[0]! + 12, steps, 0.4);
    add(bassInst, 0, 36 + chord[0]!, steps, 0.8);
    if (groove !== "none" || flags.includes("c")) add(kit === "~" ? "~boom" : kit, 0, 49, 16, 0.6);
  });
  // Every part stays inside its instrument's range, moving by octaves where needed.
  for (const n of notes) {
    const range = RANGE[n.inst];
    if (!range) continue;
    while (n.midi < range[0]) n.midi += 12;
    while (n.midi > range[1]) n.midi -= 12;
  }
  notes.sort((a, b) => a.beat - b.beat);
  return {
    name: `${name} #${seed}`,
    genre: name,
    menu: calm,
    bpm: Math.round(from + rand() * (to - from)),
    beats: steps / 4,
    notes,
    total: barStart / 4,
  };
}
