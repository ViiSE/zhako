<script lang="ts">
  let {
    checked = false,
    label,
    disabled = false,
    onchange,
  }: {
    checked?: boolean;
    label: string;
    disabled?: boolean;
    onchange: (value: boolean) => void;
  } = $props();
</script>

<button
  type="button"
  role="switch"
  aria-checked={checked}
  aria-label={label}
  {disabled}
  onclick={() => onchange(!checked)}
  class="relative h-5 w-9 shrink-0 rounded-full border border-z-hairline-strong transition-colors duration-[120ms] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary disabled:cursor-not-allowed disabled:opacity-40 {checked
    ? 'bg-z-primary'
    : 'bg-z-surface-2'}"
>
  <span
    class="absolute left-0 top-0.5 h-4 w-4 rounded-full bg-z-ink transition-transform duration-[120ms] {checked
      ? 'translate-x-[18px]'
      : 'translate-x-0.5'}"
  ></span>
</button>
