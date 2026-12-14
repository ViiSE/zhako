<script lang="ts">
  import { clampPanelWidth, maxPanelWidth, type PanelWidthSpec } from "../chat/panel-width";

  let {
    width,
    spec,
    label,
    onpreview,
    oncommit,
  }: {
    width: number;
    spec: PanelWidthSpec;
    label: string;
    onpreview: (width: number) => void;
    oncommit: (width: number) => void;
  } = $props();

  let resizing = $state(false);
  let startX = 0;
  let startWidth = 0;
  let dragWidth = 0;

  function currentMax(): number {
    return maxPanelWidth(spec, window.innerWidth);
  }

  function preview(next: number): void {
    dragWidth = clampPanelWidth(next, spec, window.innerWidth);
    onpreview(dragWidth);
  }

  function commit(next: number): void {
    const clamped = clampPanelWidth(next, spec, window.innerWidth);
    onpreview(clamped);
    oncommit(clamped);
  }

  function beginResize(event: PointerEvent): void {
    if (window.innerWidth < 640 || event.button !== 0) return;
    event.preventDefault();
    resizing = true;
    startX = event.clientX;
    startWidth = width;
    dragWidth = width;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    document.body.style.userSelect = "none";
  }

  function moveResize(event: PointerEvent): void {
    if (!resizing) return;
    preview(startWidth + (startX - event.clientX));
  }

  function endResize(event: PointerEvent): void {
    if (!resizing) return;
    resizing = false;
    const target = event.currentTarget as HTMLElement | null;
    try {
      if (target?.hasPointerCapture(event.pointerId)) {
        target.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Pointer capture can be lost when the window closes mid-drag.
    }
    document.body.style.userSelect = "";
    oncommit(dragWidth);
  }

  function resizeKeydown(event: KeyboardEvent): void {
    const step = event.shiftKey ? 64 : 16;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      commit(width + step);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      commit(width - step);
    } else if (event.key === "Home") {
      event.preventDefault();
      commit(spec.defaultWidth);
    } else if (event.key === "End") {
      event.preventDefault();
      commit(currentMax());
    }
  }
</script>

<button
  type="button"
  role="slider"
  aria-orientation="vertical"
  aria-label={label}
  aria-valuemin={spec.min}
  aria-valuemax={currentMax()}
  aria-valuenow={width}
  tabindex="0"
  class="group absolute inset-y-0 -left-1.5 z-30 hidden w-3 cursor-col-resize touch-none outline-none sm:block {resizing
    ? 'bg-z-primary/20'
    : ''}"
  onpointerdown={beginResize}
  onpointermove={moveResize}
  onpointerup={endResize}
  onpointercancel={endResize}
  onkeydown={resizeKeydown}
  ondblclick={() => commit(spec.defaultWidth)}
>
  <span
    class="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-transparent transition-colors duration-[120ms] group-hover:bg-z-primary/60 group-focus-visible:bg-z-primary/60"
  ></span>
</button>
