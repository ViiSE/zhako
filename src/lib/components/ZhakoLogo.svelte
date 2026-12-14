<script lang="ts">
  import logoUrl from "../assets/zhako-logo.png";

  let { size = 48, class: className = "" }: { size?: number; class?: string } = $props();
</script>

<img
  src={logoUrl}
  width={size}
  height={size}
  alt="zhako"
  draggable="false"
  class="select-none {className}"
/>
