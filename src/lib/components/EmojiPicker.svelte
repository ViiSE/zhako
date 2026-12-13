<script lang="ts">
  import { onMount } from "svelte";
  import { Search, X } from "@lucide/svelte";
  import { EMOJI, searchEmoji, type EmojiEntry } from "../chat/emoji-data";
  import { recentEntries } from "../chat/emoji";
  import { ru } from "../i18n/ru";

  let {
    onselect,
    onclose,
    onclear,
    recent = [],
  }: {
    onselect: (entry: EmojiEntry) => void;
    onclose: () => void;
    onclear: () => void;
    recent?: string[];
  } = $props();

  let rootEl: HTMLDivElement | undefined;
  let searchEl: HTMLInputElement | undefined;
  let query = $state("");

  let results = $derived(searchEmoji(query));
  let recents = $derived(recentEntries(recent, EMOJI));

  onMount(() => {
    searchEl?.focus();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!rootEl?.contains(event.target as Node) && !target?.closest?.("[data-emoji-toggle]")) {
        onclose();
      }
    };
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onclose();
    };

    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeydown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeydown, true);
    };
  });

  function moveFocus(event: KeyboardEvent): void {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    const buttons = Array.from(
      rootEl?.querySelectorAll<HTMLButtonElement>("button[data-emoji-index]") ?? [],
    );
    if (buttons.length === 0) return;
    event.preventDefault();

    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next = current;
    if (event.key === "ArrowRight") next = current < 0 ? 0 : (current + 1) % buttons.length;
    if (event.key === "ArrowLeft") next = current <= 0 ? buttons.length - 1 : current - 1;
    if (event.key === "ArrowDown")
      next = current < 0 ? 0 : Math.min(current + 8, buttons.length - 1);
    if (event.key === "ArrowUp") next = current < 0 ? 0 : Math.max(current - 8, 0);
    buttons[next]?.focus();
  }
</script>

<div
  bind:this={rootEl}
  class="absolute bottom-full left-0 z-20 mb-2 w-[296px] overflow-hidden rounded-z-md border border-z-hairline-strong bg-z-surface-3 shadow-none"
  role="dialog"
  tabindex="-1"
  aria-label={ru.emoji.title}
  onkeydown={moveFocus}
>
  <div class="flex items-center gap-2 border-b border-z-hairline p-2">
    <div class="relative flex-1">
      <Search
        size={14}
        class="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-z-ink-tertiary"
      />
      <input
        bind:this={searchEl}
        bind:value={query}
        type="text"
        placeholder={ru.emoji.search}
        aria-label={ru.emoji.search}
        class="h-8 w-full rounded-z-sm border border-z-hairline bg-z-surface-2 pl-7 pr-2 text-[12px] text-z-ink placeholder:text-z-ink-tertiary focus:border-z-primary focus-visible:border-z-primary"
        style="outline: none;"
      />
    </div>
    <button
      type="button"
      aria-label={ru.emoji.close}
      class="grid h-7 w-7 place-items-center rounded-z-sm text-z-ink-subtle hover:bg-z-surface-2 hover:text-z-ink"
      onclick={onclose}
    >
      <X size={15} />
    </button>
  </div>

  {#if !query && recents.length > 0}
    <div class="flex items-center justify-between px-2 pt-2">
      <span class="text-[10px] font-medium tracking-wide text-z-ink-tertiary">
        {ru.emoji.recent}
      </span>
      <button
        type="button"
        class="text-[10px] text-z-ink-subtle hover:text-z-ink"
        onclick={onclear}
      >
        {ru.emoji.clear}
      </button>
    </div>
    <div class="grid grid-cols-8 gap-1 p-2 pt-1">
      {#each recents as entry (entry.char)}
        <button
          type="button"
          role="option"
          aria-selected="false"
          aria-label={entry.name}
          class="grid h-8 w-8 place-items-center rounded-z-sm text-[20px] leading-none hover:bg-z-surface-2 focus-visible:bg-z-surface-2"
          onclick={() => onselect(entry)}
        >
          {entry.char}
        </button>
      {/each}
    </div>
  {/if}

  <div class="max-h-[232px] overflow-y-auto p-2">
    {#if results.length === 0}
      <p class="px-2 py-6 text-center text-[12px] text-z-ink-subtle">{ru.emoji.empty}</p>
    {:else}
      <div class="grid grid-cols-8 gap-1" role="listbox" aria-label={ru.emoji.title}>
        {#each results as entry, index (entry.char)}
          <button
            type="button"
            role="option"
            aria-selected="false"
            data-emoji-index={index}
            aria-label={entry.name}
            title={`${entry.name} · ${entry.keywords}`}
            class="grid h-8 w-8 place-items-center rounded-z-sm text-[20px] leading-none hover:bg-z-surface-2 focus-visible:bg-z-surface-2"
            onclick={() => onselect(entry)}
          >
            {entry.char}
          </button>
        {/each}
      </div>
    {/if}
  </div>
</div>
