import { ru } from "../i18n/ru";
import { activeRoom } from "../rtc/connection";
import {
  getMicStream,
  listDevices,
  mapMediaError,
  setStreamEnabled,
  stopStream,
  type MicError,
} from "../rtc/media";
import { SpeakingDetector, dbfsToLevel, rmsToDbfs } from "../rtc/levels";
import { remoteAudio } from "../rtc/remote-audio";
import { remoteMusic } from "../rtc/remote-music";
import { remoteSoundboard } from "../rtc/remote-soundboard.svelte";
import { remoteScreenAudio } from "../rtc/remote-screen-audio";
import { musicEngine } from "../audio/music.svelte";
import { sounds } from "../audio/sounds";
import { fallbackNoiseMode, normalizeNoiseMode, type NoiseMode } from "../rtc/noise";
import { createDenoisedStream, type DenoisePipeline } from "../rtc/denoise";

export type AudioState = "idle" | "starting" | "ready" | "error";

type SinkableAudioContext = AudioContext & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

function applyContextSink(context: AudioContext | null, deviceId: string): void {
  const sinkable = context as SinkableAudioContext | null;
  if (!sinkable?.setSinkId) return;
  void sinkable.setSinkId(deviceId).catch(() => {});
}

type PreparedStream = {
  /** Raw microphone stream; must be stopped when the outgoing stream changes. */
  capture: MediaStream;
  /** Stream handed to peers and the meter (denoised in enhanced mode). */
  outgoing: MediaStream;
  denoise: DenoisePipeline | null;
  /** Effective mode: enhanced falls back to standard on failure. */
  mode: NoiseMode;
};

class AudioStore {
  state = $state<AudioState>("idle");
  stream = $state<MediaStream | null>(null);
  error = $state<string | null>(null);
  outputError = $state<string | null>(null);
  muted = $state(false);
  monitor = $state(false);
  level = $state(0);
  speaking = $state(false);
  inputs = $state<MediaDeviceInfo[]>([]);
  outputs = $state<MediaDeviceInfo[]>([]);
  selectedInputId = $state("");
  selectedOutputId = $state("");
  noiseMode = $state<NoiseMode>("standard");
  noiseWarning = $state<string | null>(null);

  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private captureStream: MediaStream | null = null;
  private denoise: DenoisePipeline | null = null;
  private monitorStream: MediaStream | null = null;
  private monitorSource: MediaStreamAudioSourceNode | null = null;
  private monitorGain: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private detector = new SpeakingDetector();
  private pending: Promise<void> | null = null;
  private switches: Promise<void> = Promise.resolve();

  async start(deviceId?: string): Promise<void> {
    if (this.state === "ready" || this.state === "starting") {
      if (this.pending) await this.pending;
      return;
    }
    this.pending = this.doStart(deviceId).finally(() => {
      this.pending = null;
    });
    await this.pending;
  }

  private async doStart(deviceId?: string): Promise<void> {
    this.state = "starting";
    this.error = null;
    try {
      const targetId = deviceId ?? (this.selectedInputId || undefined);
      const prepared = await this.prepareStream(targetId, this.noiseMode);
      this.noiseMode = prepared.mode;
      this.selectedInputId = targetId ?? "";
      this.captureStream = prepared.capture;
      this.denoise = prepared.denoise;
      this.stream = prepared.outgoing;
      this.context = new AudioContext({ sampleRate: 48000 });
      applyContextSink(this.context, this.selectedOutputId);
      await this.context.resume();

      this.source = this.context.createMediaStreamSource(prepared.outgoing);
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.3;
      this.source.connect(this.analyser);

      this.startMeter();
      this.state = "ready";
      this.muted = false;
      await this.refreshDevices();
    } catch (error) {
      this.error = (error as MicError).message ?? mapMediaError(error).message;
      this.state = "error";
      this.cleanup();
    }
  }

  /**
   * Opens a mic and, for enhanced mode, builds the RNNoise pipeline around it.
   * Any RNNoise failure is contained here: the raw stream is replaced with a
   * fresh standard-mode stream so the caller still gets a working microphone.
   */
  private async prepareStream(
    deviceId: string | undefined,
    mode: NoiseMode,
  ): Promise<PreparedStream> {
    const requested = normalizeNoiseMode(mode);
    const capture = await getMicStream({ deviceId, noiseMode: requested });
    if (requested !== "enhanced") {
      this.noiseWarning = null;
      return { capture, outgoing: capture, denoise: null, mode: requested };
    }

    try {
      const denoise = await createDenoisedStream(capture);
      this.noiseWarning = null;
      return { capture, outgoing: denoise.stream, denoise, mode: "enhanced" };
    } catch (error) {
      console.warn("[zhako] RNNoise init failed, falling back to standard", error);
      stopStream(capture);
      const fallbackMode = fallbackNoiseMode(requested);
      const fallback = await getMicStream({ deviceId, noiseMode: fallbackMode });
      this.noiseWarning = ru.settings.noiseEnhancedFailed;
      return { capture: fallback, outgoing: fallback, denoise: null, mode: fallbackMode };
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.switches.then(task, task);
    this.switches = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private startMeter(): void {
    const buffer = new Float32Array(512);
    this.timer = setInterval(() => {
      if (!this.analyser) return;
      this.analyser.getFloatTimeDomainData(buffer);
      let sum = 0;
      for (const sample of buffer) sum += sample * sample;
      const dbfs = rmsToDbfs(Math.sqrt(sum / buffer.length));
      // Quantize the reactive value to 5% steps; the meter is 1.5px high.
      const level = Math.round(dbfsToLevel(dbfs) * 20) / 20;
      if (level !== this.level) this.level = level;
      const speaking = this.detector.update(dbfs);
      if (speaking !== this.speaking) this.speaking = speaking;
    }, 100);
  }

  toggleMute(): void {
    this.setMuted(!this.muted);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    setStreamEnabled(this.stream, !muted);
  }

  async toggleMonitor(): Promise<void> {
    await this.setMonitor(!this.monitor);
  }

  async setMonitor(enabled: boolean): Promise<void> {
    if (enabled === this.monitor) return;
    if (!enabled) {
      this.stopMonitor();
      return;
    }
    if (!this.context) return;

    try {
      const stream = await getMicStream({
        deviceId: this.selectedInputId || undefined,
        processed: false,
      });
      this.monitorStream = stream;
      this.monitorSource = this.context.createMediaStreamSource(stream);
      this.monitorGain = this.context.createGain();
      this.monitorGain.gain.value = 0.7;
      this.monitorSource.connect(this.monitorGain).connect(this.context.destination);
      await this.context.resume();
      this.monitor = true;
    } catch (error) {
      this.error = mapMediaError(error).message;
      this.stopMonitor();
    }
  }

  private stopMonitor(): void {
    this.monitorSource?.disconnect();
    this.monitorGain?.disconnect();
    stopStream(this.monitorStream);
    this.monitorSource = null;
    this.monitorGain = null;
    this.monitorStream = null;
    this.monitor = false;
  }

  async refreshDevices(): Promise<void> {
    const { inputs, outputs } = await listDevices();
    this.inputs = inputs;
    this.outputs = outputs;
  }

  /**
   * Swaps the capture device without recreating peer connections. The new
   * track replaces the old one on every RTCPeerConnection via Trystero.
   */
  switchInput(deviceId: string): Promise<boolean> {
    return this.enqueue(() => this.doSwitchInput(deviceId));
  }

  private async doSwitchInput(deviceId: string): Promise<boolean> {
    const target = deviceId || undefined;
    if (this.state !== "ready" || !this.stream) {
      await this.start(target);
      return this.state === "ready";
    }
    if ((target ?? "") === this.selectedInputId) return true;

    let prepared: PreparedStream;
    try {
      prepared = await this.prepareStream(target, this.noiseMode);
    } catch (error) {
      this.error = mapMediaError(error).message;
      return false;
    }
    const ok = await this.applyStream(prepared, target);
    if (ok) this.noiseMode = prepared.mode;
    return ok;
  }

  /**
   * Reopens the current device with another noise mode. The live track is
   * swapped through Trystero without recreating peer connections. Enhanced
   * mode falls back to standard if RNNoise cannot start.
   */
  setNoiseMode(mode: NoiseMode): Promise<boolean> {
    return this.enqueue(() => this.doSetNoiseMode(mode));
  }

  private async doSetNoiseMode(mode: NoiseMode): Promise<boolean> {
    const nextMode = normalizeNoiseMode(mode);
    if (nextMode === this.noiseMode) {
      this.noiseWarning = null;
      return true;
    }
    const previous = this.noiseMode;
    if (this.state !== "ready" || !this.stream) {
      this.noiseMode = nextMode;
      this.noiseWarning = null;
      return true;
    }

    let prepared: PreparedStream;
    try {
      prepared = await this.prepareStream(this.selectedInputId || undefined, nextMode);
    } catch (error) {
      this.error = mapMediaError(error).message;
      return false;
    }
    if (!(await this.applyStream(prepared, this.selectedInputId || undefined))) {
      this.noiseMode = previous;
      this.noiseWarning = null;
      return false;
    }
    this.noiseMode = prepared.mode;
    return true;
  }

  private async applyStream(prepared: PreparedStream, targetId?: string): Promise<boolean> {
    const oldTrack = this.stream?.getAudioTracks()[0];
    const newTrack = prepared.outgoing.getAudioTracks()[0];
    if (!newTrack) {
      this.releasePrepared(prepared);
      this.error = ru.errors.micNoTrack;
      return false;
    }

    const room = activeRoom.current;
    if (room && oldTrack) {
      try {
        await room.replaceTrack(oldTrack, newTrack, prepared.outgoing);
      } catch {
        this.releasePrepared(prepared);
        this.error = ru.errors.micSwitchFailed;
        return false;
      }
    }

    const wasMonitoring = this.monitor;
    if (wasMonitoring) this.stopMonitor();

    const previousStream = this.stream;
    const previousCapture = this.captureStream;
    const previousDenoise = this.denoise;

    this.stream = prepared.outgoing;
    this.captureStream = prepared.capture;
    this.denoise = prepared.denoise;
    this.selectedInputId = targetId ?? "";
    newTrack.enabled = !this.muted;
    this.rebindAnalyser(prepared.outgoing);

    previousDenoise?.dispose();
    stopStream(previousStream);
    if (previousCapture !== previousStream) stopStream(previousCapture);

    if (wasMonitoring) await this.setMonitor(true);
    return true;
  }

  /** Stops a prepared stream that never became the active outgoing stream. */
  private releasePrepared(prepared: PreparedStream): void {
    prepared.denoise?.dispose();
    stopStream(prepared.outgoing);
    if (prepared.capture !== prepared.outgoing) stopStream(prepared.capture);
  }

  private rebindAnalyser(stream: MediaStream): void {
    if (!this.context) {
      this.context = new AudioContext({ sampleRate: 48000 });
      applyContextSink(this.context, this.selectedOutputId);
    }
    this.source?.disconnect();
    this.analyser?.disconnect();
    this.source = this.context.createMediaStreamSource(stream);
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.3;
    this.source.connect(this.analyser);
    this.detector = new SpeakingDetector();
    this.level = 0;
    this.speaking = false;
  }

  /** Routes remote peers and background music to the selected speaker. */
  async setOutput(deviceId: string): Promise<void> {
    const previous = this.selectedOutputId;
    this.selectedOutputId = deviceId;
    this.outputError = null;
    try {
      await this.applyOutput(deviceId);
    } catch {
      this.selectedOutputId = previous;
      this.outputError = ru.errors.outputSwitchFailed;
      await this.applyOutput(previous).catch(() => {});
    }
  }

  async applyOutput(deviceId: string): Promise<void> {
    applyContextSink(this.context, deviceId);
    await remoteAudio.setSinkId(deviceId);
    await Promise.allSettled([
      remoteMusic.setSinkId(deviceId),
      musicEngine.setLocalSinkId(deviceId),
      remoteSoundboard.setSinkId(deviceId),
      remoteScreenAudio.setSinkId(deviceId),
      sounds.setSinkId(deviceId),
    ]);
  }

  stop(): void {
    this.stopMonitor();
    this.cleanup();
    this.state = "idle";
    this.muted = false;
    this.level = 0;
    this.speaking = false;
    this.error = null;
    this.noiseWarning = null;
  }

  private cleanup(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.detector = new SpeakingDetector();
    this.source?.disconnect();
    this.analyser?.disconnect();
    this.denoise?.dispose();
    this.denoise = null;
    stopStream(this.stream);
    if (this.captureStream !== this.stream) stopStream(this.captureStream);
    this.source = null;
    this.analyser = null;
    this.stream = null;
    this.captureStream = null;
    void this.context?.close();
    this.context = null;
  }
}

export const audio = new AudioStore();
