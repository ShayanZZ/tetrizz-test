/** Music and menu sounds: generated songs on recorded instruments and synths. */
import { ac, engineState } from "../engine/engine";
import { game } from "../game/state";
import { applyStatic } from "../i18n";
import { compose, genreNames, type Note, type Song } from "./compose";
import { synthVoice } from "./synth";

/** Volume and stereo position of each instrument. */
const MIX: Record<string, [number, number]> = {
  pchord: [0.36, -0.7],
  pchordR: [0.36, 0.7],
  chug: [0.45, -0.7],
  chugR: [0.45, 0.7],
  rockkit: [0.6, 0],
  piano: [0.5, 0.0],
  epiano: [0.4, 0.0],
  clav: [0.25, 0.0],
  vibes: [0.35, 0.1],
  marimba: [0.4, -0.1],
  celesta: [0.4, 0.3],
  bells: [0.25, 0.0],
  kalimba: [0.4, 0.2],
  harp: [0.4, 0.2],
  nylon: [0.45, 0.2],
  steel: [0.35, 0.2],
  jazzgtr: [0.45, -0.2],
  clean: [0.35, 0.2],
  muted: [0.35, 0.3],
  ebass: [0.55, 0.0],
  pbass: [0.55, 0.0],
  slap: [0.45, 0.0],
  bass: [0.6, 0.0],
  contrabass: [0.4, 0.2],
  violin: [0.25, 0.3],
  fiddle: [0.25, 0.2],
  cello: [0.35, -0.3],
  strings: [0.2, -0.25],
  pizz: [0.35, -0.2],
  choir: [0.2, 0.0],
  trumpet: [0.25, 0.2],
  trombone: [0.28, -0.35],
  horn: [0.32, -0.2],
  brass: [0.22, -0.2],
  sax: [0.28, 0.1],
  tenor: [0.3, -0.1],
  oboe: [0.25, 0.2],
  bassoon: [0.3, -0.2],
  clarinet: [0.3, -0.15],
  flute: [0.32, 0.25],
  panflute: [0.3, 0.2],
  shakuhachi: [0.3, 0.15],
  harmonica: [0.25, 0.1],
  accordion: [0.22, -0.1],
  organ: [0.2, 0.0],
  rockorgan: [0.18, 0.2],
  sitar: [0.35, -0.1],
  koto: [0.4, 0.2],
  banjo: [0.3, -0.3],
  pad: [0.16, 0.0],
  timpani: [0.6, 0.0],
  taiko: [0.75, 0.0],
  crunch: [0.5, 0.25],
  leadgtr: [0.45, -0.15],
  std: [0.55, 0.0],
  power: [0.5, 0.0],
  brush: [0.6, 0.0],
  tr808: [0.45, 0.0],
};
/** Instruments that hold a note for as long as it is written. */
const HELD = [
  "strings",
  "pad",
  "cello",
  "flute",
  "clarinet",
  "sax",
  "tenor",
  "trumpet",
  "brass",
  "organ",
  "rockorgan",
  "accordion",
  "fiddle",
  "violin",
  "horn",
  "choir",
  "trombone",
  "contrabass",
  "oboe",
  "bassoon",
  "panflute",
  "shakuhachi",
  "harmonica",
];
const VIBRATO = [
  "strings",
  "cello",
  "flute",
  "sax",
  "tenor",
  "trumpet",
  "fiddle",
  "violin",
  "oboe",
  "panflute",
  "shakuhachi",
  "harmonica",
  "leadgtr",
  "clarinet",
];
/** The distorted guitars are the clean recordings played through an amplifier. */
const ALIAS: Record<string, string> = {
  pchordR: "pchord",
  chugR: "chug",
  rockkit: "power",
  fiddle: "violin",
  tenor: "sax",
  rockorgan: "organ",
  pbass: "ebass",
  crunch: "clean",
};
type Chan = {
  piece: Song;
  next: number;
  pos: number;
  last: number;
  bus: GainNode;
  pump: GainNode;
  beat?: number;
  hat?: string | undefined;
};

const bank: Partial<Record<string, [number, AudioBuffer][]>> = {};
let reverb: AudioNode | null = null;
/** Decodes the instruments and builds the room they play in. */
async function load(a: AudioContext, out: GainNode) {
  const room = a.createConvolver(),
    wet = a.createGain();
  const ir = a.createBuffer(2, a.sampleRate * 2.2, a.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = ir.getChannelData(c);
    for (let i = 0; i < data.length; i++)
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.5;
  }
  room.buffer = ir;
  wet.gain.value = 0.3;
  room.connect(wet).connect(out);
  reverb = room;
  const samples = (await import("./samples.json")).default as unknown as Record<
    string,
    Record<string, string>
  >;
  await Promise.all(
    Object.keys(samples)
      .filter((key) => key !== "license")
      .map(async (inst) => {
        const decoded = await Promise.all(
          Object.entries(samples[inst]!).map(async ([midi, text]) => {
            const bytes = Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0));
            return [+midi, await a.decodeAudioData(bytes.buffer)] as [number, AudioBuffer];
          }),
        );
        if (HELD.includes(inst)) decoded.forEach(([, b]) => seamless(b));
        for (const [, b] of decoded) {
          const i = b.getChannelData(0).findIndex((v) => Math.abs(v) > 0.004);
          skips.set(b, Math.min(0.06, Math.max(0, i) / b.sampleRate));
        }
        bank[inst] = decoded;
      }),
  );
  ready = true;
}

let ready = false;
/** The silence an mp3 encoder leaves before each recording, skipped so parts stay in time. */
const skips = new Map<AudioBuffer, number>();
/** Lets a held recording loop without a seam by crossfading into the loop's start. */
function seamless(b: AudioBuffer) {
  const data = b.getChannelData(0),
    r = b.sampleRate;
  const from = Math.floor(1.2 * r),
    to = Math.floor(2.5 * r),
    fade = Math.floor(0.5 * r);
  for (let i = 0; i < fade; i++) {
    const angle = ((i / fade) * Math.PI) / 2;
    data[to - fade + i] =
      data[to - fade + i]! * Math.cos(angle) + data[from - fade + i]! * Math.sin(angle);
  }
}

/** Plays one note from the nearest recording, or from a synth voice. */
function sound(
  out: AudioNode,
  inst: string,
  midi: number,
  at: number,
  dur: number,
  vel: number,
  mod?: number,
) {
  if (inst.startsWith("~")) {
    synthVoice(out, engineState.noiseBuf as unknown as AudioBuffer, inst, midi, at, dur, vel, mod);
    return;
  }
  const keys = bank[ALIAS[inst] ?? inst];
  if (!keys) return;
  const [key, buffer] = keys.reduce((best, k) =>
    Math.abs(k[0] - midi) < Math.abs(best[0] - midi) ? k : best,
  );
  const a = out.context as AudioContext;
  const [volume, side] = MIX[inst] ?? [0.3, 0];
  const source = a.createBufferSource(),
    tone = a.createBiquadFilter();
  const gain = a.createGain(),
    pan = a.createStereoPanner();
  const end = at + dur,
    held = HELD.includes(inst);
  source.buffer = buffer;
  source.playbackRate.value = 2 ** ((midi - key) / 12);
  if (held) {
    source.loop = true;
    source.loopStart = 1.2;
    source.loopEnd = 2.5;
  }
  // Softer notes are also darker, as on a real instrument.
  tone.type = "lowpass";
  tone.frequency.value = 1200 + 14000 * Math.min(1, vel) ** 2;
  pan.pan.value = side;
  gain.gain.setValueAtTime(volume * vel, at);
  gain.gain.setTargetAtTime(0, end, held ? 0.12 : 0.22);
  // Players add vibrato to a long note once it has settled.
  if (VIBRATO.includes(inst) && dur > 0.45) {
    const lfo = a.createOscillator(),
      depth = a.createGain();
    lfo.frequency.value = 5.3;
    depth.gain.setValueAtTime(0, at + 0.25);
    depth.gain.linearRampToValueAtTime(13, at + 0.6);
    lfo.connect(depth).connect(source.detune);
    lfo.start(at);
    lfo.stop(end + 0.8);
  }
  source.connect(tone).connect(gain).connect(pan).connect(out);
  source.start(at, skips.get(buffer) ?? 0);
  source.stop(end + 0.9);
}

/** The shared finishing chain: rumble filter, tone shaping and gentle compression. */
function master(a: AudioContext): AudioNode {
  const cut = a.createBiquadFilter(),
    low = a.createBiquadFilter(),
    air = a.createBiquadFilter();
  const glue = a.createDynamicsCompressor(),
    makeup = a.createGain();
  cut.type = "highpass";
  cut.frequency.value = 30;
  low.type = "lowshelf";
  low.frequency.value = 120;
  low.gain.value = 3;
  air.type = "highshelf";
  air.frequency.value = 6500;
  air.gain.value = 4;
  glue.threshold.value = -26;
  glue.ratio.value = 3.5;
  glue.attack.value = 0.012;
  glue.release.value = 0.2;
  makeup.gain.value = 1.4;
  cut.connect(low).connect(air).connect(glue).connect(makeup).connect(a.destination);
  return cut;
}

const cfg = { off: [] as string[], background: false };
try {
  Object.assign(cfg, JSON.parse(localStorage.getItem("tetrizz_music") || "{}"));
} catch {
  /* storage unavailable: keep the defaults */
}
const save = () => {
  try {
    localStorage.setItem("tetrizz_music", JSON.stringify(cfg));
  } catch {
    /* storage unavailable */
  }
};

type Scene = "menu" | "game";
let level: GainNode | null = null;
let chan: Chan | null = null;
let preview: Song | null = null;
let speed = 1,
  last = "",
  lastMs = 0;
/** When the next song may start, and how long it takes to fade in. */
let startAt = 0,
  fadeIn = 1.5;
const songs: Record<Scene, Song | null> = { menu: null, game: null };
const lastGenre: Record<Scene, string> = { menu: "", game: "" };

/** Composes from a selected genre, avoiding the one just heard; null when none is selected. */
function nextSong(scene: Scene): Song | null {
  const list = genreNames(scene === "menu").filter((g) => !cfg.off.includes(g));
  const others = list.filter((g) => g !== lastGenre[scene]);
  const pool = others.length ? others : list;
  if (!pool.length) return null;
  lastGenre[scene] = pool[Math.floor(Math.random() * pool.length)]!;
  return compose(lastGenre[scene], 1 + Math.floor(Math.random() * 99999));
}

function start(a: AudioContext, piece: Song): Chan {
  const bus = a.createGain(),
    pump = a.createGain();
  bus.gain.setValueAtTime(0, a.currentTime);
  bus.gain.linearRampToValueAtTime(1, a.currentTime + fadeIn);
  pump.connect(bus);
  bus.connect(level!);
  bus.connect(reverb!);
  const kit = piece.notes.find((n) =>
    /^(std|power|brush|tr808|rockkit|~kick|~hardkick|~softkick)$/.test(n.inst),
  )?.inst;
  return {
    hat: kit?.startsWith("~") ? "~hat" : kit,
    piece,
    next: 0,
    pos: -0.2,
    last: a.currentTime,
    bus,
    pump,
  };
}
/** Fades the song out, then holds off the next one for a moment of quiet. */
function change(now: number, out: number, gap: number, next: number) {
  if (chan) {
    const { bus, pump, piece } = chan;
    for (const scene of ["menu", "game"] as const) if (songs[scene] === piece) songs[scene] = null;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0, now + out);
    setTimeout(() => [pump, bus].forEach((n) => n.disconnect()), (out + 2) * 1000);
    chan = null;
  }
  startAt = now + out + gap;
  fadeIn = next;
}

function tick() {
  const state = game.state;
  const playing = state === "playing" || state === "countdown";
  const a = level?.context as AudioContext | undefined;
  const now = a?.currentTime ?? 0;
  if (state !== last) {
    if (state === "paused" || (state === "countdown" && last !== "paused"))
      songs.menu = songs.game = null;
    if (state === "countdown") lastMs = 0;
    if (playing) preview = null;
    // Game over keeps a few seconds of quiet before the menu music returns.
    if (state === "over") {
      songs.menu = songs.game = null;
      change(now, 1.5, 3, 2.5);
    } else if (state === "paused") change(now, 0.6, 0.4, 1.5);
    else if (playing && last !== "playing" && last !== "countdown") change(now, 0.9, 0.5, 1.2);
    else if (!playing && (last === "playing" || last === "countdown")) change(now, 1, 0.8, 2);
    last = state;
  }
  if (state === "playing") {
    if (game.playMs < lastMs) {
      songs.game = null;
      change(now, 0.6, 0.5, 1.2);
    }
    lastMs = game.playMs;
  }
  if (playing) dialog.hidden = true;
  if (!level || !a) return;
  const silent = game.muted || (!cfg.background && (document.hidden || !document.hasFocus()));
  // Music sits under the sound effects.
  const volume = silent ? 0 : 0.3 * (game.musicVolume / 100);
  level.gain.setTargetAtTime(volume, now, 0.08);
  if (silent || !game.musicVolume || a.state !== "running" || !ready) return;
  const scene: Scene = playing ? "game" : "menu";
  const piece = preview ?? (songs[scene] ??= nextSong(scene));
  if (chan && chan.piece !== piece)
    change(now, preview ? 0.3 : 1, preview ? 0 : 0.5, preview ? 0.3 : 1.5);
  if (!piece || now < startAt) return;
  if (!chan) {
    chan = start(a, piece);
    if (!dialog.hidden) showNow();
  }
  // Tempo follows gravity: as written at level 1, half as fast again from about level 9.
  const heat = playing ? Math.max(0, Math.min(1, Math.log10(1000 / Math.max(game.gravMs, 1)))) : 0;
  speed += ((piece.menu ? 1 : 1 + 0.5 * heat) - speed) * 0.04;
  const seconds = 60 / (piece.bpm * (piece.menu ? 1 : speed));
  // A background tab runs timers about once a second, so plan further ahead there.
  const ahead = document.hidden ? 1.6 : 0.15;
  chan.pos += Math.min(document.hidden ? 2 : 0.1, now - chan.last) / seconds;
  chan.last = now;
  for (;;) {
    const note: Note | undefined = piece.notes[chan.next];
    if (!note || note.beat > chan.pos + ahead / seconds) break;
    chan.next++;
    const at = now + Math.max(0, note.beat - chan.pos) * seconds;
    const synth = note.inst.startsWith("~");
    const human = synth ? 0 : Math.random() * 0.012;
    const accent = note.beat % piece.beats === 0 ? 1.08 : 0.94;
    if (note.inst.endsWith("kick")) {
      // The other synths duck under each kick, the pumping of club music.
      chan.pump.gain.setValueAtTime(0.25, at);
      chan.pump.gain.linearRampToValueAtTime(1, at + seconds * 0.6);
    }
    const drum = /kick|snare|clap|hat|crackle|riser|boom/.test(note.inst);
    const out = synth && !drum ? chan.pump : chan.bus;
    sound(out, note.inst, note.midi, at + human, note.dur * seconds, note.vel * accent, note.mod);
    // Faster play also brings in a driving off-beat tick.
    if (
      heat > 0.45 &&
      !piece.menu &&
      note.beat % 1 === 0 &&
      note.beat !== chan.beat &&
      (chan.beat = note.beat) >= 0
    )
      if (chan.hat) sound(chan.bus, chan.hat, 42, at + seconds / 2, 0.05, 0.35 * heat);
  }
  if (piece && chan.next >= piece.notes.length && chan.pos > piece.total + 0.5) {
    if (preview) preview = compose(preview.genre, 1 + Math.floor(Math.random() * 99999));
    else songs[scene] = null;
    change(now, 1.5, 1, 1.5);
  }
}

/** The glass sounds of the menus: a tap, a falling pair for going back, a tick for moving. */
let soundedAt = 0;
function menuSound(kind: "press" | "back" | "move") {
  // One press can click several buttons in code; it should still sound once.
  if (!level || game.muted || game.volume <= 0 || performance.now() - soundedAt < 150) return;
  if (kind !== "move") soundedAt = performance.now();
  const a = level.context,
    at = a.currentTime;
  const tones: [number, number, number][] =
    kind === "press"
      ? [
          [1175, 0, 0.065],
          [2350, 0, 0.01],
        ]
      : kind === "back"
        ? [
            [1320, 0, 0.07],
            [884, 0.06, 0.07],
          ]
        : [[1320, 0, 0.035]];
  for (const [hz, delay, vol] of tones) {
    const o = a.createOscillator(),
      g = a.createGain(),
      from = at + delay;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, from);
    g.gain.linearRampToValueAtTime(vol * (game.volume / 100), from + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, from + 0.08);
    o.connect(g).connect(engineState.masterGain as unknown as GainNode);
    o.start(from);
    o.stop(from + 0.12);
  }
}

/** The genre picker's groups; the calm group plays in the menus and on pause. */
const GROUPS: [string, string[]][] = [
  ['<span data-i18n="music.calm"></span>', genreNames(true)],
  [
    '<span data-i18n="music.electronic"></span>',
    [
      "Synthwave",
      "House",
      "Techno",
      "Trance",
      "Drum and bass",
      "Dubstep",
      "Disco",
      "Lo-fi hip hop",
    ],
  ],
  [
    '<span data-i18n="music.band"></span>',
    ["Pop", "Rock", "Metal", "Funk", "R&B soul", "Reggae", "Country", "Jazz swing", "Blues"],
  ],
  [
    '<span data-i18n="music.world"></span>',
    ["Bossa nova", "Salsa", "Celtic folk", "Middle Eastern", "East Asian", "Indian raga fusion"],
  ],
  ['<span data-i18n="music.film"></span>', ["Classical", "Waltz", "Cinematic"]],
];
const dialog = document.createElement("div");
dialog.className = "mu-dialog";
dialog.hidden = true;

function showNow() {
  const name = dialog.querySelector(".mu-now b");
  if (name) name.textContent = chan?.piece.name ?? "…";
}
function render() {
  const item = (g: string) => {
    const on = !cfg.off.includes(g);
    return `<div class="mu-item"><button type="button" class="grp-reset mu-pick" data-genre="${g}" role="checkbox" aria-checked="${on}">${g}</button><button type="button" class="mu-play" data-play="${g}" aria-label="${g}">▶</button></div>`;
  };
  const groups = GROUPS.map(
    ([label, names], i) =>
      `<div class="grp-title">${label}<button type="button" class="grp-reset" data-group="${i}" data-i18n="music.toggle"></button></div><div class="mu-grid">${names.map(item).join("")}</div>`,
  );
  const scroll = dialog.querySelector(".mu-list")?.scrollTop ?? 0;
  dialog.innerHTML = `<div class="mu-box" role="dialog" aria-modal="true"><div class="mu-top"><div><h2 data-i18n="options.musicGenres"></h2><div class="mu-now" data-i18n="music.about"></div><div class="mu-now"><span data-i18n="music.now"></span> <b></b></div></div><button type="button" class="mu-done" data-close data-i18n="music.done"></button></div><div class="mu-list">${groups.join("")}</div></div>`;
  applyStatic(dialog);
  showNow();
  dialog.querySelector(".mu-list")!.scrollTop = scroll;
}
function closeDialog() {
  dialog.hidden = true;
  preview = null;
}
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) closeDialog();
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  const { play, genre, group } = b.dataset;
  if (play) preview = compose(play, 1 + Math.floor(Math.random() * 99999));
  else if ("close" in b.dataset) closeDialog();
  else {
    const names = genre ? [genre] : (GROUPS[+(group ?? 0)]?.[1] ?? []);
    const allOn = names.every((g) => !cfg.off.includes(g));
    cfg.off = cfg.off.filter((g) => !names.includes(g));
    if (allOn) cfg.off.push(...names);
    // Drop a waiting or playing song of a genre that has just been turned off.
    for (const scene of ["menu", "game"] as const)
      if (songs[scene] && cfg.off.includes(songs[scene].genre)) songs[scene] = null;
    save();
    render();
  }
});
document.addEventListener(
  "keydown",
  (e) => {
    if (dialog.hidden || e.key !== "Escape") return;
    e.stopPropagation();
    closeDialog();
  },
  true,
);
document.body.append(dialog);

/** The Settings controls for music: its own volume and whether it plays in the background. */
function syncSettings() {
  const all = GROUPS.flatMap(([, names]) => names);
  const on = all.filter((g) => !cfg.off.includes(g)).length;
  document
    .querySelectorAll("[data-mugenres]")
    .forEach((b) => (b.textContent = `${on} / ${all.length}`));
  document.querySelectorAll<HTMLInputElement>(".mu-slider").forEach((s) => {
    s.value = String(game.musicVolume);
    s.style.setProperty("--fill", game.musicVolume + "%");
  });
  document.querySelectorAll(".mu-val").forEach((b) => (b.textContent = String(game.musicVolume)));
  document
    .querySelectorAll("[data-mubg]")
    .forEach((b) => (b.textContent = cfg.background ? "ON" : "OFF"));
}
document.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  if (!el.classList.contains("mu-slider")) return;
  game.musicVolume = Math.max(0, Math.min(100, +el.value));
  syncSettings();
});
document.addEventListener("click", (e) => {
  if ((e.target as Element).closest?.("[data-mugenres]")) {
    render();
    dialog.hidden = false;
  }
  if ((e.target as Element).closest?.("[data-mubg]")) {
    cfg.background = !cfg.background;
    save();
  }
  // Also follows a reset or an import of the settings.
  setTimeout(syncSettings);
});
syncSettings();

/** Browsers allow sound only after a key press or a tap. */
function unlock() {
  const a = ac() as AudioContext | null;
  if (!a || level) return;
  level = a.createGain();
  level.gain.value = 0;
  level.connect(master(a));
  void load(a, level);
}
for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, unlock, true);

const inMenu = () => game.state !== "playing" && game.state !== "countdown";
const BACK = "[data-back], [data-close]";
document.addEventListener(
  "click",
  (e) => {
    const b = (e.target as Element).closest?.("button");
    if (b && inMenu()) menuSound(b.matches(BACK) ? "back" : "press");
  },
  true,
);
// On the window, so it runs before Escape has left the screen.
window.addEventListener(
  "keydown",
  (e) => {
    if (!inMenu() || e.repeat) return;
    if (e.key.startsWith("Arrow")) menuSound("move");
    else if (
      e.key === "Escape" &&
      [...document.querySelectorAll(BACK)].some((el) => el.getClientRects().length)
    )
      menuSound("back");
  },
  true,
);
setInterval(tick, 30);
