import { SpeakingDetector, dbfsToLevel, rmsToDbfs } from "./levels";

type LevelHandler = (speaking: boolean, level: number) => void;

type Entry = {
  el: HTMLAudioElement;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  detector: SpeakingDetector;
  buffer: Float32Array<ArrayBuffer>;
  lastSpeaking: boolean;
  lastLevel: number;
  onLevel: LevelHandler;
};

type SinkCapableAudio = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

/**
 * Plays remote WebRTC audio and derives a speaking flag + level per peer from
 * the actual decoded stream. One shared AudioContext for all peers.
 */
class RemoteAudioManager {
  private context: AudioContext | null = null;
  private entries = new Map<string, Entry>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private listening = false;
  private sinkId = "";

  private unlock = (): void => {
    if (this.context?.state === "suspended") void this.context.resume();
    for (const entry of this.entries.values()) {
      void entry.el.play().catch(() => {});
    }
  };

  private ensureContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext({ sampleRate: 48000 });
    }
    if (this.context.state === "suspended") void this.context.resume();
    if (!this.listening) {
      document.addEventListener("pointerdown", this.unlock, { passive: true });
      this.listening = true;
    }
    if (!this.timer) this.timer = setInterval(() => this.tick(), 100);
    return this.context;
  }

  attach(userId: string, stream: MediaStream, onLevel: LevelHandler): void {
    if (stream.getAudioTracks().length === 0) {
      this.detach(userId);
      return;
    }

    const context = this.ensureContext();
    const existing = this.entries.get(userId);

    // Renegotiation often re-delivers a stream for the same peer. Reuse the
    // <audio> element and only rebuild the analysis graph.
    if (existing) {
      existing.el.srcObject = stream;
      void this.applySink(existing.el);
      void existing.el.play().catch(() => {});
      existing.source.disconnect();
      existing.analyser.disconnect();
      existing.source = context.createMediaStreamSource(stream);
      existing.analyser = context.createAnalyser();
      existing.analyser.fftSize = 512;
      existing.analyser.smoothingTimeConstant = 0.3;
      existing.source.connect(existing.analyser);
      existing.buffer = new Float32Array(existing.analyser.fftSize);
      existing.detector = new SpeakingDetector();
      existing.lastSpeaking = false;
      existing.lastLevel = 0;
      existing.onLevel = onLevel;
      return;
    }

    const el = new Audio();
    el.autoplay = true;
    el.srcObject = stream;
    void this.applySink(el);
    void el.play().catch(() => {});

    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.3;
    source.connect(analyser);

    this.entries.set(userId, {
      el,
      source,
      analyser,
      detector: new SpeakingDetector(),
      buffer: new Float32Array(analyser.fftSize),
      lastSpeaking: false,
      lastLevel: 0,
      onLevel,
    });
  }

  private tick(): void {
    for (const entry of this.entries.values()) {
      entry.analyser.getFloatTimeDomainData(entry.buffer);
      let sum = 0;
      for (const sample of entry.buffer) sum += sample * sample;
      const dbfs = rmsToDbfs(Math.sqrt(sum / entry.buffer.length));
      const speaking = entry.detector.update(dbfs);
      // Quantize to 5% steps so the reactive store is not written 10x/second.
      const level = Math.round(dbfsToLevel(dbfs) * 20) / 20;
      if (speaking !== entry.lastSpeaking || level !== entry.lastLevel) {
        entry.lastSpeaking = speaking;
        entry.lastLevel = level;
        entry.onLevel(speaking, level);
      }
    }
  }

  supportsSinkId(): boolean {
    return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
  }

  /** Routes every current and future remote stream to the given output. */
  async setSinkId(deviceId: string): Promise<void> {
    this.sinkId = deviceId;
    if (!this.supportsSinkId()) return;
    const results = await Promise.allSettled(
      [...this.entries.values()].map((entry) => this.applySink(entry.el)),
    );
    const failed = results.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
  }

  private async applySink(el: HTMLAudioElement): Promise<void> {
    const sink = el as SinkCapableAudio;
    if (!sink.setSinkId) return;
    await sink.setSinkId(this.sinkId);
    // Chromium can pause playback when the sink changes.
    await el.play().catch(() => {});
  }

  detach(userId: string): void {
    const entry = this.entries.get(userId);
    if (!entry) return;
    this.entries.delete(userId);
    entry.source.disconnect();
    entry.analyser.disconnect();
    entry.el.pause();
    entry.el.srcObject = null;
    if (entry.lastSpeaking) entry.onLevel(false, 0);
  }

  stopAll(): void {
    for (const userId of [...this.entries.keys()]) this.detach(userId);
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    if (this.listening) {
      document.removeEventListener("pointerdown", this.unlock);
      this.listening = false;
    }
    void this.context?.close();
    this.context = null;
  }
}

export const remoteAudio = new RemoteAudioManager();
