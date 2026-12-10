<script lang="ts">
  import { X } from "@lucide/svelte";
  import { session } from "../stores/session.svelte";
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
                    class="h-2 w-2 shrink-0 rounded-full {dotClass(row.link?.quality)}"
                    aria-hidden="true"
                  ></span>
                  <span class="truncate">{row.peer.name}</span>
                </span>
                <span class="ml-4 text-[11px] text-z-ink-tertiary">
                  {qualityLabel(row.link?.quality ?? "unknown")}
                </span>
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

  <footer class="flex items-center justify-end border-t border-z-hairline px-5 py-3">
    <button
      type="button"
      onclick={onclose}
      class="h-9 rounded-z-md border border-z-hairline bg-z-surface-1 px-3.5 text-[14px] font-medium text-z-ink transition-colors duration-[120ms] hover:bg-z-surface-2"
    >
      {ru.settings.closeButton}
    </button>
  </footer>
</dialog>
