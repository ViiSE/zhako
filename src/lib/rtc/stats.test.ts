import { describe, expect, it } from "vitest";
import type { PeerInfo } from "trystero";
import { qualityLabel, qualityOf, startStatsSampler, type LinkStats } from "./stats";

describe("connection quality", () => {
  it("is unknown until audio packets arrive", () => {
    expect(qualityOf(10, 0, 1, 0)).toBe("unknown");
    expect(qualityLabel("unknown")).toBe("нет данных");
  });

  it("marks clean links as good", () => {
    expect(qualityOf(40, 0, 5, 100)).toBe("good");
    expect(qualityOf(null, null, null, 1)).toBe("good");
  });

  it("downgrades on rtt, loss or jitter", () => {
    expect(qualityOf(200, 0, 10, 100)).toBe("warn");
    expect(qualityOf(40, 2, 10, 100)).toBe("warn");
    expect(qualityOf(40, 0, 40, 100)).toBe("warn");
    expect(qualityOf(400, 0, 10, 100)).toBe("bad");
    expect(qualityOf(40, 8, 10, 100)).toBe("bad");
    expect(qualityOf(40, 0, 90, 100)).toBe("bad");
  });
});

describe("stats sampler", () => {
  it("keys per-peer stats by userId, not by peer connection id", async () => {
    const report = new Map<string, Record<string, unknown>>([
      [
        "pair",
        {
          type: "candidate-pair",
          state: "succeeded",
          nominated: true,
          currentRoundTripTime: 0.02,
        },
      ],
      [
        "audio",
        {
          type: "inbound-rtp",
          kind: "audio",
          packetsLost: 0,
          packetsReceived: 100,
          bytesReceived: 2000,
          jitter: 0.002,
        },
      ],
      [
        "video",
        {
          type: "inbound-rtp",
          kind: "video",
          bytesReceived: 50000,
          framesPerSecond: 15,
          frameWidth: 1920,
          frameHeight: 1080,
        },
      ],
    ]);
    const connection = { getStats: async () => report };
    const peers = {
      "peer-connection-id": { userId: "user-1", connection },
    } as unknown as Record<string, PeerInfo>;

    const updates: LinkStats[] = [];
    const stop = startStatsSampler(
      () => peers,
      (stats) => updates.push(stats),
      60_000,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    stop();

    const latest = updates[0];
    expect(latest?.peers["user-1"]?.rttMs).toBeCloseTo(20);
    expect(latest?.peers["user-1"]?.quality).toBe("good");
    expect(latest?.peers["user-1"]?.videoWidth).toBe(1920);
    expect(latest?.peers["user-1"]?.videoHeight).toBe(1080);
    expect(latest?.peers["user-1"]?.videoFps).toBe(15);
    expect(latest?.peers["peer-connection-id"]).toBeUndefined();
  });
});
