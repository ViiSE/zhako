type SinkCapableAudio = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

/**
 * Plays the single shared background-music stream of the current host.
 * Music never goes through remoteAudio/VAD; the audio element stays outside
 * the DOM and has its own personal volume/mute on the listener side.
 */
class RemoteMusicManager {
  private audio: HTMLAudioElement | null = null;
  private owner = "";
  private volume = 0.8;
  private muted = false;
  private sinkId = "";
  private cleanupTrack: (() => void) | null = null;
  private onEnded: (() => void) | null = null;

  get currentOwner(): string {
    return this.owner;
  }

  setOnEnded(handler: (() => void) | null): void {
    this.onEnded = handler;
  }

  setVolume(percent: number): void {
    this.volume = Math.min(1, Math.max(0, percent / 100));
    if (this.audio) this.audio.volume = this.volume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.audio) this.audio.muted = muted;
  }

  supportsSinkId(): boolean {
    return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
  }

  /** Routes the current and future music element to the selected output. */
  async setSinkId(deviceId: string): Promise<void> {
    this.sinkId = deviceId;
    if (!this.supportsSinkId() || !this.audio) return;
    await this.applySink(this.audio);
  }

  private async applySink(el: HTMLAudioElement): Promise<void> {
    const sink = el as SinkCapableAudio;
    if (sink.setSinkId) await sink.setSinkId(this.sinkId);
    await el.play().catch(() => {});
  }

  attach(userId: string, stream: MediaStream): boolean {
    if (this.owner && this.owner !== userId) return false;
    this.owner = userId;

    if (!this.audio) {
      this.audio = new Audio();
      this.audio.autoplay = true;
      this.audio.preload = "auto";
      this.audio.setAttribute("playsinline", "");
    }
    this.cleanupTrack?.();
    this.cleanupTrack = null;

    const track = stream.getAudioTracks()[0];
    if (track) {
      const handleEnded = () => {
        if (this.owner === userId) {
          this.detach();
          this.onEnded?.();
        }
      };
      track.addEventListener("ended", handleEnded, { once: true });
      this.cleanupTrack = () => track.removeEventListener("ended", handleEnded);
    }

    if (this.audio.srcObject !== stream) this.audio.srcObject = stream;
    this.audio.volume = this.volume;
    this.audio.muted = this.muted;
    if (this.sinkId && this.supportsSinkId()) void this.applySink(this.audio).catch(() => {});
    else void this.audio.play().catch(() => {});
    return true;
  }

  detach(): void {
    this.cleanupTrack?.();
    this.cleanupTrack = null;
    this.owner = "";
    if (this.audio) {
      this.audio.pause();
      this.audio.srcObject = null;
    }
  }

  stopAll(): void {
    this.detach();
  }
}

export const remoteMusic = new RemoteMusicManager();
