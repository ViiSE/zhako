import { describe, expect, it } from "vitest";
import { presenceFrom } from "./presence";

describe("room presence", () => {
  it("reads the current payload", () => {
    expect(presenceFrom({ muted: true, name: "  Аня  " })).toEqual({
      muted: true,
      name: "Аня",
    });
  });

  it("accepts the old mute-only payload", () => {
    expect(presenceFrom({ muted: true })).toEqual({ muted: true, name: "" });
    expect(presenceFrom({})).toEqual({ muted: false, name: "" });
    expect(presenceFrom(undefined)).toEqual({ muted: false, name: "" });
  });

  it("ignores malformed values", () => {
    expect(presenceFrom({ muted: "yes" as never, name: 42 as never })).toEqual({
      muted: false,
      name: "",
    });
    expect(presenceFrom({ muted: false, name: "Аня\u0000Петрова" })).toEqual({
      muted: false,
      name: "Аня Петрова",
    });
  });
});
