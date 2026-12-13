<script lang="ts">
  let {
    open = false,
    title,
    body,
    confirmLabel,
    cancelLabel = "Отмена",
    danger = false,
    onconfirm,
    oncancel,
  }: {
    open?: boolean;
    title: string;
    body: string;
    confirmLabel: string;
    cancelLabel?: string;
    danger?: boolean;
    onconfirm: () => void;
    oncancel: () => void;
  } = $props();

  let dialogEl: HTMLDialogElement | undefined;

  $effect(() => {
    if (!dialogEl) return;
    if (open && !dialogEl.open) dialogEl.showModal();
    if (!open && dialogEl.open) dialogEl.close();
  });
</script>

<dialog
  bind:this={dialogEl}
  aria-label={title}
  oncancel={(event) => {
    event.preventDefault();
    oncancel();
  }}
  onclick={(event) => {
    if (event.target === dialogEl) oncancel();
  }}
  class="m-auto w-[360px] max-w-[calc(100vw-32px)] rounded-z-lg border border-z-hairline-strong bg-z-surface-3 p-0 text-z-ink backdrop:bg-black/60"
>
  <div class="p-5">
    <h3 class="text-[15px] font-semibold leading-[1.4]">{title}</h3>
    <p class="mt-2 text-[12px] leading-[1.5] text-z-ink-muted">{body}</p>
    <div class="mt-5 flex justify-end gap-2">
      <button
        type="button"
        class="h-9 rounded-z-md border border-z-hairline-strong bg-z-surface-2 px-3 text-[12px] font-medium text-z-ink hover:bg-z-surface-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary"
        onclick={oncancel}
      >
        {cancelLabel}
      </button>
      <button
        type="button"
        class="h-9 rounded-z-md px-3 text-[12px] font-medium text-z-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary {danger
          ? 'bg-z-danger'
          : 'bg-z-primary hover:bg-z-primary-hover'}"
        onclick={onconfirm}
      >
        {confirmLabel}
      </button>
    </div>
  </div>
</dialog>
