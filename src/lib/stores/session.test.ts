import { describe, expect, it } from "vitest";
import { formatRoomCode, generateRoomCode, isValidRoomCode, normalizeRoomCode } from "../room-code";
import { createSessionStore, peerFromUserId, selfPeer } from "./session.svelte";

describe("room code", () => {
  it("normalizes case and separators", () => {
    expect(normalizeRoomCode("abcd-efgh jkmn")).toBe("ABCDEFGHJKMN");
  });

  it("drops ambiguous characters", () => {
    expect(normalizeRoomCode("A0B1CILO")).toBe("ABC");
  });

  it("formats groups of four", () => {
    expect(formatRoomCode("ABCDEFGHJKMNPQRSTUVWX")).toBe("ABCD-EFGH-JKMN-PQRS-TUVW");
  });

  it("generates a valid 20-char code", () => {
    const code = generateRoomCode();
    expect(code).toHaveLength(20);
    expect(isValidRoomCode(code)).toBe(true);
  });
});

describe("session state machine", () => {
  it("goes idle -> joining -> connected", () => {
    const store = createSessionStore();
    expect(store.state).toBe("idle");
    expect(store.join("ABCD")).toBe(true);
    expect(store.state).toBe("joining");
    expect(store.enter("self")).toBe(true);
    expect(store.state).toBe("connected");
    expect(store.userId).toBe("self");
  });

  it("rejects a second join while joining", () => {
    const store = createSessionStore();
    store.join("ABCD");
    expect(store.join("EFGH")).toBe(false);
    expect(store.roomCode).toBe("ABCD");
  });

  it("goes joining -> error and back to idle", () => {
    const store = createSessionStore();
    store.join("ABCD");
    expect(store.fail("Комната не найдена")).toBe(true);
    expect(store.state).toBe("error");
    expect(store.error).toBe("Комната не найдена");
    store.reset();
    expect(store.state).toBe("idle");
    expect(store.error).toBeNull();
  });

  it("tracks reconnect transitions", () => {
    const store = createSessionStore();
    store.join("ABCD");
    store.enter("self");
    expect(store.setReconnecting()).toBe(true);
    expect(store.state).toBe("reconnecting");
    expect(store.reconnected()).toBe(true);
    expect(store.state).toBe("connected");
  });

  it("fails a connected session when a late join is rejected as room-full", () => {
    const store = createSessionStore();
    store.join("ABCD");
    store.enter("self");
    store.addPeer({
      userId: "self",
      name: "Вы",
      initials: "ВЫ",
      speaking: false,
      level: 0,
      muted: false,
      lost: false,
      isSelf: true,
    });

    expect(store.fail("Комната заполнена")).toBe(true);
    expect(store.state).toBe("error");
    expect(store.userId).toBe("");
    expect(store.peers).toHaveLength(0);
  });

  it("leaves back to idle and clears peers", () => {
    const store = createSessionStore();
    store.join("ABCD");
    store.enter("self");
    store.setPeers([
      {
        userId: "self",
        name: "Вы",
        initials: "ВЫ",
        speaking: false,
        level: 0,
        muted: false,
        lost: false,
      },
    ]);
    store.leave();
    expect(store.state).toBe("idle");
    expect(store.peers).toHaveLength(0);
  });

  it("rejects transitions from the wrong state", () => {
    const store = createSessionStore();
    expect(store.enter("self")).toBe(false);
    expect(store.fail("nope")).toBe(false);
    expect(store.setReconnecting()).toBe(false);
    expect(store.reconnected()).toBe(false);

    store.join("ABCD");
    expect(store.setReconnecting()).toBe(false);
    expect(store.reconnected()).toBe(false);
    store.enter("self");
    expect(store.join("EFGH")).toBe(false);
    expect(store.enter("other")).toBe(false);
    store.setReconnecting();
    expect(store.join("EFGH")).toBe(false);
    expect(store.fail("сбой")).toBe(true);
    expect(store.state).toBe("error");
  });

  it("does not reset a live session", () => {
    const store = createSessionStore();
    store.join("ABCD");
    store.enter("self");
    store.reset();
    expect(store.state).toBe("connected");
  });
});

describe("session roster", () => {
  it("keeps self first and merges duplicate peers", () => {
    const store = createSessionStore();
    store.addPeer(peerFromUserId("guest-1"));
    store.addPeer(selfPeer("self"));
    store.addPeer({ ...peerFromUserId("guest-1"), muted: true });

    expect(store.peers.map((peer) => peer.userId)).toEqual(["self", "guest-1"]);
    expect(store.peers[1].muted).toBe(true);
  });

  it("creates a missing peer on demand and updates it", () => {
    const store = createSessionStore();
    const created = store.ensurePeer("abcdef123456");
    expect(created.name).toContain("ABCD");
    store.updatePeer(created.userId, { speaking: true, muted: true });
    expect(store.peers[0]).toMatchObject({ speaking: true, muted: true });
  });

  it("uses a broadcast nickname when creating a peer", () => {
    const store = createSessionStore();
    const created = store.ensurePeer("abcdef123456", "Аня Петрова");
    expect(created.name).toBe("Аня Петрова");
    expect(created.initials).toBe("АП");
  });

  it("labels the self tile with the saved nickname or «Вы»", () => {
    expect(selfPeer("self")).toMatchObject({ name: "Вы", initials: "ВЫ", isSelf: true });
    expect(selfPeer("self", "Аня")).toMatchObject({ name: "Аня", initials: "АН" });
  });

  it("removes a peer without touching the others", () => {
    const store = createSessionStore();
    store.addPeer(selfPeer("self"));
    store.addPeer(peerFromUserId("guest-1"));
    store.addPeer(peerFromUserId("guest-2"));
    store.removePeer("guest-1");
    expect(store.peers.map((peer) => peer.userId)).toEqual(["self", "guest-2"]);
  });
});
