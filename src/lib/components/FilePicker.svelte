<script lang="ts">
  let {
    accept = "",
    label,
    disabled = false,
    onfiles,
  }: {
    accept?: string;
    label: string;
    disabled?: boolean;
    onfiles: (files: FileList | null) => void;
  } = $props();

  let inputEl: HTMLInputElement | undefined;
</script>

<button
  type="button"
  {disabled}
  onclick={() => inputEl?.click()}
  class="h-9 rounded-z-md border border-z-hairline-strong bg-z-surface-2 px-3 text-[12px] font-medium text-z-ink transition-colors duration-[120ms] hover:bg-z-surface-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary disabled:cursor-not-allowed disabled:opacity-40"
>
  {label}
</button>
<input
  bind:this={inputEl}
  type="file"
  {accept}
  class="hidden"
  onchange={(event) => {
    const input = event.currentTarget as HTMLInputElement;
    onfiles(input.files);
    input.value = "";
  }}
/>
