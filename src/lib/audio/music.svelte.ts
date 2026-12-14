import { ATMOSPHERE_PRESETS, atmosphereUrl, type AtmospherePreset } from "./atmosphere";

export type MusicEngineStatus = "idle" | "loading" | "playing" | "paused" | "ended" | "error";
export type MusicEngineError = "load" | "play" | "unsupported";
export type MusicSourceKind = "file" | "atmosphere";

const MIME_BY_EXT: Record<string, string> = {
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  webm: "audio/webm",
};

export function mimeForMusicName(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? "audio/mpeg";
}

export function isAtmospherePreset(value: unknown): value is AtmospherePreset {
  return typeof value === "string" && (ATMOSPHERE_PRESETS as readonly string[]).includes(value);
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/**
 * Host-side music engine: streams a local file (or generated ambience) to peers
 * through a dedicated MediaStream while also playing it locally.
 */
export class MusicEngine {
  stream = $state<MediaStream | null>(null);
  status = $state<MusicEngineStatus>("idle");
  error = $state<MusicEngineError | null>(null);
  kind = $state<MusicSourceKind | null>(null);
  name = $state("");
  preset = $state<AtmospherePreset | null>(null);
  loop = $state(false);
  duration = $state(0);
  position = $state(0);
  streamVolume = $state(80);
  localVolume = $state(80);
  localMuted = $state(false);

  private context: AudioContext | null = null;
  private streamGain: GainNode | null = null;
  private localGain: GainNode | null = null;
  private audio: HTMLAudioElement | null = null;
  private endedHandler: (() => void) | null = null;

  /** Registers a host-side callback for natural track end (not pause/stop). */
  setEndedHandler(handler: (() => void) | null): void {
    this.endedHandler = handler;
  }
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private blobUrl: string | null = null;
  private loadToken = 0;
  private cancelLoad: (() => void) | null = null;
  private sinkId = "";

  get playing(): boolean {
    return this.status === "playing";
  }

  /** Creates the outbound MediaStream lazily; the context stays alive until dispose(). */
  ensureStream(): MediaStream {
    if (this.stream && this.context && this.context.state !== "closed") return this.stream;

    const context = new AudioContext({ sampleRate: 48000 });
    const destination = context.createMediaStreamDestination();
    const streamGain = context.createGain();
    const localGain = context.createGain();
    streamGain.connect(destination);
    localGain.connect(context.destination);

    this.context = context;
    this.streamGain = streamGain;
    this.localGain = localGain;
    this.stream = destination.stream;
    const track =
      typeof destination.stream.getAudioTracks === "function"
        ? destination.stream.getAudioTracks()[0]
        : null;
    if (track) track.contentHint = "music";
    if (this.sinkId) {
      const sinkable = context as AudioContext & { setSinkId?: (id: string) => Promise<void> };
      if (sinkable.setSinkId) void sinkable.setSinkId(this.sinkId).catch(() => {});
    }
    this.applyGains();
    return destination.stream;
  }

  /** Routes the host's local music monitor to the selected output when supported. */
  async setLocalSinkId(deviceId: string): Promise<void> {
    this.sinkId = deviceId;
    const sinkable = this.context as
      (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (sinkable?.setSinkId) await sinkable.setSinkId(deviceId);
  }

  /** Volume shared with peers: affects only the outbound stream gain. */
  setStreamVolume(percent: number): void {
    this.streamVolume = Math.round(clampPercent(percent));
    this.applyGains();
  }

  /** Personal monitor volume: never changes what peers receive. */
  setLocalVolume(percent: number): void {
    this.localVolume = Math.round(clampPercent(percent));
    this.applyGains();
  }

  setLocalMuted(muted: boolean): void {
    this.localMuted = muted;
    this.applyGains();
  }

  /** Loads a user track from memory through a Blob URL; no full decode is done. */
  async loadFile(
    data: ArrayBuffer,
    options: { name?: string; mime?: string } = {},
  ): Promise<boolean> {
    try {
      this.ensureStream();
    } catch {
      this.error = "unsupported";
      this.status = "error";
      return false;
    }

    const token = ++this.loadToken;
    this.releaseSource();
    this.error = null;
    this.status = "loading";
    this.kind = "file";
    this.name = options.name ?? "track";
    this.preset = null;
    this.duration = 0;
    this.position = 0;

    let audio: HTMLAudioElement;
    let url: string;
    try {
      audio = new Audio();
      audio.preload = "auto";
      audio.loop = this.loop;
      url = URL.createObjectURL(
        new Blob([data], { type: options.mime ?? mimeForMusicName(this.name) }),
      );
      this.audio = audio;
      this.blobUrl = url;
      await this.waitForMetadata(audio, url, token);
    } catch {
      if (token !== this.loadToken) return false;
      this.fail("load");
      return false;
    }

    if (token !== this.loadToken) return false;

    try {
      const source = this.context!.createMediaElementSource(audio);
      source.connect(this.streamGain!);
      source.connect(this.localGain!);
      this.mediaSource = source;
    } catch {
      this.fail("unsupported");
      return false;
    }

    audio.addEventListener("ended", this.handleEnded);
    audio.addEventListener("timeupdate", this.handleTimeUpdate);
    audio.addEventListener("error", this.handleAudioError);
    this.duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    this.status = "paused";
    return true;
  }

  /** Loads a bundled CC0 ambience loop (rain, fire, wind) through the file pipeline. */
  async loadAtmosphere(preset: AtmospherePreset): Promise<boolean> {
    if (!isAtmospherePreset(preset)) return false;
    try {
      this.ensureStream();
    } catch {
      this.error = "unsupported";
      this.status = "error";
      return false;
    }

    const token = ++this.loadToken;
    this.releaseSource();
    this.error = null;
    this.status = "loading";
    this.kind = "atmosphere";
    this.preset = preset;
    this.name = preset;
    this.duration = 0;
    this.position = 0;

    let data: ArrayBuffer;
    try {
      const response = await fetch(atmosphereUrl(preset));
      if (!response.ok) throw new Error("fetch");
      data = await response.arrayBuffer();
    } catch {
      if (token !== this.loadToken) return false;
      this.fail("load");
      return false;
    }
    if (token !== this.loadToken) return false;

    const loaded = await this.loadFile(data, { name: preset, mime: "audio/ogg" });
    if (!loaded) return false;
    this.kind = "atmosphere";
    this.preset = preset;
    this.name = preset;
    return true;
  }

  async play(): Promise<boolean> {
    if (this.status === "playing") return true;
    const context = this.context;
    const audio = this.audio;
    if (!context || !audio) return false;

    this.error = null;
    try {
      if (context.state === "suspended") await context.resume();
      if (audio.ended || this.status === "ended") audio.currentTime = 0;
      await audio.play();
      this.status = "playing";
      return true;
    } catch {
      this.error = "play";
      this.status = "paused";
      return false;
    }
  }

  pause(): void {
    if (this.status !== "playing" || !this.audio) return;
    this.audio.pause();
    this.position = this.audio.currentTime;
    this.status = "paused";
  }

  async resume(): Promise<boolean> {
    if (this.status === "playing") return true;
    if (this.status === "paused" || this.status === "ended") return this.play();
    return false;
  }

  async restart(): Promise<boolean> {
    if (!this.audio) return false;
    this.audio.currentTime = 0;
    this.position = 0;
    if (this.status === "playing") return true;
    return this.play();
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
    if (this.audio) this.audio.loop = loop;
  }

  /** Stops playback and releases the current source, keeping the stream alive. */
  stop(): void {
    this.loadToken += 1;
    this.releaseSource();
    this.error = null;
    this.status = "idle";
  }

  /** Stops everything and closes the AudioContext; use when leaving a room. */
  dispose(): void {
    this.loadToken += 1;
    this.releaseSource();
    this.error = null;
    this.streamGain?.disconnect();
    this.localGain?.disconnect();
    if (this.context && this.context.state !== "closed") {
      void this.context.close().catch(() => {});
    }
    this.context = null;
    this.streamGain = null;
    this.localGain = null;
    this.stream = null;
    this.status = "idle";
  }

  private applyGains(): void {
    if (this.streamGain) {
      this.streamGain.gain.value = clampPercent(this.streamVolume) / 100;
    }
    if (this.localGain) {
      this.localGain.gain.value = this.localMuted
        ? 0
        : (clampPercent(this.localVolume) / 100) * 0.8;
    }
  }

  private waitForMetadata(audio: HTMLAudioElement, url: string, token: number): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        audio.removeEventListener("loadedmetadata", onMetadata);
        audio.removeEventListener("error", onError);
        this.cancelLoad = null;
        if (error) reject(error);
        else resolve();
      };
      const onMetadata = () => finish();
      const onError = () => finish(new Error("metadata"));
      const timer = setTimeout(() => finish(new Error("timeout")), 10_000);
      this.cancelLoad = () => finish(new Error("cancelled"));
      audio.addEventListener("loadedmetadata", onMetadata);
      audio.addEventListener("error", onError);
      audio.src = url;
      audio.load();
      if (audio.readyState >= 1) onMetadata();
      if (token !== this.loadToken) finish(new Error("cancelled"));
    });
  }

  private fail(error: MusicEngineError): void {
    this.releaseSource();
    this.error = error;
    this.status = "error";
  }

  private releaseSource(): void {
    this.cancelLoad?.();
    this.cancelLoad = null;

    if (this.audio) {
      const audio = this.audio;
      this.audio = null;
      audio.removeEventListener("ended", this.handleEnded);
      audio.removeEventListener("timeupdate", this.handleTimeUpdate);
      audio.removeEventListener("error", this.handleAudioError);
      audio.loop = false;
      audio.pause();
      audio.removeAttribute("src");
      try {
        audio.load();
      } catch {
        // Some test/webview implementations reject load() after removing src.
      }
    }
    if (this.mediaSource) {
      try {
        this.mediaSource.disconnect();
      } catch {
        // Already disconnected.
      }
      this.mediaSource = null;
    }
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }

    this.kind = null;
    this.preset = null;
    this.name = "";
    this.duration = 0;
    this.position = 0;
  }

  private handleEnded = (): void => {
    if (!this.audio || this.status !== "playing") return;
    if (this.loop || this.audio.loop) return;
    this.position = this.duration;
    this.status = "ended";
    this.endedHandler?.();
  };

  private handleTimeUpdate = (): void => {
    if (!this.audio || this.status !== "playing") return;
    if (Number.isFinite(this.audio.currentTime)) this.position = this.audio.currentTime;
  };

  private handleAudioError = (): void => {
    if (!this.audio) return;
    this.error = "load";
    this.status = "error";
  };
}

export const musicEngine = new MusicEngine();
