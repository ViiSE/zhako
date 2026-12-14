import type { PeerInfo } from "trystero";

/**
 * Sets the maximum bitrate for one outgoing audio track on every peer.
 * Best-effort: browsers may reject a parameter update during renegotiation.
 */
export async function applyAudioSenderParams(
  peers: Record<string, PeerInfo>,
  track: MediaStreamTrack | null,
  maxBitrate: number,
): Promise<void> {
  if (!track) return;
  await Promise.allSettled(
    Object.values(peers).map(async (peer) => {
      const connection = peer.connection;
      if (!connection) return;
      for (const sender of connection.getSenders()) {
        if (sender.track !== track) continue;
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          const encoding = params.encodings[0];
          if (encoding) encoding.maxBitrate = maxBitrate;
          await sender.setParameters(params);
        } catch {
          // Default sender parameters are still valid.
        }
      }
    }),
  );
}
