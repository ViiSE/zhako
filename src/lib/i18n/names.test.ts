import { describe, expect, it } from "vitest";
import { nameLists, pickPlaceholderName, placeholderName } from "./names";
import { ru } from "./ru";

describe("placeholder names", () => {
  it("has a non-empty russian list with unique names", () => {
    expect(nameLists.ru.length).toBeGreaterThan(0);
    expect(nameLists.ru.every((name) => name.trim() === name && name.length > 0)).toBe(true);
    expect(new Set(nameLists.ru).size).toBe(nameLists.ru.length);
    expect(nameLists.ru).toContain("Кеша");
    expect(nameLists.ru).toContain("IEEE 1394");
    expect(nameLists.ru).toContain("IT8705F");
    expect(nameLists.ru).toContain("STM32H7B0");
  });

  it("picks names from the list using the random source", () => {
    expect(pickPlaceholderName("ru", () => 0)).toBe("Кеша");
    expect(pickPlaceholderName("ru", () => 0.999999)).toBe("IEEE 1394");
    expect(pickPlaceholderName("ru", () => 1)).toBe("IEEE 1394");
    expect(pickPlaceholderName("ru", () => -1)).toBe("Кеша");
    expect(nameLists.ru).toContain(placeholderName);
  });

  it("formats the localized placeholder template", () => {
    expect(ru.name.placeholder("Кеша")).toBe("Например, Кеша");
  });
});
