<script lang="ts">
  import { getVersion } from "@tauri-apps/api/app";
  import { X } from "@lucide/svelte";
  import { audio } from "../stores/audio.svelte";
  import { settings } from "../stores/settings.svelte";
  import { remoteAudio } from "../rtc/remote-audio";
  import { DEFAULT_PTT_SHORTCUT } from "../rtc/ptt-shortcut";
  import { normalizeNoiseMode, type NoiseMode } from "../rtc/noise";
  import { acceleratorFromEvent } from "../rtc/shortcut";
  import { formatShortcut, ru } from "../i18n/ru";
  import IconButton from "./IconButton.svelte";
  import AvatarSettings from "./AvatarSettings.svelte";
  import NameInput from "./NameInput.svelte";
  import SoundSettings from "./SoundSettings.svelte";
  import HistorySettings from "./HistorySettings.svelte";

  let {
    open = false,
    onclose,
    onshortcutchange,
  }: {
    open?: boolean;
    onclose: () => void;
    onshortcutchange: (shortcut: string) => Promise<boolean>;
  } = $props();

  let dialogEl = $state<HTMLDialogElement>();
  let inputId = $state("");
  let outputId = $state("");
  let noiseMode = $state<NoiseMode>("standard");
  let sinkSupported = $state(remoteAudio.supportsSinkId());
  let version = $state<string>(ru.app.version);
  let capturing = $state(false);
  let captureError = $state<string | null>(null);
  let resetArmed = $state(false);
  let resetMessage = $state<string | null>(null);

  $effect(() => {
    const el = dialogEl;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  });

  $effect(() => {
    if (!open) return;
    inputId = audio.selectedInputId;
    outputId = audio.selectedOutputId;
    noiseMode = audio.noiseMode;
    sinkSupported = remoteAudio.supportsSinkId();
    capturing = false;
    captureError = null;
    resetArmed = false;
    resetMessage = null;
    void getVersion()
      .then((value) => (version = `zhako ${value}`))
      .catch(() => (version = ru.app.version));
  });

  // Capture the next chord while the hotkey button is armed. Modifier-only
  // keydowns are ignored, so the listener can stay attached until a valid key.
  $effect(() => {
    if (!capturing) return;
    const onkey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        capturing = false;
        captureError = null;
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const result = acceleratorFromEvent(event);
      if (result.needsModifier) {
        captureError = ru.settings.hotkeyModifier;
        return;
      }
      if (!result.accelerator) return;
      void commitShortcut(result.accelerator);
    };
    window.addEventListener("keydown", onkey, true);
    return () => window.removeEventListener("keydown", onkey, true);
  });

  async function commitShortcut(next: string) {
    const ok = await onshortcutchange(next);
    if (ok) {
      capturing = false;
      captureError = null;
    } else {
      captureError = ru.settings.hotkeyFailed;
    }
  }

  async function changeInput(event: Event) {
    const next = (event.currentTarget as HTMLSelectElement).value;
    inputId = next;
    const ok = await audio.switchInput(next);
    if (!ok) inputId = audio.selectedInputId;
  }

  async function changeOutput(event: Event) {
    const next = (event.currentTarget as HTMLSelectElement).value;
    outputId = next;
    await audio.setOutput(next);
    if (audio.outputError) outputId = audio.selectedOutputId;
  }

  async function changeNoiseMode(event: Event) {
    const next = normalizeNoiseMode((event.currentTarget as HTMLSelectElement).value);
    noiseMode = next;
    await audio.setNoiseMode(next);
    // Enhanced may fall back to standard; always reflect the effective mode.
    noiseMode = audio.noiseMode;
  }

  async function resetSettings() {
    if (!resetArmed) {
      resetArmed = true;
      return;
    }
    resetArmed = false;
    // Re-register first: settings.reset() would make changePttShortcut think
    // the default is already active and skip the actual registration.
    await onshortcutchange(DEFAULT_PTT_SHORTCUT);
    await settings.reset();
    inputId = "";
    outputId = "";
    noiseMode = "standard";
    await audio.switchInput("");
    await audio.setOutput("");
    await audio.setNoiseMode("standard");
    resetMessage = ru.settings.resetDone;
  }
</script>

<dialog
  bind:this={dialogEl}
  aria-label={ru.settings.title}
  oncancel={(event) => {
    event.preventDefault();
    onclose();
  }}
  onclick={(event) => {
    if (event.target === dialogEl) onclose();
  }}
  class="m-auto w-[480px] max-w-[calc(100vw-32px)] rounded-z-lg border border-z-hairline-strong bg-z-surface-3 p-0 text-z-ink backdrop:bg-black/60"
>
  <header class="flex h-14 items-center justify-between border-b border-z-hairline px-5">
    <h2 class="text-[16px] font-semibold leading-[1.4] tracking-[-0.1px]">{ru.settings.title}</h2>
    <IconButton label={ru.settings.close} size="sm" onclick={onclose}>
      <X size={18} />
    </IconButton>
  </header>

  <div class="space-y-5 p-5">
    <NameInput id="settings-name" />

    <AvatarSettings />

    <div>
      <label for="settings-mic" class="mb-2 block text-[12px] tracking-[0.1px] text-z-ink-muted">
        {ru.settings.mic}
      </label>
      <select
        id="settings-mic"
        value={inputId}
        onchange={changeInput}
        class="h-10 w-full rounded-z-md border border-z-hairline bg-z-canvas px-3 text-[14px] text-z-ink focus:border-z-hairline-strong focus:outline-2 focus:outline-offset-2 focus:outline-z-primary"
      >
        <option value="">{ru.settings.micDefault}</option>
        {#each audio.inputs as device (device.deviceId)}
          <option value={device.deviceId}>{device.label || ru.settings.mic}</option>
        {/each}
      </select>
    </div>

    <div>
      <label for="settings-output" class="mb-2 block text-[12px] tracking-[0.1px] text-z-ink-muted">
        {ru.settings.output}
      </label>
      <select
        id="settings-output"
        value={outputId}
        onchange={changeOutput}
        disabled={!sinkSupported}
        class="h-10 w-full rounded-z-md border border-z-hairline bg-z-canvas px-3 text-[14px] text-z-ink focus:border-z-hairline-strong focus:outline-2 focus:outline-offset-2 focus:outline-z-primary disabled:cursor-not-allowed disabled:opacity-50"
      >
        <option value="">{ru.settings.outputDefault}</option>
        {#each audio.outputs as device (device.deviceId)}
          <option value={device.deviceId}>{device.label || ru.settings.output}</option>
        {/each}
      </select>
      {#if !sinkSupported}
        <p class="mt-1.5 text-[12px] leading-[1.4] text-z-ink-tertiary">
          {ru.settings.outputUnsupported}
        </p>
      {:else if audio.outputError}
        <p class="mt-1.5 text-[12px] leading-[1.4] text-z-danger" role="alert">
          {audio.outputError}
        </p>
      {/if}
    </div>

    <div>
      <label for="settings-noise" class="mb-2 block text-[12px] tracking-[0.1px] text-z-ink-muted">
        {ru.settings.noise}
      </label>
      <select
        id="settings-noise"
        value={noiseMode}
        onchange={changeNoiseMode}
        class="h-10 w-full rounded-z-md border border-z-hairline bg-z-canvas px-3 text-[14px] text-z-ink focus:border-z-hairline-strong focus:outline-2 focus:outline-offset-2 focus:outline-z-primary"
      >
        <option value="standard">{ru.settings.noiseStandard}</option>
        <option value="off">{ru.settings.noiseOff}</option>
        <option value="enhanced">{ru.settings.noiseEnhanced}</option>
      </select>
      <p class="mt-1.5 text-[12px] leading-[1.4] text-z-ink-tertiary">
        {ru.settings.noiseHint}
      </p>
      {#if audio.noiseWarning}
        <p class="mt-1 text-[12px] leading-[1.4] text-z-danger" role="alert">
          {audio.noiseWarning}
        </p>
      {/if}
    </div>

    <SoundSettings />

    <HistorySettings {open} />

    <div>
      <div class="mb-2 flex items-center justify-between">
        <span class="text-[12px] tracking-[0.1px] text-z-ink-muted">{ru.settings.monitor}</span>
        <button
          type="button"
          role="switch"
          aria-checked={audio.monitor}
          onclick={() => audio.toggleMonitor()}
          class="h-7 rounded-full border border-z-hairline px-2.5 text-[12px] font-medium transition-colors duration-[120ms] {audio.monitor
            ? 'bg-z-primary text-z-on-primary'
            : 'bg-z-surface-2 text-z-ink-muted hover:text-z-ink'}"
        >
          {audio.monitor ? ru.settings.monitorOn : ru.settings.monitorOff}
        </button>
      </div>
      <div class="h-1.5 w-full overflow-hidden rounded-full bg-z-surface-1" aria-hidden="true">
        <div
          class="h-full rounded-full bg-z-primary transition-[width] duration-100"
          style="width: {Math.round(audio.level * 100)}%"
        ></div>
      </div>
      <p class="mt-1.5 text-[12px] leading-[1.4] text-z-ink-subtle" aria-live="polite">
        {#if audio.state !== "ready"}
          {ru.settings.micNotConnected}
        {:else if audio.speaking}
          {ru.settings.micSignal}
        {:else}
          {ru.settings.micSilence}
        {/if}
      </p>
      <p class="mt-1 text-[12px] leading-[1.4] text-z-ink-tertiary">
        {ru.settings.headphones}
      </p>
    </div>

    <div>
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-[12px] tracking-[0.1px] text-z-ink-muted">{ru.settings.hotkey}</p>
          <p class="mt-1 font-mono text-[13px] text-z-ink">
            {capturing ? ru.settings.captureHotkey : formatShortcut(settings.values.pttShortcut)}
          </p>
        </div>
        <button
          type="button"
          aria-pressed={capturing}
          onclick={() => {
            capturing = !capturing;
            captureError = null;
          }}
          class="h-8 shrink-0 rounded-z-md border border-z-hairline bg-z-surface-2 px-3 text-[12px] font-medium text-z-ink transition-colors duration-[120ms] hover:bg-z-surface-1"
        >
          {capturing ? ru.settings.captureHotkey : ru.settings.changeHotkey}
        </button>
      </div>
      <p class="mt-1.5 text-[12px] leading-[1.4] text-z-ink-tertiary">
        {capturing ? ru.settings.captureHint : ru.settings.hotkeyHint}
      </p>
      {#if captureError}
        <p class="mt-1 text-[12px] leading-[1.4] text-z-danger" role="alert">{captureError}</p>
      {/if}
    </div>

    <p
      class="rounded-z-md border border-z-hairline bg-z-surface-2 px-3 py-2 text-[12px] leading-[1.4] text-z-ink-subtle"
      title={settings.path}
    >
      {settings.portable ? ru.settings.storagePortable : ru.settings.storageAppData}
    </p>
    {#if resetMessage}
      <p class="text-[12px] leading-[1.4] text-z-success" role="status">{resetMessage}</p>
    {/if}
  </div>

  <footer class="flex items-center justify-between gap-3 border-t border-z-hairline px-5 py-3">
    <span class="font-mono text-[12px] text-z-ink-tertiary">{version}</span>
    <div class="flex items-center gap-2">
      <button
        type="button"
        onclick={resetSettings}
        class="h-9 rounded-z-md px-3 text-[12px] font-medium transition-colors duration-[120ms] {resetArmed
          ? 'bg-z-danger/15 text-z-danger'
          : 'text-z-ink-subtle hover:bg-z-surface-2 hover:text-z-ink'}"
      >
        {resetArmed ? ru.settings.resetConfirm : ru.settings.reset}
      </button>
      <button
        type="button"
        onclick={onclose}
        class="h-9 rounded-z-md border border-z-hairline bg-z-surface-1 px-3.5 text-[14px] font-medium text-z-ink transition-colors duration-[120ms] hover:bg-z-surface-2"
      >
        {ru.settings.closeButton}
      </button>
    </div>
  </footer>
</dialog>
