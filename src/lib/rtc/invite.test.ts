import { describe, expect, it } from "vitest";
import { inviteUrl, parseJoinDeepLink } from "./invite";

const CODE = "ABCDEFGHJKMNPQRSTUVW";

describe("inviteUrl", () => {
  it("builds a join link from a normalized code", () => {
    expect(inviteUrl("abcd-efgh-jkmn-pqrs-tuvw")).toBe(`zhako://join/${CODE}`);
  });
});

describe("parseJoinDeepLink", () => {
  it("parses the canonical form", () => {
    expect(parseJoinDeepLink(`zhako://join/${CODE}`)).toBe(CODE);
  });

  it("tolerates extra slashes and a missing authority", () => {
    expect(parseJoinDeepLink(`zhako:///join/${CODE}`)).toBe(CODE);
    expect(parseJoinDeepLink(`zhako:join/${CODE}`)).toBe(CODE);
  });

  it("normalizes lowercase and hyphenated codes", () => {
    expect(parseJoinDeepLink("zhako://join/abcd-efgh-jkmn-pqrs-tuvw")).toBe(CODE);
  });

  it("rejects other schemes, hosts and invalid codes", () => {
    expect(parseJoinDeepLink(`https://example.com/join/${CODE}`)).toBeNull();
    expect(parseJoinDeepLink(`zhako://open/${CODE}`)).toBeNull();
    expect(parseJoinDeepLink("zhako://join/SHORT")).toBeNull();
    expect(parseJoinDeepLink("not a url")).toBeNull();
  });
});
