type SinkCapableAudio = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

/** Plays the continuous soundboard track of every peer. */
class RemoteSoundboardManager {
  private entries = new Map<string, HTMLAudioElement>();
  private volume = 0.7;
  private sinkId = "";
  private mutedIds = $state<string[]>([]);

  setVolume(percent: number): void {
    this.volume = Math.min(1, Math.max(0, percent / 100));
    for (const audio of this.entries.values()) audio.volume = this.volume;
  }

  isUserMuted(userId: string): boolean {
    return this.mutedIds.includes(userId);
  }

  setUserMuted(userId: string, muted: boolean): void {
    const present = this.mutedIds.includes(userId);
    if (muted && !present) this.mutedIds = [...this.mutedIds, userId];
    if (!muted && present) this.mutedIds = this.mutedIds.filter((id) => id !== userId);
    const audio = this.entries.get(userId);
    if (audio) this.applyMute(audio, userId);
  }

  toggleUserMuted(userId: string): void {
    this.setUserMuted(userId, !this.isUserMuted(userId));
  }

  clearMutedUsers(): void {
    if (this.mutedIds.length === 0) return;
    this.mutedIds = [];
    for (const [userId, audio] of this.entries) this.applyMute(audio, userId);
  }

  private applyMute(audio: HTMLAudioElement, userId: string): void {
    audio.muted = this.isUserMuted(userId);
  }

  attach(userId: string, stream: MediaStream): void {
    let audio = this.entries.get(userId);
    if (!audio) {
      audio = new Audio();
      audio.autoplay = true;
      audio.setAttribute("playsinline", "");
      this.entries.set(userId, audio);
    }

    if (audio.srcObject !== stream) audio.srcObject = stream;
    audio.volume = this.volume;
    this.applyMute(audio, userId);
    if (this.sinkId) {
      void this.applySink(audio).catch(() => {});
    } else {
      void audio.play().catch(() => {});
    }
  }

  supportsSinkId(): boolean {
    return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
  }

  async setSinkId(deviceId: string): Promise<void> {
    this.sinkId = deviceId;
    if (!this.supportsSinkId()) return;
    await Promise.all([...this.entries.values()].map((audio) => this.applySink(audio)));
  }

  private async applySink(audio: HTMLAudioElement): Promise<void> {
    const sink = audio as SinkCapableAudio;
    if (sink.setSinkId) await sink.setSinkId(this.sinkId);
    await audio.play().catch(() => {});
  }

  detach(userId: string): void {
    const audio = this.entries.get(userId);
    if (!audio) return;
    audio.srcObject = null;
    audio.remove();
    this.entries.delete(userId);
  }

  stopAll(): void {
    for (const userId of [...this.entries.keys()]) this.detach(userId);
  }
}

export const remoteSoundboard = new RemoteSoundboardManager();
