<script lang="ts">
  import { linkify } from "../chat/links";
  import { openExternal } from "../chat/open-link";

  let { text }: { text: string } = $props();
  let segments = $derived(linkify(text));
</script>

{#each segments as segment}
  {#if segment.type === "link"}
    <a
      href={segment.url}
      target="_blank"
      rel="noopener noreferrer"
      title={segment.url}
      class="break-words text-z-primary underline decoration-z-primary/40 underline-offset-2 [overflow-wrap:anywhere] hover:opacity-80"
      onclick={(event) => {
        event.preventDefault();
        void openExternal(segment.url);
      }}
    >
      {segment.text}
    </a>
  {:else}{segment.text}{/if}
{/each}
