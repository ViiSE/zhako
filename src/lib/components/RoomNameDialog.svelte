<script lang="ts">
  import { tick } from "svelte";
  import { X } from "@lucide/svelte";
  import { ROOM_NAME_MAX, normalizeRoomName } from "../rtc/room-name";
  import { ru } from "../i18n/ru";
  import IconButton from "./IconButton.svelte";

  let {
    open = false,
    value = "",
    onclose,
    onsave,
  }: {
    open?: boolean;
    value?: string;
    onclose: () => void;
    onsave: (name: string) => void;
  } = $props();

  let dialogEl: HTMLDialogElement | undefined;
  let inputEl: HTMLInputElement | undefined;
  let draft = $state("");

  $effect(() => {
    if (!dialogEl) return;
    if (open && !dialogEl.open) {
      draft = value;
      dialogEl.showModal();
      void tick().then(() => {
        inputEl?.focus();
        inputEl?.select();
      });
    } else if (!open && dialogEl.open) {
      dialogEl.close();
    }
  });

  function close(): void {
    onclose();
  }

  function save(): void {
    const name = normalizeRoomName(draft);
    if (!name) return;
    onsave(name);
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
  class="w-[min(420px,calc(100vw-32px))] rounded-z-lg border border-z-hairline-strong bg-z-surface-3 p-0 text-z-ink backdrop:bg-black/60"
>
  <div class="flex h-14 items-center justify-between border-b border-z-hairline px-4">
    <h2 class="text-[15px] font-semibold leading-[1.3]">{ru.room.renameTitle}</h2>
    <IconButton label={ru.settings.close} size="sm" onclick={close}>
      <X size={17} />
    </IconButton>
  </div>

  <div class="space-y-3 p-4">
    <label for="room-name-input" class="block text-[12px] text-z-ink-muted">
      {ru.room.renameLabel}
    </label>
    <input
      id="room-name-input"
      bind:this={inputEl}
      bind:value={draft}
      maxlength={ROOM_NAME_MAX}
      onkeydown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          save();
        }
      }}
      class="h-10 w-full rounded-z-md border border-z-hairline bg-z-canvas px-3 text-[14px] text-z-ink placeholder:text-z-ink-tertiary focus:border-z-primary"
      style="outline: none;"
      placeholder={ru.room.renamePlaceholder}
    />
    <p class="text-[11px] leading-[1.4] text-z-ink-subtle">{ru.room.renameHint}</p>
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
      class="h-8 rounded-z-md bg-z-primary px-3 text-[13px] font-medium text-z-on-primary transition-colors duration-[120ms] hover:bg-z-primary-hover disabled:opacity-40"
      disabled={!normalizeRoomName(draft)}
      onclick={save}
    >
      {ru.room.renameSave}
    </button>
  </div>
</dialog>
