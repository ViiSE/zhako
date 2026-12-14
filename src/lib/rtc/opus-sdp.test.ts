import { describe, expect, it } from "vitest";
import { mungeOpusSdp } from "./opus-sdp";

const base = [
  "v=0",
  "o=- 1 2 IN IP4 127.0.0.1",
  "s=-",
  "t=0 0",
  "m=audio 9 UDP/TLS/RTP/SAVPF 111",
  "c=IN IP4 0.0.0.0",
  "a=rtpmap:111 opus/48000/2",
  "a=fmtp:111 minptime=10;useinbandfec=1",
  "m=video 9 UDP/TLS/RTP/SAVPF 96",
  "a=rtpmap:96 VP8/90000",
].join("\r\n");

describe("mungeOpusSdp", () => {
  it("adds stereo, no DTX and bitrate ceiling to existing Opus fmtp", () => {
    const result = mungeOpusSdp(base);
    expect(result).toContain(
      "a=fmtp:111 minptime=10;useinbandfec=1;stereo=1;sprop-stereo=1;usedtx=0;maxaveragebitrate=128000",
    );
    expect(result.split("\r\n")).toHaveLength(base.split("\r\n").length);
  });

  it("creates the fmtp line when the audio section has none", () => {
    const input = base
      .split("\r\n")
      .filter((line) => !line.startsWith("a=fmtp:111"))
      .join("\r\n");
    const result = mungeOpusSdp(input);
    expect(result).toContain(
      "a=rtpmap:111 opus/48000/2\r\na=fmtp:111 stereo=1;sprop-stereo=1;usedtx=0;maxaveragebitrate=128000",
    );
  });

  it("overrides conflicting values and leaves video untouched", () => {
    const input = base.replace(
      "a=fmtp:111 minptime=10;useinbandfec=1",
      "a=fmtp:111 usedtx=1;stereo=0;sprop-stereo=0;maxaveragebitrate=64000",
    );
    const result = mungeOpusSdp(input);
    expect(result).toContain(
      "a=fmtp:111 usedtx=0;stereo=1;sprop-stereo=1;maxaveragebitrate=128000",
    );
    expect(result).toContain("m=video 9 UDP/TLS/RTP/SAVPF 96");
    expect(result.match(/a=fmtp:96/g)).toBeNull();
  });

  it("returns SDP without audio sections unchanged", () => {
    const input = "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 VP8/90000";
    expect(mungeOpusSdp(input)).toBe(input);
  });
});
