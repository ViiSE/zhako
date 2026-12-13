<script lang="ts">
  import { Loader2, Maximize2, Minimize2, MonitorOff, Volume2, VolumeX } from "@lucide/svelte";
  import { ru } from "../i18n/ru";

  let {
    stream,
    presenterName,
    self = false,
    hasAudio = false,
    audioVolume = 80,
    audioMuted = false,
    onstop,
    onvolume,
    onmute,
  }: {
    stream: MediaStream | null;
    presenterName: string;
    self?: boolean;
    hasAudio?: boolean;
    audioVolume?: number;
    audioMuted?: boolean;
    onstop?: () => void;
    onvolume?: (value: number) => void;
    onmute?: (muted: boolean) => void;
  } = $props();

  let videoEl = $state<HTMLVideoElement | null>(null);
  let stageEl = $state<HTMLElement | null>(null);
  let isFullscreen = $state(false);

  let label = $derived(self ? ru.screen.selfLabel : ru.screen.remoteLabel(presenterName));

  $effect(() => {
    const update = () => {
      isFullscreen = stageEl !== null && document.fullscreenElement === stageEl;
    };
    update();
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  });

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (stageEl?.requestFullscreen) {
        await stageEl.requestFullscreen();
      }
    } catch {
      // Native fullscreen may be denied by the embedded webview.
    }
  }

  $effect(() => {
    const element = videoEl;
    if (!element) return;

    element.srcObject = stream;
    if (stream) void element.play().catch(() => {});
    return () => {
      if (element.srcObject === stream) element.srcObject = null;
    };
  });
</script>

<section
  bind:this={stageEl}
  class="relative flex min-h-0 flex-1 overflow-hidden rounded-z-lg border border-z-hairline bg-z-canvas"
  aria-label={label}
  ondblclick={toggleFullscreen}
>
  {#if stream}
    <video
      bind:this={videoEl}
      class="absolute inset-0 h-full w-full object-contain"
      autoplay
      playsinline
      muted
    ></video>
  {/if}

  <div
    class="absolute left-3 top-3 flex max-w-[calc(100%-120px)] items-center gap-1.5 rounded-full border border-z-hairline-strong bg-z-surface-2/90 px-2.5 py-1 text-[11px] leading-[1.4] text-z-ink-muted"
  >
    <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-z-success" aria-hidden="true"></span>
    <span class="truncate">{label}</span>
    {#if hasAudio}
      <span class="flex shrink-0 items-center gap-1 border-l border-z-hairline-strong pl-1.5">
        <Volume2 size={12} aria-hidden="true" />
        {ru.screen.withAudio}
      </span>
    {/if}
  </div>

  <div class="absolute right-3 top-3 flex items-center gap-2">
    <button
      type="button"
      onclick={toggleFullscreen}
      aria-label={isFullscreen ? ru.screen.exitFullscreen : ru.screen.fullscreen}
      title={isFullscreen ? ru.screen.exitFullscreen : ru.screen.fullscreen}
      class="grid h-8 w-8 place-items-center rounded-z-md border border-z-hairline-strong bg-z-surface-2 text-z-ink-muted transition-colors duration-[120ms] hover:bg-z-surface-3 hover:text-z-ink focus-visible:outline-none"
    >
      {#if isFullscreen}
        <Minimize2 size={15} aria-hidden="true" />
      {:else}
        <Maximize2 size={15} aria-hidden="true" />
      {/if}
    </button>

    {#if self && onstop}
      <button
        type="button"
        onclick={onstop}
        aria-label={ru.screen.stop}
        class="inline-flex h-8 items-center gap-1.5 rounded-z-md border border-z-hairline-strong bg-z-surface-2 px-2.5 text-[12px] font-medium leading-[1.2] text-z-danger transition-colors duration-[120ms] hover:bg-z-danger/10 focus-visible:outline-none"
      >
        <MonitorOff size={14} aria-hidden="true" />
        {ru.screen.stopShort}
      </button>
    {/if}
  </div>

  {#if hasAudio && !self}
    <div
      class="absolute bottom-3 left-3 flex items-center gap-2 rounded-z-md border border-z-hairline-strong bg-z-surface-2/90 px-2 py-1.5"
    >
      <button
        type="button"
        onclick={() => onmute?.(!audioMuted)}
        aria-label={audioMuted ? ru.screen.audioUnmute : ru.screen.audioMute}
        aria-pressed={audioMuted}
        title={audioMuted ? ru.screen.audioUnmute : ru.screen.audioMute}
        class="grid h-6 w-6 place-items-center rounded-z-sm text-z-ink-muted transition-colors duration-[120ms] hover:bg-z-surface-3 hover:text-z-ink focus-visible:outline-none"
      >
        {#if audioMuted}
          <VolumeX size={14} aria-hidden="true" />
        {:else}
          <Volume2 size={14} aria-hidden="true" />
        {/if}
      </button>
      <input
        type="range"
        min="0"
        max="100"
        value={audioVolume}
        aria-label={ru.screen.audioVolume}
        oninput={(event) => onvolume?.(Number((event.currentTarget as HTMLInputElement).value))}
        class="h-1 w-20 cursor-pointer accent-z-primary"
      />
    </div>
  {/if}

  {#if !stream}
    <div class="grid h-full w-full place-items-center text-center">
      <div class="flex flex-col items-center gap-2 text-z-ink-subtle">
        <Loader2 size={22} class="animate-spin" aria-hidden="true" />
        <p class="text-[13px]">{ru.screen.waiting}</p>
      </div>
    </div>
  {/if}
</section>

<style>
  section:fullscreen {
    width: 100vw;
    height: 100vh;
    border: 0;
    border-radius: 0;
  }

  section:fullscreen video {
    object-fit: contain;
  }
</style>
