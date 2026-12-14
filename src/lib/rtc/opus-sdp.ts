const OPUS_PARAMS: Record<string, string> = {
  stereo: "1",
  "sprop-stereo": "1",
  usedtx: "0",
  maxaveragebitrate: "128000",
};

function mungeAudioSection(lines: string[]): string[] {
  const opusPts = new Set<string>();
  for (const line of lines) {
    const match = /^a=rtpmap:(\d+) opus\/48000\/2/i.exec(line);
    if (match?.[1]) opusPts.add(match[1]);
  }
  if (opusPts.size === 0) return lines;

  const result = lines.slice();
  for (const pt of opusPts) {
    const fmtpIndex = result.findIndex((line) => line.startsWith(`a=fmtp:${pt} `));
    if (fmtpIndex >= 0) {
      const line = result[fmtpIndex]!;
      const prefix = `a=fmtp:${pt} `;
      const params = new Map<string, string>();
      for (const part of line.slice(prefix.length).split(";")) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const eq = trimmed.indexOf("=");
        if (eq < 0) params.set(trimmed, "");
        else params.set(trimmed.slice(0, eq), trimmed.slice(eq + 1));
      }
      for (const [key, value] of Object.entries(OPUS_PARAMS)) params.set(key, value);
      const serialized = [...params.entries()]
        .map(([key, value]) => (value === "" ? key : `${key}=${value}`))
        .join(";");
      result[fmtpIndex] = `${prefix}${serialized}`;
      continue;
    }

    const rtpmapIndex = result.findIndex((line) =>
      new RegExp(`^a=rtpmap:${pt} opus/48000/2`, "i").test(line),
    );
    const params = Object.entries(OPUS_PARAMS)
      .map(([key, value]) => `${key}=${value}`)
      .join(";");
    result.splice(rtpmapIndex + 1, 0, `a=fmtp:${pt} ${params}`);
  }
  return result;
}

/**
 * Adds the music-friendly Opus fmtp parameters to every audio section that
 * offers Opus: stereo, no DTX and a 128 kbps average bitrate ceiling.
 */
export function mungeOpusSdp(sdp: string): string {
  if (!sdp) return sdp;
  const newline = sdp.includes("\r\n") ? "\r\n" : "\n";
  const trailing = sdp.endsWith(newline);
  const lines = sdp.split(newline);
  if (trailing) lines.pop();

  const sections: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line.startsWith("m=") && current.length > 0) {
      sections.push(current);
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) sections.push(current);

  const munged = sections.flatMap((section) =>
    section[0]?.startsWith("m=audio") ? mungeAudioSection(section) : section,
  );
  return munged.join(newline) + (trailing ? newline : "");
}

type PcWithMunge = RTCPeerConnection & { __zhakoOpusMunge?: boolean };

function mungeDescription<T extends { sdp?: string }>(description: T): T {
  if (!description || typeof description.sdp !== "string") return description;
  return { ...description, sdp: mungeOpusSdp(description.sdp) };
}

/**
 * Applies the Opus fmtp hints to SDP offered and received by every zhako
 * peer connection. Kept as a prototype hook because Trystero owns the peer
 * connection lifecycle and exposes no SDP interception point.
 */
export function installOpusSdpMunging(): void {
  if (typeof RTCPeerConnection === "undefined") return;
  const proto = RTCPeerConnection.prototype as PcWithMunge;
  if (proto.__zhakoOpusMunge) return;
  proto.__zhakoOpusMunge = true;

  type SetLocal = (
    this: RTCPeerConnection,
    description?: RTCLocalSessionDescriptionInit,
  ) => Promise<void>;
  const originalSetLocal = proto.setLocalDescription as unknown as SetLocal;
  proto.setLocalDescription = async function (
    this: RTCPeerConnection,
    description?: RTCLocalSessionDescriptionInit,
  ): Promise<void> {
    if (description?.sdp) {
      return originalSetLocal.call(this, mungeDescription(description));
    }
    if (description?.type === "rollback" || description?.type === "pranswer") {
      return originalSetLocal.call(this, description);
    }
    const type =
      description?.type ?? (this.signalingState === "have-remote-offer" ? "answer" : "offer");
    const generated = type === "answer" ? await this.createAnswer() : await this.createOffer();
    return originalSetLocal.call(this, {
      type,
      sdp: mungeOpusSdp(generated.sdp ?? ""),
    });
  } as unknown as typeof proto.setLocalDescription;

  const originalSetRemote = proto.setRemoteDescription as unknown as SetLocal;
  proto.setRemoteDescription = async function (
    this: RTCPeerConnection,
    description?: RTCLocalSessionDescriptionInit,
  ): Promise<void> {
    if (description?.sdp) {
      return originalSetRemote.call(this, mungeDescription(description));
    }
    return originalSetRemote.call(this, description);
  } as unknown as typeof proto.setRemoteDescription;
}
