<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import JoinScreen from "./lib/components/JoinScreen.svelte";
  import RoomScreen from "./lib/components/RoomScreen.svelte";
  import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from "./lib/room-code";
  import { audio } from "./lib/stores/audio.svelte";
  import { settings } from "./lib/stores/settings.svelte";
  import { selfPeer, session } from "./lib/stores/session.svelte";
  import { activeRoom } from "./lib/rtc/connection";
  import { remoteAudio } from "./lib/rtc/remote-audio";
  import { ZhakoRoom, roomErrorMessage } from "./lib/rtc/room";
  import { listenForJoinLinks } from "./lib/deeplink";
  import { ru } from "./lib/i18n/ru";

  let joinToken = 0;
  let presenceTimer: ReturnType<typeof setInterval> | undefined;
  let unlistenLinks: (() => void) | null = null;
  let settingsRestored = $state(false);
  let settingsReady: Promise<void> = Promise.resolve();

  function stopPresenceTimer(): void {
    if (presenceTimer) clearInterval(presenceTimer);
    presenceTimer = undefined;
  }

  /** Reconcile the roster against live peers; covers missed leave events. */
  function startPresenceTimer(): void {
    stopPresenceTimer();
    presenceTimer = setInterval(() => {
      const room = activeRoom.current;
      if (!room || !navigator.onLine) return;
      const live = new Set(Object.values(room.getPeers()).map((peer) => peer.userId));
      for (const peer of session.peers) {
        if (!peer.isSelf && !live.has(peer.userId)) {
          remoteAudio.detach(peer.userId);
          session.removePeer(peer.userId);
        }
      }
    }, 2000);
  }

  function errorMessage(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;
    return ru.join.fallbackError;
  }

  function handleOffline(): void {
    if (session.state === "connected") session.setReconnecting();
  }

  function handleOnline(): void {
    if (session.state !== "reconnecting") return;
    const room = activeRoom.current;
    void room?.resync();
    session.reconnected();
  }

  onMount(() => {
    let disposed = false;

    settingsReady = (async () => {
      await settings.init();
      if (disposed) return;

      // Restore device selection before the first microphone request.
      audio.selectedInputId = settings.values.inputId;
      audio.selectedOutputId = settings.values.outputId;
      if (settings.values.outputId) {
        void remoteAudio.setSinkId(settings.values.outputId).catch(() => {
          // The saved output may no longer exist; the settings dialog will show it.
        });
      }
      settingsRestored = true;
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
    return () => {
      disposed = true;
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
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
    });
  });

  /** A full room rejects late joiners after connect resolves; leave cleanly. */
  function handleRoomFull(message: string): void {
    joinToken += 1;
    stopPresenceTimer();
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

    const token = ++joinToken;
    try {
      await settingsReady;
      if (token !== joinToken) return;
      await audio.start();
      if (token !== joinToken) return;

      const stream = audio.stream;
      if (!stream) throw new Error(audio.error ?? ru.errors.micUnknown);

      const room = await ZhakoRoom.connect(code, stream, audio.muted, {
        onUserJoin: (userId) => {
          session.ensurePeer(userId);
        },
        onUserLeave: (userId) => {
          remoteAudio.detach(userId);
          session.removePeer(userId);
        },
        onStream: (userId, remoteStream) => {
          session.ensurePeer(userId);
          remoteAudio.attach(userId, remoteStream, (speaking, level) => {
            session.updatePeer(userId, { speaking, level });
          });
        },
        onMute: (userId, muted) => {
          session.ensurePeer(userId);
          session.updatePeer(userId, { muted });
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
      });

      if (token !== joinToken || session.state !== "joining") {
        await room.leave();
        if (session.state !== "connected") audio.stop();
        return;
      }

      activeRoom.current = room;
      session.enter(room.selfId);
      session.addPeer(selfPeer(room.selfId));
      startPresenceTimer();
      void settings.update({ lastCode: code });
    } catch (error) {
      if (token !== joinToken) return;
      stopPresenceTimer();
      audio.stop();
      session.fail(errorMessage(error));
    }
  }

  function createRoom() {
    void join(generateRoomCode());
  }

  async function leave() {
    joinToken += 1;
    stopPresenceTimer();
    const room = activeRoom.current;
    activeRoom.current = null;
    remoteAudio.stopAll();
    audio.stop();
    session.leave();
    if (room) await room.leave().catch(() => {});
  }

  onDestroy(() => {
    joinToken += 1;
    stopPresenceTimer();
    const room = activeRoom.current;
    activeRoom.current = null;
    remoteAudio.stopAll();
    audio.stop();
    void room?.leave().catch(() => {});
  });
</script>

{#if session.state === "connected" || session.state === "reconnecting"}
  <RoomScreen onleave={leave} />
{:else}
  <JoinScreen onjoin={join} oncreate={createRoom} />
{/if}
