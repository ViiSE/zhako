import { afterEach, describe, expect, it, vi } from "vitest";
import { createChatStore } from "./chat.svelte";
import { CHAT_MAX_MESSAGES } from "../rtc/chat";

function wire(id: string, text: string, at = 1_000) {
  return { id, at, text };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("chat store", () => {
  it("appends outgoing messages as self", () => {
    const store = createChatStore();
    const sent = store.send("  привет  ", "me");

    expect(sent?.text).toBe("привет");
    expect(store.messages).toHaveLength(1);
    expect(store.messages[0]).toMatchObject({ text: "привет", userId: "me", self: true });
    expect(store.unread).toBe(0);
  });

  it("counts remote messages only while the panel is closed", () => {
    const store = createChatStore();

    store.receive(wire("m1", "раз"), "u2", "me");
    expect(store.unread).toBe(1);

    store.openPanel();
    store.receive(wire("m2", "два"), "u2", "me");
    expect(store.unread).toBe(0);
  });

  it("does not count own echoed messages", () => {
    const store = createChatStore();
    store.receive(wire("m1", "сам"), "me", "me");
    expect(store.unread).toBe(0);
    expect(store.messages[0].self).toBe(true);
  });

  it("rejects malformed incoming wires", () => {
    const store = createChatStore();
    expect(store.receive({ id: "", at: 1, text: "x" }, "u2", "me")).toBeNull();
    expect(store.receive(wire("m1", " \u0000 "), "u2", "me")).toBeNull();
    expect(store.messages).toHaveLength(0);
  });

  it("ignores duplicate message ids", () => {
    const store = createChatStore();
    expect(store.receive(wire("m1", "раз"), "u2", "me")).not.toBeNull();
    expect(store.receive(wire("m1", "раз"), "u2", "me")).toBeNull();
    expect(store.messages).toHaveLength(1);
  });

  it("caps the in-memory history", () => {
    const store = createChatStore();
    for (let index = 0; index < CHAT_MAX_MESSAGES + 5; index += 1) {
      store.receive(wire(`m${index}`, `message ${index}`, 1_000 + index), "u2", "me");
    }
    expect(store.messages).toHaveLength(CHAT_MAX_MESSAGES);
    expect(store.messages[0].id).toBe("m5");
    expect(store.messages.at(-1)?.id).toBe(`m${CHAT_MAX_MESSAGES + 4}`);
  });

  it("limits sending to five messages per three seconds", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(1_000));
    const store = createChatStore();

    for (let index = 0; index < 5; index += 1) {
      expect(store.send(`message ${index}`, "me")).not.toBeNull();
    }
    expect(store.rateLimited).toBe(true);
    expect(store.send("sixth", "me")).toBeNull();

    vi.advanceTimersByTime(3_025);
    expect(store.rateLimited).toBe(false);
    expect(store.send("after", "me")).not.toBeNull();
  });

  it("removes a failed optimistic message", () => {
    const store = createChatStore();
    const sent = store.send("привет", "me");
    expect(sent).not.toBeNull();
    store.remove(sent!.id);
    expect(store.messages).toHaveLength(0);
  });

  it("resets the whole session", () => {
    const store = createChatStore();
    store.send("привет", "me");
    store.receive(wire("m1", "раз"), "u2", "me");
    store.failSend();
    store.reset();

    expect(store.messages).toHaveLength(0);
    expect(store.unread).toBe(0);
    expect(store.open).toBe(false);
    expect(store.rateLimited).toBe(false);
    expect(store.error).toBeNull();
  });
});
