export const DBFS_ON = -38;
export const DBFS_OFF = -45;
export const HOLD_MS = 300;

export function rmsToDbfs(rms: number): number {
  return 20 * Math.log10(Math.max(rms, 1e-7));
}

/** Map -60..0 dBFS to 0..1 for the UI. */
export function dbfsToLevel(dbfs: number): number {
  const min = -60;
  const max = 0;
  return Math.min(1, Math.max(0, (dbfs - min) / (max - min)));
}

/** Hysteresis + 300 ms hold, so the speaking ring does not flicker. */
export class SpeakingDetector {
  speaking = false;
  private lastLoudAt = 0;

  update(dbfs: number, now = Date.now()): boolean {
    const threshold = this.speaking ? DBFS_OFF : DBFS_ON;
    if (dbfs > threshold) {
      this.speaking = true;
      this.lastLoudAt = now;
    } else if (this.speaking && now - this.lastLoudAt > HOLD_MS) {
      this.speaking = false;
    }
    return this.speaking;
  }
}
