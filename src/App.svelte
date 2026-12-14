<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { getRelaySockets } from "trystero";
  import JoinScreen from "./lib/components/JoinScreen.svelte";
  import RoomScreen from "./lib/components/RoomScreen.svelte";
  import {
    generateRoomCode,
    isValidRoomCode,
    normalizeRoomCode,
    roomIdForCode,
  } from "./lib/room-code";
  import { restoreCustomSounds } from "./lib/audio/custom-sounds";
  import { cleanupMusicLibrary } from "./lib/music/library";
  import { migrateHistory } from "./lib/chat/history";
  import { sounds } from "./lib/audio/sounds";
  import { audio } from "./lib/stores/audio.svelte";
  import { chat } from "./lib/stores/chat.svelte";
  import { screen } from "./lib/stores/screen.svelte";
  import { soundboard } from "./lib/audio/soundboard.svelte";
  import { musicStore } from "./lib/stores/music.svelte";
  import { remoteSoundboard } from "./lib/rtc/remote-soundboard";
  import { settings } from "./lib/stores/settings.svelte";
  import { profile } from "./lib/stores/profile.svelte";
  import { selfPeer, session } from "./lib/stores/session.svelte";
  import { activeRoom } from "./lib/rtc/connection";
  import { remoteAudio } from "./lib/rtc/remote-audio";
  import { remoteMusic } from "./lib/rtc/remote-music";
  import { musicEngine } from "./lib/audio/music.svelte";
  import {
    ZhakoRoom,
    roomErrorMessage,
    type RoomHandlers,
    type RoomPresence,
  } from "./lib/rtc/room";
  import { normalizeDisplayName, peerNameFor } from "./lib/rtc/name";
  import {
    defaultRoomName,
    isNewerRoomName,
    normalizeRoomName,
    type RoomNameState,
  } from "./lib/rtc/room-name";
  import { upsertRoom } from "./lib/rooms";
  import { listenForJoinLinks } from "./lib/deeplink";
  import { ru } from "./lib/i18n/ru";

  const JOIN_TIMEOUT_MS = 20_000;

  let joinToken = 0;
  let presenceTimer: ReturnType<typeof setInterval> | undefined;
  let discoveryTimer: ReturnType<typeof setInterval> | undefined;
  let lastPeerSeenAt = Date.now();
  let rejoinAttempts = 0;
  let soundReadyAt = 0;
  const joinedSoundPeers = new Set<string>();
  let unlistenLinks: (() => void) | null = null;
  let settingsRestored = $state(false);
  let settingsReady: Promise<void> = Promise.resolve();
  let sentAvatarVersion: string | null = null;
  let sharedRoom = $state<RoomNameState | null>(null);
  let roomName = $derived(
    sharedRoom?.name || (session.roomCode ? defaultRoomName(session.roomCode) : "Комната"),
  );

  function stopPresenceTimer(): void {
    if (presenceTimer) clearInterval(presenceTimer);
    presenceTimer = undefined;
  }

  function stopDiscoveryTimer(): void {
    if (discoveryTimer) clearInterval(discoveryTimer);
    discoveryTimer = undefined;
  }

  function remotePeerCount(): number {
    return session.peers.reduce((count, peer) => count + (peer.isSelf ? 0 : 1), 0);
  }

  function notePeerSeen(): void {
    lastPeerSeenAt = Date.now();
    rejoinAttempts = 0;
  }

  /**
   * Some Nostr relays occasionally drop an otherwise healthy signaling
   * WebSocket. Once that happens the client keeps its room id but no longer
   * receives new announcements, so a later joiner stays invisible. Re-entering
   * an empty room is cheap and pulls the relay history again, which restores
   * discovery. Never do this while a remote peer is present.
   */
  function startDiscoveryTimer(): void {
    stopDiscoveryTimer();
    lastPeerSeenAt = Date.now();
    discoveryTimer = setInterval(() => {
      if (session.state !== "connected") return;
      if (remotePeerCount() > 0) {
        notePeerSeen();
        return;
      }
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const delay = Math.min(15_000 * 2 ** Math.min(rejoinAttempts, 2), 60_000);
      if (Date.now() - lastPeerSeenAt < delay) return;
      rejoinAttempts += 1;
      refreshSignaling();
    }, 5_000);
  }

  /**
   * Force Trystero to reconnect and re-subscribe without leaving the room.
   * Closing a signaling socket makes its relay client reconnect and replay the
   * room announcements, so a client whose subscription silently went stale can
   * discover peers that joined later. Media/peer connections are untouched.
   */
  function refreshSignaling(): void {
    let closed = 0;
    for (const socket of Object.values(getRelaySockets())) {
      if (socket.readyState === 0 || socket.readyState === 1) {
        try {
          socket.close();
          closed += 1;
        } catch {
          // The socket may have been closed by the relay in the meantime.
        }
      }
    }
    console.info(`[zhako] refreshing ${closed} signaling socket(s)`);
    lastPeerSeenAt = Date.now();
  }

  function handleVisibility(): void {
    if (document.visibilityState !== "visible") return;
    if (session.state === "connected" && remotePeerCount() === 0) {
      // Make the next discovery tick run immediately after returning to the app.
      lastPeerSeenAt = 0;
    }
  }

  /** Reconcile the roster against live peers; covers missed leave events. */
  function startPresenceTimer(): void {
    stopPresenceTimer();
    presenceTimer = setInterval(() => {
      const room = activeRoom.current;
      if (!room || !navigator.onLine) return;
      const peers = Object.values(room.getPeers());
      const live = new Set(peers.map((peer) => peer.userId));
      for (const peer of peers) {
        const state = peer.connection?.connectionState;
        if (state === "failed" || state === "closed") {
          session.updatePeer(peer.userId, { lost: true });
          screen.detachRemote(peer.userId);
        } else if (state === "connected") {
          session.updatePeer(peer.userId, { lost: false });
        }
      }
      for (const peer of session.peers) {
        if (!peer.isSelf && !live.has(peer.userId)) {
          remoteAudio.detach(peer.userId);
          screen.detachRemote(peer.userId);
          musicStore.onUserLeave(peer.userId);
          session.removePeer(peer.userId);
        }
      }
    }, 2000);
  }

  function errorMessage(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;
    return ru.join.fallbackError;
  }

  /** Applies a broadcast presence payload to the roster. */
  function applyPresence(userId: string, presence: RoomPresence): void {
    const { name, initials } = peerNameFor(userId, presence.name);
    session.ensurePeer(userId, presence.name);
    session.updatePeer(userId, {
      name,
      initials,
      muted: presence.muted,
      avatarVersion: presence.avatarVersion ?? "",
    });
  }

  function applyRoomName(state: RoomNameState): void {
    if (!isNewerRoomName(state, sharedRoom)) return;
    sharedRoom = state;
    const code = session.roomCode;
    if (code) upsertRoom({ roomId: roomIdForCode(code), code, name: state.name });
  }

  async function renameRoom(name: string): Promise<void> {
    const room = activeRoom.current;
    const code = session.roomCode;
    const normalized = normalizeRoomName(name);
    if (!room || !code || !normalized) return;
    const next: RoomNameState = {
      name: normalized,
      updatedAt: Math.max(Date.now(), (sharedRoom?.updatedAt ?? 0) + 1),
      updatedBy: room.selfId,
    };
    sharedRoom = next;
    upsertRoom({ roomId: roomIdForCode(code), code, name: normalized });
    await room.setRoomName(normalized, next.updatedAt).catch(() => {});
  }

  function makeRoomHandlers(): RoomHandlers {
    return {
      onUserJoin: (userId, presence) => {
        const firstSighting = !joinedSoundPeers.has(userId);
        if (firstSighting) joinedSoundPeers.add(userId);
        notePeerSeen();
        applyPresence(userId, presence);
        const wire = profile.wire();
        if (wire) void activeRoom.current?.sendAvatar(wire, userId).catch(() => {});
        if (firstSighting && Date.now() >= soundReadyAt) void sounds.play("join");
      },
      onUserLeave: (userId) => {
        const known = session.peers.some((peer) => peer.userId === userId && !peer.isSelf);
        joinedSoundPeers.delete(userId);
        remoteAudio.detach(userId);
        remoteSoundboard.detach(userId);
        musicStore.onUserLeave(userId);
        screen.detachRemote(userId);
        session.removePeer(userId);
        if (known && session.state === "connected") void sounds.play("leave");
        if (remotePeerCount() === 0) lastPeerSeenAt = Date.now();
      },
      onStream: (userId, remoteStream) => {
        session.ensurePeer(userId);
        remoteAudio.attach(userId, remoteStream, (speaking, level) => {
          session.updatePeer(userId, { speaking, level });
        });
      },
      onScreenStream: (userId, remoteStream, metadata) => {
        session.ensurePeer(userId);
        screen.attachRemote(userId, remoteStream, metadata.hasAudio);
      },
      onSoundboardStream: (userId, remoteStream) => {
        session.ensurePeer(userId);
        remoteSoundboard.attach(userId, remoteStream);
      },
      onSoundboard: (userId, event) => {
        const name = session.peers.find((peer) => peer.userId === userId)?.name ?? "Участник";
        soundboard.notify(ru.soundboard.played(name, event.name));
      },
      onMusicStream: (userId, remoteStream) => {
        session.ensurePeer(userId);
        musicStore.onRemoteStream(userId, remoteStream);
      },
      onMusicState: (userId, state) => {
        session.ensurePeer(userId);
        musicStore.onRemoteState(userId, state);
      },
      onScreenState: (userId, state) => {
        const wasPresenter = screen.presenterId === userId;
        session.ensurePeer(userId);
        screen.setRemoteState(userId, state);
        const isPresenter = screen.presenterId === userId;
        if (session.state !== "connected") return;
        if (state.active && !wasPresenter && isPresenter) void sounds.play("screenStart");
        if (!state.active && wasPresenter) void sounds.play("screenStop");
      },
      onAvatar: (userId, wire) => {
        session.ensurePeer(userId);
        session.updatePeer(userId, {
          avatar: wire.data || null,
          avatarVersion: wire.version,
        });
      },
      onPresence: (userId, presence) => {
        applyPresence(userId, presence);
      },
      onRoomName: (state) => {
        applyRoomName(state);
      },
      onChat: (userId, wire) => {
        session.ensurePeer(userId);
        const message = chat.receive(wire, userId, session.userId);
        if (message && !message.self) void sounds.play("chat", { panelOpen: chat.open });
      },
      onAttachment: (userId, packet) => {
        session.ensurePeer(userId);
        // The binary action and the message action use separate channels, so
        // the descriptor may arrive a moment later. Retry briefly.
        void (async () => {
          for (let attempt = 0; attempt < 6; attempt += 1) {
            if (await chat.receiveAttachment(packet, userId)) return;
            await new Promise((resolve) => setTimeout(resolve, 120));
          }
        })();
      },
      onError: (roomError) => {
        const message = roomErrorMessage(roomError);
        if (roomError.code === "room-full") {
          handleRoomFull(message);
          return;
        }
        if (session.state === "joining") {
          session.fail(message);
        } else {
          console.warn("[zhako]", roomError.code, message);
        }
      },
    };
  }

  function handleOffline(): void {
    if (session.state === "connected") session.setReconnecting();
  }

  function handleOnline(): void {
    if (session.state !== "reconnecting") return;
    const room = activeRoom.current;
    void room?.resync();
    session.reconnected();
    if (remotePeerCount() === 0) lastPeerSeenAt = 0;
  }

  onMount(() => {
    let disposed = false;
    sounds.installUnlockHandlers();

    settingsReady = (async () => {
      await settings.init();
      if (disposed) return;

      // Restore device selection before the first microphone request.
      audio.selectedInputId = settings.values.inputId;
      audio.selectedOutputId = settings.values.outputId;
      audio.noiseMode = settings.values.noiseMode;
      await profile.init();
      if (disposed) return;
      soundboard.setVolume(settings.values.soundboard.volume);
      remoteSoundboard.setVolume(settings.values.soundboard.volume);
      screen.setVolume(settings.values.screen.volume);
      musicStore.setVolume(settings.values.music.volume);
      if (settings.values.outputId) {
        const outputId = settings.values.outputId;
        void Promise.allSettled([
          remoteAudio.setSinkId(outputId),
          remoteMusic.setSinkId(outputId),
          musicEngine.setLocalSinkId(outputId),
        ]);
      }
      await migrateHistory().catch(() => {
        // A failed migration must not block the app; JSONL stays as a backup.
      });
      settingsRestored = true;
      void restoreCustomSounds()
        .then((result) => {
          if (result.failed > 0) {
            console.warn("[zhako] custom sounds failed to load", result.failed);
          }
        })
        .catch(() => {});
      void cleanupMusicLibrary().catch((error) => {
        console.warn("[zhako] music library cleanup failed", error);
      });
    })();

    void settingsReady
      .then(async () => {
        if (disposed || !settingsRestored) return;
        if (settings.values.lastCode) session.prefill(settings.values.lastCode);
        unlistenLinks = await listenForJoinLinks((code) => {
          if (!disposed) session.prefill(code);
        });
        if (disposed) {
          unlistenLinks?.();
          unlistenLinks = null;
        }
      })
      .catch(() => {
        // settings.init reports its own error; joining still works with defaults.
      });

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      disposed = true;
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
      unlistenLinks?.();
      unlistenLinks = null;
    };
  });

  // Persist device changes made from settings or the room.
  $effect(() => {
    if (!settingsRestored || !settings.ready) return;
    void settings.update({
      inputId: audio.selectedInputId,
      outputId: audio.selectedOutputId,
      noiseMode: audio.noiseMode,
      displayName: settings.values.displayName,
      screen: { volume: screen.volume },
    });
  });

  // Broadcast avatar changes to the current room.
  $effect(() => {
    const version = profile.hash;
    if (!profile.ready || version === sentAvatarVersion) return;
    const room = activeRoom.current;
    if (!room || session.state !== "connected") return;
    sentAvatarVersion = version;
    const self = session.peers.find((peer) => peer.isSelf);
    if (self) {
      session.updatePeer(self.userId, { avatar: profile.dataUrl, avatarVersion: version });
    }
    const wire = profile.wire();
    void room.setAvatarVersion(version).catch(() => {});
    if (wire) {
      void room.sendAvatar(wire).catch(() => {});
    } else {
      void room.sendAvatar({ version: "", data: "" }).catch(() => {});
    }
  });

  /** A full room rejects late joiners after connect resolves; leave cleanly. */
  function handleRoomFull(message: string): void {
    joinToken += 1;
    sentAvatarVersion = null;
    stopPresenceTimer();
    stopDiscoveryTimer();
    chat.reset();
    screen.reset();
    remoteSoundboard.stopAll();
    soundboard.reset();
    musicStore.reset();
    session.fail(message);
    const room = activeRoom.current;
    activeRoom.current = null;
    remoteAudio.stopAll();
    audio.stop();
    if (room) void room.leave().catch(() => {});
  }

  async function join(input: string) {
    const code = normalizeRoomCode(input);
    if (!isValidRoomCode(code)) return;
    if (!session.join(code)) return;
    chat.reset();
    screen.reset();
    remoteSoundboard.stopAll();
    soundboard.reset();
    musicStore.reset();

    const token = ++joinToken;
    try {
      await settingsReady;
      if (token !== joinToken) return;
      const displayName = normalizeDisplayName(settings.values.displayName);
      if (displayName !== settings.values.displayName) {
        await settings.update({ displayName });
        if (token !== joinToken) return;
      }
      await audio.start();
      if (token !== joinToken) return;

      const stream = audio.stream;
      if (!stream) throw new Error(audio.error ?? ru.errors.micUnknown);

      // Existing peers are replayed during connect; suppress their join cues.
      joinedSoundPeers.clear();
      const remembered = settings.values.rooms.find(
        (entry) => entry.roomId === roomIdForCode(code),
      );
      sharedRoom = remembered ? { name: remembered.name, updatedAt: 0, updatedBy: "" } : null;
      soundReadyAt = Date.now() + 1500;

      const connectPromise = ZhakoRoom.connect(
        code,
        stream,
        audio.muted,
        displayName,
        makeRoomHandlers(),
      );

      let timedOut = false;
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          timedOut = true;
          reject(new Error("join-timeout"));
        }, JOIN_TIMEOUT_MS);
      });
      connectPromise
        .then((lateRoom) => {
          if (timedOut) void lateRoom.leave().catch(() => {});
        })
        .catch(() => {});

      let room: ZhakoRoom;
      try {
        room = await Promise.race([connectPromise, timeoutPromise]);
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
      }

      if (token !== joinToken || session.state !== "joining") {
        await room.leave();
        if (session.state !== "connected") audio.stop();
        return;
      }

      try {
        await room.addSoundboardStream(soundboard.ensureStream());
      } catch {
        // The board is optional; a failed track must not block the call.
      }

      activeRoom.current = room;
      session.enter(room.selfId);
      musicStore.setSelfId(room.selfId);
      const me = selfPeer(room.selfId, displayName);
      me.avatar = profile.dataUrl;
      me.avatarVersion = profile.hash;
      session.addPeer(me);
      upsertRoom({
        roomId: roomIdForCode(code),
        code,
        name: (sharedRoom as RoomNameState | null)?.name ?? defaultRoomName(code),
      });
      void chat.setHistoryContext(roomIdForCode(code), room.selfId);
      sentAvatarVersion = profile.hash;
      const avatarWire = profile.wire();
      if (avatarWire) {
        void room.setAvatarVersion(avatarWire.version).catch(() => {});
        void room.sendAvatar(avatarWire).catch(() => {});
      }
      startPresenceTimer();
      startDiscoveryTimer();
      void settings.update({ lastCode: code });
    } catch (error) {
      if (token !== joinToken) return;
      stopPresenceTimer();
      stopDiscoveryTimer();
      audio.stop();
      session.fail(
        error instanceof Error && error.message === "join-timeout"
          ? ru.errors.joinTimeout
          : errorMessage(error),
      );
    }
  }

  function createRoom() {
    void join(generateRoomCode());
  }

  async function leave() {
    joinToken += 1;
    sentAvatarVersion = null;
    sharedRoom = null;
    stopPresenceTimer();
    stopDiscoveryTimer();
    const room = activeRoom.current;
    activeRoom.current = null;
    chat.reset();
    screen.reset();
    remoteSoundboard.stopAll();
    soundboard.reset();
    musicStore.reset();
    remoteAudio.stopAll();
    audio.stop();
    session.leave();
    if (room) await room.leave().catch(() => {});
  }

  onDestroy(() => {
    joinToken += 1;
    sentAvatarVersion = null;
    stopPresenceTimer();
    stopDiscoveryTimer();
    window.removeEventListener("visibilitychange", handleVisibility);
    const room = activeRoom.current;
    activeRoom.current = null;
    chat.reset();
    screen.reset();
    remoteSoundboard.stopAll();
    soundboard.reset();
    musicStore.reset();
    remoteAudio.stopAll();
    audio.stop();
    void room?.leave().catch(() => {});
  });
</script>

{#if session.state === "connected" || session.state === "reconnecting"}
  <RoomScreen onleave={leave} {roomName} onrename={renameRoom} />
{:else}
  <JoinScreen onjoin={join} oncreate={createRoom} />
{/if}
