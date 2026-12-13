export const SOUNDBOARD_RATE_MS = 2000;

class SoundboardEngine {
  stream = $state<MediaStream | null>(null);
  notice = $state("");
  playing = $state(false);
  volume = $state(70);

  private context: AudioContext | null = null;
  private localGain: GainNode | null = null;
  private streamGain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private lastPlayAt = 0;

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
    return destination.stream;
  }

  setVolume(percent: number): void {
    this.volume = Math.min(100, Math.max(0, Math.round(percent)));
    if (this.localGain) this.localGain.gain.value = (this.volume / 100) * 0.8;
  }

  async play(buffer: AudioBuffer): Promise<boolean> {
    const now = performance.now();
    if (now - this.lastPlayAt < SOUNDBOARD_RATE_MS) return false;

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
      this.lastPlayAt = now;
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
    this.lastPlayAt = 0;
  }
}

export const soundboard = new SoundboardEngine();
