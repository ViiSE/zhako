<script lang="ts">
  import {
    Check,
    CloudRain,
    Flame,
    Maximize2,
    Minimize2,
    Music2,
    Pause,
    Pencil,
    Play,
    Plus,
    Repeat,
    RotateCcw,
    Trash2,
    Volume2,
    VolumeX,
    Wind,
    X,
  } from "@lucide/svelte";
  import { mimeForMusicName } from "../audio/music.svelte";
  import {
    MusicError,
    importMusicTrack,
    readMusicTrack,
    removeMusicTrack,
    renameMusicTrack,
    rememberLastMusic,
    sortMusicTracks,
  } from "../music/library";
  import { musicStore } from "../stores/music.svelte";
  import { session } from "../stores/session.svelte";
  import { settings, type MusicTrackRef } from "../stores/settings.svelte";
  import type { AtmospherePreset } from "../audio/atmosphere";
  import { ru } from "../i18n/ru";
  import IconButton from "./IconButton.svelte";
  import PanelResizeHandle from "./PanelResizeHandle.svelte";
  import {
    MUSIC_PANEL_WIDTH,
    clampPanelWidth,
    isPanelWide,
    togglePanelWidth,
  } from "../chat/panel-width";

  let { open = false, onclose }: { open?: boolean; onclose: () => void } = $props();

  const PRESETS: { preset: AtmospherePreset; icon: typeof CloudRain }[] = [
    { preset: "rain", icon: CloudRain },
    { preset: "fire", icon: Flame },
    { preset: "wind", icon: Wind },
  ];

  let fileInput = $state<HTMLInputElement | null>(null);
  let busy = $state<string | null>(null);
  let error = $state("");
  let editingHash = $state<string | null>(null);
  let draftName = $state("");
  let manualLibrary = $state(false);
  let panelWidth = $state(
    clampPanelWidth(settings.values.musicWidth, MUSIC_PANEL_WIDTH, window.innerWidth),
  );

  let tracks = $derived(sortMusicTracks(settings.values.music.tracks, settings.values.music.sort));
  let isHost = $derived(musicStore.role === "host");
  let isListener = $derived(musicStore.role === "listener");
  let libraryVisible = $derived(!musicStore.active || isHost || manualLibrary);
  let hostName = $derived(
    session.peers.find((peer) => peer.userId === musicStore.controllerId)?.name ??
      ru.music.unknownHost,
  );
  let currentTitle = $derived(
    musicStore.kind === "atmosphere" && musicStore.preset
      ? presetLabel(musicStore.preset)
      : musicStore.trackName,
  );
  let storeError = $derived(musicStore.error ? errorText(musicStore.error) : "");
  let shownError = $derived(error || storeError);

  $effect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !editingHash) onclose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function setPanelWidth(next: number): void {
    panelWidth = clampPanelWidth(next, MUSIC_PANEL_WIDTH, window.innerWidth);
    void settings.update({ musicWidth: panelWidth });
  }

  function presetLabel(preset: AtmospherePreset): string {
    return ru.music.presets[preset];
  }

  function formatDuration(seconds?: number): string {
    if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return "";
    const total = Math.round(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    return hours > 0
      ? `${hours}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`
      : `${minutes}:${secs.toString().padStart(2, "0")}`;
  }

  function errorText(code: string): string {
    return (ru.music.errors as Record<string, string>)[code] ?? ru.music.errors.load;
  }

  function message(errorValue: unknown): string {
    if (errorValue instanceof MusicError) return errorText(errorValue.code);
    return ru.music.errors.storage;
  }

  function isCurrentPreset(preset: AtmospherePreset): boolean {
    return (
      musicStore.role === "host" &&
      musicStore.active &&
      musicStore.kind === "atmosphere" &&
      musicStore.preset === preset
    );
  }

  function isCurrentTrack(track: MusicTrackRef): boolean {
    return (
      musicStore.role === "host" &&
      musicStore.active &&
      musicStore.kind === "file" &&
      musicStore.trackName === track.name
    );
  }

  async function togglePlay(): Promise<void> {
    if (busy || musicStore.role !== "host") return;
    error = "";
    if (musicStore.playing) {
      await musicStore.pause();
      return;
    }
    if (musicStore.status === "ended") {
      await musicStore.restart();
    } else {
      await musicStore.resume();
    }
  }

  async function startPreset(preset: AtmospherePreset): Promise<void> {
    if (busy) return;
    error = "";
    if (isCurrentPreset(preset)) {
      await togglePlay();
      return;
    }
    busy = `preset:${preset}`;
    try {
      await musicStore.startAtmosphere(preset);
    } finally {
      busy = null;
    }
  }

  async function startTrack(track: MusicTrackRef): Promise<void> {
    if (busy) return;
    error = "";
    if (isCurrentTrack(track)) {
      await togglePlay();
      return;
    }
    busy = track.hash;
    try {
      const data = await readMusicTrack(track);
      const started = await musicStore.startFile(data, track.name, mimeForMusicName(track.path));
      if (started) rememberLastMusic(track.hash);
    } catch (errorValue) {
      error = message(errorValue);
    } finally {
      busy = null;
    }
  }

  async function restart(): Promise<void> {
    if (busy || musicStore.role !== "host") return;
    error = "";
    await musicStore.restart();
  }

  async function toggleLoop(): Promise<void> {
    if (busy || musicStore.role !== "host") return;
    await musicStore.setLoop(!musicStore.loop);
  }

  function changeVolume(event: Event): void {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    musicStore.setVolume(value);
    void settings.update({ music: { ...settings.values.music, volume: value } });
  }

  function changeSort(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value === "name" ? "name" : "date";
    void settings.update({ music: { ...settings.values.music, sort: value } });
  }

  function toggleMute(): void {
    musicStore.setMuted(!musicStore.muted);
  }

  async function addFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    error = "";
    busy = "add";
    try {
      await importMusicTrack(file);
    } catch (errorValue) {
      error = message(errorValue);
    } finally {
      busy = null;
    }
  }

  function startRename(track: MusicTrackRef): void {
    editingHash = track.hash;
    draftName = track.name;
  }

  async function saveRename(track: MusicTrackRef): Promise<void> {
    error = "";
    try {
      await renameMusicTrack(track.hash, draftName);
      editingHash = null;
    } catch (errorValue) {
      error = message(errorValue);
    }
  }

  async function remove(track: MusicTrackRef): Promise<void> {
    error = "";
    busy = track.hash;
    try {
      await removeMusicTrack(track.hash);
    } catch (errorValue) {
      error = message(errorValue);
    } finally {
      busy = null;
    }
  }
</script>

{#if open}
  <button
    type="button"
    class="fixed inset-0 z-10 bg-z-canvas/60 sm:hidden"
    aria-label={ru.music.close}
    onclick={onclose}
  ></button>
  <aside
    class="flex w-[320px] shrink-0 flex-col border-l border-z-hairline bg-z-surface-1 max-sm:absolute max-sm:inset-y-0 max-sm:right-0 max-sm:z-20 max-sm:w-[min(340px,100%)] sm:relative sm:w-[var(--music-width)]"
    style="--music-width: {panelWidth}px"
    aria-label={ru.music.title}
  >
    <PanelResizeHandle
      width={panelWidth}
      spec={MUSIC_PANEL_WIDTH}
      label={ru.music.resize}
      onpreview={(next) => (panelWidth = next)}
      oncommit={setPanelWidth}
    />
    <header
      class="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-z-hairline px-4"
    >
      <div class="min-w-0">
        <h2 class="flex items-center gap-2 text-[14px] font-semibold leading-[1.4] text-z-ink">
          <Music2 size={16} class="shrink-0 text-z-primary" aria-hidden="true" />
          {ru.music.title}
        </h2>
        <p class="truncate text-[11px] leading-[1.4] text-z-ink-tertiary">{ru.music.subtitle}</p>
      </div>
      <div class="flex items-center gap-1">
        <div class="hidden sm:block">
          <IconButton
            label={isPanelWide(panelWidth, MUSIC_PANEL_WIDTH) ? ru.music.collapse : ru.music.expand}
            size="sm"
            onclick={() =>
              setPanelWidth(togglePanelWidth(panelWidth, MUSIC_PANEL_WIDTH, window.innerWidth))}
          >
            {#if isPanelWide(panelWidth, MUSIC_PANEL_WIDTH)}
              <Minimize2 size={15} />
            {:else}
              <Maximize2 size={15} />
            {/if}
          </IconButton>
        </div>
        <IconButton label={ru.music.close} size="sm" onclick={onclose}>
          <X size={18} />
        </IconButton>
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto">
      {#if musicStore.active}
        <section class="space-y-3 border-b border-z-hairline p-4" aria-live="polite">
          <div class="flex items-start gap-2.5">
            <div
              class="grid h-9 w-9 shrink-0 place-items-center rounded-z-md {musicStore.playing
                ? 'bg-z-primary/15 text-z-primary'
                : 'bg-z-surface-2 text-z-ink-subtle'}"
              aria-hidden="true"
            >
              {#if musicStore.playing}
                <Music2 size={17} />
              {:else}
                <Pause size={17} />
              {/if}
            </div>
            <div class="min-w-0 flex-1">
              <p class="text-[10px] uppercase tracking-[0.6px] text-z-ink-tertiary">
                {musicStore.playing ? ru.music.nowPlaying : ru.music.paused}
              </p>
              <p
                class="truncate text-[13px] font-medium leading-[1.4] text-z-ink"
                title={currentTitle}
              >
                {currentTitle}
              </p>
              {#if isListener}
                <p class="truncate text-[11px] leading-[1.4] text-z-ink-subtle">
                  {ru.music.enabledBy(hostName)}
                </p>
              {/if}
            </div>
          </div>

          {#if isHost}
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                onclick={togglePlay}
                aria-label={musicStore.playing ? ru.music.pause : ru.music.resume}
                title={musicStore.playing ? ru.music.pause : ru.music.resume}
                class="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-z-md bg-z-primary px-3 text-[12px] font-medium text-z-on-primary transition-colors duration-[120ms] hover:bg-z-primary-hover focus-visible:outline-none"
              >
                {#if musicStore.playing}
                  <Pause size={15} aria-hidden="true" />
                  {ru.music.pause}
                {:else}
                  <Play size={15} aria-hidden="true" />
                  {ru.music.resume}
                {/if}
              </button>
              <IconButton label={ru.music.restart} size="sm" onclick={restart}>
                <RotateCcw size={15} />
              </IconButton>
              <IconButton
                label={ru.music.loop}
                size="sm"
                active={musicStore.loop}
                pressed={musicStore.loop}
                onclick={toggleLoop}
              >
                <Repeat size={15} />
              </IconButton>
            </div>
            <div class="flex items-center gap-2">
              <Volume2 size={14} class="shrink-0 text-z-ink-tertiary" aria-hidden="true" />
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={musicStore.volume}
                oninput={changeVolume}
                class="h-1 flex-1 accent-z-primary"
                aria-label={ru.music.volume}
              />
              <span class="w-9 text-right font-mono text-[11px] text-z-ink-tertiary">
                {musicStore.volume}%
              </span>
            </div>
          {:else}
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                onclick={toggleMute}
                aria-label={musicStore.muted ? ru.music.unmute : ru.music.mute}
                aria-pressed={musicStore.muted}
                title={musicStore.muted ? ru.music.unmute : ru.music.mute}
                class="grid h-8 w-8 shrink-0 place-items-center rounded-z-md {musicStore.muted
                  ? 'bg-z-primary/15 text-z-primary'
                  : 'bg-z-surface-2 text-z-ink-muted hover:bg-z-surface-3 hover:text-z-ink'}"
              >
                {#if musicStore.muted}
                  <VolumeX size={15} aria-hidden="true" />
                {:else}
                  <Volume2 size={15} aria-hidden="true" />
                {/if}
              </button>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={musicStore.volume}
                oninput={changeVolume}
                class="h-1 flex-1 accent-z-primary"
                aria-label={ru.music.volume}
              />
              <span class="w-9 text-right font-mono text-[11px] text-z-ink-tertiary">
                {musicStore.volume}%
              </span>
            </div>
            <button
              type="button"
              onclick={() => (manualLibrary = !manualLibrary)}
              class="inline-flex h-8 w-full items-center justify-center rounded-z-md border border-z-hairline-strong bg-z-surface-2 px-3 text-[12px] font-medium text-z-ink transition-colors duration-[120ms] hover:bg-z-surface-3 focus-visible:outline-none"
            >
              {manualLibrary ? ru.music.backToCurrent : ru.music.takeover}
            </button>
          {/if}
        </section>
      {/if}

      {#if libraryVisible}
        {#if isListener && musicStore.active}
          <p class="border-b border-z-hairline px-4 py-2 text-[11px] leading-[1.4] text-z-warning">
            {ru.music.playingElsewhere(hostName)}. {ru.music.takeoverHint}
          </p>
        {/if}

        <section class="space-y-2 p-3" aria-label={ru.music.system}>
          <h3 class="px-1 text-[12px] font-semibold text-z-ink">{ru.music.system}</h3>
          <ul class="space-y-1">
            {#each PRESETS as item (item.preset)}
              {@const Icon = item.icon}
              {@const current = isCurrentPreset(item.preset)}
              <li
                class="flex items-center gap-1.5 rounded-z-md border border-z-hairline bg-z-surface-2 px-2 py-1.5"
              >
                <button
                  type="button"
                  class="grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors duration-[120ms] disabled:opacity-50 {current &&
                  musicStore.playing
                    ? 'bg-z-primary text-z-on-primary hover:bg-z-primary-hover'
                    : 'bg-z-surface-3 text-z-ink hover:bg-z-hairline-strong'}"
                  aria-label="{current && musicStore.playing
                    ? ru.music.pause
                    : ru.music.play}: {presetLabel(item.preset)}"
                  disabled={busy !== null}
                  onclick={() => startPreset(item.preset)}
                >
                  {#if current && musicStore.playing}
                    <Pause size={14} aria-hidden="true" />
                  {:else}
                    <Play size={14} aria-hidden="true" />
                  {/if}
                </button>
                <Icon size={15} class="shrink-0 text-z-ink-subtle" aria-hidden="true" />
                <span class="min-w-0 flex-1 truncate text-[12px] text-z-ink">
                  {presetLabel(item.preset)}
                </span>
                {#if current}
                  <span class="font-mono text-[10px] text-z-primary">{ru.music.nowPlaying}</span>
                {/if}
              </li>
            {/each}
          </ul>
        </section>

        <section class="space-y-2 border-t border-z-hairline p-3" aria-label={ru.music.myTracks}>
          <div class="flex items-center justify-between gap-2 px-1">
            <h3 class="text-[12px] font-semibold text-z-ink">{ru.music.myTracks}</h3>
            <div class="flex items-center gap-1">
              <select
                value={settings.values.music.sort}
                onchange={changeSort}
                aria-label={ru.music.sort}
                class="h-7 rounded-z-sm border border-z-hairline bg-z-surface-1 px-1.5 text-[11px] text-z-ink-muted focus:border-z-primary focus:outline-none"
              >
                <option value="date">{ru.music.sortDate}</option>
                <option value="name">{ru.music.sortName}</option>
              </select>
              <IconButton
                label={ru.music.add}
                size="sm"
                disabled={busy !== null}
                onclick={() => fileInput?.click()}
              >
                <Plus size={16} />
              </IconButton>
            </div>
          </div>

          {#if tracks.length === 0}
            <div class="flex flex-col items-center gap-1.5 px-4 py-6 text-center">
              <Music2 size={22} class="text-z-ink-subtle" aria-hidden="true" />
              <p class="text-[12px] font-medium text-z-ink-muted">{ru.music.empty}</p>
              <p class="text-[11px] leading-[1.5] text-z-ink-subtle">{ru.music.emptyHint}</p>
            </div>
          {:else}
            <ul class="space-y-1">
              {#each tracks as track (track.hash)}
                {@const current = isCurrentTrack(track)}
                {@const duration = formatDuration(track.duration)}
                <li class="rounded-z-md border border-z-hairline bg-z-surface-2 px-2 py-1.5">
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      class="grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors duration-[120ms] disabled:opacity-50 {current &&
                      musicStore.playing
                        ? 'bg-z-primary text-z-on-primary hover:bg-z-primary-hover'
                        : 'bg-z-surface-3 text-z-ink hover:bg-z-hairline-strong'}"
                      aria-label="{current && musicStore.playing
                        ? ru.music.pause
                        : ru.music.play}: {track.name}"
                      disabled={busy !== null}
                      onclick={() => startTrack(track)}
                    >
                      {#if current && musicStore.playing}
                        <Pause size={14} aria-hidden="true" />
                      {:else}
                        <Play size={14} aria-hidden="true" />
                      {/if}
                    </button>

                    {#if editingHash === track.hash}
                      <input
                        class="h-7 min-w-0 flex-1 rounded-z-sm border border-z-primary bg-z-surface-1 px-2 text-[12px] text-z-ink focus:outline-none"
                        value={draftName}
                        maxlength="80"
                        aria-label={ru.music.rename}
                        oninput={(event) => (draftName = event.currentTarget.value)}
                        onkeydown={(event) => {
                          if (event.key === "Enter") void saveRename(track);
                          if (event.key === "Escape") {
                            event.stopPropagation();
                            editingHash = null;
                          }
                        }}
                      />
                      <IconButton
                        label={ru.music.rename}
                        size="sm"
                        onclick={() => saveRename(track)}
                      >
                        <Check size={15} />
                      </IconButton>
                    {:else}
                      <span class="min-w-0 flex-1">
                        <span class="block truncate text-[12px] text-z-ink" title={track.name}>
                          {track.name}
                        </span>
                        {#if duration}
                          <span class="block font-mono text-[10px] text-z-ink-tertiary">
                            {duration}
                          </span>
                        {/if}
                      </span>
                      <IconButton
                        label={ru.music.rename}
                        size="sm"
                        onclick={() => startRename(track)}
                      >
                        <Pencil size={13} />
                      </IconButton>
                    {/if}

                    <IconButton
                      label={ru.music.delete}
                      size="sm"
                      disabled={busy !== null}
                      onclick={() => remove(track)}
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      {/if}

      {#if shownError}
        <p class="px-4 pb-2 text-[11px] leading-[1.4] text-z-danger" role="alert">
          {shownError}
        </p>
      {/if}
    </div>

    <p
      class="shrink-0 border-t border-z-hairline px-3 py-2 text-[10px] leading-[1.4] text-z-ink-tertiary"
    >
      {ru.music.hint}
    </p>

    <input bind:this={fileInput} type="file" accept="audio/*" class="hidden" onchange={addFile} />
  </aside>
{/if}
