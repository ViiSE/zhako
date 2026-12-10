<script lang="ts">
  let { message, onclose }: { message: string | null; onclose: () => void } = $props();

  $effect(() => {
    if (!message) return;
    const timer = setTimeout(onclose, 4000);
    return () => clearTimeout(timer);
  });
</script>

{#if message}
  <div
    class="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4"
    aria-live="polite"
  >
    <div
      class="rounded-z-md border border-z-hairline bg-z-surface-2 px-4 py-3 text-[13px] leading-[1.5] text-z-ink"
    >
      {message}
    </div>
  </div>
{/if}
