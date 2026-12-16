export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 200;
export const SEARCH_PAGE_SIZE = 50;
export const SEARCH_DEBOUNCE_MS = 220;

export type SearchFields = {
  text: string;
  name?: string | null;
  attachmentName?: string | null;
};

export type HighlightSegment = {
  text: string;
  match: boolean;
};

function isControlChar(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return code < 0x20 || (code >= 0x7f && code <= 0x9f);
}

export function normalizeSearchText(value: string): string {
  return value.normalize("NFC").toLowerCase();
}

/** Returns the normalized query, or null when it cannot be searched. */
export function normalizeSearchQuery(value: string): string | null {
  const trimmed = value.trim();
  const chars = Array.from(trimmed);
  if (chars.length < SEARCH_MIN_LENGTH || chars.length > SEARCH_MAX_LENGTH) return null;
  if (chars.some(isControlChar)) return null;
  return normalizeSearchText(trimmed);
}

export function buildRecordSearchText(fields: SearchFields): string {
  return normalizeSearchText(
    `${fields.text}\n${fields.name ?? ""}\n${fields.attachmentName ?? ""}`,
  );
}

type FoldedField = {
  folded: string;
  map: number[];
};

/**
 * Lower-cases the field while remembering which original UTF-16 boundary each
 * folded position belongs to, so highlighting never cuts surrogate pairs or
 * combining sequences.
 */
function foldWithMap(input: string): FoldedField {
  let folded = "";
  const map: number[] = [0];
  let originalIndex = 0;
  for (const char of input) {
    const next = normalizeSearchText(char);
    for (let index = 0; index < next.length; index += 1) {
      map.push(originalIndex + char.length);
    }
    folded += next;
    originalIndex += char.length;
  }
  return { folded, map };
}

function findMatch(field: string, normalizedQuery: string): { start: number; end: number } | null {
  const { folded, map } = foldWithMap(field);
  const index = folded.indexOf(normalizedQuery);
  if (index < 0) return null;
  return {
    start: map[index] ?? 0,
    end: map[index + normalizedQuery.length] ?? field.length,
  };
}

/** Splits a field into plain and highlighted parts for every match. */
export function splitHighlight(field: string, query: string): HighlightSegment[] {
  const normalizedQuery = normalizeSearchQuery(query);
  if (!field) return [];
  if (!normalizedQuery) return [{ text: field, match: false }];

  const { folded, map } = foldWithMap(field);
  const segments: HighlightSegment[] = [];
  let position = 0;
  let index = folded.indexOf(normalizedQuery);
  while (index >= 0) {
    const start = map[index] ?? 0;
    const end = map[index + normalizedQuery.length] ?? field.length;
    if (start > position) {
      segments.push({ text: field.slice(position, start), match: false });
    }
    if (end > start) {
      segments.push({ text: field.slice(start, end), match: true });
      position = end;
    }
    index = folded.indexOf(normalizedQuery, index + normalizedQuery.length);
  }
  if (position < field.length) {
    segments.push({ text: field.slice(position), match: false });
  }
  return segments;
}

/** Returns a short snippet around the first match, or the text itself. */
export function buildSnippet(text: string, query: string, radius = 48): HighlightSegment[] {
  const normalizedQuery = normalizeSearchQuery(query);
  if (!text) return [];
  if (!normalizedQuery) return [{ text, match: false }];

  const match = findMatch(text, normalizedQuery);
  if (!match) return [{ text, match: false }];

  const beforeChars = Array.from(text.slice(0, match.start));
  const afterChars = Array.from(text.slice(match.end));
  const hasPrefix = beforeChars.length > radius;
  const hasSuffix = afterChars.length > radius;
  const segments: HighlightSegment[] = [];

  const before =
    (hasPrefix ? "…" : "") + beforeChars.slice(Math.max(0, beforeChars.length - radius)).join("");
  if (before) segments.push({ text: before, match: false });

  const matched = text.slice(match.start, match.end);
  if (matched) segments.push({ text: matched, match: true });

  const after = afterChars.slice(0, radius).join("") + (hasSuffix ? "…" : "");
  if (after) segments.push({ text: after, match: false });

  return segments;
}
