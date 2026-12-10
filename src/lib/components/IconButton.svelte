<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    label,
    active = false,
    pressed = undefined,
    disabled = false,
    size = "md",
    onclick,
    children,
  }: {
    label: string;
    active?: boolean;
    pressed?: boolean;
    disabled?: boolean;
    size?: "sm" | "md";
    onclick?: (event: MouseEvent) => void;
    children: Snippet;
  } = $props();

  const base =
    "relative inline-flex shrink-0 items-center justify-center rounded-z-md transition-colors duration-[120ms] after:absolute after:-inset-1 after:content-[''] disabled:opacity-40 disabled:pointer-events-none";
  const sizes = {
    sm: "h-8 w-8",
    md: "h-10 w-10",
  };
</script>

<button
  type="button"
  aria-label={label}
  title={label}
  aria-pressed={pressed}
  {disabled}
  {onclick}
  class="{base} {sizes[size]} {active
    ? 'bg-z-primary text-z-on-primary hover:bg-z-primary-hover'
    : 'bg-z-surface-2 text-z-ink hover:bg-z-surface-3'}"
>
  {@render children()}
</button>
