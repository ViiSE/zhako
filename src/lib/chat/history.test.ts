import { describe, expect, it } from "vitest";
import { attachmentFileName, parseHistory, trimHistory } from "./history";
import type { HistoryRecord } from "./history";

function record(index: number, at: number, userId = "user-1"): HistoryRecord {
  return {
    id: `message-${index}`,
    at,
    text: `hello ${index}`,
    userId,
    name: "Аня",
  };
}

describe("history parsing", () => {
  it("keeps valid lines, deduplicates by id and drops corrupt JSON", () => {
    const now = Date.now();
    const raw = [
      JSON.stringify(record(1, now - 1000)),
      JSON.stringify(record(2, now - 500)),
      JSON.stringify(record(1, now - 900)),
      "{not json",
      JSON.stringify({ id: "bad", at: 0, text: "no", userId: "u" }),
    ].join("\n");

    const records = parseHistory(raw, 30);
    expect(records.map((item) => item.id)).toEqual(["message-1", "message-2"]);
    expect(records[1].text).toBe("hello 2");
  });

  it("drops messages older than the retention window", () => {
    const now = Date.now();
    const records = parseHistory(
      [
        JSON.stringify(record(1, now - 40 * 24 * 60 * 60 * 1000)),
        JSON.stringify(record(2, now - 1 * 24 * 60 * 60 * 1000)),
      ].join("\n"),
      30,
    );
    expect(records.map((item) => item.id)).toEqual(["message-2"]);
  });

  it("keeps the newest messages within the byte budget", () => {
    const now = Date.now();
    const all = Array.from({ length: 40 }, (_, index) => record(index, now - (40 - index) * 1000));
    const single = new TextEncoder().encode(JSON.stringify(all[0])).byteLength + 1;
    const records = trimHistory(all, 3650, single * 10, now);
    expect(records.length).toBeLessThanOrEqual(10);
    expect(records.at(-1)?.id).toBe("message-39");
  });
});

describe("history attachments", () => {
  it("uses the content hash and mime extension for the stored file", () => {
    expect(
      attachmentFileName({
        name: "photo.png",
        mime: "image/webp",
        size: 10,
        width: 1,
        height: 1,
        sha256: "a".repeat(64),
      }),
    ).toBe(`${"a".repeat(64)}.webp`);
  });
});
