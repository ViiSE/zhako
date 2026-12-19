<script lang="ts">
  import { Volume2, X } from "@lucide/svelte";
  import { ru } from "../i18n/ru";
  import { audio } from "../stores/audio.svelte";
  import { musicStore } from "../stores/music.svelte";
  import IconButton from "./IconButton.svelte";

  let {
    open = false,
    onclose,
    onstart,
  }: {
    open?: boolean;
    onclose: () => void;
    onstart: (withAudio: boolean) => void;
  } = $props();

  let dialogEl: HTMLDialogElement | undefined;
  let withAudio = $state(false);

  $effect(() => {
    if (!dialogEl) return;
    if (open && !dialogEl.open) {
      withAudio = false;
      dialogEl.showModal();
    } else if (!open && dialogEl.open) {
      dialogEl.close();
    }
  });

  function close(): void {
    onclose();
  }

  function start(): void {
    onstart(withAudio);
    onclose();
  }
</script>

<dialog
  bind:this={dialogEl}
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
  onclick={(event) => {
    if (event.target === dialogEl) close();
  }}
  class="w-[min(440px,calc(100vw-32px))] rounded-z-lg border border-z-hairline-strong bg-z-surface-3 p-0 text-z-ink backdrop:bg-black/60"
>
  <div class="flex h-14 items-center justify-between border-b border-z-hairline px-4">
    <h2 class="text-[15px] font-semibold leading-[1.3]">{ru.screen.shareTitle}</h2>
    <IconButton label={ru.settings.close} size="sm" onclick={close}>
      <X size={17} />
    </IconButton>
  </div>

  <div class="space-y-3 p-4">
    <label
      class="flex cursor-pointer items-start gap-2.5 rounded-z-md border border-z-hairline bg-z-surface-2 p-3"
    >
      <input
        type="checkbox"
        bind:checked={withAudio}
        class="mt-0.5 h-4 w-4 shrink-0 accent-z-primary"
      />
      <span>
        <span class="flex items-center gap-1.5 text-[13px] font-medium text-z-ink">
          <Volume2 size={15} aria-hidden="true" />
          {ru.screen.shareAudio}
        </span>
        <span class="mt-1 block text-[11px] leading-[1.4] text-z-ink-subtle">
          {ru.screen.shareAudioHint}
        </span>
      </span>
    </label>

    {#if withAudio}
      <p
        class="rounded-z-md border border-z-warning/30 bg-z-warning/10 px-3 py-2 text-[11px] leading-[1.4] text-z-warning"
      >
        {ru.screen.shareAudioEcho}
      </p>
    {/if}
    {#if withAudio}
      <p
        class="rounded-z-md border px-3 py-2 text-[11px] leading-[1.4] {audio.selectedOutputId
          ? 'border-z-hairline bg-z-surface-2 text-z-ink-muted'
          : 'border-z-warning/30 bg-z-warning/10 text-z-warning'}"
      >
        {ru.screen.shareAudioTwoOutputs}
      </p>
    {/if}
    {#if withAudio && musicStore.active}
      <p
        class="rounded-z-md border border-z-warning/30 bg-z-warning/10 px-3 py-2 text-[11px] leading-[1.4] text-z-warning"
      >
        {ru.screen.shareAudioMusicDup}
      </p>
    {/if}
  </div>

  <div class="flex justify-end gap-2 border-t border-z-hairline px-4 py-3">
    <button
      type="button"
      class="h-8 rounded-z-md px-3 text-[13px] text-z-ink-subtle transition-colors duration-[120ms] hover:bg-z-surface-2 hover:text-z-ink"
      onclick={close}
    >
      {ru.settings.cancel}
    </button>
    <button
      type="button"
      class="h-8 rounded-z-md bg-z-primary px-3 text-[13px] font-medium text-z-on-primary transition-colors duration-[120ms] hover:bg-z-primary-hover"
      onclick={start}
    >
      {ru.screen.startShare}
    </button>
  </div>
</dialog>
