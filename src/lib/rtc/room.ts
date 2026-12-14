import {
  joinRoom,
  type MessageAction,
  type PeerInfo,
  type Room,
  type RoomError,
  type UserState,
} from "trystero";
import { ru } from "../i18n/ru";
import type { ChatWire } from "./chat";
import { normalizeRoomCode, roomIdForCode } from "./code";
import { presenceFrom, type RoomPresence } from "./presence";
import {
  applyScreenAudioSenderParams,
  applyScreenSenderParams,
  isScreenMetadata,
  screenMetadata,
  streamHasAudio,
  type ScreenMetadata,
  type ScreenState,
} from "./screen";
import { isSoundboardMetadata, normalizeSoundboardEvent, type SoundboardEvent } from "./soundboard";
import {
  isMusicMetadata,
  musicMetadata,
  normalizeMusicState,
  type MusicState,
  type MusicStateInput,
} from "./music";
import { normalizeAvatarWire, type AvatarWire } from "./avatar-wire";
import { normalizeRoomName, normalizeRoomNameState, type RoomNameState } from "./room-name";
import { installOpusSdpMunging } from "./opus-sdp";
import { applyAudioSenderParams } from "./sender-params";

export type { RoomPresence } from "./presence";

export const APP_ID = "zhako";
export const MAX_USERS = 8;
const MUSIC_MAX_BITRATE = 128_000;
const VOICE_MAX_BITRATE = 32_000;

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
  onUserJoin: (userId: string, presence: RoomPresence) => void;
  onUserLeave: (userId: string) => void;
  onStream: (userId: string, stream: MediaStream) => void;
  onScreenStream: (userId: string, stream: MediaStream, metadata: ScreenMetadata) => void;
  onScreenState: (userId: string, state: ScreenState) => void;
  onSoundboardStream: (userId: string, stream: MediaStream) => void;
  onSoundboard: (userId: string, event: SoundboardEvent) => void;
  onMusicStream: (userId: string, stream: MediaStream) => void;
  onMusicState: (userId: string, state: MusicState) => void;
  onAvatar: (userId: string, wire: AvatarWire) => void;
  onRoomName: (state: RoomNameState) => void;
  onPresence: (userId: string, presence: RoomPresence) => void;
  onChat: (userId: string, wire: ChatWire) => void;
  onAttachment: (userId: string, packet: Uint8Array | ArrayBuffer) => void;
  onError: (error: RoomError) => void;
};

/**
 * Thin wrapper around Trystero. Owns the room lifecycle and translates
 * transport events into app-level callbacks. No manual offer/answer.
 */
export class ZhakoRoom {
  private presence: RoomPresence;
  private presenceQueue: Promise<void> = Promise.resolve();
  private screenHasAudio = false;

  private constructor(
    private readonly room: Room,
    private readonly unsubs: Array<() => void>,
    private readonly presenceState: UserState<RoomPresence>,
    private readonly chatAction: MessageAction<ChatWire>,
    private readonly attachmentAction: MessageAction<Uint8Array>,
    private readonly screenState: UserState<ScreenState>,
    private readonly soundboardAction: MessageAction<SoundboardEvent>,
    private readonly musicAction: MessageAction<MusicState>,
    private readonly avatarAction: MessageAction<AvatarWire>,
    private readonly roomNameState: UserState<RoomNameState>,
    readonly selfId: string,
    private readonly media: { current: MediaStream },
    private readonly screenMedia: { current: MediaStream | null },
    private readonly soundboardMedia: { current: MediaStream | null },
    private readonly musicMedia: { current: MediaStream | null },
    private readonly musicState: { current: MusicState | null },
    presence: RoomPresence,
  ) {
    this.presence = presence;
  }

  static async connect(
    code: string,
    stream: MediaStream,
    initialMuted: boolean,
    initialName: string,
    handlers: RoomHandlers,
  ): Promise<ZhakoRoom> {
    installOpusSdpMunging();
    // Normalize here as a last line of defense: the room id and the
    // signaling password must be derived from the same string on every peer,
    // even if a caller passes a formatted or differently-cased code.
    const normalizedCode = normalizeRoomCode(code);
    const room = joinRoom(
      {
        appId: APP_ID,
        password: normalizedCode,
        maxUsers: MAX_USERS,
        relayConfig: {
          urls: [
            "wss://nos.lol",
            "wss://relay.snort.social",
            "wss://nostr.data.haus",
            "wss://relay.mostro.network",
            "wss://relay.primal.net",
            "wss://relay.nostr.net",
            "wss://nostr.overmind.lol",
            "wss://relay.ditto.pub",
          ],
          redundancy: 6,
        },
      },
      roomIdForCode(normalizedCode),
    );

    const self = await room.getSelf();
    const initialPresence = presenceFrom({ muted: initialMuted, name: initialName });
    const presenceState = room.makeUserState<RoomPresence>("zhako-presence", initialPresence);
    const chatAction = room.makeAction<ChatWire>("zhako-chat");
    const attachmentAction = room.makeAction<Uint8Array>("zhako-attachment");
    const soundboardAction = room.makeAction<SoundboardEvent>("zhako-soundboard");
    const musicAction = room.makeAction<MusicState>("zhako-music");
    const avatarAction = room.makeAction<AvatarWire>("zhako-avatar");
    const screenState = room.makeUserState<ScreenState>("zhako-screen", {
      active: false,
      hasAudio: false,
    });
    const roomNameState = room.makeUserState<RoomNameState>("zhako-room", {
      name: "",
      updatedAt: 0,
      updatedBy: "",
    });
    const media = { current: stream };
    const screenMedia: { current: MediaStream | null } = { current: null };
    const soundboardMedia: { current: MediaStream | null } = { current: null };
    const musicMedia: { current: MediaStream | null } = { current: null };
    const musicState: { current: MusicState | null } = { current: null };

    const unsubs: Array<() => void> = [
      room.onUserJoin(
        ({ userId }) => {
          if (userId === self.userId) return;
          // addStream only covers peers that exist at call time; send the
          // current stream explicitly to late joiners (and replayed peers).
          void room
            .addStream(media.current, { target: userId })
            .then(() =>
              applyAudioSenderParams(
                room.getPeers(),
                media.current.getAudioTracks()[0] ?? null,
                VOICE_MAX_BITRATE,
              ),
            )
            .catch(() => {});
          const activeScreen = screenMedia.current;
          if (activeScreen) {
            void room
              .addStream(activeScreen, {
                target: userId,
                metadata: screenMetadata(streamHasAudio(activeScreen)),
              })
              .then(() =>
                applyScreenSenderParams(room.getPeers(), activeScreen.getVideoTracks()[0] ?? null),
              )
              .catch(() => {});
          }
          const activeSoundboard = soundboardMedia.current;
          if (activeSoundboard) {
            void room
              .addStream(activeSoundboard, {
                target: userId,
                metadata: { kind: "soundboard" },
              })
              .catch(() => {});
          }
          const activeMusic = musicMedia.current;
          if (activeMusic) {
            void room
              .addStream(activeMusic, {
                target: userId,
                metadata: musicMetadata(),
              })
              .then(() =>
                applyAudioSenderParams(
                  room.getPeers(),
                  activeMusic.getAudioTracks()[0] ?? null,
                  MUSIC_MAX_BITRATE,
                ),
              )
              .catch(() => {});
          }
          const currentMusicState = musicState.current;
          if (currentMusicState) {
            void musicAction.send(currentMusicState, { target: userId }).catch(() => {});
          }
          const sharedName = normalizeRoomNameState(roomNameState.get(userId));
          if (sharedName) handlers.onRoomName(sharedName);
          handlers.onUserJoin(userId, presenceFrom(presenceState.get(userId)));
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
        (remoteStream, { userId, metadata }) => {
          if (userId === self.userId) return;
          if (isMusicMetadata(metadata)) {
            handlers.onMusicStream(userId, remoteStream);
          } else if (isSoundboardMetadata(metadata)) {
            handlers.onSoundboardStream(userId, remoteStream);
          } else if (isScreenMetadata(metadata)) {
            handlers.onScreenStream(userId, remoteStream, metadata);
          } else {
            handlers.onStream(userId, remoteStream);
          }
        },
        { replay: true },
      ),
      chatAction.onMessage((wire, { userId }) => {
        if (userId !== self.userId) handlers.onChat(userId, wire);
      }),
      attachmentAction.onMessage((packet, { userId }) => {
        if (userId === self.userId) return;
        const data: unknown = packet;
        if (data instanceof Uint8Array || data instanceof ArrayBuffer) {
          handlers.onAttachment(userId, data);
        }
      }),
      soundboardAction.onMessage((event, { userId }) => {
        if (userId === self.userId) return;
        const normalized = normalizeSoundboardEvent(event);
        if (normalized) handlers.onSoundboard(userId, normalized);
      }),
      musicAction.onMessage((state, { userId }) => {
        if (userId === self.userId) return;
        const normalized = normalizeMusicState(state);
        if (!normalized) return;
        // Only the announced controller may drive the shared state.
        if (normalized.controllerId && normalized.controllerId !== userId) return;
        handlers.onMusicState(userId, normalized);
      }),
      avatarAction.onMessage((wire, { userId }) => {
        if (userId === self.userId) return;
        const normalized = normalizeAvatarWire(wire);
        if (normalized) handlers.onAvatar(userId, normalized);
      }),
      room.onError((error) => handlers.onError(error)),
      presenceState.onChange(
        (value, context) => {
          if (context.self) return;
          handlers.onPresence(context.userId, presenceFrom(value));
        },
        { replay: true },
      ),
      roomNameState.onChange(
        (value, context) => {
          if (context.self) return;
          const normalized = normalizeRoomNameState(value);
          if (normalized) handlers.onRoomName(normalized);
        },
        { replay: true },
      ),
      screenState.onChange(
        (value, context) => {
          if (context.self) return;
          handlers.onScreenState(context.userId, {
            active: value?.active === true,
            hasAudio: value?.hasAudio === true,
          });
        },
        { replay: true },
      ),
    ];

    await presenceState.set(initialPresence);
    // Trystero keeps this stream for current and future peers.
    await room.addStream(stream);
    await applyAudioSenderParams(
      room.getPeers(),
      stream.getAudioTracks()[0] ?? null,
      VOICE_MAX_BITRATE,
    );

    return new ZhakoRoom(
      room,
      unsubs,
      presenceState,
      chatAction,
      attachmentAction,
      screenState,
      soundboardAction,
      musicAction,
      avatarAction,
      roomNameState,
      self.userId,
      media,
      screenMedia,
      soundboardMedia,
      musicMedia,
      musicState,
      initialPresence,
    );
  }

  private updatePresence(patch: Partial<RoomPresence>): Promise<void> {
    this.presence = presenceFrom({ ...this.presence, ...patch });
    const snapshot = this.presence;
    const run = this.presenceQueue.then(() => this.presenceState.set(snapshot));
    // Keep later updates flowing even if this one fails.
    this.presenceQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async setMuted(muted: boolean): Promise<void> {
    await this.updatePresence({ muted });
  }

  async setName(name: string): Promise<void> {
    await this.updatePresence({ name });
  }

  async setRoomName(name: string, updatedAt = Date.now()): Promise<void> {
    const normalized = normalizeRoomName(name);
    if (!normalized) return;
    await this.roomNameState.set({
      name: normalized,
      updatedAt,
      updatedBy: this.selfId,
    });
  }

  async setAvatarVersion(version: string): Promise<void> {
    await this.updatePresence({ avatarVersion: version });
  }

  /** Sends a small avatar payload; target limits it to one late joiner. */
  async sendAvatar(wire: AvatarWire, target?: string): Promise<void> {
    await this.avatarAction.send(wire, target ? { target } : undefined);
  }

  /** Sends an ephemeral chat message to every connected peer. */
  async sendChat(wire: ChatWire): Promise<void> {
    await this.chatAction.send(wire);
  }

  /** Sends an attachment packet built by `encodeAttachmentPacket`. */
  async sendAttachment(
    packet: Uint8Array,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const peers = Object.values(this.getPeers());
    if (peers.length === 0) {
      onProgress?.(100);
      return;
    }
    let completed = 0;
    for (const peer of peers) {
      if (signal?.aborted) throw new DOMException("aborted", "AbortError");
      await this.attachmentAction.send(packet, { target: peer.userId });
      completed += 1;
      onProgress?.(Math.round((completed / peers.length) * 100));
    }
  }

  /**
   * Shares a screen stream as a separate media stream. Trystero keeps the
   * metadata with the stream, so receivers can distinguish it from the mic.
   */
  async addScreenStream(stream: MediaStream): Promise<void> {
    const previous = this.screenMedia.current;
    if (previous && previous !== stream) this.room.removeStream(previous);

    this.screenMedia.current = stream;
    this.screenHasAudio = stream.getAudioTracks().length > 0;
    await this.room.addStream(stream, { metadata: screenMetadata(this.screenHasAudio) });
    await this.screenState.set({ active: true, hasAudio: this.screenHasAudio });
    await applyScreenSenderParams(this.room.getPeers(), stream.getVideoTracks()[0] ?? null);
    await applyScreenAudioSenderParams(this.room.getPeers(), stream.getAudioTracks()[0] ?? null);
  }

  /** Adds a persistent audio stream used by the local soundboard. */
  async addSoundboardStream(stream: MediaStream): Promise<void> {
    this.soundboardMedia.current = stream;
    await this.room.addStream(stream, { metadata: { kind: "soundboard" } });
  }

  /** Announces which local sound was played; the audio itself goes via stream. */
  async sendSoundboardEvent(event: SoundboardEvent): Promise<void> {
    await this.soundboardAction.send(event);
  }

  /**
   * Adds the continuous background-music stream. The stream stays alive while
   * paused (silence), so late joiners and resumes keep the same position.
   */
  async addMusicStream(stream: MediaStream): Promise<void> {
    const previous = this.musicMedia.current;
    if (previous && previous !== stream) this.room.removeStream(previous);
    this.musicMedia.current = stream;
    await this.room.addStream(stream, { metadata: musicMetadata() });
    await applyAudioSenderParams(
      this.room.getPeers(),
      stream.getAudioTracks()[0] ?? null,
      MUSIC_MAX_BITRATE,
    );
  }

  /** Removes the music stream from every peer (host stop/leave/takeover). */
  async removeMusicStream(stream: MediaStream): Promise<void> {
    if (this.musicMedia.current === stream) this.musicMedia.current = null;
    this.room.removeStream(stream);
  }

  /**
   * Publishes the shared music state as the local host. `updatedAt` is
   * monotonic so a newer host always wins last-write-wins conflicts.
   */
  async publishMusicState(input: MusicStateInput): Promise<MusicState> {
    const previous = this.musicState.current;
    const updatedAt = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);
    const next = normalizeMusicState({
      ...input,
      controllerId: this.selfId,
      updatedAt,
    });
    if (!next) throw new Error("invalid music state");
    this.musicState.current = next;
    await this.musicAction.send(next);
    return next;
  }

  /** Broadcasts an empty controller state so listeners stop showing music. */
  async clearMusicState(): Promise<void> {
    const previous = this.musicState.current;
    if (!previous) return;
    this.musicState.current = null;
    const next = normalizeMusicState({
      ...previous,
      controllerId: "",
      playing: false,
      updatedAt: Math.max(Date.now(), previous.updatedAt + 1),
    });
    if (next) await this.musicAction.send(next);
  }

  /** Drops local host state without notifying peers (after a takeover). */
  clearLocalMusicState(): void {
    this.musicState.current = null;
  }

  /** Removes the screen stream and tells peers to drop the stage. */
  async removeScreenStream(stream: MediaStream): Promise<void> {
    if (this.screenMedia.current === stream) {
      this.screenMedia.current = null;
      this.screenHasAudio = false;
    }
    this.room.removeStream(stream);
    await this.screenState.set({ active: false, hasAudio: false });
  }

  /**
   * Re-announces the current mic and screen streams after the network returns.
   * Existing tracks are harmless to re-offer; a failure for one peer must not
   * block the rest of the roster.
   */
  async resync(): Promise<void> {
    const peers = Object.values(this.room.getPeers()).filter((peer) => peer.userId !== this.selfId);
    await Promise.allSettled(
      peers.map((peer) => this.room.addStream(this.media.current, { target: peer.userId })),
    );
    await applyAudioSenderParams(
      this.room.getPeers(),
      this.media.current.getAudioTracks()[0] ?? null,
      VOICE_MAX_BITRATE,
    );

    const activeScreen = this.screenMedia.current;
    if (activeScreen) {
      await Promise.allSettled(
        peers.map((peer) =>
          this.room.addStream(activeScreen, {
            target: peer.userId,
            metadata: screenMetadata(this.screenHasAudio),
          }),
        ),
      );
      await applyScreenSenderParams(this.room.getPeers(), activeScreen.getVideoTracks()[0] ?? null);
      await applyScreenAudioSenderParams(
        this.room.getPeers(),
        activeScreen.getAudioTracks()[0] ?? null,
      );
    }

    const activeSoundboard = this.soundboardMedia.current;
    if (activeSoundboard) {
      await Promise.allSettled(
        peers.map((peer) =>
          this.room.addStream(activeSoundboard, {
            target: peer.userId,
            metadata: { kind: "soundboard" },
          }),
        ),
      );
    }

    const activeMusic = this.musicMedia.current;
    if (activeMusic) {
      await Promise.allSettled(
        peers.map((peer) =>
          this.room.addStream(activeMusic, {
            target: peer.userId,
            metadata: musicMetadata(),
          }),
        ),
      );
      await applyAudioSenderParams(
        this.room.getPeers(),
        activeMusic.getAudioTracks()[0] ?? null,
        MUSIC_MAX_BITRATE,
      );
    }
    const currentMusicState = this.musicState.current;
    if (currentMusicState) {
      await Promise.allSettled(
        peers.map((peer) => this.musicAction.send(currentMusicState, { target: peer.userId })),
      );
    }

    await this.updatePresence({}).catch(() => {});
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
