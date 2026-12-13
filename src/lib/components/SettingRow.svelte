<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    label,
    description = "",
    children,
  }: { label: string; description?: string; children?: Snippet } = $props();
</script>

<div class="flex items-center justify-between gap-4">
  <div class="min-w-0">
    <p class="text-[13px] leading-[1.4] text-z-ink">{label}</p>
    {#if description}
      <p class="mt-0.5 text-[11px] leading-[1.4] text-z-ink-subtle">{description}</p>
    {/if}
  </div>
  <div class="shrink-0">
    {@render children?.()}
  </div>
</div>
