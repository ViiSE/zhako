<script lang="ts">
  import { X } from "@lucide/svelte";
  import { getVersion } from "@tauri-apps/api/app";
  import { getRelaySockets } from "trystero";
  import { activeRoom } from "../rtc/connection";
  import { audio } from "../stores/audio.svelte";
  import { session } from "../stores/session.svelte";
  import { roomIdForCode } from "../rtc/code";
  import { avatarColor } from "../rtc/avatar";
  import { qualityLabel, type LinkQuality, type LinkStats } from "../rtc/stats";
  import { ru } from "../i18n/ru";
  import IconButton from "./IconButton.svelte";

  let {
    open = false,
    stats,
    onclose,
  }: { open?: boolean; stats: LinkStats; onclose: () => void } = $props();

  let dialogEl = $state<HTMLDialogElement>();

  $effect(() => {
    const el = dialogEl;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  });

  let rows = $derived(
    session.peers
      .filter((peer) => !peer.isSelf)
      .map((peer) => ({ peer, link: stats.peers[peer.userId] })),
  );

  function dotClass(quality: LinkQuality | undefined): string {
    switch (quality) {
      case "good":
        return "bg-z-success";
      case "warn":
        return "bg-z-warning";
      case "bad":
        return "bg-z-danger";
      default:
        return "bg-z-ink-tertiary";
    }
  }

  function ms(value: number | null | undefined): string {
    return value === null || value === undefined ? ru.stats.noValue : `${Math.round(value)} ms`;
  }

  function pct(value: number | null | undefined): string {
    return value === null || value === undefined ? ru.stats.noValue : `${value.toFixed(1)}%`;
  }

  function kbps(value: number | null | undefined): string {
    return value === null || value === undefined ? ru.stats.noValue : `${Math.round(value)} kbps`;
  }

  let copyState = $state<"idle" | "copied" | "error">("idle");
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  type IcePair = {
    localType: string | null;
    remoteType: string | null;
    protocol: string | null;
    rttMs: number | null;
  };

  async function selectedIcePair(pc: RTCPeerConnection): Promise<IcePair | null> {
    const report = await pc.getStats();
    let pair: Record<string, unknown> | undefined;

    report.forEach((entry) => {
      const stat = entry as unknown as Record<string, unknown>;
      if (stat.type === "transport" && typeof stat.selectedCandidatePairId === "string") {
        pair = report.get(stat.selectedCandidatePairId) as unknown as Record<string, unknown>;
      }
    });

    if (!pair) {
      report.forEach((entry) => {
        const stat = entry as unknown as Record<string, unknown>;
        if (stat.type !== "candidate-pair") return;
        if ((stat.selected || stat.nominated) && stat.state === "succeeded") {
          pair = stat;
        }
      });
    }

    if (!pair) return null;

    const localId = typeof pair.localCandidateId === "string" ? pair.localCandidateId : null;
    const remoteId = typeof pair.remoteCandidateId === "string" ? pair.remoteCandidateId : null;
    const local = localId ? (report.get(localId) as unknown as Record<string, unknown>) : undefined;
    const remote = remoteId
      ? (report.get(remoteId) as unknown as Record<string, unknown>)
      : undefined;
    const rtt =
      typeof pair.currentRoundTripTime === "number"
        ? Math.round(pair.currentRoundTripTime * 1000)
        : null;

    return {
      localType: typeof local?.candidateType === "string" ? local.candidateType : null,
      remoteType: typeof remote?.candidateType === "string" ? remote.candidateType : null,
      protocol: typeof local?.protocol === "string" ? local.protocol : null,
      rttMs: rtt,
    };
  }

  function relayStatus(): Array<{ url: string; state: string }> {
    try {
      const states = ["CONNECTING", "OPEN", "CLOSING", "CLOSED"];
      return Object.entries(getRelaySockets()).map(([url, socket]) => ({
        url,
        state: states[socket.readyState] ?? String(socket.readyState),
      }));
    } catch {
      return [];
    }
  }

  async function buildDiagnostics() {
    let version = "dev";
    try {
      version = await getVersion();
    } catch {
      // browser/dev without Tauri
    }

    const peers = activeRoom.current?.getPeers() ?? {};
    const peerRows = [];
    for (const peer of Object.values(peers)) {
      const link = stats.peers[peer.userId];
      const ice = peer.connection ? await selectedIcePair(peer.connection).catch(() => null) : null;
      peerRows.push({
        userId: peer.userId,
        direct: peer.direct,
        hops: peer.hops,
        link: link ?? null,
        ice,
      });
    }

    return {
      app: "zhako",
      version,
      roomId: session.roomCode ? roomIdForCode(session.roomCode) : null,
      at: new Date().toISOString(),
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      online: navigator.onLine,
      selfId: session.userId ?? null,
      peers: peerRows,
      relays: relayStatus(),
      devices: {
        input: audio.selectedInputId || null,
        output: audio.selectedOutputId || null,
      },
    };
  }

  async function copyText(text: string): Promise<void> {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    if (!ok) throw new Error("copy failed");
  }

  async function copyDiagnostics() {
    try {
      await copyText(JSON.stringify(await buildDiagnostics(), null, 2));
      copyState = "copied";
    } catch {
      copyState = "error";
    }
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copyState = "idle"), 2500);
  }
</script>

<dialog
  bind:this={dialogEl}
  aria-label={ru.room.stats}
  oncancel={(event) => {
    event.preventDefault();
    onclose();
  }}
  onclick={(event) => {
    if (event.target === dialogEl) onclose();
  }}
  class="m-auto w-[560px] max-w-[calc(100vw-32px)] rounded-z-lg border border-z-hairline-strong bg-z-surface-3 p-0 text-z-ink backdrop:bg-black/60"
>
  <header class="flex h-14 items-center justify-between border-b border-z-hairline px-5">
    <h2 class="text-[16px] font-semibold leading-[1.4] tracking-[-0.1px]">
      {ru.room.statsTitle}
    </h2>
    <IconButton label={ru.stats.close} size="sm" onclick={onclose}>
      <X size={18} />
    </IconButton>
  </header>

  <div class="p-5">
    {#if rows.length === 0}
      <p class="text-[14px] text-z-ink-subtle">{ru.stats.empty}</p>
    {:else}
      <table class="w-full text-left text-[13px]">
        <thead>
          <tr class="text-[11px] uppercase tracking-[0.4px] text-z-ink-tertiary">
            <th class="pb-2 font-medium">{ru.stats.participant}</th>
            <th class="pb-2 text-right font-medium">{ru.stats.rtt}</th>
            <th class="pb-2 text-right font-medium">{ru.stats.loss}</th>
            <th class="pb-2 text-right font-medium">{ru.stats.jitter}</th>
            <th class="pb-2 text-right font-medium">{ru.stats.bitrate}</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as row (row.peer.userId)}
            <tr class="border-t border-z-hairline">
              <td class="py-2.5 pr-3">
                <span class="flex items-center gap-2">
                  <span
                    class="relative grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-full text-[10px] font-semibold text-z-ink ring-1 ring-inset ring-white/10"
                    style="background-color: {avatarColor(row.peer.userId)}"
                    aria-hidden="true"
                  >
                    {#if row.peer.avatar}
                      <img
                        src={row.peer.avatar}
                        alt=""
                        class="h-full w-full rounded-full object-cover"
                      />
                    {:else}
                      {row.peer.initials}
                    {/if}
                    <span
                      class="absolute bottom-0 right-0 h-2 w-2 rounded-full ring-1 ring-z-surface-3 {dotClass(
                        row.link?.quality,
                      )}"
                    ></span>
                  </span>
                  <span class="truncate">{row.peer.name}</span>
                </span>
                <span class="ml-4 text-[11px] text-z-ink-tertiary">
                  {qualityLabel(row.link?.quality ?? "unknown")}
                </span>
                {#if row.link?.videoWidth !== null && row.link?.videoWidth !== undefined}
                  <span class="ml-4 block text-[11px] text-z-ink-tertiary">
                    {ru.stats.screen}: {row.link.videoWidth}×{row.link.videoHeight ?? "?"}
                    {#if row.link.videoFps !== null}· {Math.round(row.link.videoFps)} fps{/if}
                    {#if row.link.videoBitrateKbps !== null}
                      · {kbps(row.link.videoBitrateKbps)}
                    {/if}
                  </span>
                {/if}
              </td>
              <td class="py-2.5 text-right font-mono tabular-nums">{ms(row.link?.rttMs)}</td>
              <td class="py-2.5 text-right font-mono tabular-nums">{pct(row.link?.lossPct)}</td>
              <td class="py-2.5 text-right font-mono tabular-nums">{ms(row.link?.jitterMs)}</td>
              <td class="py-2.5 text-right font-mono tabular-nums">
                {kbps(row.link?.bitrateKbps)}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="mt-4 text-[11px] leading-[1.4] text-z-ink-tertiary">
        {ru.stats.updated}
      </p>
    {/if}
  </div>

  <footer class="flex items-center justify-between gap-3 border-t border-z-hairline px-5 py-3">
    <div class="flex items-center gap-3">
      <button
        type="button"
        onclick={copyDiagnostics}
        class="h-9 rounded-z-md border border-z-hairline bg-z-surface-1 px-3.5 text-[14px] font-medium text-z-ink transition-colors duration-[120ms] hover:bg-z-surface-2"
      >
        {ru.stats.copyDiagnostics}
      </button>
      <span class="text-[11px] text-z-ink-tertiary" aria-live="polite">
        {copyState === "copied"
          ? ru.stats.copied
          : copyState === "error"
            ? ru.stats.copyFailed
            : ""}
      </span>
    </div>
    <button
      type="button"
      onclick={onclose}
      class="h-9 rounded-z-md border border-z-hairline bg-z-surface-1 px-3.5 text-[14px] font-medium text-z-ink transition-colors duration-[120ms] hover:bg-z-surface-2"
    >
      {ru.settings.closeButton}
    </button>
  </footer>
</dialog>
