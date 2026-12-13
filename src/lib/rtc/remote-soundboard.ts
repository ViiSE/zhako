/** Plays the continuous soundboard track of every peer. */
class RemoteSoundboardManager {
  private entries = new Map<string, HTMLAudioElement>();

  attach(userId: string, stream: MediaStream): void {
    let audio = this.entries.get(userId);
    if (!audio) {
      audio = new Audio();
      audio.autoplay = true;
      audio.setAttribute("playsinline", "");
      this.entries.set(userId, audio);
    }

    if (audio.srcObject !== stream) audio.srcObject = stream;
    audio.volume = 1;
    void audio.play().catch(() => {});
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
