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
import { normalizeNoiseMode, type NoiseMode } from "../rtc/noise";

export type AudioState = "idle" | "starting" | "ready" | "error";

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

  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private monitorStream: MediaStream | null = null;
  private monitorSource: MediaStreamAudioSourceNode | null = null;
  private monitorGain: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private detector = new SpeakingDetector();
  private pending: Promise<void> | null = null;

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
      const stream = await getMicStream({ deviceId: targetId, noiseMode: this.noiseMode });
      this.selectedInputId = targetId ?? "";
      this.stream = stream;
      this.context = new AudioContext({ sampleRate: 48000 });
      await this.context.resume();

      this.source = this.context.createMediaStreamSource(stream);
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
  async switchInput(deviceId: string): Promise<boolean> {
    const target = deviceId || undefined;
    if (this.state !== "ready" || !this.stream) {
      await this.start(target);
      return this.state === "ready";
    }
    if ((target ?? "") === this.selectedInputId) return true;

    let next: MediaStream;
    try {
      next = await getMicStream({ deviceId: target, noiseMode: this.noiseMode });
    } catch (error) {
      this.error = mapMediaError(error).message;
      return false;
    }
    return this.applyStream(next, target);
  }

  /**
   * Reopens the current device with another noise mode. The live track is
   * swapped through Trystero without recreating peer connections.
   */
  async setNoiseMode(mode: NoiseMode): Promise<boolean> {
    const nextMode = normalizeNoiseMode(mode);
    if (nextMode === this.noiseMode) return true;
    const previous = this.noiseMode;
    this.noiseMode = nextMode;
    if (this.state !== "ready" || !this.stream) return true;

    let next: MediaStream;
    try {
      next = await getMicStream({
        deviceId: this.selectedInputId || undefined,
        noiseMode: nextMode,
      });
    } catch (error) {
      this.noiseMode = previous;
      this.error = mapMediaError(error).message;
      return false;
    }
    if (!(await this.applyStream(next, this.selectedInputId || undefined))) {
      this.noiseMode = previous;
      return false;
    }
    return true;
  }

  private async applyStream(next: MediaStream, targetId?: string): Promise<boolean> {
    const oldTrack = this.stream?.getAudioTracks()[0];
    const newTrack = next.getAudioTracks()[0];
    if (!newTrack) {
      stopStream(next);
      this.error = ru.errors.micNoTrack;
      return false;
    }

    const room = activeRoom.current;
    if (room && oldTrack) {
      try {
        await room.replaceTrack(oldTrack, newTrack, next);
      } catch {
        stopStream(next);
        this.error = ru.errors.micSwitchFailed;
        return false;
      }
    }

    const wasMonitoring = this.monitor;
    if (wasMonitoring) this.stopMonitor();

    this.stream = next;
    this.selectedInputId = targetId ?? "";
    newTrack.enabled = !this.muted;
    this.rebindAnalyser(next);
    oldTrack?.stop();

    if (wasMonitoring) await this.setMonitor(true);
    return true;
  }

  private rebindAnalyser(stream: MediaStream): void {
    if (!this.context) this.context = new AudioContext({ sampleRate: 48000 });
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

  /** Routes remote peers to the selected speaker. No-op if unsupported. */
  async setOutput(deviceId: string): Promise<void> {
    const previous = this.selectedOutputId;
    this.selectedOutputId = deviceId;
    this.outputError = null;
    try {
      await remoteAudio.setSinkId(deviceId);
    } catch {
      this.selectedOutputId = previous;
      this.outputError = ru.errors.outputSwitchFailed;
      await remoteAudio.setSinkId(previous).catch(() => {});
    }
  }

  stop(): void {
    this.stopMonitor();
    this.cleanup();
    this.state = "idle";
    this.muted = false;
    this.level = 0;
    this.speaking = false;
    this.error = null;
  }

  private cleanup(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.detector = new SpeakingDetector();
    this.source?.disconnect();
    this.analyser?.disconnect();
    stopStream(this.stream);
    this.source = null;
    this.analyser = null;
    this.stream = null;
    void this.context?.close();
    this.context = null;
  }
}

export const audio = new AudioStore();
