import { musicEngine, type MusicEngineStatus } from "../audio/music.svelte";
import type { AtmospherePreset } from "../audio/atmosphere";
import { activeRoom } from "../rtc/connection";
import { isMusicStateNewer, type MusicKind, type MusicState } from "../rtc/music";
import { remoteMusic } from "../rtc/remote-music";

export type MusicRole = "idle" | "host" | "listener";

function clampVolume(percent: number): number {
  return Math.min(100, Math.max(0, Math.round(percent)));
}

/**
 * Shared background-music session. One host publishes state and a single
 * stream; listeners receive both and control only their personal volume.
 */
class MusicStore {
  active = $state(false);
  controllerId = $state("");
  trackName = $state("");
  kind = $state<MusicKind>("file");
  preset = $state<AtmospherePreset | "">("");
  playing = $state(false);
  loop = $state(false);
  volume = $state(80);
  muted = $state(false);
  error = $state<string | null>(null);
  status = $state<MusicEngineStatus>("idle");
  updatedAt = $state(0);
  private selfId = $state("");

  role = $derived<MusicRole>(
    !this.active || !this.controllerId
      ? "idle"
      : this.controllerId === this.selfId
        ? "host"
        : "listener",
  );

  constructor() {
    remoteMusic.setOnEnded(() => {
      if (this.role === "listener") this.reset();
    });
    musicEngine.setEndedHandler(() => {
      if (this.role !== "host") return;
      this.playing = false;
      this.status = "ended";
      void this.publishHost();
    });
  }

  setSelfId(userId: string): void {
    if (this.selfId === userId) return;
    this.selfId = userId;
    this.reset();
  }

  get currentState(): MusicState | null {
    if (!this.active || !this.controllerId) return null;
    return {
      controllerId: this.controllerId,
      trackName: this.trackName,
      kind: this.kind,
      preset: this.preset,
      playing: this.playing,
      loop: this.loop,
      updatedAt: this.updatedAt,
    };
  }

  private applyState(state: MusicState): void {
    this.active = Boolean(state.controllerId);
    this.controllerId = state.controllerId;
    this.trackName = state.trackName;
    this.kind = state.kind;
    this.preset = state.preset;
    this.playing = state.playing;
    this.loop = state.loop;
    this.updatedAt = state.updatedAt;
    this.error = null;
  }

  reset(): void {
    const room = activeRoom.current;
    if (this.role === "host" && room) {
      const stream = musicEngine.stream;
      if (stream) void room.removeMusicStream(stream).catch(() => {});
      void room.clearMusicState().catch(() => {});
    }
    remoteMusic.detach();
    musicEngine.dispose();
    this.active = false;
    this.controllerId = "";
    this.trackName = "";
    this.kind = "file";
    this.preset = "";
    this.playing = false;
    this.loop = false;
    this.error = null;
    this.status = "idle";
    this.updatedAt = 0;
  }

  /** Called when a peer leaves; clears the session if that peer was the host. */
  onUserLeave(userId: string): void {
    if (this.controllerId === userId || remoteMusic.currentOwner === userId) {
      remoteMusic.detach();
      if (this.role !== "host") this.reset();
    }
  }

  /** Handles the shared state action from the announced controller. */
  onRemoteState(userId: string, incoming: MusicState): void {
    if (incoming.controllerId && incoming.controllerId !== userId) return;

    const current = this.currentState;
    if (!incoming.controllerId) {
      // An empty controller is a stop signal; only the current host may send it.
      if (!current || userId !== current.controllerId) return;
      remoteMusic.detach();
      if (this.role === "host") {
        musicEngine.stop();
        const room = activeRoom.current;
        if (room && musicEngine.stream) void room.removeMusicStream(musicEngine.stream);
        activeRoom.current?.clearLocalMusicState();
      }
      this.reset();
      return;
    }

    if (!isMusicStateNewer(incoming, current)) return;

    if (this.role === "host" && incoming.controllerId !== this.selfId) {
      // Another host published a newer state. Last-write-wins: yield locally
      // without broadcasting a stop over the new host.
      const room = activeRoom.current;
      const stream = musicEngine.stream;
      if (room && stream) void room.removeMusicStream(stream).catch(() => {});
      room?.clearLocalMusicState();
      musicEngine.dispose();
    }

    if (incoming.controllerId !== this.controllerId) {
      remoteMusic.detach();
    }
    this.applyState(incoming);
    if (this.role === "listener") {
      this.status = this.playing ? "playing" : "paused";
    }
    remoteMusic.setVolume(this.volume);
    remoteMusic.setMuted(this.muted);
  }

  /** Attaches the host's continuous stream (late join, resync or reconnect). */
  onRemoteStream(userId: string, stream: MediaStream): void {
    if (this.controllerId && this.controllerId !== userId) return;
    if (!remoteMusic.attach(userId, stream)) return;
    if (!this.active) {
      this.active = true;
      this.controllerId = userId;
      this.playing = true;
    }
    remoteMusic.setVolume(this.volume);
    remoteMusic.setMuted(this.muted);
    if (this.role === "listener") this.status = this.playing ? "playing" : "paused";
  }

  setVolume(percent: number): void {
    this.volume = clampVolume(percent);
    if (this.role === "host") {
      musicEngine.setStreamVolume(this.volume);
      musicEngine.setLocalVolume(this.volume);
    } else {
      remoteMusic.setVolume(this.volume);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    remoteMusic.setMuted(muted);
  }

  async startFile(data: ArrayBuffer, name: string, mime?: string): Promise<boolean> {
    return this.beginHost(() => musicEngine.loadFile(data, { name, mime }), {
      kind: "file",
      preset: "",
      trackName: name,
    });
  }

  async startAtmosphere(preset: AtmospherePreset): Promise<boolean> {
    return this.beginHost(async () => musicEngine.loadAtmosphere(preset), {
      kind: "atmosphere",
      preset,
      trackName: preset,
    });
  }

  private async beginHost(
    load: () => Promise<boolean>,
    input: { kind: MusicKind; preset: AtmospherePreset | ""; trackName: string },
  ): Promise<boolean> {
    const room = activeRoom.current;
    if (!room || !this.selfId) return false;
    this.error = null;
    this.status = "loading";
    if (this.controllerId && this.controllerId !== this.selfId) remoteMusic.detach();

    const loaded = await load();
    if (!loaded) {
      this.status = "error";
      this.error = musicEngine.error ?? "load";
      return false;
    }

    musicEngine.setLoop(false);
    musicEngine.setStreamVolume(this.volume);
    musicEngine.setLocalVolume(this.volume);
    const stream = musicEngine.stream;
    if (!stream) {
      this.status = "error";
      this.error = "unsupported";
      return false;
    }

    try {
      await room.addMusicStream(stream);
      const played = await musicEngine.play();
      if (!played) {
        await room.removeMusicStream(stream);
        this.status = "error";
        this.error = musicEngine.error ?? "play";
        return false;
      }
      const published = await room.publishMusicState({
        ...input,
        playing: true,
        loop: false,
      });
      this.applyState(published);
      this.status = "playing";
      return true;
    } catch {
      await room.removeMusicStream(stream).catch(() => {});
      this.status = "error";
      this.error = "play";
      return false;
    }
  }

  private async publishHost(): Promise<void> {
    const room = activeRoom.current;
    if (!room || this.role !== "host") return;
    const state = await room.publishMusicState({
      trackName: this.trackName,
      kind: this.kind,
      preset: this.preset,
      playing: this.playing,
      loop: this.loop,
    });
    this.applyState(state);
  }

  async pause(): Promise<void> {
    if (this.role !== "host") return;
    musicEngine.pause();
    this.playing = false;
    this.status = "paused";
    await this.publishHost();
  }

  async resume(): Promise<void> {
    if (this.role !== "host") return;
    const played = await musicEngine.resume();
    if (!played) {
      this.error = musicEngine.error ?? "play";
      this.status = "error";
      return;
    }
    this.playing = true;
    this.status = "playing";
    await this.publishHost();
  }

  async restart(): Promise<void> {
    if (this.role !== "host") return;
    const played = await musicEngine.restart();
    if (!played) {
      this.error = musicEngine.error ?? "play";
      this.status = "error";
      return;
    }
    this.playing = true;
    this.status = "playing";
    await this.publishHost();
  }

  async setLoop(loop: boolean): Promise<void> {
    this.loop = loop;
    if (this.role !== "host") return;
    musicEngine.setLoop(loop);
    await this.publishHost();
  }

  setHostVolume(percent: number): void {
    this.setVolume(percent);
  }
}

export const musicStore = new MusicStore();
