export type LinkSegment =
  { type: "text"; text: string } | { type: "link"; text: string; url: string };

const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;

function count(value: string, char: string): number {
  return value.split(char).length - 1;
}

export function trimTrailingUrl(value: string): string {
  let result = value.replace(/[.,;:!?]+$/u, "");
  const pairs: Array<[string, string]> = [
    [")", "("],
    ["]", "["],
    ["}", "{"],
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const [close, open] of pairs) {
      if (result.endsWith(close) && count(result, close) > count(result, open)) {
        result = result.slice(0, -1);
        changed = true;
      }
    }
    result = result.replace(/[.,;:!?]+$/u, "");
  }
  return result;
}

export function normalizeHttpUrl(raw: string): string | null {
  const trimmed = trimTrailingUrl(raw);
  if (!trimmed) return null;
  const candidate = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function linkify(text: string): LinkSegment[] {
  const segments: LinkSegment[] = [];
  let last = 0;

  for (const match of text.matchAll(URL_RE)) {
    const raw = match[0];
    const index = match.index ?? 0;
    const display = trimTrailingUrl(raw);
    const url = normalizeHttpUrl(display);
    if (!url) continue;

    if (index > last) segments.push({ type: "text", text: text.slice(last, index) });
    segments.push({ type: "link", text: display, url });
    last = index + display.length;
  }

  if (last < text.length) segments.push({ type: "text", text: text.slice(last) });
  return segments;
}
