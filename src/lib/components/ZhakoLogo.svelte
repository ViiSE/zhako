<script lang="ts">
  let { size = 48, class: className = "" }: { size?: number; class?: string } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 1024 1024"
  role="img"
  aria-label="zhako"
  class={className}
>
  <rect
    x="12"
    y="12"
    width="1000"
    height="1000"
    rx="220"
    fill="#0b0c0f"
    stroke="#262932"
    stroke-width="24"
  />
  <path
    fill="#5e6ad2"
    d="M512 200C620 200 690 285 690 390C690 465 660 520 620 565C690 640 710 740 670 805C630 870 550 875 512 820C474 875 394 870 354 805C314 740 334 640 404 565C364 520 334 465 334 390C334 285 404 200 512 200Z"
  />
  <path
    fill="#0b0c0f"
    fill-opacity="0.32"
    d="M430 520C495 500 560 535 590 605C555 680 480 705 420 660C392 638 382 600 390 565C398 540 412 525 430 520Z"
  />
  <path fill="#f4f5f7" d="M690 380C760 388 800 430 780 470C760 505 716 498 692 466Z" />
  <circle cx="598" cy="360" r="26" fill="#0b0c0f" />
  <circle cx="606" cy="352" r="7" fill="#f4f5f7" />
</svg>
