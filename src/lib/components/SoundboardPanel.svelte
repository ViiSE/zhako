<script lang="ts">
  import { onDestroy } from "svelte";
  import {
    AudioLines,
    Check,
    ChevronDown,
    ChevronRight,
    Folder,
    FolderPlus,
    GripVertical,
    Loader2,
    Maximize2,
    Minimize2,
    Pencil,
    Play,
    Plus,
    Search,
    Square,
    Trash2,
    Volume2,
    X,
  } from "@lucide/svelte";
  import { activeRoom } from "../rtc/connection";
  import { sounds as soundEffects } from "../audio/sounds";
  import { soundboard } from "../audio/soundboard.svelte";
  import { remoteSoundboard } from "../rtc/remote-soundboard.svelte";
  import {
    importUserSounds,
    readUserSound,
    removeUserSound,
    renameUserSound,
    updateSoundboard,
    UserSoundError,
    type UserSoundErrorCode,
  } from "../audio/user-sounds";
  import {
    createFolder,
    deleteFolder,
    filterSounds,
    moveSoundNextTo,
    moveSoundToFolder,
    renameFolder,
    soundsInFolder,
    type FolderErrorCode,
  } from "../audio/soundboard-organize";
  import { splitHighlight } from "../chat/search";
  import { settings, type SoundFolder, type UserSoundRef } from "../stores/settings.svelte";
  import { ru } from "../i18n/ru";
  import IconButton from "./IconButton.svelte";
  import PanelResizeHandle from "./PanelResizeHandle.svelte";
  import {
    SOUNDBOARD_PANEL_WIDTH,
    clampPanelWidth,
    isPanelWide,
    togglePanelWidth,
  } from "../chat/panel-width";

  let { open = false, onclose }: { open?: boolean; onclose: () => void } = $props();

  type DropTarget =
    | { type: "sound"; hash: string; placement: "before" | "after" }
    | { type: "folder"; folderId: string | null };

  const ROOT_SECTION = "__root__";
  const SUMMARY_TIMEOUT_MS = 10_000;

  let panelWidth = $state(
    clampPanelWidth(settings.values.soundboardWidth, SOUNDBOARD_PANEL_WIDTH, window.innerWidth),
  );
  let fileInput = $state<HTMLInputElement | null>(null);
  let busyHash = $state<string | null>(null);
  let importing = $state<{ done: number; total: number } | null>(null);
  let importSummary = $state("");
  let importErrors = $state<{ name: string; code: UserSoundErrorCode }[]>([]);
  let summaryTimer: ReturnType<typeof setTimeout> | undefined;
  let error = $state("");
  let editingHash = $state<string | null>(null);
  let draftName = $state("");

  let searchQuery = $state("");
  let openSection = $state<string | null>(null);
  let creatingFolder = $state(false);
  let newFolderName = $state("");
  let renamingFolderId = $state<string | null>(null);
  let renameFolderDraft = $state("");
  let folderError = $state("");

  let deleteTarget = $state<SoundFolder | null>(null);
  let deleteMove = $state(false);
  let deleteDialogEl = $state<HTMLDialogElement | null>(null);

  let dragHash = $state<string | null>(null);
  let dropTarget = $state<DropTarget | null>(null);
  let dragGhost = $state<{ name: string; x: number; y: number } | null>(null);
  let listEl = $state<HTMLDivElement | undefined>();
  let announce = $state("");
  let dragStart: { hash: string; name: string; pointerId: number; x: number; y: number } | null =
    null;
  let pointerX = 0;
  let pointerY = 0;
  let autoScrollFrame = 0;

  let sounds = $derived(settings.values.soundboard.sounds);
  let folders = $derived(settings.values.soundboard.folders);
  let rootSounds = $derived(soundsInFolder(sounds, null));
  let trimmedQuery = $derived(searchQuery.trim());
  let searchUsable = $derived(
    Array.from(trimmedQuery).length >= 2 && Array.from(trimmedQuery).length <= 200,
  );
  let searchScopeFolderId = $derived(
    openSection === null
      ? undefined
      : openSection === ROOT_SECTION
        ? null
        : folders.some((folder) => folder.id === openSection)
          ? openSection
          : null,
  );
  let searchScopedSounds = $derived(
    searchScopeFolderId === undefined ? sounds : soundsInFolder(sounds, searchScopeFolderId),
  );
  let searchResults = $derived(
    searchUsable ? (filterSounds(searchScopedSounds, searchQuery) ?? []) : null,
  );
  let searchScopeName = $derived(
    searchScopeFolderId === undefined
      ? ru.soundboard.searchEverywhere
      : folderName(searchScopeFolderId),
  );
  let searchTooShort = $derived(trimmedQuery.length > 0 && !searchUsable);
  let locked = $derived(importing !== null || busyHash !== null);
  let targetFolderId = $derived(
    openSection &&
      openSection !== ROOT_SECTION &&
      folders.some((folder) => folder.id === openSection)
      ? openSection
      : null,
  );
  let deleteTargetCount = $derived(
    deleteTarget ? soundsInFolder(sounds, deleteTarget.id).length : 0,
  );

  $effect(() => {
    const dialog = deleteDialogEl;
    if (!dialog) return;
    if (deleteTarget && !dialog.open) dialog.showModal();
    if (!deleteTarget && dialog.open) dialog.close();
  });

  onDestroy(() => {
    if (summaryTimer) clearTimeout(summaryTimer);
    stopAutoScroll();
    removeDragListeners();
    document.body.style.userSelect = "";
  });

  function folderName(id: string | null): string {
    if (!id) return ru.soundboard.noFolder;
    return folders.find((folder) => folder.id === id)?.name ?? ru.soundboard.noFolder;
  }

  function setPanelWidth(next: number): void {
    panelWidth = clampPanelWidth(next, SOUNDBOARD_PANEL_WIDTH, window.innerWidth);
    void settings.update({ soundboardWidth: panelWidth });
  }

  function changeVolume(event: Event): void {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    soundboard.setVolume(value);
    remoteSoundboard.setVolume(value);
    void settings.update({
      soundboard: { ...settings.values.soundboard, volume: value },
    });
  }

  function codeMessage(code: UserSoundErrorCode): string {
    switch (code) {
      case "size":
        return ru.soundboard.tooLarge;
      case "duration":
        return ru.soundboard.tooLong;
      case "decode":
        return ru.soundboard.decode;
      case "type":
        return ru.soundboard.type;
      case "unsupported":
        return ru.soundboard.unsupported;
      case "limit":
        return ru.soundboard.limit;
      default:
        return ru.soundboard.storage;
    }
  }

  function message(errorValue: unknown): string {
    if (errorValue instanceof UserSoundError) return codeMessage(errorValue.code);
    return ru.soundboard.storage;
  }

  function folderMessage(code: FolderErrorCode): string {
    switch (code) {
      case "empty":
        return ru.soundboard.folderEmpty;
      case "duplicate":
        return ru.soundboard.folderDuplicate;
      case "limit":
        return ru.soundboard.folderLimit;
      default:
        return ru.soundboard.folderMissing;
    }
  }

  function searchVisible(list: UserSoundRef[]): UserSoundRef[] {
    const scoped =
      searchScopeFolderId === undefined ? list : soundsInFolder(list, searchScopeFolderId);
    return filterSounds(scoped, searchQuery) ?? [];
  }

  function announceMove(hash: string, next: UserSoundRef[]): void {
    const sound = next.find((entry) => entry.hash === hash);
    if (!sound) return;
    const visible = searchUsable ? searchVisible(next) : soundsInFolder(next, sound.folderId);
    const position = visible.findIndex((entry) => entry.hash === hash) + 1;
    if (position > 0) announce = ru.soundboard.moved(sound.name, position);
  }

  function clearSummary(): void {
    if (summaryTimer) {
      clearTimeout(summaryTimer);
      summaryTimer = undefined;
    }
    importSummary = "";
    importErrors = [];
  }

  function scheduleSummaryClear(): void {
    if (summaryTimer) clearTimeout(summaryTimer);
    summaryTimer = setTimeout(() => {
      importSummary = "";
      importErrors = [];
      summaryTimer = undefined;
    }, SUMMARY_TIMEOUT_MS);
  }

  function pickFiles(folderId: string | null): void {
    if (locked) return;
    openSection = folderId ?? ROOT_SECTION;
    fileInput?.click();
  }

  async function addFiles(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length || importing) return;

    error = "";
    clearSummary();
    importing = { done: 0, total: files.length };
    try {
      const result = await importUserSounds(files, {
        folderId: targetFolderId,
        onProgress: (done, total) => {
          importing = { done, total };
        },
      });
      importSummary = ru.soundboard.importSummary(
        result.added.length,
        result.skipped,
        result.errors.length,
      );
      importErrors = result.errors.slice(0, 5);
      scheduleSummaryClear();
    } catch (errorValue) {
      error = message(errorValue);
    } finally {
      importing = null;
    }
  }

  async function play(sound: UserSoundRef): Promise<void> {
    if (locked) return;
    error = "";
    busyHash = sound.hash;
    try {
      const data = await readUserSound(sound);
      const buffer = await soundEffects.decode(data);
      if (!buffer) throw new Error("decode-failed");
      const started = await soundboard.play(buffer);
      if (!started) {
        error = ru.soundboard.playFailed;
        return;
      }
      const room = activeRoom.current;
      if (room) {
        await room.sendSoundboardEvent({ id: sound.hash, name: sound.name, at: Date.now() });
      }
    } catch (errorValue) {
      error = message(errorValue);
    } finally {
      busyHash = null;
    }
  }

  function startRename(sound: UserSoundRef): void {
    editingHash = sound.hash;
    draftName = sound.name;
  }

  async function saveRename(sound: UserSoundRef): Promise<void> {
    error = "";
    try {
      await renameUserSound(sound.hash, draftName);
      editingHash = null;
    } catch (errorValue) {
      error = message(errorValue);
    }
  }

  async function remove(sound: UserSoundRef): Promise<void> {
    if (locked) return;
    error = "";
    busyHash = sound.hash;
    try {
      await removeUserSound(sound.hash);
    } catch (errorValue) {
      error = message(errorValue);
    } finally {
      busyHash = null;
    }
  }

  function toggleFolder(id: string): void {
    openSection = openSection === id ? null : id;
  }

  function startCreateFolder(): void {
    creatingFolder = true;
    renamingFolderId = null;
    newFolderName = "";
    folderError = "";
  }

  function saveCreateFolder(): void {
    const result = createFolder(folders, newFolderName);
    if (!result.ok) {
      folderError = folderMessage(result.code);
      return;
    }
    updateSoundboard({ folders: result.folders });
    creatingFolder = false;
    newFolderName = "";
    folderError = "";
    openSection = result.folder.id;
  }

  function startRenameFolder(folder: SoundFolder): void {
    renamingFolderId = folder.id;
    renameFolderDraft = folder.name;
    creatingFolder = false;
    folderError = "";
  }

  function saveRenameFolder(id: string): void {
    const result = renameFolder(folders, id, renameFolderDraft);
    if (!result.ok) {
      folderError = folderMessage(result.code);
      return;
    }
    updateSoundboard({ folders: result.folders });
    renamingFolderId = null;
    folderError = "";
  }

  function askDeleteFolder(folder: SoundFolder): void {
    deleteTarget = folder;
    deleteMove = false;
  }

  function closeDeleteFolder(): void {
    deleteTarget = null;
    deleteMove = false;
  }

  function confirmDeleteFolder(): void {
    const target = deleteTarget;
    if (!target) return;
    if (deleteTargetCount > 0 && !deleteMove) return;
    const result = deleteFolder(folders, sounds, target.id);
    updateSoundboard(result);
    if (openSection === target.id) openSection = null;
    closeDeleteFolder();
  }

  function clearDrag(): void {
    dragHash = null;
    dropTarget = null;
    dragGhost = null;
  }

  function removeDragListeners(): void {
    window.removeEventListener("pointermove", onDragPointerMove);
    window.removeEventListener("pointerup", onDragPointerUp);
    window.removeEventListener("pointercancel", onDragPointerCancel);
    window.removeEventListener("wheel", onDragWheel);
  }

  function stopAutoScroll(): void {
    if (autoScrollFrame) {
      cancelAnimationFrame(autoScrollFrame);
      autoScrollFrame = 0;
    }
  }

  function finishDrag(): void {
    stopAutoScroll();
    removeDragListeners();
    dragStart = null;
    document.body.style.userSelect = "";
    clearDrag();
  }

  function onRowPointerDown(event: PointerEvent, sound: UserSoundRef): void {
    if (event.button !== 0 || locked || editingHash === sound.hash) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, input, textarea, a")) return;
    dragStart = {
      hash: sound.hash,
      name: sound.name,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    pointerX = event.clientX;
    pointerY = event.clientY;
    window.addEventListener("pointermove", onDragPointerMove);
    window.addEventListener("pointerup", onDragPointerUp);
    window.addEventListener("pointercancel", onDragPointerCancel);
    window.addEventListener("wheel", onDragWheel, { passive: false });
  }

  function onDragPointerMove(event: PointerEvent): void {
    if (!dragStart || event.pointerId !== dragStart.pointerId) return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (!dragHash) {
      if (Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) < 5) return;
      dragHash = dragStart.hash;
      dragGhost = { name: dragStart.name, x: event.clientX, y: event.clientY };
      document.body.style.userSelect = "none";
      window.getSelection()?.removeAllRanges();
      startAutoScroll();
    }
    event.preventDefault();
    if (dragGhost) dragGhost = { name: dragGhost.name, x: event.clientX, y: event.clientY };
    updateDropTarget(event.clientX, event.clientY);
  }

  function updateDropTarget(x: number, y: number): void {
    if (!dragHash) return;
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!el) {
      dropTarget = null;
      return;
    }
    const row = el.closest("[data-sound-hash]") as HTMLElement | null;
    const rowHash = row?.dataset.soundHash;
    if (row && rowHash) {
      if (rowHash === dragHash) {
        dropTarget = null;
        return;
      }
      const rect = row.getBoundingClientRect();
      dropTarget = {
        type: "sound",
        hash: rowHash,
        placement: y < rect.top + rect.height / 2 ? "before" : "after",
      };
      return;
    }
    const folderEl = el.closest("[data-drop-folder]") as HTMLElement | null;
    if (folderEl) {
      const raw = folderEl.dataset.dropFolder ?? ROOT_SECTION;
      const folderId = raw === ROOT_SECTION ? null : raw;
      const active = sounds.find((entry) => entry.hash === dragHash);
      if (active && active.folderId === folderId) {
        if (dropTarget?.type === "folder") dropTarget = null;
        return;
      }
      dropTarget = { type: "folder", folderId };
      return;
    }
    dropTarget = null;
  }

  function onDragWheel(event: WheelEvent): void {
    if (!dragHash || !listEl) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? listEl.clientHeight : 1;
    listEl.scrollTop += event.deltaY * unit;
    updateDropTarget(pointerX, pointerY);
  }

  function autoScrollStep(): void {
    autoScrollFrame = 0;
    if (!dragHash || !listEl) return;
    const rect = listEl.getBoundingClientRect();
    const edge = 36;
    let delta = 0;
    if (pointerY < rect.top + edge) delta = -Math.ceil((rect.top + edge - pointerY) / 4);
    else if (pointerY > rect.bottom - edge)
      delta = Math.ceil((pointerY - (rect.bottom - edge)) / 4);
    if (delta !== 0) {
      const before = listEl.scrollTop;
      listEl.scrollTop += Math.max(-16, Math.min(16, delta));
      if (listEl.scrollTop !== before) updateDropTarget(pointerX, pointerY);
    }
    autoScrollFrame = requestAnimationFrame(autoScrollStep);
  }

  function startAutoScroll(): void {
    stopAutoScroll();
    autoScrollFrame = requestAnimationFrame(autoScrollStep);
  }

  function applyDrop(): void {
    if (!dragHash) return;
    const hash = dragHash;
    const target = dropTarget;
    if (!target) return;
    if (target.type === "sound") {
      if (target.hash === hash) return;
      const next = moveSoundNextTo(sounds, hash, target.hash, target.placement, {
        changeFolder: !searchUsable,
      });
      updateSoundboard({ sounds: next });
      announceMove(hash, next);
      return;
    }
    const active = sounds.find((entry) => entry.hash === hash);
    if (!active || active.folderId === target.folderId) return;
    const next = moveSoundToFolder(sounds, hash, target.folderId);
    updateSoundboard({ sounds: next });
    openSection = target.folderId ?? ROOT_SECTION;
    announceMove(hash, next);
  }

  function onDragPointerUp(event: PointerEvent): void {
    if (!dragStart || event.pointerId !== dragStart.pointerId) return;
    if (dragHash) applyDrop();
    finishDrag();
  }

  function onDragPointerCancel(event: PointerEvent): void {
    if (!dragStart || event.pointerId !== dragStart.pointerId) return;
    finishDrag();
  }

  function moveByStep(hash: string, direction: -1 | 1): void {
    if (locked) return;
    const sound = sounds.find((entry) => entry.hash === hash);
    if (!sound) return;
    const visible = searchUsable ? searchVisible(sounds) : soundsInFolder(sounds, sound.folderId);
    const index = visible.findIndex((entry) => entry.hash === hash);
    const neighbor = visible[index + direction];
    if (!neighbor) return;
    const next = moveSoundNextTo(sounds, hash, neighbor.hash, direction < 0 ? "before" : "after", {
      changeFolder: false,
    });
    updateSoundboard({ sounds: next });
    announceMove(hash, next);
  }

  function onRowKeydown(event: KeyboardEvent, sound: UserSoundRef): void {
    if (!event.altKey) return;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    moveByStep(sound.hash, event.key === "ArrowUp" ? -1 : 1);
  }

  function onSearchKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    if (searchQuery) searchQuery = "";
    else onclose();
  }
</script>

{#snippet soundRow(sound: UserSoundRef, showFolder: boolean)}
  {@const drop =
    dropTarget?.type === "sound" && dropTarget.hash === sound.hash ? dropTarget.placement : null}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <li
    class="relative rounded-z-md border border-z-hairline bg-z-surface-2 px-1.5 py-1.5 transition-colors duration-[120ms] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-z-primary {drop ===
    'before'
      ? 'border-t-2 border-t-z-primary'
      : ''} {drop === 'after' ? 'border-b-2 border-b-z-primary' : ''} {dragHash === sound.hash
      ? 'opacity-50'
      : ''}"
    data-sound-hash={sound.hash}
    onpointerdown={(event) => onRowPointerDown(event, sound)}
    tabindex="0"
    onkeydown={(event) => onRowKeydown(event, sound)}
  >
    <div class="flex items-center gap-1">
      <span class="shrink-0 cursor-grab text-z-ink-tertiary" aria-hidden="true">
        <GripVertical size={13} />
      </span>
      <button
        type="button"
        class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-z-primary text-z-on-primary transition-colors duration-[120ms] hover:bg-z-primary-hover disabled:opacity-50"
        aria-label="{ru.soundboard.play}: {sound.name}"
        disabled={locked}
        onclick={() => play(sound)}
      >
        {#if busyHash === sound.hash}
          <Loader2 size={14} class="animate-spin" />
        {:else}
          <Play size={14} />
        {/if}
      </button>

      {#if editingHash === sound.hash}
        <input
          class="h-7 min-w-0 flex-1 rounded-z-sm border border-z-primary bg-z-surface-1 px-2 text-[12px] text-z-ink focus:outline-none"
          value={draftName}
          maxlength="60"
          aria-label={ru.soundboard.rename}
          oninput={(event) => (draftName = event.currentTarget.value)}
          onkeydown={(event) => {
            if (event.key === "Enter") void saveRename(sound);
            if (event.key === "Escape") editingHash = null;
          }}
        />
        <IconButton label={ru.soundboard.rename} size="sm" onclick={() => saveRename(sound)}>
          <Check size={15} />
        </IconButton>
      {:else}
        <div class="min-w-0 flex-1">
          <span class="block truncate text-[12px] text-z-ink" title={sound.name}>
            {#if searchUsable}
              {#each splitHighlight(sound.name, searchQuery) as part}
                {#if part.match}<mark class="rounded-sm bg-z-primary/35 text-z-ink">
                    {part.text}
                  </mark>{:else}{part.text}{/if}
              {/each}
            {:else}
              {sound.name}
            {/if}
          </span>
          {#if showFolder}
            <span class="mt-0.5 block truncate text-[10px] leading-[1.4] text-z-ink-tertiary">
              {folderName(sound.folderId)}
            </span>
          {/if}
        </div>
        <IconButton
          label={ru.soundboard.rename}
          size="sm"
          disabled={locked}
          onclick={() => startRename(sound)}
        >
          <Pencil size={13} />
        </IconButton>
      {/if}

      <IconButton
        label={ru.soundboard.delete}
        size="sm"
        disabled={locked}
        onclick={() => remove(sound)}
      >
        <Trash2 size={14} />
      </IconButton>
    </div>
  </li>
{/snippet}

{#if open}
  <aside
    class="flex w-[300px] shrink-0 flex-col border-l border-z-hairline bg-z-surface-1 max-sm:absolute max-sm:inset-y-0 max-sm:right-0 max-sm:z-20 max-sm:w-[min(320px,100%)] sm:relative sm:w-[var(--soundboard-width)]"
    style="--soundboard-width: {panelWidth}px"
    aria-label={ru.soundboard.title}
  >
    <PanelResizeHandle
      width={panelWidth}
      spec={SOUNDBOARD_PANEL_WIDTH}
      label={ru.soundboard.resize}
      onpreview={(next) => (panelWidth = next)}
      oncommit={setPanelWidth}
    />
    <header
      class="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-z-hairline px-4"
    >
      <div class="min-w-0">
        <h2 class="text-[14px] font-semibold leading-[1.4] text-z-ink">{ru.soundboard.title}</h2>
        <p class="truncate text-[11px] leading-[1.4] text-z-ink-tertiary">
          {ru.soundboard.subtitle}
        </p>
      </div>
      <div class="flex items-center gap-1">
        <div class="hidden sm:block">
          <IconButton
            label={isPanelWide(panelWidth, SOUNDBOARD_PANEL_WIDTH)
              ? ru.soundboard.collapse
              : ru.soundboard.expand}
            size="sm"
            onclick={() =>
              setPanelWidth(
                togglePanelWidth(panelWidth, SOUNDBOARD_PANEL_WIDTH, window.innerWidth),
              )}
          >
            {#if isPanelWide(panelWidth, SOUNDBOARD_PANEL_WIDTH)}
              <Minimize2 size={15} />
            {:else}
              <Maximize2 size={15} />
            {/if}
          </IconButton>
        </div>
        {#if soundboard.playing}
          <IconButton label={ru.soundboard.stop} size="sm" onclick={() => soundboard.stop()}>
            <Square size={15} />
          </IconButton>
        {/if}
        <IconButton label={ru.soundboard.close} size="sm" onclick={onclose}>
          <X size={18} />
        </IconButton>
      </div>
    </header>

    <div class="flex items-center gap-2 border-b border-z-hairline px-4 py-2">
      <Volume2 size={14} class="shrink-0 text-z-ink-tertiary" aria-hidden="true" />
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        value={soundboard.volume}
        oninput={changeVolume}
        class="h-1 flex-1 accent-z-primary"
        aria-label={ru.soundboard.volume}
      />
      <span class="w-9 text-right font-mono text-[11px] text-z-ink-tertiary">
        {soundboard.volume}%
      </span>
    </div>

    <div class="border-b border-z-hairline px-3 py-2">
      <div class="relative" role="search">
        <Search
          size={13}
          class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-z-ink-tertiary"
          aria-hidden="true"
        />
        <input
          type="text"
          value={searchQuery}
          oninput={(event) => (searchQuery = event.currentTarget.value)}
          onkeydown={onSearchKeydown}
          placeholder={ru.soundboard.searchPlaceholder}
          aria-label={ru.soundboard.search}
          maxlength="200"
          class="h-8 w-full rounded-z-md border border-z-hairline-strong bg-z-surface-2 pl-8 pr-8 text-[12px] text-z-ink placeholder:text-z-ink-tertiary focus:border-z-primary focus:outline-none"
        />
        {#if searchQuery}
          <button
            type="button"
            class="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-z-ink-tertiary hover:bg-z-surface-3 hover:text-z-ink focus-visible:outline-2 focus-visible:outline-z-primary"
            aria-label={ru.soundboard.search}
            onclick={() => (searchQuery = "")}
          >
            <X size={13} />
          </button>
        {/if}
      </div>
      {#if trimmedQuery.length > 0}
        <p class="mt-0.5 px-0.5 text-[10px] leading-[1.4] text-z-ink-tertiary">
          {ru.soundboard.searchScope(searchScopeName)}
        </p>
      {/if}
    </div>

    <div bind:this={listEl} class="min-h-0 flex-1 overflow-y-auto p-2">
      {#if importing}
        <p
          class="mb-2 flex items-center gap-2 rounded-z-md border border-z-hairline bg-z-surface-2 px-2.5 py-2 text-[11px] text-z-ink-muted"
          role="status"
        >
          <Loader2 size={13} class="animate-spin" aria-hidden="true" />
          {ru.soundboard.importing(importing.done, importing.total)}
        </p>
      {/if}
      {#if importSummary}
        <p
          class="mb-2 rounded-z-md border border-z-hairline bg-z-surface-2 px-2.5 py-2 text-[11px] leading-[1.4] text-z-ink-muted"
          role="status"
        >
          {importSummary}
        </p>
      {/if}
      {#if importErrors.length > 0}
        <ul class="mb-2 space-y-1 px-1" role="alert">
          {#each importErrors as item (item.name + item.code)}
            <li class="text-[11px] leading-[1.4] text-z-danger">
              {item.name}: {codeMessage(item.code)}
            </li>
          {/each}
        </ul>
      {/if}

      {#if searchTooShort}
        <p class="px-1 py-6 text-center text-[11px] text-z-ink-subtle" aria-live="polite">
          {ru.soundboard.searchMin}
        </p>
      {:else if searchUsable}
        {#if searchResults && searchResults.length > 0}
          <ul class="space-y-1" aria-label={ru.soundboard.search}>
            {#each searchResults as sound (sound.hash)}
              {@render soundRow(sound, true)}
            {/each}
          </ul>
        {:else}
          <div class="grid h-32 place-items-center px-4 text-center" aria-live="polite">
            <p class="text-[12px] text-z-ink-subtle">{ru.soundboard.searchEmpty}</p>
          </div>
        {/if}
      {:else}
        {#if sounds.length === 0 && folders.length === 0}
          <div class="mb-2 grid place-items-center px-4 py-4 text-center">
            <div class="flex flex-col items-center gap-2 text-z-ink-subtle">
              <AudioLines size={24} aria-hidden="true" />
              <p class="text-[13px] font-medium text-z-ink-muted">{ru.soundboard.empty}</p>
              <p class="text-[11px] leading-[1.5]">{ru.soundboard.emptyHint}</p>
            </div>
          </div>
        {/if}

        <div class="mb-1.5 flex items-center justify-between gap-2 px-1">
          <span class="text-[10px] uppercase leading-[1.4] tracking-[0.4px] text-z-ink-tertiary">
            {ru.soundboard.folders}
          </span>
          <button
            type="button"
            class="flex items-center gap-1 rounded-z-sm px-1.5 py-1 text-[11px] font-medium text-z-ink-muted transition-colors duration-[120ms] hover:bg-z-surface-2 hover:text-z-ink focus-visible:outline-2 focus-visible:outline-z-primary disabled:opacity-50"
            aria-label={ru.soundboard.newFolder}
            disabled={locked}
            onclick={startCreateFolder}
          >
            <FolderPlus size={13} aria-hidden="true" />
            {ru.soundboard.newFolder}
          </button>
        </div>

        {#if creatingFolder}
          <form
            class="mb-2 flex items-center gap-1 rounded-z-md border border-z-primary bg-z-surface-2 p-1.5"
            onsubmit={(event) => {
              event.preventDefault();
              saveCreateFolder();
            }}
          >
            <input
              class="h-7 min-w-0 flex-1 rounded-z-sm border border-z-hairline-strong bg-z-surface-1 px-2 text-[12px] text-z-ink focus:border-z-primary focus:outline-none"
              value={newFolderName}
              maxlength="32"
              placeholder={ru.soundboard.folderNamePlaceholder}
              aria-label={ru.soundboard.folderNamePlaceholder}
              oninput={(event) => {
                newFolderName = event.currentTarget.value;
                folderError = "";
              }}
              onkeydown={(event) => {
                if (event.key === "Escape") {
                  creatingFolder = false;
                  folderError = "";
                }
              }}
            />
            <button
              type="submit"
              class="grid h-8 w-8 shrink-0 place-items-center rounded-z-md bg-z-primary text-z-on-primary transition-colors duration-[120ms] hover:bg-z-primary-hover focus-visible:outline-2 focus-visible:outline-z-primary"
              aria-label="Сохранить"
            >
              <Check size={15} />
            </button>
            <IconButton
              label={ru.settings.cancel}
              size="sm"
              onclick={() => {
                creatingFolder = false;
                folderError = "";
              }}
            >
              <X size={15} />
            </IconButton>
          </form>
        {/if}
        {#if folderError}
          <p class="mb-2 px-1 text-[11px] leading-[1.4] text-z-danger" role="alert">
            {folderError}
          </p>
        {/if}

        {#each folders as folder (folder.id)}
          {@const items = soundsInFolder(sounds, folder.id)}
          {@const isActive = openSection === folder.id}
          {@const folderDrop = dropTarget?.type === "folder" && dropTarget.folderId === folder.id}
          <section
            role="group"
            aria-label={folder.name}
            class="mb-1.5 rounded-z-md border {isActive
              ? 'border-z-hairline-strong bg-z-surface-2/50'
              : 'border-z-hairline'} {folderDrop ? 'border-z-primary' : ''}"
          >
            <div
              role="group"
              aria-label={ru.soundboard.addToFolder(folder.name)}
              data-drop-folder={folder.id}
              class="flex items-center gap-1 rounded-z-md px-2 py-1.5 {folderDrop
                ? 'bg-z-primary/10'
                : ''}"
            >
              {#if renamingFolderId === folder.id}
                <input
                  class="h-7 min-w-0 flex-1 rounded-z-sm border border-z-primary bg-z-surface-1 px-2 text-[12px] text-z-ink focus:outline-none"
                  value={renameFolderDraft}
                  maxlength="32"
                  aria-label={ru.soundboard.renameFolder}
                  oninput={(event) => {
                    renameFolderDraft = event.currentTarget.value;
                    folderError = "";
                  }}
                  onkeydown={(event) => {
                    if (event.key === "Enter") saveRenameFolder(folder.id);
                    if (event.key === "Escape") {
                      renamingFolderId = null;
                      folderError = "";
                    }
                  }}
                />
                <IconButton
                  label={ru.soundboard.renameFolder}
                  size="sm"
                  onclick={() => saveRenameFolder(folder.id)}
                >
                  <Check size={15} />
                </IconButton>
                <IconButton
                  label={ru.settings.cancel}
                  size="sm"
                  onclick={() => {
                    renamingFolderId = null;
                    folderError = "";
                  }}
                >
                  <X size={15} />
                </IconButton>
              {:else}
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-1.5 rounded-z-sm py-0.5 text-left focus-visible:outline-2 focus-visible:outline-z-primary"
                  aria-expanded={isActive}
                  onclick={() => toggleFolder(folder.id)}
                >
                  {#if isActive}
                    <ChevronDown size={14} class="shrink-0 text-z-ink-subtle" aria-hidden="true" />
                  {:else}
                    <ChevronRight
                      size={14}
                      class="shrink-0 text-z-ink-tertiary"
                      aria-hidden="true"
                    />
                  {/if}
                  <Folder size={14} class="shrink-0 text-z-primary" aria-hidden="true" />
                  <span class="min-w-0 flex-1 truncate text-[12px] font-medium text-z-ink">
                    {folder.name}
                  </span>
                  <span class="shrink-0 font-mono text-[10px] text-z-ink-tertiary">
                    {items.length}
                  </span>
                </button>
                <IconButton
                  label={ru.soundboard.addToFolder(folder.name)}
                  size="sm"
                  disabled={locked}
                  onclick={() => pickFiles(folder.id)}
                >
                  <Plus size={15} />
                </IconButton>
                <IconButton
                  label={ru.soundboard.renameFolder}
                  size="sm"
                  disabled={locked}
                  onclick={() => startRenameFolder(folder)}
                >
                  <Pencil size={12} />
                </IconButton>
                <IconButton
                  label={ru.soundboard.deleteFolder}
                  size="sm"
                  disabled={locked}
                  onclick={() => askDeleteFolder(folder)}
                >
                  <Trash2 size={13} />
                </IconButton>
              {/if}
            </div>
            {#if isActive}
              {#if items.length === 0}
                <p
                  data-drop-folder={folder.id}
                  class="mx-2 mb-2 rounded-z-sm border border-dashed px-2 py-3 text-center text-[11px] leading-[1.4] {folderDrop
                    ? 'border-z-primary text-z-primary'
                    : 'border-z-hairline-strong text-z-ink-tertiary'}"
                >
                  {folderDrop ? ru.soundboard.folderDropHere : ru.soundboard.folderEmptyHint}
                </p>
              {:else}
                <ul class="space-y-1 px-1.5 pb-2">
                  {#each items as sound (sound.hash)}
                    {@render soundRow(sound, false)}
                  {/each}
                </ul>
              {/if}
            {/if}
          </section>
        {/each}

        <section
          role="group"
          aria-label={ru.soundboard.noFolder}
          class="rounded-z-md border {openSection === ROOT_SECTION
            ? 'border-z-hairline-strong bg-z-surface-2/50'
            : 'border-z-hairline'} {dropTarget?.type === 'folder' && dropTarget.folderId === null
            ? 'border-z-primary'
            : ''}"
        >
          <div
            role="group"
            aria-label={ru.soundboard.addToFolder(ru.soundboard.noFolder)}
            data-drop-folder={ROOT_SECTION}
            class="flex items-center gap-1 rounded-z-md px-2 py-1.5 {dropTarget?.type ===
              'folder' && dropTarget.folderId === null
              ? 'bg-z-primary/10'
              : ''}"
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-1.5 rounded-z-sm py-0.5 text-left focus-visible:outline-2 focus-visible:outline-z-primary"
              aria-expanded={openSection === ROOT_SECTION}
              onclick={() => toggleFolder(ROOT_SECTION)}
            >
              {#if openSection === ROOT_SECTION}
                <ChevronDown size={14} class="shrink-0 text-z-ink-subtle" aria-hidden="true" />
              {:else}
                <ChevronRight size={14} class="shrink-0 text-z-ink-tertiary" aria-hidden="true" />
              {/if}
              <Folder size={14} class="shrink-0 text-z-ink-tertiary" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate text-[12px] font-medium text-z-ink-muted">
                {ru.soundboard.noFolder}
              </span>
              <span class="shrink-0 font-mono text-[10px] text-z-ink-tertiary">
                {rootSounds.length}
              </span>
            </button>
            <IconButton
              label={ru.soundboard.addToFolder(ru.soundboard.noFolder)}
              size="sm"
              disabled={locked}
              onclick={() => pickFiles(null)}
            >
              <Plus size={15} />
            </IconButton>
          </div>
          {#if openSection === ROOT_SECTION}
            {#if rootSounds.length === 0}
              <p
                data-drop-folder={ROOT_SECTION}
                class="mx-2 mb-2 rounded-z-sm border border-dashed px-2 py-3 text-center text-[11px] leading-[1.4] {dropTarget?.type ===
                  'folder' && dropTarget.folderId === null
                  ? 'border-z-primary text-z-primary'
                  : 'border-z-hairline-strong text-z-ink-tertiary'}"
              >
                {dropTarget?.type === "folder" && dropTarget.folderId === null
                  ? ru.soundboard.folderDropHere
                  : ru.soundboard.noFolderEmpty}
              </p>
            {:else}
              <ul class="space-y-1 px-1.5 pb-2">
                {#each rootSounds as sound (sound.hash)}
                  {@render soundRow(sound, false)}
                {/each}
              </ul>
            {/if}
          {/if}
        </section>
      {/if}

      {#if error}
        <p class="mt-2 px-1 text-[11px] leading-[1.4] text-z-danger" role="alert">{error}</p>
      {/if}
    </div>

    {#if dragGhost}
      <div
        class="pointer-events-none fixed z-[60] flex max-w-[220px] -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-z-md border border-z-hairline-strong bg-z-surface-3 px-2.5 py-1.5 text-[12px] text-z-ink"
        style="left: {dragGhost.x}px; top: {dragGhost.y}px"
        aria-hidden="true"
      >
        <GripVertical size={13} class="shrink-0 text-z-ink-tertiary" />
        <span class="truncate">{dragGhost.name}</span>
      </div>
    {/if}

    <p
      class="shrink-0 border-t border-z-hairline px-3 py-2 text-[10px] leading-[1.4] text-z-ink-tertiary"
    >
      {ru.soundboard.hint}
    </p>
    <p class="sr-only" aria-live="polite">{announce}</p>

    <input
      bind:this={fileInput}
      type="file"
      accept="audio/*"
      multiple
      class="hidden"
      onchange={addFiles}
    />

    <dialog
      bind:this={deleteDialogEl}
      aria-label={ru.soundboard.deleteFolderTitle}
      oncancel={(event) => {
        event.preventDefault();
        closeDeleteFolder();
      }}
      onclick={(event) => {
        if (event.target === deleteDialogEl) closeDeleteFolder();
      }}
      class="m-auto w-[380px] max-w-[calc(100vw-32px)] rounded-z-lg border border-z-hairline-strong bg-z-surface-3 p-0 text-z-ink backdrop:bg-black/60"
    >
      {#if deleteTarget}
        <div class="p-5">
          <h3 class="text-[15px] font-semibold leading-[1.4]">{ru.soundboard.deleteFolderTitle}</h3>
          <p class="mt-2 text-[12px] leading-[1.5] text-z-ink-muted">
            {deleteTargetCount > 0
              ? ru.soundboard.deleteFolderBody(deleteTarget.name)
              : ru.soundboard.deleteFolderEmptyBody(deleteTarget.name)}
          </p>
          {#if deleteTargetCount > 0}
            <label class="mt-3 flex items-center gap-2 text-[12px] text-z-ink">
              <input type="checkbox" class="h-4 w-4 accent-z-primary" bind:checked={deleteMove} />
              {ru.soundboard.deleteFolderMove}
            </label>
          {/if}
          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              class="h-9 rounded-z-md border border-z-hairline-strong bg-z-surface-2 px-3 text-[12px] font-medium text-z-ink hover:bg-z-surface-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary"
              onclick={closeDeleteFolder}
            >
              {ru.settings.cancel}
            </button>
            <button
              type="button"
              class="h-9 rounded-z-md bg-z-danger px-3 text-[12px] font-medium text-z-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-z-primary disabled:cursor-not-allowed disabled:opacity-40"
              disabled={deleteTargetCount > 0 && !deleteMove}
              onclick={confirmDeleteFolder}
            >
              {ru.soundboard.deleteFolderConfirm}
            </button>
          </div>
        </div>
      {/if}
    </dialog>
  </aside>
{/if}
