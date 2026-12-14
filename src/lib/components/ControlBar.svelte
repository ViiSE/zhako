<script lang="ts">
  import {
    AudioLines,
    LogOut,
    Mic,
    MicOff,
    MonitorOff,
    MonitorUp,
    Music2,
    Radio,
    Settings,
  } from "@lucide/svelte";
  import { ru } from "../i18n/ru";
  import { musicStore } from "../stores/music.svelte";
  import IconButton from "./IconButton.svelte";

  let {
    muted,
    ptt,
    screenActive,
    screenSelf,
    screenPresenter,
    screenStarting,
    soundboardOpen,
    musicOpen,
    onmute,
    onpttstart,
    onpttend,
    onscreenshare,
    onstopscreen,
    onsoundboard,
    onmusic,
    onsettings,
    onleave,
  }: {
    muted: boolean;
    ptt: boolean;
    screenActive: boolean;
    screenSelf: boolean;
    screenPresenter: string;
    screenStarting: boolean;
    soundboardOpen: boolean;
    musicOpen: boolean;
    onmute: () => void;
    onpttstart: () => void;
    onpttend: () => void;
    onscreenshare: () => void;
    onstopscreen: () => void;
    onsoundboard: () => void;
    onmusic: () => void;
    onsettings: () => void;
    onleave: () => void;
  } = $props();

  let screenBusy = $derived(screenActive && !screenSelf);
  let screenLabel = $derived(
    screenSelf
      ? ru.screen.stop
      : screenBusy
        ? screenPresenter
          ? ru.screen.busy(screenPresenter)
          : ru.screen.busyUnknown
        : ru.screen.start,
  );

  function startPtt(event: PointerEvent) {
    event.preventDefault();
    onpttstart();
  }

  function keyStart(event: KeyboardEvent) {
    if (event.code !== "Space" && event.code !== "Enter") return;
    event.preventDefault();
    onpttstart();
  }

  function keyEnd(event: KeyboardEvent) {
    if (event.code !== "Space" && event.code !== "Enter") return;
    event.preventDefault();
    onpttend();
  }
</script>

<nav
  class="flex h-16 shrink-0 items-center gap-2 border-t border-z-hairline bg-z-surface-1 px-4"
  aria-label={ru.controls.call}
>
  <IconButton
    label={muted ? ru.controls.micOn : ru.controls.micOff}
    pressed={!muted}
    active={!muted}
    onclick={onmute}
  >
    {#if muted}
      <MicOff size={20} />
    {:else}
      <Mic size={20} />
    {/if}
  </IconButton>

  <button
    type="button"
    aria-label={ru.room.ptt}
    aria-pressed={ptt}
    onpointerdown={startPtt}
    onpointerup={onpttend}
    onpointerleave={onpttend}
    onpointercancel={onpttend}
    onkeydown={keyStart}
    onkeyup={keyEnd}
    class="inline-flex h-10 items-center gap-2 rounded-z-md px-3 text-[14px] font-medium leading-[1.2] transition-colors duration-[120ms] {ptt
      ? 'bg-z-primary text-z-on-primary'
      : 'bg-z-surface-2 text-z-ink hover:bg-z-surface-3'}"
  >
    <Radio size={18} aria-hidden="true" />
    PTT
  </button>

  <IconButton
    label={screenLabel}
    active={screenSelf}
    disabled={screenBusy || screenStarting}
    onclick={screenSelf ? onstopscreen : onscreenshare}
  >
    {#if screenSelf}
      <MonitorOff size={20} />
    {:else}
      <MonitorUp size={20} />
    {/if}
  </IconButton>

  <IconButton
    label={soundboardOpen ? ru.soundboard.close : ru.soundboard.open}
    active={soundboardOpen}
    onclick={onsoundboard}
  >
    <AudioLines size={20} />
  </IconButton>

  <IconButton
    label={musicOpen ? ru.music.close : ru.music.open}
    active={musicOpen || musicStore.active}
    onclick={onmusic}
  >
    <Music2 size={20} />
  </IconButton>

  <div class="flex-1"></div>

  <IconButton label={ru.room.settings} onclick={onsettings}>
    <Settings size={20} />
  </IconButton>

  <button
    type="button"
    onclick={onleave}
    class="inline-flex h-10 items-center gap-2 rounded-z-md px-3 text-[14px] font-medium leading-[1.2] text-z-danger transition-colors duration-[120ms] hover:bg-z-danger/10"
  >
    <LogOut size={18} aria-hidden="true" />
    <span class="hidden sm:inline">{ru.room.leave}</span>
  </button>
</nav>
