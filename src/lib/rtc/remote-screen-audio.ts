/**
 * Plays the audio track of a remote screen share. Kept separate from the
 * voice pipeline so viewers can mute or lower the stream independently.
 */
type SinkCapableAudio = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

class RemoteScreenAudioManager {
  private entries = new Map<string, HTMLAudioElement>();
  private volume = 0.8;
  private muted = false;
  private sinkId = "";

  attach(userId: string, stream: MediaStream): void {
    const track = stream.getAudioTracks()[0];
    if (!track) {
      this.detach(userId);
      return;
    }

    let element = this.entries.get(userId);
    if (!element) {
      element = new Audio();
      element.autoplay = true;
      this.entries.set(userId, element);
    }

    element.srcObject = new MediaStream([track]);
    element.volume = this.muted ? 0 : this.volume;
    if (this.sinkId) {
      void this.applySink(element).catch(() => {});
    } else {
      void element.play().catch(() => {
        // Autoplay may need a gesture; the stream stays attached for a retry.
      });
    }
  }

  supportsSinkId(): boolean {
    return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
  }

  async setSinkId(deviceId: string): Promise<void> {
    this.sinkId = deviceId;
    if (!this.supportsSinkId()) return;
    await Promise.all([...this.entries.values()].map((element) => this.applySink(element)));
  }

  private async applySink(element: HTMLAudioElement): Promise<void> {
    const sink = element as SinkCapableAudio;
    if (sink.setSinkId) await sink.setSinkId(this.sinkId);
    await element.play().catch(() => {});
  }

  setVolume(percent: number): void {
    const value = Math.min(100, Math.max(0, Math.round(percent)));
    this.volume = value / 100;
    for (const element of this.entries.values()) {
      element.volume = this.muted ? 0 : this.volume;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const element of this.entries.values()) {
      element.volume = muted ? 0 : this.volume;
    }
  }

  detach(userId: string): void {
    const element = this.entries.get(userId);
    if (!element) return;
    element.pause();
    element.srcObject = null;
    element.remove();
    this.entries.delete(userId);
  }

  stopAll(): void {
    for (const userId of [...this.entries.keys()]) this.detach(userId);
  }
}

export const remoteScreenAudio = new RemoteScreenAudioManager();
