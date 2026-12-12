import type { PeerInfo } from "trystero";
import { ru } from "../i18n/ru";

export type LinkQuality = "good" | "warn" | "bad" | "unknown";

export type PeerStats = {
  userId: string;
  rttMs: number | null;
  lossPct: number | null;
  jitterMs: number | null;
  bitrateKbps: number | null;
  videoBitrateKbps: number | null;
  videoFps: number | null;
  videoWidth: number | null;
  videoHeight: number | null;
  quality: LinkQuality;
};

export type LinkStats = {
  rttMs: number | null;
  lossPct: number | null;
  quality: LinkQuality;
  peers: Record<string, PeerStats>;
};

export const EMPTY_STATS: LinkStats = {
  rttMs: null,
  lossPct: null,
  quality: "unknown",
  peers: {},
};

const QUALITY_RANK: Record<LinkQuality, number> = {
  unknown: 0,
  good: 1,
  warn: 2,
  bad: 3,
};

export function qualityOf(
  rttMs: number | null,
  lossPct: number | null,
  jitterMs: number | null,
  packetsReceived: number,
): LinkQuality {
  if (packetsReceived === 0) return "unknown";
  const bad =
    (rttMs !== null && rttMs > 300) ||
    (lossPct !== null && lossPct > 5) ||
    (jitterMs !== null && jitterMs > 60);
  if (bad) return "bad";
  const warn =
    (rttMs !== null && rttMs > 150) ||
    (lossPct !== null && lossPct > 1) ||
    (jitterMs !== null && jitterMs > 30);
  return warn ? "warn" : "good";
}

export function qualityLabel(quality: LinkQuality): string {
  switch (quality) {
    case "good":
      return ru.stats.quality.good;
    case "warn":
      return ru.stats.quality.warn;
    case "bad":
      return ru.stats.quality.bad;
    default:
      return ru.stats.quality.unknown;
  }
}

function worstQuality(peers: PeerStats[]): LinkQuality {
  let worst: LinkQuality = "unknown";
  for (const peer of peers) {
    if (QUALITY_RANK[peer.quality] > QUALITY_RANK[worst]) worst = peer.quality;
  }
  return worst;
}

type Previous = { bytes: number; videoBytes: number; at: number };

/**
 * Samples RTCPeerConnection stats every two seconds. Produces per-peer
 * RTT/loss/jitter/bitrate plus an aggregate for the room header.
 */
export function startStatsSampler(
  getPeers: () => Record<string, PeerInfo>,
  onUpdate: (stats: LinkStats) => void,
  intervalMs = 2000,
): () => void {
  let stopped = false;
  let running = false;
  const previous = new Map<string, Previous>();

  async function sample(): Promise<void> {
    if (stopped || running) return;
    running = true;
    const sampledAt = performance.now();

    try {
      const peers: PeerStats[] = [];
      let totalLost = 0;
      let totalReceived = 0;

      for (const peer of Object.values(getPeers())) {
        const userId = peer.userId;
        const pc = peer.connection;
        if (!pc) continue;

        try {
          const report = await pc.getStats();
          let rttMs: number | null = null;
          let lost = 0;
          let received = 0;
          let jitterSum = 0;
          let jitterCount = 0;
          let bytes = 0;
          let videoBytes = 0;
          let videoFps: number | null = null;
          let videoWidth: number | null = null;
          let videoHeight: number | null = null;

          report.forEach((raw) => {
            const stat = raw as unknown as Record<string, unknown>;
            if (
              stat.type === "candidate-pair" &&
              stat.state === "succeeded" &&
              (stat.nominated === true || stat.selected === true)
            ) {
              const rtt = stat.currentRoundTripTime;
              if (typeof rtt === "number") rttMs = rtt * 1000;
            }
            if (stat.type === "inbound-rtp" && stat.kind === "audio") {
              if (typeof stat.packetsLost === "number") lost += stat.packetsLost;
              if (typeof stat.packetsReceived === "number") received += stat.packetsReceived;
              if (typeof stat.bytesReceived === "number") bytes += stat.bytesReceived;
              if (typeof stat.jitter === "number") {
                jitterSum += stat.jitter;
                jitterCount += 1;
              }
            }
            if (stat.type === "inbound-rtp" && stat.kind === "video") {
              if (typeof stat.bytesReceived === "number") videoBytes += stat.bytesReceived;
              if (typeof stat.framesPerSecond === "number") videoFps = stat.framesPerSecond;
              if (typeof stat.frameWidth === "number") videoWidth = stat.frameWidth;
              if (typeof stat.frameHeight === "number") videoHeight = stat.frameHeight;
            }
          });

          const total = lost + received;
          totalLost += lost;
          totalReceived += received;
          const lossPct = total > 0 ? (lost / total) * 100 : null;
          const jitterMs = jitterCount > 0 ? (jitterSum / jitterCount) * 1000 : null;

          let bitrateKbps: number | null = null;
          let videoBitrateKbps: number | null = null;
          const prev = previous.get(userId);
          if (prev && sampledAt > prev.at) {
            const seconds = (sampledAt - prev.at) / 1000;
            if (bytes > 0) bitrateKbps = ((bytes - prev.bytes) * 8) / seconds / 1000;
            if (videoBytes > 0) {
              videoBitrateKbps = ((videoBytes - prev.videoBytes) * 8) / seconds / 1000;
            }
          }
          if (bytes > 0 || videoBytes > 0) {
            previous.set(userId, { bytes, videoBytes, at: sampledAt });
          }

          peers.push({
            userId,
            rttMs,
            lossPct,
            jitterMs,
            bitrateKbps,
            videoBitrateKbps,
            videoFps,
            videoWidth,
            videoHeight,
            quality: qualityOf(rttMs, lossPct, jitterMs, received),
          });
        } catch {
          // Connection can close between getPeers() and getStats().
        }
      }

      if (stopped) return;

      const withRtt = peers.filter((peer) => peer.rttMs !== null);
      const totalPackets = totalLost + totalReceived;
      onUpdate({
        rttMs:
          withRtt.length > 0
            ? withRtt.reduce((sum, peer) => sum + (peer.rttMs ?? 0), 0) / withRtt.length
            : null,
        lossPct: totalPackets > 0 ? (totalLost / totalPackets) * 100 : null,
        quality: worstQuality(peers),
        peers: Object.fromEntries(peers.map((peer) => [peer.userId, peer])),
      });
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => void sample(), intervalMs);
  void sample();

  return () => {
    stopped = true;
    clearInterval(timer);
    previous.clear();
  };
}
