import { joinRoom, type PeerInfo, type Room, type RoomError } from "trystero";
import { ru } from "../i18n/ru";
import { roomIdForCode } from "./code";

export const APP_ID = "zhako";
export const MAX_USERS = 8;

export function roomErrorMessage(error: RoomError): string {
  switch (error.code) {
    case "room-full":
      return ru.errors.roomFull;
    case "relay-failed":
      return ru.errors.relayFailed;
    case "identity-failed":
      return ru.errors.identityFailed;
    case "decrypt-failed":
      return ru.errors.decryptFailed;
    case "handshake-failed":
      return ru.errors.handshakeFailed;
    case "peer-connect-failed":
      return ru.errors.peerConnectFailed;
    case "banned":
      return ru.errors.banned;
    case "plugin-failed":
      return ru.errors.pluginFailed;
    case "peer-error":
      return ru.errors.peerError;
    default:
      return (error as { message?: string }).message || ru.errors.fallback;
  }
}

export type RoomHandlers = {
  onUserJoin: (userId: string) => void;
  onUserLeave: (userId: string) => void;
  onStream: (userId: string, stream: MediaStream) => void;
  onMute: (userId: string, muted: boolean) => void;
  onError: (error: RoomError) => void;
};

/**
 * Thin wrapper around Trystero. Owns the room lifecycle and translates
 * transport events into app-level callbacks. No manual offer/answer.
 */
export class ZhakoRoom {
  private constructor(
    private readonly room: Room,
    private readonly unsubs: Array<() => void>,
    private readonly muteState: { set: (value: { muted: boolean }) => Promise<void> },
    readonly selfId: string,
    private readonly media: { current: MediaStream },
    private muted: { current: boolean },
  ) {}

  static async connect(
    code: string,
    stream: MediaStream,
    initialMuted: boolean,
    handlers: RoomHandlers,
  ): Promise<ZhakoRoom> {
    const room = joinRoom(
      { appId: APP_ID, password: code, maxUsers: MAX_USERS },
      roomIdForCode(code),
    );

    const self = await room.getSelf();
    const muteState = room.makeUserState<{ muted: boolean }>("zhako-presence", {
      muted: initialMuted,
    });
    const media = { current: stream };

    const unsubs: Array<() => void> = [
      room.onUserJoin(
        ({ userId }) => {
          if (userId === self.userId) return;
          // addStream only covers peers that exist at call time; send the
          // current stream explicitly to late joiners (and replayed peers).
          void room.addStream(media.current, { target: userId }).catch(() => {});
          handlers.onUserJoin(userId);
        },
        { replay: true },
      ),
      room.onUserLeave(({ userId }) => {
        if (userId !== self.userId) handlers.onUserLeave(userId);
      }),
      room.onPeerLeave(({ userId }) => {
        if (userId === self.userId) return;
        // Fallback for transports that close the peer without a user-leave
        // event. Keep the tile if the same user still has another peer.
        const stillPresent = Object.values(room.getPeers()).some((peer) => peer.userId === userId);
        if (!stillPresent) handlers.onUserLeave(userId);
      }),
      room.onPeerStream(
        (remoteStream, { userId }) => {
          if (userId !== self.userId) handlers.onStream(userId, remoteStream);
        },
        { replay: true },
      ),
      room.onError((error) => handlers.onError(error)),
      muteState.onChange(
        (value, context) => {
          if (context.self) return;
          handlers.onMute(context.userId, value?.muted ?? false);
        },
        { replay: true },
      ),
    ];

    await muteState.set({ muted: initialMuted });
    // Trystero keeps this stream for current and future peers.
    await room.addStream(stream);

    return new ZhakoRoom(room, unsubs, muteState, self.userId, media, {
      current: initialMuted,
    });
  }

  async setMuted(muted: boolean): Promise<void> {
    this.muted.current = muted;
    await this.muteState.set({ muted });
  }

  /**
   * Re-announces the current stream and mute state after the network returns.
   * Existing tracks are harmless to re-offer; the catch keeps a closed peer
   * from blocking the rest of the roster.
   */
  async resync(): Promise<void> {
    const peers = Object.values(this.room.getPeers());
    await Promise.allSettled(
      peers
        .filter((peer) => peer.userId !== this.selfId)
        .map((peer) => this.room.addStream(this.media.current, { target: peer.userId })),
    );
    await this.muteState.set({ muted: this.muted.current }).catch(() => {});
  }

  /** Replaces the outgoing mic track on every peer without renegotiating. */
  async replaceTrack(
    oldTrack: MediaStreamTrack,
    newTrack: MediaStreamTrack,
    stream: MediaStream,
  ): Promise<void> {
    await this.room.replaceTrack(oldTrack, newTrack);
    this.media.current = stream;
  }

  getPeers(): Record<string, PeerInfo> {
    return this.room.getPeers();
  }

  async leave(): Promise<void> {
    for (const unsub of this.unsubs.splice(0)) unsub();
    await this.room.leave();
  }
}
