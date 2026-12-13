<script lang="ts">
  import { MicOff, MonitorUp } from "@lucide/svelte";
  import type { Peer } from "../stores/session.svelte";
  import { avatarColor } from "../rtc/avatar";
  import { ru } from "../i18n/ru";

  let {
    peer,
    active = false,
  }: {
    peer: Peer;
    active?: boolean;
  } = $props();

  let status = $derived(
    peer.lost
      ? ru.peer.status.lost
      : peer.speaking
        ? ru.peer.status.speaking
        : peer.muted
          ? ru.peer.status.muted
          : ru.peer.status.idle,
  );
  let label = $derived(peer.name);
</script>

<div
  class="flex h-14 w-[132px] shrink-0 items-center gap-2 rounded-z-md border px-2.5 transition-colors duration-[120ms] {active
    ? 'border-z-primary bg-z-surface-2'
    : 'border-z-hairline bg-z-surface-1'}"
  title="{peer.name} · {status}"
>
  <div
    class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold leading-[1.4] text-z-ink ring-1 ring-inset ring-white/10 {peer.speaking
      ? 'ring-2 ring-z-primary'
      : ''}"
    style="background-color: {avatarColor(peer.userId)}"
    aria-hidden="true"
  >
    {#if peer.avatar}
      <img src={peer.avatar} alt="" class="h-full w-full rounded-full object-cover" />
    {:else}
      {peer.initials}
    {/if}
  </div>

  <div class="min-w-0 flex-1">
    <p class="truncate text-[12px] font-semibold leading-[1.4] text-z-ink">{label}</p>
    <p class="truncate text-[10px] leading-[1.4] text-z-ink-subtle">{status}</p>
  </div>

  {#if peer.muted && !peer.lost}
    <MicOff size={13} class="shrink-0 text-z-ink-tertiary" aria-label={ru.peer.muted} />
  {:else if active}
    <MonitorUp size={13} class="shrink-0 text-z-primary" aria-hidden="true" />
  {/if}
</div>
