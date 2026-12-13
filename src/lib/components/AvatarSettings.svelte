<script lang="ts">
  import { avatarColor } from "../rtc/avatar";
  import { MAX_AVATAR_FILE_BYTES } from "../rtc/avatar-wire";
  import { selfNameFor } from "../rtc/name";
  import { profile } from "../stores/profile.svelte";
  import { session } from "../stores/session.svelte";
  import { settings } from "../stores/settings.svelte";
  import { ru } from "../i18n/ru";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import FilePicker from "./FilePicker.svelte";
  import ImageCropper from "./ImageCropper.svelte";
  import SettingRow from "./SettingRow.svelte";

  let cropSrc = $state<string | null>(null);
  let confirmOpen = $state(false);
  let error = $state<string | null>(null);

  let initials = $derived(selfNameFor(settings.values.displayName).initials);

  function choose(files: FileList | null): void {
    error = null;
    const file = files?.[0];
    if (!file) return;
    if (file.size > MAX_AVATAR_FILE_BYTES) {
      error = ru.settings.avatarTooLarge;
      return;
    }
    if (!file.type.startsWith("image/")) {
      error = ru.settings.avatarType;
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      cropSrc = typeof reader.result === "string" ? reader.result : null;
      if (!cropSrc) error = ru.settings.avatarReadFailed;
    };
    reader.onerror = () => {
      error = ru.settings.avatarReadFailed;
    };
    reader.readAsDataURL(file);
  }

  async function saveCrop(blob: Blob): Promise<void> {
    const ok = await profile.setFromBlob(blob);
    if (ok) {
      cropSrc = null;
      error = null;
    } else {
      error = profile.error ?? ru.settings.avatarSaveFailed;
    }
  }

  async function remove(): Promise<void> {
    await profile.remove();
    confirmOpen = false;
    error = null;
  }
</script>

<SettingRow label={ru.settings.avatar} description={ru.settings.avatarHint}>
  <div class="flex items-center gap-2">
    <div
      class="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full text-[15px] font-semibold leading-[1.4] text-z-ink ring-1 ring-inset ring-white/10"
      style="background-color: {avatarColor(session.userId ?? '')}"
      aria-hidden="true"
    >
      {#if profile.dataUrl}
        <img src={profile.dataUrl} alt="" class="h-full w-full rounded-full object-cover" />
      {:else}
        {initials}
      {/if}
    </div>
    <FilePicker
      label={ru.settings.avatarUpload}
      accept="image/png,image/jpeg,image/webp"
      onfiles={choose}
    />
    {#if profile.dataUrl}
      <button
        type="button"
        class="h-9 rounded-z-md border border-z-hairline-strong bg-z-surface-2 px-3 text-[12px] font-medium text-z-ink transition-colors duration-[120ms] hover:bg-z-surface-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary"
        onclick={() => (confirmOpen = true)}
      >
        {ru.settings.avatarRemove}
      </button>
    {/if}
  </div>
</SettingRow>

{#if error || profile.error}
  <p class="text-[11px] leading-[1.4] text-z-danger" role="alert">{error ?? profile.error}</p>
{/if}

{#if cropSrc}
  <ImageCropper
    src={cropSrc}
    onconfirm={(blob) => void saveCrop(blob)}
    oncancel={() => (cropSrc = null)}
  />
{/if}

<ConfirmDialog
  open={confirmOpen}
  title={ru.settings.avatarRemoveTitle}
  body={ru.settings.avatarRemoveBody}
  confirmLabel={ru.settings.avatarRemove}
  danger
  onconfirm={() => void remove()}
  oncancel={() => (confirmOpen = false)}
/>
