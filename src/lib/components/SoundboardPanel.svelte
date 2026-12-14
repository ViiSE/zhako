<script lang="ts">
  import {
    AudioLines,
    Check,
    Maximize2,
    Minimize2,
    Pencil,
    Play,
    Plus,
    Square,
    Trash2,
    Volume2,
    X,
  } from "@lucide/svelte";
  import { activeRoom } from "../rtc/connection";
  import { sounds as soundEffects } from "../audio/sounds";
  import { soundboard } from "../audio/soundboard.svelte";
  import { remoteSoundboard } from "../rtc/remote-soundboard";
  import {
    importUserSound,
    readUserSound,
    removeUserSound,
    renameUserSound,
    UserSoundError,
  } from "../audio/user-sounds";
  import { settings, type UserSoundRef } from "../stores/settings.svelte";
  import { ru } from "../i18n/ru";
  import IconButton from "./IconButton.svelte";
  import PanelResizeHandle from "./PanelResizeHandle.svelte";
  import {
    SOUNDBOARD_PANEL_WIDTH,
    clampPanelWidth,
    isPanelWide,
    togglePanelWidth,
  } from "../chat/panel-width";

  let { open = false, onclose }: { open?: boolean; onclose: () => void } = $props();

  let panelWidth = $state(
    clampPanelWidth(settings.values.soundboardWidth, SOUNDBOARD_PANEL_WIDTH, window.innerWidth),
  );
  let fileInput = $state<HTMLInputElement | null>(null);
  let busyHash = $state<string | null>(null);
  let error = $state("");
  let editingHash = $state<string | null>(null);
  let draftName = $state("");

  let sounds = $derived(settings.values.soundboard.sounds);

  function setPanelWidth(next: number): void {
    panelWidth = clampPanelWidth(next, SOUNDBOARD_PANEL_WIDTH, window.innerWidth);
    void settings.update({ soundboardWidth: panelWidth });
  }

  function changeVolume(event: Event): void {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    soundboard.setVolume(value);
    remoteSoundboard.setVolume(value);
    void settings.update({
      soundboard: { ...settings.values.soundboard, volume: value },
    });
  }

  function message(errorValue: unknown): string {
    if (errorValue instanceof UserSoundError) {
      switch (errorValue.code) {
        case "size":
          return ru.soundboard.tooLarge;
        case "duration":
          return ru.soundboard.tooLong;
        case "decode":
          return ru.soundboard.decode;
        case "type":
          return ru.soundboard.type;
        case "unsupported":
          return ru.soundboard.unsupported;
        case "storage":
          return ru.soundboard.storage;
      }
    }
    return ru.soundboard.storage;
  }

  async function addFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    error = "";
    busyHash = "add";
    try {
      await importUserSound(file);
    } catch (errorValue) {
      error = message(errorValue);
    } finally {
      busyHash = null;
    }
  }

  async function play(sound: UserSoundRef): Promise<void> {
    if (busyHash) return;
    error = "";
    busyHash = sound.hash;
    try {
      const data = await readUserSound(sound);
      const buffer = await soundEffects.decode(data);
      if (!buffer) throw new Error("decode-failed");
      const started = await soundboard.play(buffer);
      if (!started) {
        error = ru.soundboard.rateLimited;
        return;
      }
      if (!started) {
        error = ru.soundboard.storage;
        return;
      }
      const room = activeRoom.current;
      if (room) {
        await room.sendSoundboardEvent({ id: sound.hash, name: sound.name, at: Date.now() });
      }
    } catch (errorValue) {
      error = message(errorValue);
    } finally {
      busyHash = null;
    }
  }

  function startRename(sound: UserSoundRef): void {
    editingHash = sound.hash;
    draftName = sound.name;
  }

  async function saveRename(sound: UserSoundRef): Promise<void> {
    error = "";
    try {
      await renameUserSound(sound.hash, draftName);
      editingHash = null;
    } catch (errorValue) {
      error = message(errorValue);
    }
  }

  async function remove(sound: UserSoundRef): Promise<void> {
    error = "";
    busyHash = sound.hash;
    try {
      await removeUserSound(sound.hash);
    } catch (errorValue) {
      error = message(errorValue);
    } finally {
      busyHash = null;
    }
  }
</script>

{#if open}
  <aside
    class="flex w-[300px] shrink-0 flex-col border-l border-z-hairline bg-z-surface-1 max-sm:absolute max-sm:inset-y-0 max-sm:right-0 max-sm:z-20 max-sm:w-[min(320px,100%)] sm:relative sm:w-[var(--soundboard-width)]"
    style="--soundboard-width: {panelWidth}px"
    aria-label={ru.soundboard.title}
  >
    <PanelResizeHandle
      width={panelWidth}
      spec={SOUNDBOARD_PANEL_WIDTH}
      label={ru.soundboard.resize}
      onpreview={(next) => (panelWidth = next)}
      oncommit={setPanelWidth}
    />
    <header
      class="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-z-hairline px-4"
    >
      <div class="min-w-0">
        <h2 class="text-[14px] font-semibold leading-[1.4] text-z-ink">{ru.soundboard.title}</h2>
        <p class="truncate text-[11px] leading-[1.4] text-z-ink-tertiary">
          {ru.soundboard.subtitle}
        </p>
      </div>
      <div class="flex items-center gap-1">
        <div class="hidden sm:block">
          <IconButton
            label={isPanelWide(panelWidth, SOUNDBOARD_PANEL_WIDTH)
              ? ru.soundboard.collapse
              : ru.soundboard.expand}
            size="sm"
            onclick={() =>
              setPanelWidth(
                togglePanelWidth(panelWidth, SOUNDBOARD_PANEL_WIDTH, window.innerWidth),
              )}
          >
            {#if isPanelWide(panelWidth, SOUNDBOARD_PANEL_WIDTH)}
              <Minimize2 size={15} />
            {:else}
              <Maximize2 size={15} />
            {/if}
          </IconButton>
        </div>
        {#if soundboard.playing}
          <IconButton label={ru.soundboard.stop} size="sm" onclick={() => soundboard.stop()}>
            <Square size={15} />
          </IconButton>
        {/if}
        <IconButton
          label={ru.soundboard.add}
          size="sm"
          disabled={busyHash !== null}
          onclick={() => fileInput?.click()}
        >
          <Plus size={17} />
        </IconButton>
        <IconButton label={ru.soundboard.close} size="sm" onclick={onclose}>
          <X size={18} />
        </IconButton>
      </div>
    </header>

    <div class="flex items-center gap-2 border-b border-z-hairline px-4 py-2">
      <Volume2 size={14} class="shrink-0 text-z-ink-tertiary" aria-hidden="true" />
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        value={soundboard.volume}
        oninput={changeVolume}
        class="h-1 flex-1 accent-z-primary"
        aria-label={ru.soundboard.volume}
      />
      <span class="w-9 text-right font-mono text-[11px] text-z-ink-tertiary">
        {soundboard.volume}%
      </span>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-2">
      {#if sounds.length === 0}
        <div class="grid h-full place-items-center px-4 text-center">
          <div class="flex flex-col items-center gap-2 text-z-ink-subtle">
            <AudioLines size={24} aria-hidden="true" />
            <p class="text-[13px] font-medium text-z-ink-muted">{ru.soundboard.empty}</p>
            <p class="text-[11px] leading-[1.5]">{ru.soundboard.emptyHint}</p>
          </div>
        </div>
      {:else}
        <ul class="space-y-1" aria-label={ru.soundboard.title}>
          {#each sounds as sound (sound.hash)}
            <li class="rounded-z-md border border-z-hairline bg-z-surface-2 px-2 py-1.5">
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-z-primary text-z-on-primary transition-colors duration-[120ms] hover:bg-z-primary-hover disabled:opacity-50"
                  aria-label="{ru.soundboard.play}: {sound.name}"
                  disabled={busyHash !== null}
                  onclick={() => play(sound)}
                >
                  <Play size={14} />
                </button>

                {#if editingHash === sound.hash}
                  <input
                    class="h-7 min-w-0 flex-1 rounded-z-sm border border-z-primary bg-z-surface-1 px-2 text-[12px] text-z-ink focus:outline-none"
                    value={draftName}
                    maxlength="60"
                    aria-label={ru.soundboard.rename}
                    oninput={(event) => (draftName = event.currentTarget.value)}
                    onkeydown={(event) => {
                      if (event.key === "Enter") void saveRename(sound);
                      if (event.key === "Escape") editingHash = null;
                    }}
                  />
                  <IconButton
                    label={ru.soundboard.rename}
                    size="sm"
                    onclick={() => saveRename(sound)}
                  >
                    <Check size={15} />
                  </IconButton>
                {:else}
                  <span class="min-w-0 flex-1 truncate text-[12px] text-z-ink" title={sound.name}>
                    {sound.name}
                  </span>
                  <IconButton
                    label={ru.soundboard.rename}
                    size="sm"
                    onclick={() => startRename(sound)}
                  >
                    <Pencil size={13} />
                  </IconButton>
                {/if}

                <IconButton
                  label={ru.soundboard.delete}
                  size="sm"
                  disabled={busyHash !== null}
                  onclick={() => remove(sound)}
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            </li>
          {/each}
        </ul>
      {/if}

      {#if error}
        <p class="mt-2 px-1 text-[11px] leading-[1.4] text-z-danger" role="alert">{error}</p>
      {/if}
    </div>

    <p
      class="shrink-0 border-t border-z-hairline px-3 py-2 text-[10px] leading-[1.4] text-z-ink-tertiary"
    >
      {ru.soundboard.hint}
    </p>

    <input bind:this={fileInput} type="file" accept="audio/*" class="hidden" onchange={addFile} />
  </aside>
{/if}
