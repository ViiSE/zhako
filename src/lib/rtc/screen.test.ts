import { describe, expect, it } from "vitest";
import {
  mapScreenError,
  SCREEN_CONSTRAINTS,
  screenMetadata,
  ScreenError,
  isScreenMetadata,
} from "./screen";

describe("screen metadata", () => {
  it("accepts only screen payloads with a boolean audio flag", () => {
    expect(isScreenMetadata(screenMetadata())).toBe(true);
    expect(isScreenMetadata({ kind: "screen", hasAudio: false })).toBe(true);
    expect(isScreenMetadata({ kind: "camera", hasAudio: false })).toBe(false);
    expect(isScreenMetadata({ kind: "screen" })).toBe(false);
    expect(isScreenMetadata(null)).toBe(false);
    expect(isScreenMetadata("screen")).toBe(false);
  });
});

describe("mapScreenError", () => {
  it("maps the browser capture errors to Russian messages", () => {
    expect(mapScreenError(new DOMException("", "NotAllowedError")).code).toBe("denied");
    expect(mapScreenError(new DOMException("", "NotFoundError")).code).toBe("not-found");
    expect(mapScreenError(new DOMException("", "NotReadableError")).code).toBe("not-readable");
    expect(mapScreenError(new DOMException("", "AbortError")).code).toBe("aborted");
    expect(mapScreenError(new DOMException("", "SecurityError")).code).toBe("security");
    expect(mapScreenError(new TypeError("unsupported")).code).toBe("unsupported");
    expect(mapScreenError(new Error("boom")).code).toBe("unknown");
  });

  it("keeps an existing ScreenError unchanged", () => {
    const error = new ScreenError("denied", "custom");
    expect(mapScreenError(error)).toBe(error);
  });
});

describe("screen constraints", () => {
  it("requests video only", () => {
    expect(SCREEN_CONSTRAINTS.audio).toBe(false);
    expect(SCREEN_CONSTRAINTS.video).toBeTruthy();
  });
});
