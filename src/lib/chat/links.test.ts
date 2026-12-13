import { describe, expect, it } from "vitest";
import { isSafeHttpUrl, linkify, normalizeHttpUrl, trimTrailingUrl } from "./links";

describe("linkify", () => {
  it("keeps plain text untouched", () => {
    expect(linkify("просто текст")).toEqual([{ type: "text", text: "просто текст" }]);
  });

  it("finds https links and trims sentence punctuation", () => {
    expect(linkify("Смотри https://example.com/path.")).toEqual([
      { type: "text", text: "Смотри " },
      { type: "link", text: "https://example.com/path", url: "https://example.com/path" },
      { type: "text", text: "." },
    ]);
  });

  it("normalizes www links to https", () => {
    expect(normalizeHttpUrl("www.example.com")).toBe("https://www.example.com/");
  });

  it("keeps balanced parentheses", () => {
    expect(trimTrailingUrl("https://en.wikipedia.org/wiki/Foo_(bar)")).toBe(
      "https://en.wikipedia.org/wiki/Foo_(bar)",
    );
  });

  it("trims unmatched closing punctuation", () => {
    expect(trimTrailingUrl("https://example.com/a_(b))")).toBe("https://example.com/a_(b)");
    expect(trimTrailingUrl("https://example.com/?q=1)")).toBe("https://example.com/?q=1");
  });

  it("does not link dangerous schemes or html", () => {
    const segments = linkify("javascript:alert(1) <script>alert(2)</script> data:text/html,x");
    expect(segments.every((segment) => segment.type === "text")).toBe(true);
  });

  it("handles multiple links, query and cyrillic path", () => {
    const segments = linkify(
      "https://example.com/?q=(x) и https://пример.рф/путь, потом http://[::1]:8080/a",
    );
    const links = segments.filter((segment) => segment.type === "link");
    expect(links).toHaveLength(3);
    expect(links[0].type === "link" && links[0].url).toContain("q=(x)");
    expect(links[1].type === "link" && links[1].url).toContain("%D0%BF%D1%83%D1%82%D1%8C");
    expect(links[2].type === "link" && links[2].url).toContain("[::1]");
  });

  it("does not swallow the next word", () => {
    const segments = linkify("https://example.com текст");
    expect(segments[0]).toEqual({
      type: "link",
      text: "https://example.com",
      url: "https://example.com/",
    });
    expect(segments[1]).toEqual({ type: "text", text: " текст" });
  });
});

describe("safe urls", () => {
  it("accepts only http and https", () => {
    expect(isSafeHttpUrl("https://example.com")).toBe(true);
    expect(isSafeHttpUrl("http://[::1]:8080/x")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,x")).toBe(false);
    expect(isSafeHttpUrl("file:///C:/x")).toBe(false);
  });
});
