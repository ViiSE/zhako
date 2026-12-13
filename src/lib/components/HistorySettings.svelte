<script lang="ts">
  import { Trash2 } from "@lucide/svelte";
  import { chat } from "../stores/chat.svelte";
  import { HISTORY_SIZE_MB, settings } from "../stores/settings.svelte";
  import { ru } from "../i18n/ru";
  import ConfirmDialog from "./ConfirmDialog.svelte";

  let { open = false }: { open?: boolean } = $props();

  let confirm = $state<"room" | "all" | null>(null);
  let message = $state<string | null>(null);

  let enabled = $derived(settings.values.history.enabled);
  let retention = $derived(settings.values.history.retentionDays);
  let maxBytes = $derived(settings.values.history.maxBytes);

  $effect(() => {
    if (open && chat.historyRoomId && enabled) void chat.refreshHistoryUsage();
  });

  function toggle(): void {
    settings.update({ history: { ...settings.values.history, enabled: !enabled } });
  }

  function setRetention(event: Event): void {
    const value = Number((event.currentTarget as HTMLSelectElement).value);
    settings.update({ history: { ...settings.values.history, retentionDays: value } });
    void chat.refreshHistoryUsage();
  }

  function setSize(event: Event): void {
    const mb = Number((event.currentTarget as HTMLSelectElement).value);
    settings.update({ history: { ...settings.values.history, maxBytes: mb * 1024 * 1024 } });
    void chat.refreshHistoryUsage();
  }

  function formatBytes(bytes: number): string {
    if (bytes <= 0) return "0 Б";
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  }

  let usage = $derived(chat.historyUsage);

  async function runClear(): Promise<void> {
    const target = confirm;
    confirm = null;
    if (!target) return;
    try {
      if (target === "room") await chat.clearCurrentHistory();
      else await chat.clearAllHistory();
      message = target === "room" ? ru.settings.historyClearedRoom : ru.settings.historyClearedAll;
    } catch {
      message = ru.settings.historyClearFailed;
    }
  }
</script>

<section class="space-y-3">
  <div class="flex items-start justify-between gap-4">
    <div>
      <h3 class="text-[13px] font-medium text-z-ink">{ru.settings.historyTitle}</h3>
      <p class="mt-1 text-[12px] leading-[1.4] text-z-ink-tertiary">{ru.settings.historyHint}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={ru.settings.historyTitle}
      class="relative h-5 w-9 shrink-0 rounded-full border border-z-hairline-strong transition-colors duration-[120ms] {enabled
        ? 'bg-z-primary'
        : 'bg-z-surface-2'}"
      onclick={toggle}
    >
      <span
        class="absolute left-0 top-0.5 h-4 w-4 rounded-full bg-z-ink transition-transform duration-[120ms] {enabled
          ? 'translate-x-[18px]'
          : 'translate-x-0.5'}"
      ></span>
    </button>
  </div>

  <div class="flex items-center justify-between gap-3">
    <label for="settings-history-retention" class="text-[12px] text-z-ink-muted">
      {ru.settings.historyRetention}
    </label>
    <select
      id="settings-history-retention"
      value={retention}
      onchange={setRetention}
      disabled={!enabled}
      class="h-9 rounded-z-md border border-z-hairline bg-z-canvas px-2 text-[12px] text-z-ink focus:border-z-hairline-strong focus:outline-2 focus:outline-offset-2 focus:outline-z-primary disabled:cursor-not-allowed disabled:opacity-50"
    >
      <option value={0} selected={retention === 0}>{ru.settings.historyForever}</option>
      <option value={7} selected={retention === 7}>{ru.settings.historyDays(7)}</option>
      <option value={30} selected={retention === 30}>{ru.settings.historyDays(30)}</option>
      <option value={90} selected={retention === 90}>{ru.settings.historyDays(90)}</option>
      <option value={365} selected={retention === 365}>{ru.settings.historyDays(365)}</option>
    </select>
  </div>

  <div class="flex items-center justify-between gap-3">
    <label for="settings-history-size" class="text-[12px] text-z-ink-muted">
      {ru.settings.historySize}
    </label>
    <select
      id="settings-history-size"
      value={Math.round(maxBytes / (1024 * 1024))}
      onchange={setSize}
      disabled={!enabled}
      class="h-9 rounded-z-md border border-z-hairline bg-z-canvas px-2 text-[12px] text-z-ink focus:border-z-hairline-strong focus:outline-2 focus:outline-offset-2 focus:outline-z-primary disabled:cursor-not-allowed disabled:opacity-50"
    >
      {#each HISTORY_SIZE_MB as mb}
        <option value={mb} selected={mb === Math.round(maxBytes / (1024 * 1024))}>
          {mb === 0 ? ru.settings.historyUnlimited : `${mb} МБ`}
        </option>
      {/each}
    </select>
  </div>

  {#if usage}
    <p class="text-[11px] leading-[1.4] text-z-ink-tertiary">
      {ru.settings.historyTextSize}: {formatBytes(usage.textBytes)} ·
      {ru.settings.historyAttachmentsSize}: {formatBytes(usage.attachmentBytes)}
    </p>
  {/if}

  <div class="flex flex-wrap items-center gap-2">
    <button
      type="button"
      class="inline-flex h-9 items-center gap-1.5 rounded-z-md border border-z-hairline bg-z-surface-2 px-3 text-[12px] text-z-ink-muted transition-colors hover:bg-z-surface-3 disabled:cursor-not-allowed disabled:opacity-50"
      disabled={!chat.historyRoomId || chat.historyCount === 0}
      onclick={() => (confirm = "room")}
    >
      <Trash2 size={14} />
      {ru.settings.historyClearRoom}
    </button>
    <button
      type="button"
      class="inline-flex h-9 items-center gap-1.5 rounded-z-md border border-z-hairline bg-z-surface-2 px-3 text-[12px] text-z-ink-muted transition-colors hover:bg-z-surface-3"
      onclick={() => (confirm = "all")}
    >
      <Trash2 size={14} />
      {ru.settings.historyClearAll}
    </button>
    <span class="text-[11px] text-z-ink-tertiary">
      {chat.historyCount > 0 ? ru.settings.historyCount(chat.historyCount) : ""}
    </span>
  </div>

  {#if message}
    <p class="text-[11px] leading-[1.4] text-z-success" role="status">{message}</p>
  {/if}
</section>

<ConfirmDialog
  open={confirm !== null}
  title={confirm === "all" ? ru.settings.historyClearAllTitle : ru.settings.historyClearRoomTitle}
  body={confirm === "all" ? ru.settings.historyClearAllBody : ru.settings.historyClearRoomBody}
  confirmLabel={ru.settings.historyClearConfirm}
  cancelLabel={ru.settings.cancel}
  danger
  onconfirm={() => void runClear()}
  oncancel={() => (confirm = null)}
/>
