import { describe, expect, it } from "vitest";
import { DBFS_OFF, DBFS_ON, SpeakingDetector, dbfsToLevel, rmsToDbfs } from "./levels";

describe("levels", () => {
  it("converts RMS to dBFS", () => {
    expect(rmsToDbfs(1)).toBeCloseTo(0);
    expect(rmsToDbfs(0.001)).toBeCloseTo(-60);
    expect(rmsToDbfs(0)).toBeLessThan(-100);
  });

  it("maps dBFS to a clamped 0..1 level", () => {
    expect(dbfsToLevel(-60)).toBe(0);
    expect(dbfsToLevel(-30)).toBeCloseTo(0.5);
    expect(dbfsToLevel(0)).toBe(1);
    expect(dbfsToLevel(-120)).toBe(0);
    expect(dbfsToLevel(10)).toBe(1);
  });

  it("uses hysteresis and a 300 ms hold", () => {
    const detector = new SpeakingDetector();
    expect(detector.update(DBFS_ON - 1, 0)).toBe(false);
    expect(detector.update(DBFS_ON + 1, 100)).toBe(true);
    expect(detector.update(DBFS_OFF - 1, 200)).toBe(true);
    expect(detector.update(DBFS_OFF - 1, 399)).toBe(true);
    expect(detector.update(DBFS_OFF - 1, 401)).toBe(false);
    expect(detector.update(DBFS_ON - 1, 500)).toBe(false);
    expect(detector.update(DBFS_ON + 1, 600)).toBe(true);
  });
});
