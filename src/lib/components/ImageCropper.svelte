<script lang="ts">
  import SettingSlider from "./SettingSlider.svelte";

  let {
    src,
    onconfirm,
    oncancel,
  }: {
    src: string;
    onconfirm: (blob: Blob) => void;
    oncancel: () => void;
  } = $props();

  const VIEW = 240;
  const OUTPUT = 128;

  let image = $state<HTMLImageElement | null>(null);
  let failed = $state(false);
  let zoom = $state(100);
  let offsetX = $state(0);
  let offsetY = $state(0);
  let dragging = false;
  let pointerX = 0;
  let pointerY = 0;
  let viewport: HTMLButtonElement | undefined;

  $effect(() => {
    const img = new Image();
    img.onload = () => {
      image = img;
      zoom = 100;
      offsetX = 0;
      offsetY = 0;
      failed = false;
    };
    img.onerror = () => {
      failed = true;
    };
    img.src = src;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  });

  function totalScale(): number {
    if (!image) return 1;
    return Math.max(VIEW / image.width, VIEW / image.height) * (zoom / 100);
  }

  function clampOffsets(): void {
    if (!image) return;
    const scale = totalScale();
    const maxX = Math.max(0, (image.width * scale - VIEW) / 2);
    const maxY = Math.max(0, (image.height * scale - VIEW) / 2);
    offsetX = Math.min(maxX, Math.max(-maxX, offsetX));
    offsetY = Math.min(maxY, Math.max(-maxY, offsetY));
  }

  function changeZoom(value: number): void {
    zoom = value;
    clampOffsets();
  }

  function pointerDown(event: PointerEvent): void {
    if (!image) return;
    dragging = true;
    pointerX = event.clientX - offsetX;
    pointerY = event.clientY - offsetY;
    viewport?.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: PointerEvent): void {
    if (!dragging) return;
    offsetX = event.clientX - pointerX;
    offsetY = event.clientY - pointerY;
    clampOffsets();
  }

  function pointerUp(event: PointerEvent): void {
    dragging = false;
    if (viewport?.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      oncancel();
      return;
    }
    const step = event.shiftKey ? 12 : 4;
    if (event.key === "ArrowLeft") offsetX -= step;
    else if (event.key === "ArrowRight") offsetX += step;
    else if (event.key === "ArrowUp") offsetY -= step;
    else if (event.key === "ArrowDown") offsetY += step;
    else if (event.key === "+" || event.key === "=") zoom = Math.min(300, zoom + 10);
    else if (event.key === "-") zoom = Math.max(100, zoom - 10);
    else return;
    event.preventDefault();
    clampOffsets();
  }

  function confirm(): void {
    if (!image) return;
    const scale = totalScale();
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const context = canvas.getContext("2d");
    if (!context) {
      failed = true;
      return;
    }
    const factor = OUTPUT / VIEW;
    const left = VIEW / 2 - (image.width * scale) / 2 + offsetX;
    const top = VIEW / 2 - (image.height * scale) / 2 + offsetY;
    context.drawImage(
      image,
      left * factor,
      top * factor,
      image.width * scale * factor,
      image.height * scale * factor,
    );
    canvas.toBlob(
      (blob) => {
        if (blob) onconfirm(blob);
        else failed = true;
      },
      "image/webp",
      0.85,
    );
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    oncancel();
  }}
/>

<div class="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
  <button
    type="button"
    class="absolute inset-0 cursor-default"
    aria-label="Закрыть кадрирование"
    onclick={oncancel}
  ></button>
  <div
    class="relative w-[360px] max-w-[calc(100vw-32px)] rounded-z-lg border border-z-hairline-strong bg-z-surface-3 p-5 text-z-ink"
    role="dialog"
    aria-modal="true"
    aria-label="Кадрирование аватарки"
    tabindex="-1"
  >
    <h3 class="text-[15px] font-semibold leading-[1.4]">Кадрирование аватарки</h3>
    <p class="mt-1 text-[11px] leading-[1.4] text-z-ink-subtle">
      Перетащите изображение, чтобы выбрать центр. Квадрат обрезается до 128×128.
    </p>

    <div class="mt-4 flex justify-center">
      <button
        type="button"
        bind:this={viewport}
        class="relative h-[240px] w-[240px] touch-none overflow-hidden rounded-z-md border border-z-hairline-strong bg-z-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary"
        aria-label="Область кадрирования"
        onpointerdown={pointerDown}
        onpointermove={pointerMove}
        onpointerup={pointerUp}
        onpointercancel={pointerUp}
        onkeydown={handleKeydown}
      >
        {#if image}
          <img
            {src}
            alt=""
            draggable="false"
            class="pointer-events-none absolute max-w-none select-none"
            style="left: {VIEW / 2 - (image.width * totalScale()) / 2 + offsetX}px; top: {VIEW / 2 -
              (image.height * totalScale()) / 2 +
              offsetY}px; width: {image.width * totalScale()}px; height: {image.height *
              totalScale()}px;"
          />
        {:else if failed}
          <span class="grid h-full place-items-center px-4 text-center text-[12px] text-z-danger">
            Не удалось прочитать изображение.
          </span>
        {:else}
          <span class="grid h-full place-items-center text-[12px] text-z-ink-subtle">
            Загрузка…
          </span>
        {/if}
      </button>
    </div>

    <div class="mt-4">
      <SettingSlider
        label="Масштаб"
        value={zoom}
        min={100}
        max={300}
        step={5}
        oninput={changeZoom}
      />
    </div>

    {#if failed}
      <p class="mt-3 text-[11px] text-z-danger" role="alert">Не удалось подготовить аватарку.</p>
    {/if}

    <div class="mt-5 flex justify-end gap-2">
      <button
        type="button"
        class="h-9 rounded-z-md border border-z-hairline-strong bg-z-surface-2 px-3 text-[12px] font-medium text-z-ink hover:bg-z-surface-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary"
        onclick={oncancel}
      >
        Отмена
      </button>
      <button
        type="button"
        disabled={!image}
        class="h-9 rounded-z-md bg-z-primary px-3 text-[12px] font-medium text-z-on-primary hover:bg-z-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary disabled:cursor-not-allowed disabled:opacity-40"
        onclick={confirm}
      >
        Сохранить
      </button>
    </div>
  </div>
</div>
