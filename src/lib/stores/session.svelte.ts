import { peerNameFor, selfNameFor } from "../rtc/name";

export type SessionState = "idle" | "joining" | "connected" | "reconnecting" | "error";

export type Peer = {
  userId: string;
  name: string;
  initials: string;
  speaking: boolean;
  level: number;
  muted: boolean;
  lost: boolean;
  isSelf?: boolean;
  avatar?: string | null;
  avatarVersion?: string;
};

export function peerFromUserId(userId: string, displayName = ""): Peer {
  const { name, initials } = peerNameFor(userId, displayName);
  return {
    userId,
    name,
    initials,
    speaking: false,
    level: 0,
    muted: false,
    lost: false,
  };
}

export function selfPeer(userId: string, displayName = ""): Peer {
  const { name, initials } = selfNameFor(displayName);
  return {
    userId,
    name,
    initials,
    speaking: false,
    level: 0,
    muted: false,
    lost: false,
    isSelf: true,
  };
}

export class SessionStore {
  state = $state<SessionState>("idle");
  roomCode = $state("");
  userId = $state("");
  error = $state<string | null>(null);
  peers = $state<Peer[]>([]);

  /** idle|error -> joining. Returns false when a join is already in flight. */
  join(code: string): boolean {
    if (this.state === "joining" || this.state === "connected" || this.state === "reconnecting") {
      return false;
    }
    this.roomCode = code;
    this.error = null;
    this.state = "joining";
    return true;
  }

  /** joining -> connected */
  enter(userId: string): boolean {
    if (this.state !== "joining") return false;
    this.userId = userId;
    this.state = "connected";
    return true;
  }

  /** joining|connected|reconnecting -> error */
  fail(message: string): boolean {
    if (this.state !== "joining" && this.state !== "connected" && this.state !== "reconnecting") {
      return false;
    }
    this.error = message;
    this.state = "error";
    this.userId = "";
    this.peers = [];
    return true;
  }

  /** connected -> reconnecting -> connected */
  setReconnecting(): boolean {
    if (this.state !== "connected") return false;
    this.state = "reconnecting";
    return true;
  }

  reconnected(): boolean {
    if (this.state !== "reconnecting") return false;
    this.state = "connected";
    return true;
  }

  setPeers(peers: Peer[]): void {
    this.peers = peers;
  }

  /** Adds a peer or merges fields into an existing one. Self stays first. */
  addPeer(peer: Peer): void {
    const index = this.peers.findIndex((item) => item.userId === peer.userId);
    if (index >= 0) {
      this.peers = this.peers.map((item, i) => (i === index ? { ...item, ...peer } : item));
      return;
    }
    this.peers = peer.isSelf ? [peer, ...this.peers] : [...this.peers, peer];
  }

  ensurePeer(userId: string, displayName = ""): Peer {
    const existing = this.peers.find((peer) => peer.userId === userId);
    if (existing) return existing;
    const created = peerFromUserId(userId, displayName);
    this.addPeer(created);
    return created;
  }

  updatePeer(userId: string, patch: Partial<Omit<Peer, "userId">>): void {
    let dirty = false;
    const next = this.peers.map((peer) => {
      if (peer.userId !== userId) return peer;
      const merged = { ...peer, ...patch };
      const changed = (Object.keys(patch) as Array<keyof Peer>).some(
        (key) => peer[key] !== merged[key],
      );
      if (!changed) return peer;
      dirty = true;
      return merged;
    });
    if (dirty) this.peers = next;
  }

  removePeer(userId: string): void {
    this.peers = this.peers.filter((peer) => peer.userId !== userId);
  }

  /** Prefills a code from a deep link without disturbing an active call. */
  prefill(code: string): boolean {
    if (this.state === "joining" || this.state === "connected" || this.state === "reconnecting") {
      return false;
    }
    if (this.state === "error") {
      this.error = null;
      this.state = "idle";
    }
    this.roomCode = code;
    return true;
  }

  /** error -> idle (keeps the typed room code for correction). */
  reset(): void {
    if (this.state === "error") {
      this.error = null;
      this.state = "idle";
    }
  }

  leave(): void {
    this.state = "idle";
    this.userId = "";
    this.error = null;
    this.peers = [];
  }
}

export function createSessionStore(): SessionStore {
  return new SessionStore();
}

export const session = createSessionStore();
