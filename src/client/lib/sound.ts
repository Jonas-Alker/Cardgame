// Procedural Web Audio API Sound Engine for Anime TCG Arena
// Zero external asset dependencies — works instantly offline and online.

export type SoundEffect =
  | "uiClick"
  | "cardPickup"
  | "cardDraw"
  | "summon"
  | "equip"
  | "itemPlay"
  | "chainLink"
  | "attackHit"
  | "lpLoss"
  | "destroy"
  | "heal"
  | "phaseChange"
  | "yourTurn"
  | "choiceOpen"
  | "diceCoin"
  | "victory"
  | "defeat"
  | "error";

const SOUND_ENABLED_KEY = "anime_tcg_sound_enabled_v1";
const SOUND_VOLUME_KEY = "anime_tcg_sound_volume_v1";

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let soundEnabled = loadInitialEnabled();
let masterVolume = loadInitialVolume();

function loadInitialEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_ENABLED_KEY);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

function loadInitialVolume(): number {
  try {
    const raw = localStorage.getItem(SOUND_VOLUME_KEY);
    if (raw === null) return 0.6;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.6;
  } catch {
    return 0.6;
  }
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function setSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
  try {
    localStorage.setItem(SOUND_ENABLED_KEY, String(enabled));
  } catch {
    // ignore
  }
}

export function getSoundVolume(): number {
  return masterVolume;
}

export function setSoundVolume(vol: number) {
  masterVolume = Math.max(0, Math.min(1, vol));
  try {
    localStorage.setItem(SOUND_VOLUME_KEY, String(masterVolume));
  } catch {
    // ignore
  }
}

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.6);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function playTone(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    type?: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startTime: number;
    duration: number;
    gain: number;
    attack?: number;
  }
) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.freqStart, opts.startTime);
  if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.freqEnd),
      opts.startTime + opts.duration
    );
  }
  const attack = opts.attack ?? 0.008;
  g.gain.setValueAtTime(0.0001, opts.startTime);
  g.gain.linearRampToValueAtTime(opts.gain, opts.startTime + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

  osc.connect(g);
  g.connect(dest);
  osc.start(opts.startTime);
  osc.stop(opts.startTime + opts.duration + 0.02);
}

function playNoise(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    startTime: number;
    duration: number;
    gain: number;
    filterType?: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
  }
) {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType ?? "bandpass";
  filter.Q.value = opts.q ?? 1.4;
  filter.frequency.setValueAtTime(opts.freqStart, opts.startTime);
  if (opts.freqEnd !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(60, opts.freqEnd),
      opts.startTime + opts.duration
    );
  }

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, opts.startTime);
  g.gain.linearRampToValueAtTime(opts.gain, opts.startTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(opts.startTime);
  src.stop(opts.startTime + opts.duration + 0.02);
}

export function playSound(effect: SoundEffect, intensity = 1) {
  if (!soundEnabled || masterVolume <= 0.005) return;
  const ctx = getContext();
  if (!ctx) return;

  const master = ctx.createGain();
  master.gain.value = masterVolume * 0.45;
  master.connect(ctx.destination);

  const now = ctx.currentTime;

  switch (effect) {
    case "uiClick": {
      playTone(ctx, master, {
        type: "triangle",
        freqStart: 620,
        freqEnd: 420,
        startTime: now,
        duration: 0.045,
        gain: 0.25,
        attack: 0.004,
      });
      break;
    }

    case "cardPickup": {
      playNoise(ctx, master, {
        startTime: now,
        duration: 0.06,
        gain: 0.28,
        filterType: "bandpass",
        freqStart: 1200,
        freqEnd: 2600,
        q: 2,
      });
      playTone(ctx, master, {
        type: "sine",
        freqStart: 320,
        freqEnd: 480,
        startTime: now,
        duration: 0.05,
        gain: 0.14,
      });
      break;
    }

    case "cardDraw": {
      // Crisp card slide + crisp flick
      playNoise(ctx, master, {
        startTime: now,
        duration: 0.13,
        gain: 0.5,
        filterType: "bandpass",
        freqStart: 900,
        freqEnd: 3400,
        q: 1.8,
      });
      playTone(ctx, master, {
        type: "triangle",
        freqStart: 520,
        freqEnd: 780,
        startTime: now + 0.04,
        duration: 0.08,
        gain: 0.18,
      });
      break;
    }

    case "summon": {
      // Low anime field thud + crystalline rising chord
      playTone(ctx, master, {
        type: "sine",
        freqStart: 145,
        freqEnd: 48,
        startTime: now,
        duration: 0.24,
        gain: 0.75,
        attack: 0.005,
      });
      playNoise(ctx, master, {
        startTime: now,
        duration: 0.16,
        gain: 0.35,
        filterType: "lowpass",
        freqStart: 1800,
        freqEnd: 320,
      });
      const notes = [392, 523.25, 659.25, 783.99];
      notes.forEach((f, idx) => {
        playTone(ctx, master, {
          type: "triangle",
          freqStart: f,
          startTime: now + 0.03 + idx * 0.045,
          duration: 0.24,
          gain: 0.22,
        });
      });
      break;
    }

    case "equip": {
      // Metallic sword/armor shing!
      playTone(ctx, master, {
        type: "sawtooth",
        freqStart: 1050,
        freqEnd: 2200,
        startTime: now,
        duration: 0.12,
        gain: 0.18,
      });
      playTone(ctx, master, {
        type: "sine",
        freqStart: 1567.98,
        startTime: now + 0.04,
        duration: 0.28,
        gain: 0.28,
      });
      playTone(ctx, master, {
        type: "sine",
        freqStart: 2093,
        startTime: now + 0.09,
        duration: 0.26,
        gain: 0.22,
      });
      break;
    }

    case "itemPlay": {
      // Sparkling spell activation
      const freqs = [587.33, 739.99, 880, 1174.66];
      freqs.forEach((f, i) => {
        playTone(ctx, master, {
          type: "sine",
          freqStart: f,
          startTime: now + i * 0.04,
          duration: 0.2,
          gain: 0.22,
        });
      });
      break;
    }

    case "chainLink": {
      // Tension bell rising with chain depth
      const pitchBoost = Math.pow(1.08, Math.max(0, Math.min(6, intensity - 1)));
      playTone(ctx, master, {
        type: "triangle",
        freqStart: 740 * pitchBoost,
        startTime: now,
        duration: 0.26,
        gain: 0.35,
      });
      playTone(ctx, master, {
        type: "sine",
        freqStart: 1110 * pitchBoost,
        startTime: now + 0.03,
        duration: 0.32,
        gain: 0.24,
      });
      break;
    }

    case "attackHit": {
      // Punchy anime slash + impact
      playNoise(ctx, master, {
        startTime: now,
        duration: 0.14,
        gain: 0.65,
        filterType: "bandpass",
        freqStart: 2400,
        freqEnd: 350,
        q: 0.9,
      });
      playTone(ctx, master, {
        type: "sawtooth",
        freqStart: 220,
        freqEnd: 52,
        startTime: now,
        duration: 0.19,
        gain: 0.55,
        attack: 0.004,
      });
      playTone(ctx, master, {
        type: "sine",
        freqStart: 110,
        freqEnd: 38,
        startTime: now + 0.01,
        duration: 0.24,
        gain: 0.7,
        attack: 0.005,
      });
      break;
    }

    case "lpLoss": {
      // Heavy direct-hit bass boom + dramatic alarm drop
      playTone(ctx, master, {
        type: "sawtooth",
        freqStart: 165,
        freqEnd: 42,
        startTime: now,
        duration: 0.42,
        gain: 0.65,
        attack: 0.005,
      });
      playTone(ctx, master, {
        type: "square",
        freqStart: 311.13,
        freqEnd: 155.56,
        startTime: now + 0.04,
        duration: 0.34,
        gain: 0.22,
      });
      playNoise(ctx, master, {
        startTime: now,
        duration: 0.25,
        gain: 0.45,
        filterType: "lowpass",
        freqStart: 1100,
        freqEnd: 180,
      });
      break;
    }

    case "destroy": {
      // Explosive shatter / KO
      playNoise(ctx, master, {
        startTime: now,
        duration: 0.34,
        gain: 0.65,
        filterType: "lowpass",
        freqStart: 2200,
        freqEnd: 140,
      });
      playTone(ctx, master, {
        type: "sawtooth",
        freqStart: 180,
        freqEnd: 34,
        startTime: now,
        duration: 0.36,
        gain: 0.5,
      });
      break;
    }

    case "heal": {
      // Warm harmonic shield/heal chime
      const chord = [523.25, 659.25, 783.99, 1046.5];
      chord.forEach((f, i) => {
        playTone(ctx, master, {
          type: "sine",
          freqStart: f,
          startTime: now + i * 0.055,
          duration: 0.36,
          gain: 0.24,
          attack: 0.015,
        });
      });
      break;
    }

    case "phaseChange": {
      playTone(ctx, master, {
        type: "triangle",
        freqStart: 440,
        freqEnd: 660,
        startTime: now,
        duration: 0.14,
        gain: 0.24,
      });
      break;
    }

    case "yourTurn": {
      playTone(ctx, master, {
        type: "triangle",
        freqStart: 523.25,
        startTime: now,
        duration: 0.12,
        gain: 0.26,
      });
      playTone(ctx, master, {
        type: "triangle",
        freqStart: 783.99,
        startTime: now + 0.09,
        duration: 0.18,
        gain: 0.28,
      });
      break;
    }

    case "choiceOpen": {
      playTone(ctx, master, {
        type: "sine",
        freqStart: 659.25,
        startTime: now,
        duration: 0.15,
        gain: 0.24,
      });
      playTone(ctx, master, {
        type: "sine",
        freqStart: 987.77,
        startTime: now + 0.07,
        duration: 0.22,
        gain: 0.24,
      });
      break;
    }

    case "diceCoin": {
      for (let i = 0; i < 4; i++) {
        playTone(ctx, master, {
          type: "triangle",
          freqStart: 700 + i * 180,
          freqEnd: 500 + i * 140,
          startTime: now + i * 0.055,
          duration: 0.05,
          gain: 0.24,
          attack: 0.003,
        });
      }
      break;
    }

    case "victory": {
      const fanfare = [
        { f: 523.25, t: 0, d: 0.18 },
        { f: 659.25, t: 0.12, d: 0.18 },
        { f: 783.99, t: 0.24, d: 0.18 },
        { f: 1046.5, t: 0.36, d: 0.55 },
        { f: 783.99, t: 0.36, d: 0.55 },
        { f: 659.25, t: 0.36, d: 0.55 },
      ];
      for (const n of fanfare) {
        playTone(ctx, master, {
          type: "triangle",
          freqStart: n.f,
          startTime: now + n.t,
          duration: n.d,
          gain: 0.28,
        });
      }
      break;
    }

    case "defeat": {
      const notes = [392, 349.23, 311.13, 261.63];
      notes.forEach((f, i) => {
        playTone(ctx, master, {
          type: "sawtooth",
          freqStart: f,
          startTime: now + i * 0.16,
          duration: 0.32,
          gain: 0.16,
        });
      });
      break;
    }

    case "error": {
      playTone(ctx, master, {
        type: "sawtooth",
        freqStart: 210,
        freqEnd: 170,
        startTime: now,
        duration: 0.09,
        gain: 0.2,
      });
      playTone(ctx, master, {
        type: "sawtooth",
        freqStart: 175,
        freqEnd: 140,
        startTime: now + 0.1,
        duration: 0.11,
        gain: 0.2,
      });
      break;
    }
  }
}
