/** Synth voices for the electronic genres; their names start with "~". */
type Voice = [OscillatorType, number[], number, number, number, number, number, number?];
/** wave, detune cents, cutoff from, to, over seconds, attack, peak, resonance */
const TONES: Record<string, Voice> = {
  sub: ["sine", [0], 800, 800, 0.1, 0.008, 0.4],
  roll: ["sawtooth", [0], 1800, 200, 0.09, 0.004, 0.22],
  pluckbass: ["square", [0], 1400, 150, 0.14, 0.004, 0.2],
  rumble: ["sine", [0], 220, 90, 0.1, 0.012, 0.55],
  saw8: ["sawtooth", [-8, 8], 1600, 500, 0.2, 0.005, 0.12],
  saw: ["sawtooth", [-19, -11, -5, 0, 6, 12, 18], 7500, 2500, 1, 0.012, 0.045],
  lead: ["sawtooth", [-14, -6, 0, 7, 15], 8000, 3500, 0.6, 0.02, 0.06],
  pad: ["sawtooth", [-12, 0, 12], 700, 2200, 2, 0.35, 0.045],
  stab: ["square", [-7, 7], 3500, 300, 0.16, 0.003, 0.08, 6],
  acid: ["sawtooth", [0], 2600, 250, 0.12, 0.003, 0.1, 14],
  brass: ["sawtooth", [-9, 0, 9], 500, 3500, 0.25, 0.06, 0.05],
  pluck: ["sawtooth", [-6, 6], 5000, 400, 0.3, 0.004, 0.09],
  wave: ["square", [-5, 5], 3000, 2000, 0.5, 0.03, 0.07],
  reese: ["sawtooth", [-24, 0, 24], 400, 1400, 1, 0.02, 0.09],
  organ: ["sine", [0, 1200, 1902], 6000, 6000, 0.1, 0.006, 0.09],
};
/** start Hz, end Hz, sweep seconds, decay seconds, volume */
const KICKS: Record<string, number[]> = {
  "~kick": [170, 48, 0.1, 0.32, 0.85],
  "~hardkick": [230, 42, 0.08, 0.46, 1],
  "~softkick": [110, 46, 0.09, 0.26, 0.6],
};

export function synthVoice(
  out: AudioNode,
  noise: AudioBuffer,
  inst: string,
  midi: number,
  at: number,
  dur: number,
  vel: number,
  mod = 4,
): void {
  const a = out.context as AudioContext;
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const env = (peak: number, attack: number, end: number, to: AudioNode = out) => {
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak * vel, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + end);
    g.connect(to);
    return g;
  };
  const filter = (
    type: BiquadFilterType,
    from: number,
    to: AudioNode,
    target = from,
    time = dur,
  ) => {
    const f = a.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(target, at + Math.max(0.01, time));
    f.connect(to);
    return f;
  };
  const osc = (type: OscillatorType, freq: number, to: AudioNode, end: number, cents = 0) => {
    const o = a.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = cents;
    o.connect(to);
    o.start(at);
    o.stop(at + end + 0.05);
    return o;
  };
  const hiss = (to: AudioNode, end: number) => {
    const s = a.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.connect(to);
    s.start(at, Math.random() * 0.5);
    s.stop(at + end);
  };
  const tone = TONES[inst.slice(1)];
  const kick = KICKS[inst];
  if (tone) {
    const [wave, cents, from, to, time, attack, peak, q] = tone;
    const release = dur + (inst === "~pad" ? 0.5 : 0.08);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak * vel, at + Math.min(attack, dur));
    g.gain.setValueAtTime(peak * vel, at + Math.max(Math.min(attack, dur), dur * 0.7));
    g.gain.exponentialRampToValueAtTime(0.0001, at + release);
    g.connect(out);
    const f = filter("lowpass", from, g, to, Math.min(time, dur + 0.1));
    f.Q.value = q ?? 0.7;
    for (const c of cents) {
      // Detuned copies are spread across the stereo field.
      const pan = a.createStereoPanner();
      pan.pan.value = cents.length > 1 && Math.abs(c) < 100 ? c / 26 : 0;
      pan.connect(f);
      const o = osc(wave, hz, pan, release, c);
      if (inst === "~lead" || inst === "~wave") {
        const depth = a.createGain();
        depth.gain.setValueAtTime(0, at);
        depth.gain.linearRampToValueAtTime(14, at + 0.5);
        osc("sine", 5.2, depth, release).connect(depth);
        depth.connect(o.detune);
      }
    }
  } else if (kick) {
    const [hi = 170, lo = 48, sweep = 0.1, decay = 0.3, vol = 0.8] = kick;
    const o = osc("sine", hi, env(vol, 0.002, decay), decay);
    o.frequency.setValueAtTime(hi, at);
    o.frequency.exponentialRampToValueAtTime(lo, at + sweep);
    hiss(filter("highpass", 3000, env(0.14, 0.001, 0.02)), 0.02);
    if (inst === "~hardkick") osc("square", lo, filter("lowpass", 300, env(0.18, 0.002, 0.2)), 0.2);
  } else if (inst === "~snare" || inst === "~softsnare") {
    const soft = inst === "~softsnare";
    hiss(
      filter("bandpass", soft ? 1500 : 2600, env(soft ? 0.25 : 0.5, 0.002, soft ? 0.14 : 0.3)),
      0.3,
    );
    osc("triangle", soft ? 170 : 200, env(0.35, 0.002, 0.11), 0.11);
  } else if (inst === "~clap") {
    for (const d of [0, 0.012, 0.024]) {
      const g = env(0.3, 0.002, 0.2);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.setValueAtTime(0.3 * vel, at + d);
      g.gain.exponentialRampToValueAtTime(0.0001, at + d + 0.18);
      hiss(filter("bandpass", 1700, g), 0.22);
    }
  } else if (inst === "~hat" || inst === "~ohat") {
    const end = inst === "~hat" ? 0.05 : 0.22;
    hiss(filter("highpass", 8500, env(0.22, 0.002, end)), end);
  } else if (inst === "~crackle") {
    hiss(filter("bandpass", 4500, env(0.012, 0.3, dur)), dur);
  } else if (inst === "~riser") {
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.25 * vel, at + dur);
    g.connect(out);
    hiss(filter("bandpass", 300, g, 9000), dur);
  } else if (inst === "~boom") {
    const o = osc("sine", 90, env(0.6, 0.004, 1.6), 1.6);
    o.frequency.exponentialRampToValueAtTime(30, at + 1.4);
    hiss(filter("lowpass", 6000, env(0.2, 0.002, 1.2), 200, 1.2), 1.2);
  } else if (inst === "~wob") {
    const f = filter("lowpass", 900, env(0.16, 0.01, dur + 0.05));
    f.Q.value = 11;
    const depth = a.createGain();
    depth.gain.value = 750;
    osc("sine", mod, depth, dur);
    depth.connect(f.frequency);
    osc("sawtooth", hz, f, dur, -12);
    osc("square", hz / 2, f, dur);
    osc("sine", hz / 2, env(0.3, 0.01, dur), dur);
  } else {
    // Growl, "yoi" and screech: FM through a moving band-pass.
    const [from, to, q] =
      inst === "~yoi" ? [300, 2200, 6] : inst === "~growl" ? [1400, 350, 2.5] : [2500, 4500, 3];
    const f = filter(
      "bandpass",
      from!,
      env(inst === "~screech" ? 0.1 : 0.25, 0.008, dur + 0.03),
      to,
    );
    f.Q.value = q!;
    const carrier = osc("sine", inst === "~screech" ? hz * 2 : hz, f, dur);
    const depth = a.createGain();
    depth.gain.setValueAtTime(hz * 6, at);
    depth.gain.exponentialRampToValueAtTime(hz * 1.5, at + dur);
    osc("sine", hz * (inst === "~screech" ? 7 : inst === "~growl" ? 0.5 : 1), depth, dur);
    depth.connect(carrier.frequency);
    osc("sine", hz, env(0.25, 0.01, dur + 0.03), dur);
  }
}
