<script lang="ts">
  import { Play, RotateCcw, Volume2 } from "@lucide/svelte";
  import {
    clearAllCustomSounds,
    CustomSoundError,
    importCustomSound,
    removeCustomSound,
  } from "../audio/custom-sounds";
  import { sounds } from "../audio/sounds";
  import type { SoundCue } from "../audio/sound-policy";
  import { DEFAULT_SOUND_SETTINGS, settings, type SoundSettings } from "../stores/settings.svelte";
  import { ru } from "../i18n/ru";

  let current = $derived(settings.values.sounds);
  let volume = $derived(`${current.masterVolume}%`);

  const rows: Array<{ cue: SoundCue; label: string; key: keyof SoundSettings }> = [
    { cue: "chat", label: ru.settings.soundChat, key: "chat" },
    { cue: "join", label: ru.settings.soundJoin, key: "join" },
    { cue: "leave", label: ru.settings.soundLeave, key: "leave" },
    { cue: "screenStart", label: ru.settings.soundScreenStart, key: "screenStart" },
    { cue: "screenStop", label: ru.settings.soundScreenStop, key: "screenStop" },
  ];

  function patch(part: Partial<SoundSettings>): void {
    void settings.update({ sounds: { ...settings.values.sounds, ...part } });
  }

  function toggle(key: "enabled" | "chatOnlyWhenClosed"): void {
    patch({ [key]: !current[key] });
  }

  function toggleCue(key: keyof SoundSettings): void {
    const value = current[key];
    if (typeof value === "boolean") patch({ [key]: !value });
  }

  async function resetSounds(): Promise<void> {
    await clearAllCustomSounds();
    patch({ ...DEFAULT_SOUND_SETTINGS });
  }

  let fileInput = $state<HTMLInputElement | null>(null);
  let pendingCue = $state<SoundCue | null>(null);
  let busyCue = $state<SoundCue | null>(null);
  let customError = $state("");
  let customMessage = $state("");
  let customCount = $derived(Object.keys(current.custom ?? {}).length);

  function customErrorMessage(error: unknown): string {
    if (error instanceof CustomSoundError) {
      switch (error.code) {
        case "size":
          return ru.settings.customTooLarge;
        case "duration":
          return ru.settings.customTooLong;
        case "decode":
          return ru.settings.customDecode;
        case "type":
          return ru.settings.customType;
        case "unsupported":
          return ru.settings.customUnsupported;
        case "storage":
          return ru.settings.customStorage;
      }
    }
    return ru.settings.customStorage;
  }

  function pickCustom(cue: SoundCue): void {
    pendingCue = cue;
    customError = "";
    customMessage = "";
    fileInput?.click();
  }

  async function onCustomFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    const cue = pendingCue;
    input.value = "";
    pendingCue = null;
    if (!file || !cue) return;

    busyCue = cue;
    customError = "";
    customMessage = "";
    try {
      await importCustomSound(cue, file);
      customMessage = ru.settings.customSaved;
      sounds.preview(cue);
    } catch (error) {
      customError = customErrorMessage(error);
    } finally {
      busyCue = null;
    }
  }

  async function resetCustom(cue: SoundCue): Promise<void> {
    busyCue = cue;
    customError = "";
    customMessage = "";
    try {
      await removeCustomSound(cue);
      customMessage = ru.settings.customRemoved;
    } catch {
      customError = ru.settings.customStorage;
    } finally {
      busyCue = null;
    }
  }

  async function resetAllCustom(): Promise<void> {
    customError = "";
    customMessage = "";
    try {
      await clearAllCustomSounds();
      customMessage = ru.settings.customRemoved;
    } catch {
      customError = ru.settings.customStorage;
    }
  }
</script>

<section class="space-y-3">
  <div class="flex items-center justify-between gap-3">
    <div class="flex items-center gap-2">
      <Volume2 size={15} class="text-z-ink-subtle" aria-hidden="true" />
      <h3 class="text-[13px] font-semibold leading-[1.4] text-z-ink">{ru.settings.soundTitle}</h3>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={current.enabled}
      aria-label={ru.settings.soundMaster}
      onclick={() => toggle("enabled")}
      class="relative h-5 w-9 rounded-full transition-colors duration-[120ms] {current.enabled
        ? 'bg-z-primary'
        : 'bg-z-surface-1 ring-1 ring-inset ring-z-hairline-strong'}"
    >
      <span
        class="absolute left-0 top-0.5 h-4 w-4 rounded-full bg-z-ink transition-transform duration-[120ms] {current.enabled
          ? 'translate-x-[18px]'
          : 'translate-x-0.5'}"
      ></span>
    </button>
  </div>

  <div class="space-y-2 rounded-z-md border border-z-hairline bg-z-surface-1/60 p-3">
    <div class="flex items-center justify-between gap-3">
      <label for="sound-volume" class="text-[12px] text-z-ink-muted">
        {ru.settings.soundVolume}
      </label>
      <span class="font-mono text-[11px] tabular-nums text-z-ink-subtle">{volume}</span>
    </div>
    <input
      id="sound-volume"
      type="range"
      min="0"
      max="100"
      step="1"
      value={current.masterVolume}
      disabled={!current.enabled}
      oninput={(event) => patch({ masterVolume: Number(event.currentTarget.value) })}
      class="w-full accent-z-primary disabled:opacity-40"
    />

    <div class="space-y-1 pt-1">
      {#each rows as row (row.cue)}
        <div class="flex items-center justify-between gap-2">
          <label class="flex items-center gap-2 text-[12px] text-z-ink-muted">
            <input
              type="checkbox"
              checked={Boolean(current[row.key])}
              disabled={!current.enabled}
              onchange={() => toggleCue(row.key)}
              class="h-3.5 w-3.5 accent-z-primary disabled:opacity-40"
            />
            {row.label}
          </label>
          <button
            type="button"
            onclick={() => sounds.preview(row.cue)}
            class="inline-flex h-7 items-center gap-1 rounded-z-sm border border-z-hairline px-2 text-[11px] text-z-ink-subtle transition-colors duration-[120ms] hover:bg-z-surface-2 hover:text-z-ink"
          >
            <Play size={11} aria-hidden="true" />
            {ru.settings.soundTest}
          </button>
        </div>
      {/each}
    </div>

    <div class="border-t border-z-hairline pt-2">
      <div class="flex items-center justify-between gap-2">
        <p class="text-[12px] font-medium text-z-ink-muted">{ru.settings.customTitle}</p>
        {#if customCount > 0}
          <button
            type="button"
            class="text-[11px] text-z-ink-tertiary transition-colors duration-[120ms] hover:text-z-danger"
            onclick={resetAllCustom}
          >
            {ru.settings.customResetAll}
          </button>
        {/if}
      </div>
      <p class="mt-1 text-[11px] leading-[1.4] text-z-ink-tertiary">{ru.settings.customHint}</p>

      <div class="mt-2 space-y-1">
        {#each rows as row (row.cue)}
          {@const custom = current.custom?.[row.cue]}
          <div class="flex items-center gap-1.5">
            <span class="w-[78px] shrink-0 text-[11px] text-z-ink-muted">{row.label}</span>
            <span
              class="min-w-0 flex-1 truncate text-[11px] text-z-ink-subtle"
              title={custom?.name ?? ru.settings.customBuiltin}
            >
              {custom?.name ?? ru.settings.customBuiltin}
            </span>
            <button
              type="button"
              class="grid h-6 w-6 shrink-0 place-items-center rounded-z-sm text-z-ink-tertiary transition-colors duration-[120ms] hover:bg-z-surface-2 hover:text-z-ink"
              aria-label="{ru.settings.soundTest}: {row.label}"
              onclick={() => sounds.preview(row.cue)}
            >
              <Play size={11} />
            </button>
            <button
              type="button"
              class="shrink-0 rounded-z-sm px-1.5 py-1 text-[11px] text-z-ink-subtle transition-colors duration-[120ms] hover:bg-z-surface-2 hover:text-z-ink disabled:opacity-50"
              disabled={busyCue !== null}
              onclick={() => pickCustom(row.cue)}
            >
              {ru.settings.customReplace}
            </button>
            {#if custom}
              <button
                type="button"
                class="shrink-0 rounded-z-sm px-1.5 py-1 text-[11px] text-z-ink-tertiary transition-colors duration-[120ms] hover:bg-z-surface-2 hover:text-z-danger disabled:opacity-50"
                disabled={busyCue !== null}
                onclick={() => resetCustom(row.cue)}
              >
                {ru.settings.customReset}
              </button>
            {/if}
          </div>
        {/each}
      </div>

      {#if customError}
        <p class="mt-2 text-[11px] text-z-danger" role="alert">{customError}</p>
      {/if}
      {#if customMessage}
        <p class="mt-2 text-[11px] text-z-success" aria-live="polite">{customMessage}</p>
      {/if}

      <input
        bind:this={fileInput}
        type="file"
        accept="audio/*"
        class="hidden"
        onchange={onCustomFile}
      />
    </div>

    <label
      class="flex items-center gap-2 border-t border-z-hairline pt-2 text-[12px] text-z-ink-muted"
    >
      <input
        type="checkbox"
        checked={current.chatOnlyWhenClosed}
        disabled={!current.enabled || !current.chat}
        onchange={() => toggle("chatOnlyWhenClosed")}
        class="h-3.5 w-3.5 accent-z-primary disabled:opacity-40"
      />
      {ru.settings.soundChatClosed}
    </label>
  </div>

  <p class="text-[11px] leading-[1.4] text-z-ink-tertiary">{ru.settings.soundHint}</p>

  <button
    type="button"
    onclick={resetSounds}
    class="inline-flex h-8 items-center gap-1.5 rounded-z-md border border-z-hairline px-2.5 text-[12px] text-z-ink-subtle transition-colors duration-[120ms] hover:bg-z-surface-2 hover:text-z-ink"
  >
    <RotateCcw size={12} aria-hidden="true" />
    {ru.settings.soundReset}
  </button>
</section>
