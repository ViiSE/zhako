<script lang="ts">
  import { MicOff, Signal, Volume2, VolumeX, WifiOff } from "@lucide/svelte";
  import type { Peer } from "../stores/session.svelte";
  import { avatarColor } from "../rtc/avatar";
  import type { LinkQuality } from "../rtc/stats";
  import { ru } from "../i18n/ru";

  let {
    peer,
    quality = "unknown",
    sas = [],
    shortId = "",
    compact = false,
    soundsMuted = false,
    onsoundstoggle,
  }: {
    peer: Peer;
    quality?: LinkQuality;
    sas?: string[];
    shortId?: string;
    compact?: boolean;
    soundsMuted?: boolean;
    onsoundstoggle?: () => void;
  } = $props();

  let sasOpen = $state(false);

  let status = $derived(
    peer.lost
      ? ru.peer.status.lost
      : !peer.isSelf && quality === "bad"
        ? ru.peer.status.bad
        : !peer.isSelf && quality === "warn"
          ? ru.peer.status.warn
          : peer.speaking
            ? ru.peer.status.speaking
            : peer.muted
              ? ru.peer.status.muted
              : ru.peer.status.idle,
  );
  let statusText = $derived(peer.isSelf ? `${ru.peer.youSuffix} · ${status}` : status);

  let qualityColor = $derived(
    quality === "bad" ? "text-z-danger" : quality === "warn" ? "text-z-warning" : "text-z-success",
  );
  let statusTone = $derived(
    peer.lost
      ? "text-z-warning"
      : !peer.isSelf && quality === "bad"
        ? "text-z-danger"
        : !peer.isSelf && quality === "warn"
          ? "text-z-warning"
          : "text-z-ink-subtle",
  );
  let showQuality = $derived(!peer.isSelf && (quality === "warn" || quality === "bad"));
  let glow = $derived(peer.speaking ? Math.round(4 + peer.level * 8) : 0);
  let avatarBackground = $derived(avatarColor(peer.userId));
</script>

<article
  class="relative flex h-full min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden rounded-z-lg border border-z-hairline transition-colors duration-[120ms] {compact
    ? 'gap-1.5 p-2.5'
    : 'gap-2 p-3'} {peer.speaking ? 'bg-z-surface-2' : 'bg-z-surface-1'} {peer.lost
    ? 'opacity-60'
    : ''}"
>
  {#if showQuality}
    <Signal size={15} class="absolute left-3 top-3 {qualityColor}" aria-label={status} />
  {/if}

  <div class="absolute right-2 top-2 flex flex-col items-center gap-1">
    {#if peer.lost}
      <WifiOff size={16} class="text-z-warning" aria-hidden="true" />
    {:else if peer.muted}
      <MicOff size={16} class="text-z-ink-tertiary" aria-label={ru.peer.muted} />
    {/if}
    {#if !peer.isSelf && onsoundstoggle}
      <button
        type="button"
        class="grid h-6 w-6 place-items-center rounded-full text-z-ink-subtle transition-colors duration-[120ms] hover:bg-z-surface-3 hover:text-z-ink focus-visible:bg-z-surface-3 focus-visible:text-z-ink {soundsMuted
          ? 'text-z-warning'
          : ''}"
        aria-label={soundsMuted ? ru.peer.soundUnmute : ru.peer.soundMute}
        aria-pressed={soundsMuted}
        title={soundsMuted ? ru.peer.soundUnmute : ru.peer.soundMute}
        onclick={(event) => {
          event.stopPropagation();
          onsoundstoggle?.();
        }}
      >
        {#if soundsMuted}
          <VolumeX size={14} />
        {:else}
          <Volume2 size={14} />
        {/if}
      </button>
    {/if}
  </div>

  <div class="speaking-ring {peer.speaking ? 'is-speaking' : ''}" style="--glow: {glow}px">
    <div
      class="grid {compact
        ? 'h-10 w-10 text-[13px]'
        : 'h-12 w-12 text-[15px]'} place-items-center rounded-full font-semibold leading-[1.4] tracking-[-0.1px] text-z-ink ring-1 ring-inset ring-white/10"
      style="background-color: {avatarBackground}"
      aria-hidden="true"
    >
      {#if peer.avatar}
        <img src={peer.avatar} alt="" class="h-full w-full rounded-full object-cover" />
      {:else}
        {peer.initials}
      {/if}
    </div>
  </div>

  <div class="w-full min-w-0 text-center">
    <p
      class="truncate {compact
        ? 'text-[13px]'
        : 'text-[15px]'} font-semibold leading-[1.4] tracking-[-0.1px] text-z-ink"
    >
      {peer.name}
    </p>
    <p
      class="truncate {compact
        ? 'text-[10px]'
        : 'text-[11px]'} leading-[1.4] tracking-[0.1px] {statusTone}"
    >
      {statusText}
    </p>
  </div>

  {#if shortId}
    <button
      type="button"
      class="absolute {compact
        ? 'bottom-1 right-1.5 text-[9px]'
        : 'bottom-1.5 right-2 text-[10px]'} rounded px-1 font-mono leading-[1.4] tracking-[0.3px] text-z-ink-tertiary transition-colors duration-[120ms] hover:text-z-ink-muted focus-visible:text-z-ink"
      aria-label="{ru.peer.verify}: {sas.join(' ')}"
      aria-expanded={sasOpen}
      title={ru.peer.shortId}
      onclick={() => (sasOpen = !sasOpen)}
      onmouseenter={() => (sasOpen = true)}
      onmouseleave={() => (sasOpen = false)}
      onfocus={() => (sasOpen = true)}
      onblur={() => (sasOpen = false)}
    >
      #{shortId}
    </button>

    {#if sasOpen && sas.length === 4}
      <div
        role="tooltip"
        class="pointer-events-none absolute bottom-6 right-2 z-10 w-[176px] rounded-z-md border border-z-hairline-strong bg-z-surface-3 px-2.5 py-2 text-left"
      >
        <p class="text-[10px] leading-[1.4] tracking-[0.3px] text-z-ink-tertiary">
          {ru.peer.verify}
        </p>
        <p class="mt-0.5 text-[18px] leading-[1.3]" aria-hidden="true">{sas.join(" ")}</p>
        <p class="mt-1 text-[10px] leading-[1.4] text-z-ink-subtle">{ru.peer.verifyHint}</p>
      </div>
    {/if}
  {/if}
</article>

<style>
  .speaking-ring {
    padding: 2px;
    border: 2px solid transparent;
    border-radius: 9999px;
  }

  .speaking-ring.is-speaking {
    border-color: var(--z-primary);
    box-shadow: 0 0 var(--glow) color-mix(in srgb, var(--z-primary) 35%, transparent);
    animation: speak-pulse 1.2s ease-in-out infinite;
  }

  @keyframes speak-pulse {
    0%,
    100% {
      border-color: color-mix(in srgb, var(--z-primary) 60%, transparent);
    }
    50% {
      border-color: var(--z-primary);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .speaking-ring.is-speaking {
      animation: none;
    }
  }
</style>
