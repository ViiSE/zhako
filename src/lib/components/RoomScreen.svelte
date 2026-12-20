<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Activity, Copy, Link2, MessageCircle, Pencil } from "@lucide/svelte";
  import { formatRoomCode } from "../room-code";
  import { roomIdForCode } from "../rtc/code";
  import { inviteUrl } from "../rtc/invite";
  import { normalizeDisplayName, selfNameFor } from "../rtc/name";
  import { rosterSeal, sasEmoji, shortUserId } from "../rtc/sas";
  import { session } from "../stores/session.svelte";
  import { audio } from "../stores/audio.svelte";
  import { chat } from "../stores/chat.svelte";
  import { encodeAttachmentPacket, type PreparedAttachment } from "../chat/attachment";
  import { screen } from "../stores/screen.svelte";
  import { soundboard } from "../audio/soundboard.svelte";
  import { remoteSoundboard } from "../rtc/remote-soundboard.svelte";
  import { settings } from "../stores/settings.svelte";
  import { activeRoom } from "../rtc/connection";
  import { MAX_USERS } from "../rtc/room";
  import { registerPttShortcut } from "../rtc/ptt-shortcut";
  import { EMPTY_STATS, startStatsSampler, type LinkStats } from "../rtc/stats";
  import { formatShortcut, ru } from "../i18n/ru";
  import ChatPanel from "./ChatPanel.svelte";
  import RoomNameDialog from "./RoomNameDialog.svelte";
  import SoundboardPanel from "./SoundboardPanel.svelte";
  import MusicPanel from "./MusicPanel.svelte";
  import ControlBar from "./ControlBar.svelte";
  import IconButton from "./IconButton.svelte";
  import PeerChip from "./PeerChip.svelte";
  import PeerTile from "./PeerTile.svelte";
  import ScreenStage from "./ScreenStage.svelte";
  import ScreenShareDialog from "./ScreenShareDialog.svelte";
  import SettingsDialog from "./SettingsDialog.svelte";
  import StatsDialog from "./StatsDialog.svelte";
  import Toast from "./Toast.svelte";

  let {
    onleave,
    roomName,
    onrename,
  }: {
    onleave: () => void;
    roomName: string;
    onrename: (name: string) => void | Promise<void>;
  } = $props();

  let ptt = $state(false);
  let settingsOpen = $state(false);
  let shareDialogOpen = $state(false);
  let statsOpen = $state(false);
  let nameOpen = $state(false);
  let toast = $state<string | null>(null);
  let soundboardOpen = $state(false);
  let musicOpen = $state(false);
  let stats = $state<LinkStats>(EMPTY_STATS);
  let pttWasMuted = false;
  let unregisterPtt: (() => Promise<void>) | null = null;
  let lastRoster: Array<{ userId: string; name: string; lost: boolean }> = [];
  let wasReconnecting = false;
  let announcement = $state("");

  let count = $derived(session.peers.length);
  let code = $derived(formatRoomCode(session.roomCode));
  let roomId = $derived(roomIdForCode(session.roomCode));
  let reconnecting = $derived(session.state === "reconnecting");

  let seal = $derived(
    rosterSeal(
      roomId,
      session.peers.map((peer) => peer.userId),
    ),
  );

  $effect(() => {
    document.title = roomName ? `${roomName} · zhako` : "zhako";
    return () => {
      document.title = "zhako";
    };
  });
  let peerDetails = $derived(
    new Map(
      session.peers.map((peer) => [
        peer.userId,
        { sas: sasEmoji(roomId, peer.userId), shortId: shortUserId(peer.userId) },
      ]),
    ),
  );

  let sortedPeers = $derived.by(() => {
    const self = session.peers.filter((peer) => peer.isSelf);
    const others = session.peers
      .filter((peer) => !peer.isSelf)
      .sort((a, b) => Number(b.speaking) - Number(a.speaking));
    return [...self, ...others];
  });

  let qualityDot = $derived(
    stats.quality === "good"
      ? "bg-z-success"
      : stats.quality === "warn"
        ? "bg-z-warning"
        : stats.quality === "bad"
          ? "bg-z-danger"
          : "bg-z-ink-tertiary",
  );

  let screenActive = $derived(screen.presenterId !== null);
  let screenSelf = $derived(screen.isSelfPresenter);
  let screenPresenter = $derived(
    session.peers.find((peer) => peer.userId === screen.presenterId)?.name ?? "",
  );
  let screenStarting = $derived(screen.status === "starting");

  let panelOpen = $derived(chat.open || soundboardOpen || musicOpen);
  let gridClass = $derived(
    panelOpen && count <= 2
      ? "mx-auto w-full max-w-[420px] grid-cols-1"
      : panelOpen
        ? "grid-cols-2"
        : count <= 1
          ? "mx-auto w-full max-w-[420px] grid-cols-1"
          : count <= 4
            ? "grid-cols-2"
            : "grid-cols-2 sm:grid-cols-3 xl:grid-cols-4",
  );

  onMount(() => {
    void audio.start();
    const stopStats = startStatsSampler(
      () => activeRoom.current?.getPeers() ?? {},
      (next) => (stats = next),
    );

    let disposed = false;
    void (async () => {
      await settings.init();
      if (disposed) return;
      try {
        const unregister = await registerPttShortcut(settings.values.pttShortcut, {
          onPress: startPtt,
          onRelease: endPtt,
        });
        if (disposed) void unregister();
        else unregisterPtt = unregister;
      } catch (error) {
        console.error("[zhako] global PTT registration failed", error);
        if (!disposed) toast = ru.errors.pttBusy;
      }
    })();

    return () => {
      disposed = true;
      void unregisterPtt?.();
      unregisterPtt = null;
      stopStats();
      audio.stop();
    };
  });

  // Keep the local tile in sync with the actual mic state. `untrack` avoids
  // subscribing to session.peers, which updatePeer itself writes.
  $effect(() => {
    const userId = session.userId;
    const speaking = audio.speaking;
    const level = Math.round(audio.level * 20) / 20;
    const muted = audio.muted;
    if (!userId) return;
    untrack(() => session.updatePeer(userId, { speaking, level, muted }));
  });

  // Broadcast mute changes to the room (including PTT toggles).
  $effect(() => {
    const muted = audio.muted;
    void activeRoom.current?.setMuted(muted).catch(() => {});
  });

  // Keep the local tile and the live presence in sync with the saved name.
  $effect(() => {
    const displayName = normalizeDisplayName(settings.values.displayName);
    const userId = session.userId;
    if (!userId) return;
    const { name, initials } = selfNameFor(displayName);
    untrack(() => session.updatePeer(userId, { name, initials }));
    void activeRoom.current?.setName(displayName).catch(() => {});
  });

  // Announce roster changes once, not on every level update.
  $effect(() => {
    const current = session.peers.map((peer) => ({
      userId: peer.userId,
      name: peer.name,
      lost: peer.lost,
    }));
    untrack(() => {
      if (lastRoster.length > 0) {
        const before = new Map(lastRoster.map((peer) => [peer.userId, peer]));
        const after = new Map(current.map((peer) => [peer.userId, peer]));
        const joined = current.filter((peer) => !before.has(peer.userId));
        const left = lastRoster.filter((peer) => !after.has(peer.userId));
        const lost = current.filter((peer) => {
          const previous = before.get(peer.userId);
          return previous !== undefined && !previous.lost && peer.lost;
        });
        const restored = current.filter((peer) => {
          const previous = before.get(peer.userId);
          return previous !== undefined && previous.lost && !peer.lost;
        });
        if (joined.length > 0) {
          announcement = ru.room.joined(joined.map((peer) => peer.name).join(", "));
        } else if (left.length > 0) {
          announcement = ru.room.left(left.map((peer) => peer.name).join(", "));
        } else if (lost.length > 0) {
          announcement = ru.room.lost(lost.map((peer) => peer.name).join(", "));
        } else if (restored.length > 0) {
          announcement = ru.room.restored(restored.map((peer) => peer.name).join(", "));
        }
      }
      lastRoster = current;
    });
  });

  $effect(() => {
    const now = session.state === "reconnecting";
    if (now === wasReconnecting) return;
    wasReconnecting = now;
    toast = now ? ru.room.connectionLost : ru.room.connectionRestored;
  });

  $effect(() => {
    if (audio.error) toast = audio.error;
  });

  $effect(() => {
    if (audio.noiseWarning) toast = audio.noiseWarning;
  });

  $effect(() => {
    if (!screen.error) return;
    toast = screen.error;
    screen.clearError();
  });

  $effect(() => {
    if (!soundboard.notice) return;
    toast = soundboard.notice;
    soundboard.clearNotice();
  });

  async function toggleScreenShare() {
    if (screen.isSelfPresenter) {
      await screen.stop();
      toast = ru.screen.stopped;
      return;
    }
    if (!screen.canStart) return;
    shareDialogOpen = true;
  }

  async function startScreenShare(withAudio: boolean) {
    const started = await screen.start(withAudio);
    if (!started) return;
    toast = withAudio && !screen.hasAudio ? ru.screen.audioUnavailable : ru.screen.started;
  }

  async function stopScreenShare() {
    await screen.stop();
    toast = ru.screen.stopped;
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      toast = ru.room.codeCopied;
    } catch {
      toast = ru.room.codeCopyFailed;
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl(session.roomCode));
      toast = ru.room.inviteCopied;
    } catch {
      toast = ru.room.inviteCopyFailed;
    }
  }

  async function sendChat(text: string, attachment?: PreparedAttachment): Promise<boolean> {
    const wire = chat.send(
      text,
      session.userId,
      attachment
        ? { meta: attachment.meta, previewUrl: attachment.previewUrl, bytes: attachment.bytes }
        : undefined,
    );
    if (!wire) return false;

    const room = activeRoom.current;
    if (!room) {
      chat.remove(wire.id);
      chat.failSend();
      return false;
    }

    try {
      await room.sendChat(wire);
    } catch {
      chat.remove(wire.id);
      chat.failSend();
      return false;
    }

    if (attachment) {
      const packet = encodeAttachmentPacket(wire.id, attachment.bytes);
      const signal = chat.beginAttachmentTransfer(wire.id, packet);
      try {
        await transmitAttachment(wire.id, packet, signal);
      } catch {
        if (!signal.aborted) {
          chat.failAttachmentTransfer(wire.id);
          chat.failSend(ru.chat.attachmentSendFailed);
        }
      }
    }
    return true;
  }

  async function transmitAttachment(
    id: string,
    packet: Uint8Array,
    signal: AbortSignal,
  ): Promise<void> {
    const room = activeRoom.current;
    if (!room) throw new Error("room-closed");
    await room.sendAttachment(
      packet,
      (progress) => chat.setAttachmentProgress(id, progress),
      signal,
    );
    chat.completeAttachmentTransfer(id);
  }

  async function retryAttachment(id: string): Promise<void> {
    const next = chat.retryAttachmentTransfer(id);
    if (!next) return;
    try {
      await transmitAttachment(id, next.packet, next.signal);
      chat.clearError();
    } catch {
      if (next.signal.aborted) return;
      chat.failAttachmentTransfer(id);
      chat.failSend(ru.chat.attachmentSendFailed);
    }
  }

  function toggleMic() {
    if (audio.state === "ready") {
      audio.toggleMute();
    } else {
      void audio.start();
    }
  }

  function startPtt() {
    if (ptt) return;
    ptt = true;
    if (audio.state === "ready") {
      pttWasMuted = audio.muted;
      audio.setMuted(false);
    }
  }

  function endPtt() {
    if (!ptt) return;
    ptt = false;
    if (audio.state === "ready") audio.setMuted(pttWasMuted);
  }

  async function changePttShortcut(next: string): Promise<boolean> {
    if (next === settings.values.pttShortcut) return true;
    const previous = settings.values.pttShortcut;
    try {
      await unregisterPtt?.();
      unregisterPtt = null;
      unregisterPtt = await registerPttShortcut(next, {
        onPress: startPtt,
        onRelease: endPtt,
      });
      await settings.update({ pttShortcut: next });
      toast = ru.settings.hotkeyChanged(formatShortcut(next));
      return true;
    } catch (error) {
      console.error("[zhako] PTT shortcut change failed", error);
      try {
        unregisterPtt = await registerPttShortcut(previous, {
          onPress: startPtt,
          onRelease: endPtt,
        });
      } catch {
        unregisterPtt = null;
      }
      toast = ru.settings.hotkeyFailed;
      return false;
    }
  }
</script>

<div class="flex h-dvh flex-col bg-z-canvas">
  <header class="flex h-14 shrink-0 items-center gap-1.5 border-b border-z-hairline px-4">
    <button
      type="button"
      class="flex min-w-0 max-w-[170px] items-center gap-1 rounded-z-sm px-1 py-0.5 text-left transition-colors duration-[120ms] hover:bg-z-surface-2"
      title={ru.room.renameAction}
      onclick={() => (nameOpen = true)}
    >
      <span class="truncate text-[13px] font-medium leading-[1.3] text-z-ink">{roomName}</span>
      <Pencil size={12} class="shrink-0 text-z-ink-tertiary" aria-hidden="true" />
    </button>

    <span
      class="truncate rounded-full border border-z-hairline bg-z-surface-2 px-2.5 py-0.5 font-mono text-[12px] leading-[1.4] tracking-[0.3px] text-z-ink-muted"
      title={code}
    >
      {code}
    </span>

    <IconButton label={ru.room.copyCode} size="sm" onclick={copyCode}>
      <Copy size={15} />
    </IconButton>

    <IconButton label={ru.room.copyInvite} size="sm" onclick={copyInvite}>
      <Link2 size={15} />
    </IconButton>

    <span
      class="hidden items-center gap-1 font-mono text-[13px] leading-none sm:inline-flex"
      title="{ru.room.rosterSeal}: {seal.join(' ')}. {ru.room.rosterSealHint}"
      aria-label="{ru.room.rosterSeal}: {seal.join(' ')}. {ru.room.rosterSealHint}"
    >
      {seal.join("")}
    </span>

    <span class="ml-auto font-mono text-[12px] tabular-nums text-z-ink-subtle">
      {count}/{MAX_USERS}
    </span>

    {#if stats.rttMs !== null}
      <span
        class="hidden items-center gap-1 font-mono text-[12px] tabular-nums text-z-ink-tertiary sm:inline-flex"
        title="Средняя задержка и потери за последние 2 секунды"
      >
        {Math.round(stats.rttMs)} ms
        {#if stats.lossPct !== null && stats.lossPct >= 0.1}
          <span class="text-z-warning">· {stats.lossPct.toFixed(1)}%</span>
        {/if}
      </span>
    {/if}

    <IconButton label={ru.room.stats} size="sm" onclick={() => (statsOpen = true)}>
      <Activity size={15} />
    </IconButton>

    <IconButton
      label={chat.open
        ? ru.chat.close
        : chat.unread > 0
          ? `${ru.chat.open}. ${ru.chat.unread(chat.unread)}`
          : ru.chat.open}
      size="sm"
      active={chat.open}
      onclick={() => {
        soundboardOpen = false;
        musicOpen = false;
        chat.toggle();
      }}
    >
      <MessageCircle size={15} />
      {#if chat.unread > 0}
        <span
          class="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-z-ink px-1 text-[9px] font-semibold leading-none text-z-canvas"
          aria-hidden="true"
        >
          {chat.unread > 9 ? "9+" : chat.unread}
        </span>
      {/if}
    </IconButton>

    {#if reconnecting}
      <span class="flex items-center gap-1.5 text-[12px] text-z-warning" role="status">
        <span class="h-1.5 w-1.5 rounded-full bg-z-warning" aria-hidden="true"></span>
        {ru.room.reconnecting}
      </span>
    {:else}
      <span class="flex items-center gap-1.5 text-[12px] text-z-ink-subtle">
        <span class="h-1.5 w-1.5 rounded-full {qualityDot}" aria-hidden="true"></span>
        P2P
      </span>
    {/if}
  </header>

  <div class="relative flex min-h-0 flex-1">
    <main class="min-w-0 flex-1 overflow-hidden px-4 pb-4 pt-4">
      <h1 class="sr-only">{ru.room.roomHeading} {code}</h1>

      {#if screenActive}
        <div class="mx-auto flex h-full min-h-0 w-full flex-col gap-3">
          <ScreenStage
            stream={screen.presenterStream}
            presenterName={screenPresenter}
            self={screenSelf}
            hasAudio={screen.hasAudio}
            audioVolume={screen.volume}
            audioMuted={screen.audioMuted}
            onstop={stopScreenShare}
            onvolume={(value) => screen.setVolume(value)}
            onmute={(muted) => screen.setAudioMuted(muted)}
          />
          <div
            class="flex h-14 shrink-0 gap-2 overflow-x-auto overflow-y-hidden"
            aria-label={ru.screen.participants}
          >
            {#each sortedPeers as peer (peer.userId)}
              <PeerChip {peer} active={peer.userId === screen.presenterId} />
            {/each}
          </div>
        </div>
      {:else if count === 0}
        <div class="grid h-full place-items-center text-center">
          <div>
            <p class="text-[16px] font-semibold leading-[1.4] text-z-ink">{ru.room.emptyTitle}</p>
            <p class="mt-1 text-[13px] text-z-ink-subtle">{ru.room.emptyBody}</p>
          </div>
        </div>
      {:else}
        <div class="mx-auto grid h-full min-h-0 max-w-[960px] auto-rows-fr gap-3 {gridClass}">
          {#each sortedPeers as peer (peer.userId)}
            {@const details = peerDetails.get(peer.userId)}
            <PeerTile
              {peer}
              quality={stats.peers[peer.userId]?.quality ?? "unknown"}
              sas={details?.sas ?? []}
              shortId={details?.shortId ?? ""}
              compact={sortedPeers.length > 6}
              soundsMuted={!peer.isSelf && remoteSoundboard.isUserMuted(peer.userId)}
              onsoundstoggle={peer.isSelf
                ? undefined
                : () => remoteSoundboard.toggleUserMuted(peer.userId)}
            />
          {/each}
        </div>
      {/if}
    </main>

    {#if chat.open}
      <ChatPanel onsend={sendChat} onretry={retryAttachment} />
    {/if}

    {#if soundboardOpen}
      <SoundboardPanel open={soundboardOpen} onclose={() => (soundboardOpen = false)} />
    {/if}

    {#if musicOpen}
      <MusicPanel open={musicOpen} onclose={() => (musicOpen = false)} />
    {/if}
  </div>

  <ControlBar
    muted={audio.muted}
    {ptt}
    screenActive={screen.presenterId !== null}
    {screenSelf}
    {screenPresenter}
    {screenStarting}
    onmute={toggleMic}
    onpttstart={startPtt}
    onpttend={endPtt}
    onscreenshare={toggleScreenShare}
    onstopscreen={stopScreenShare}
    {soundboardOpen}
    {musicOpen}
    onsoundboard={() => {
      if (soundboardOpen) {
        soundboardOpen = false;
        return;
      }
      chat.closePanel();
      musicOpen = false;
      soundboardOpen = true;
    }}
    onmusic={() => {
      if (musicOpen) {
        musicOpen = false;
        return;
      }
      chat.closePanel();
      soundboardOpen = false;
      musicOpen = true;
    }}
    onsettings={() => (settingsOpen = true)}
    {onleave}
  />

  <p class="sr-only" aria-live="polite">{announcement}</p>
  <p class="sr-only" aria-live="polite">{ru.room.participants(count, MAX_USERS)}</p>
  <p class="sr-only" aria-live="polite">
    {chat.unread > 0 && !chat.open ? ru.chat.unread(chat.unread) : ""}
  </p>

  <ScreenShareDialog
    open={shareDialogOpen}
    onclose={() => (shareDialogOpen = false)}
    onstart={(withAudio) => void startScreenShare(withAudio)}
  />
  <SettingsDialog
    open={settingsOpen}
    onclose={() => (settingsOpen = false)}
    onshortcutchange={changePttShortcut}
  />
  <StatsDialog open={statsOpen} {stats} onclose={() => (statsOpen = false)} />
  <RoomNameDialog
    open={nameOpen}
    value={roomName}
    onclose={() => (nameOpen = false)}
    onsave={(name) => void onrename(name)}
  />

  <Toast message={toast} onclose={() => (toast = null)} />
</div>
