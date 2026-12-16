import { ruNames } from "./names/ru";

export const nameLists = {
  ru: ruNames,
} as const;

export type NameLocale = keyof typeof nameLists;

/** Returns a random name from the locale list (indices are clamped to the list). */
export function pickPlaceholderName(
  locale: NameLocale = "ru",
  random: () => number = Math.random,
): string {
  const names: readonly string[] = nameLists[locale];
  if (names.length === 0) return "";
  const index = Math.min(names.length - 1, Math.max(0, Math.floor(random() * names.length)));
  return names[index] ?? "";
}

/** One random name per app launch, shared by every name input. */
export const placeholderName = pickPlaceholderName("ru");
