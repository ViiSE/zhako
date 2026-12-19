import { settings, type SoundSettings } from "../stores/settings.svelte";
import { soundRead } from "../storage/files";
import { shouldPlayCue, type SoundCue, type CuePolicy } from "./sound-policy";

type Tone = {
  frequency: number;
  at: number;
  duration: number;
  type?: OscillatorType;
};

const TONES: Record<SoundCue, Tone[]> = {
  chat: [
    { frequency: 740, at: 0, duration: 0.055, type: "sine" },
    { frequency: 988, at: 0.065, duration: 0.08, type: "sine" },
  ],
  join: [
    { frequency: 523, at: 0, duration: 0.07 },
    { frequency: 659, at: 0.075, duration: 0.07 },
    { frequency: 784, at: 0.15, duration: 0.12 },
  ],
  leave: [
    { frequency: 659, at: 0, duration: 0.07 },
    { frequency: 523, at: 0.075, duration: 0.08 },
    { frequency: 392, at: 0.16, duration: 0.13 },
  ],
  screenStart: [
    { frequency: 440, at: 0, duration: 0.08 },
    { frequency: 880, at: 0.08, duration: 0.12 },
  ],
  screenStop: [
    { frequency: 880, at: 0, duration: 0.08 },
    { frequency: 440, at: 0.08, duration: 0.12 },
  ],
};

type PlayOptions = {
  force?: boolean;
  panelOpen?: boolean;
  self?: boolean;
  replay?: boolean;
};

class SoundEngine {
  private context: AudioContext | null = null;
  private sinkId = "";
  private lastPlayed = new Map<SoundCue, number>();
  private custom = new Map<SoundCue, AudioBuffer>();
  private unlockBound = false;

  installUnlockHandlers(): void {
    if (this.unlockBound || typeof window === "undefined") return;
    this.unlockBound = true;
    const unlock = () => void this.unlock();
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
  }

  async unlock(): Promise<void> {
    const context = this.ensureContext();
    if (context.state === "suspended") {
      await context.resume().catch(() => {});
    }
  }

  /** Plays a cue if the settings and event policy allow it. */
  play(cue: SoundCue, options: PlayOptions = {}): boolean {
    const now = performance.now();
    const sounds = settings.values.sounds;
    const policy: CuePolicy = {
      cue,
      sounds,
      panelOpen: options.panelOpen,
      self: options.self,
      replay: options.replay,
      force: options.force,
      now,
      lastPlayedAt: this.lastPlayed.get(cue),
    };
    if (!shouldPlayCue(policy)) return false;

    if (!options.force) this.lastPlayed.set(cue, now);
    try {
      const context = this.ensureContext();
      if (context.state === "suspended") void context.resume().catch(() => {});
      this.render(cue, context, sounds);
      return true;
    } catch {
      // Audio is a nicety; capture/chat/room state must keep working.
      return false;
    }
  }

  preview(cue: SoundCue): void {
    this.play(cue, { force: true, panelOpen: false });
  }

  async decode(data: ArrayBuffer): Promise<AudioBuffer | null> {
    try {
      const context = this.ensureContext();
      return await context.decodeAudioData(data.slice(0));
    } catch {
      return null;
    }
  }

  async loadCustom(cue: SoundCue, data: ArrayBuffer): Promise<boolean> {
    const buffer = await this.decode(data);
    if (!buffer) return false;
    this.custom.set(cue, buffer);
    return true;
  }

  /** Stores an already decoded buffer, avoiding a second decode during import. */
  setCustom(cue: SoundCue, buffer: AudioBuffer): void {
    this.custom.set(cue, buffer);
  }

  /** Loads persisted custom cues from the portable sounds folder. */
  async restoreCustom(): Promise<void> {
    const refs = settings.values.sounds.custom;
    await Promise.allSettled(
      Object.entries(refs).map(async ([cue, ref]) => {
        if (!ref) return;
        try {
          const data = await soundRead(ref.path);
          const loaded = await this.loadCustom(cue as SoundCue, data.slice().buffer);
          if (loaded) return;
        } catch {
          // Missing or unreadable file falls back to the built-in cue.
        }
        this.custom.delete(cue as SoundCue);
        const next = { ...settings.values.sounds.custom };
        delete next[cue as SoundCue];
        await settings
          .update({ sounds: { ...settings.values.sounds, custom: next } })
          .catch(() => {});
      }),
    );
  }

  clearCustom(cue?: SoundCue): void {
    if (cue) this.custom.delete(cue);
    else this.custom.clear();
  }

  hasCustom(cue: SoundCue): boolean {
    return this.custom.has(cue);
  }

  dispose(): void {
    this.custom.clear();
    this.lastPlayed.clear();
    if (this.context) {
      void this.context.close().catch(() => {});
      this.context = null;
    }
  }

  async setSinkId(deviceId: string): Promise<void> {
    this.sinkId = deviceId;
    if (!this.context) return;
    const sinkable = this.context as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (sinkable.setSinkId) await sinkable.setSinkId(deviceId);
  }

  private ensureContext(): AudioContext {
    if (this.context) return this.context;
    this.context = new AudioContext();
    if (this.sinkId) {
      const sinkable = this.context as AudioContext & { setSinkId?: (id: string) => Promise<void> };
      if (sinkable.setSinkId) void sinkable.setSinkId(this.sinkId).catch(() => {});
    }
    return this.context;
  }

  private render(cue: SoundCue, context: AudioContext, sounds: SoundSettings): void {
    const volume = Math.max(0, Math.min(1, sounds.masterVolume / 100));
    if (volume <= 0) return;

    const custom = this.custom.get(cue);
    if (custom) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = custom;
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(0.22 * volume, context.currentTime + 0.012);
      gain.gain.setValueAtTime(
        0.22 * volume,
        context.currentTime + Math.max(0.02, custom.duration - 0.03),
      );
      gain.gain.linearRampToValueAtTime(0, context.currentTime + custom.duration);
      source.connect(gain).connect(context.destination);
      source.start();
      return;
    }

    for (const tone of TONES[cue]) {
      const start = context.currentTime + tone.at;
      const end = start + tone.duration;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = tone.type ?? "sine";
      oscillator.frequency.setValueAtTime(tone.frequency, start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.18 * volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
    }
  }
}

export const sounds = new SoundEngine();
