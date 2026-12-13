/**
 * Local soundboard mixer. One AudioContext feeds two destinations: the local
 * speakers and a dedicated MediaStream that is sent to the room. The stream is
 * deliberately separate from the microphone, so mute and PTT do not silence it.
 */
class SoundboardEngine {
  stream = $state<MediaStream | null>(null);
  notice = $state("");

  private context: AudioContext | null = null;
  private localGain: GainNode | null = null;
  private streamGain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;

  ensureStream(): MediaStream {
    if (this.stream) return this.stream;

    const context = new AudioContext({ sampleRate: 48_000 });
    const destination = context.createMediaStreamDestination();
    const localGain = context.createGain();
    const streamGain = context.createGain();

    localGain.gain.value = 0.8;
    streamGain.gain.value = 1;
    localGain.connect(context.destination);
    streamGain.connect(destination);

    this.context = context;
    this.localGain = localGain;
    this.streamGain = streamGain;
    this.stream = destination.stream;
    return this.stream;
  }

  /** Plays a decoded buffer locally and into the outgoing room stream. */
  async play(buffer: AudioBuffer): Promise<boolean> {
    const context = this.context ?? (this.ensureStream(), this.context);
    if (!context || !this.localGain || !this.streamGain) return false;

    try {
      await context.resume();
      this.stop();

      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.localGain);
      source.connect(this.streamGain);
      source.onended = () => {
        if (this.source === source) this.source = null;
      };
      this.source = source;
      source.start();
      return true;
    } catch {
      return false;
    }
  }

  stop(): void {
    if (!this.source) return;
    const source = this.source;
    this.source = null;
    source.onended = null;
    try {
      source.stop();
    } catch {
      // Already ended.
    }
  }

  notify(text: string): void {
    this.notice = text;
  }

  clearNotice(): void {
    this.notice = "";
  }

  reset(): void {
    this.stop();
    this.notice = "";
  }
}

export const soundboard = new SoundboardEngine();
