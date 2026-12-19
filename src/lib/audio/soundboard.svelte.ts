class SoundboardEngine {
  stream = $state<MediaStream | null>(null);
  notice = $state("");
  playing = $state(false);
  volume = $state(70);

  private context: AudioContext | null = null;
  private sinkId = "";
  private localGain: GainNode | null = null;
  private streamGain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;

  ensureStream(): MediaStream {
    if (this.stream) return this.stream;

    const context = new AudioContext({ sampleRate: 48000 });
    const destination = context.createMediaStreamDestination();
    const localGain = context.createGain();
    const streamGain = context.createGain();

    localGain.gain.value = (this.volume / 100) * 0.8;
    streamGain.gain.value = 1;
    localGain.connect(context.destination);
    streamGain.connect(destination);

    this.context = context;
    this.localGain = localGain;
    this.streamGain = streamGain;
    this.stream = destination.stream;
    if (this.sinkId) {
      const sinkable = context as AudioContext & { setSinkId?: (id: string) => Promise<void> };
      if (sinkable.setSinkId) void sinkable.setSinkId(this.sinkId).catch(() => {});
    }
    return destination.stream;
  }

  async setSinkId(deviceId: string): Promise<void> {
    this.sinkId = deviceId;
    if (!this.context) return;
    const sinkable = this.context as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (sinkable.setSinkId) await sinkable.setSinkId(deviceId);
  }

  setVolume(percent: number): void {
    this.volume = Math.min(100, Math.max(0, Math.round(percent)));
    if (this.localGain) this.localGain.gain.value = (this.volume / 100) * 0.8;
  }

  async play(buffer: AudioBuffer): Promise<boolean> {
    this.ensureStream();
    const context = this.context;
    if (!context) return false;

    try {
      await context.resume();
      this.stop();
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.localGain!);
      source.connect(this.streamGain!);
      source.onended = () => {
        if (this.source === source) {
          this.source = null;
          this.playing = false;
        }
      };
      this.source = source;
      this.playing = true;
      source.start();
      return true;
    } catch {
      this.playing = false;
      return false;
    }
  }

  stop(): void {
    const source = this.source;
    this.source = null;
    this.playing = false;
    if (!source) return;
    try {
      source.onended = null;
      source.stop();
    } catch {
      // Source may already have ended.
    }
  }

  notify(message: string): void {
    this.notice = message;
  }

  clearNotice(): void {
    this.notice = "";
  }

  reset(): void {
    this.stop();
  }
}

export const soundboard = new SoundboardEngine();
