<script lang="ts">
  import { onMount } from "svelte";
  import { Pause, Play } from "@lucide/svelte";
  import { ru } from "../i18n/ru";

  let {
    src,
    alt,
    onopen,
    imageClass = "",
  }: {
    src: string;
    alt: string;
    onopen?: () => void;
    imageClass?: string;
  } = $props();

  let imgEl = $state<HTMLImageElement | undefined>(undefined);
  let paused = $state(false);
  let frozenUrl = $state<string | null>(null);

  onMount(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) paused = true;
  });

  function freeze(): void {
    if (!imgEl || !imgEl.naturalWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = imgEl.naturalWidth;
    canvas.height = imgEl.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(imgEl, 0, 0);
    frozenUrl = canvas.toDataURL("image/png");
  }

  function onLoad(): void {
    if (paused && !frozenUrl) freeze();
  }

  function toggle(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (paused) {
      paused = false;
      frozenUrl = null;
      return;
    }
    freeze();
    paused = true;
  }
</script>

<div class="relative inline-flex max-w-full">
  {#if onopen}
    <button type="button" class="block max-w-full" onclick={onopen} aria-label={alt} title={alt}>
      {#if paused && frozenUrl}
        <img src={frozenUrl} {alt} class={imageClass} />
      {:else}
        <img bind:this={imgEl} {src} {alt} class={imageClass} onload={onLoad} />
      {/if}
    </button>
  {:else}
    {#if paused && frozenUrl}
      <img src={frozenUrl} {alt} class={imageClass} />
    {:else}
      <img bind:this={imgEl} {src} {alt} class={imageClass} onload={onLoad} />
    {/if}
  {/if}
  <button
    type="button"
    class="absolute bottom-1 right-1 grid h-6 w-6 place-items-center rounded-full bg-z-canvas/80 text-z-ink ring-1 ring-z-hairline-strong transition-colors hover:bg-z-surface-3"
    aria-label={paused ? ru.chat.gifPlay : ru.chat.gifPause}
    aria-pressed={paused}
    onclick={toggle}
  >
    {#if paused}
      <Play size={12} />
    {:else}
      <Pause size={12} />
    {/if}
  </button>
</div>
