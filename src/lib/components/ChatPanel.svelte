<script lang="ts">
  import { onMount, tick } from "svelte";
  import {
    Check,
    Copy,
    ImagePlus,
    Loader2,
    Maximize2,
    MessageCircle,
    Minimize2,
    Pin,
    PinOff,
    RotateCcw,
    Search,
    Send,
    Smile,
    X,
  } from "@lucide/svelte";
  import { CHAT_MAX_LENGTH, type ChatMessage } from "../rtc/chat";
  import type { PinnedMessage } from "../chat/pins";
  import { buildSnippet, normalizeSearchQuery, splitHighlight } from "../chat/search";
  import {
    ATTACHMENT_MAX_BYTES,
    AttachmentError,
    prepareAttachment,
    type PreparedAttachment,
  } from "../chat/attachment";
  import { avatarColor } from "../rtc/avatar";
  import { peerNameFor, selfNameFor } from "../rtc/name";
  import { chat } from "../stores/chat.svelte";
  import { session } from "../stores/session.svelte";
  import { settings } from "../stores/settings.svelte";
  import { profile } from "../stores/profile.svelte";
  import { ru } from "../i18n/ru";
  import IconButton from "./IconButton.svelte";
  import EmojiPicker from "./EmojiPicker.svelte";
  import GifImage from "./GifImage.svelte";
  import LinkText from "./LinkText.svelte";
  import PanelResizeHandle from "./PanelResizeHandle.svelte";
  import { insertEmoji, pushRecent } from "../chat/emoji";
  import type { EmojiEntry } from "../chat/emoji-data";
  import {
    CHAT_PANEL_WIDTH,
    clampPanelWidth,
    isPanelWide,
    togglePanelWidth,
  } from "../chat/panel-width";

  let {
    onsend,
    onretry,
  }: {
    onsend: (text: string, attachment?: PreparedAttachment) => Promise<boolean>;
    onretry: (id: string) => void;
  } = $props();

  let draft = $state("");
  let emojiOpen = $state(false);
  let prepared = $state<PreparedAttachment | null>(null);
  let preparing = $state(false);
  let sending = $state(false);
  let attachError = $state<string | null>(null);
  let lightbox = $state<{ url: string; mime: string; name: string } | null>(null);
  let fileInput: HTMLInputElement | undefined;
  let listEl: HTMLDivElement | undefined;
  let inputEl: HTMLTextAreaElement | undefined;
  let atBottom = true;
  let lastCount = 0;
  let hasNew = $state(false);
  let dragging = $state(false);
  let dragDepth = 0;
  let panelWidth = $state(
    clampPanelWidth(settings.values.chatWidth, CHAT_PANEL_WIDTH, window.innerWidth),
  );
  let copiedId = $state<string | null>(null);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  let jumpingId = $state<string | null>(null);
  let searchInputEl = $state<HTMLInputElement | undefined>();

  let canSend = $derived((draft.trim().length > 0 || prepared !== null) && !chat.rateLimited);
  let searchQueryEntered = $derived(chat.searchQuery.trim().length > 0);
  let searchQueryValid = $derived(normalizeSearchQuery(chat.searchQuery) !== null);
  let searchStatus = $derived(
    !chat.searchOpen
      ? ""
      : chat.searchLoading
        ? ru.chat.searchLoading
        : chat.searchError
          ? chat.searchError
          : chat.searchResults.length > 0
            ? ru.chat.searchResults(chat.searchResults.length)
            : searchQueryValid
              ? ru.chat.searchEmpty
              : "",
  );

  onMount(() => {
    scrollToBottom();
    inputEl?.focus();

    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (lightbox) {
        lightbox = null;
        event.preventDefault();
        return;
      }
      if (emojiOpen) {
        emojiOpen = false;
        event.preventDefault();
        return;
      }
      if (chat.searchOpen) {
        chat.closeSearch();
        event.preventDefault();
        return;
      }
      if (chat.pinsOpen) {
        chat.pinsOpen = false;
        event.preventDefault();
        return;
      }
      event.preventDefault();
      chat.closePanel();
    };
    window.addEventListener("keydown", onKeydown);

    const onPointerDown = (event: PointerEvent) => {
      if (!chat.pinsOpen) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("[data-pin-popover], [data-pin-toggle]")) return;
      chat.pinsOpen = false;
    };
    window.addEventListener("pointerdown", onPointerDown);

    const preventFileNavigation = (event: DragEvent) => {
      if (event.dataTransfer && Array.from(event.dataTransfer.types).includes("Files")) {
        event.preventDefault();
      }
    };
    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", preventFileNavigation);
    return () => {
      window.removeEventListener("keydown", onKeydown);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", preventFileNavigation);
      if (prepared) URL.revokeObjectURL(prepared.previewUrl);
      if (copyTimer) clearTimeout(copyTimer);
      document.body.style.userSelect = "";
    };
  });

  $effect(() => {
    const count = chat.messages.length;
    if (count === lastCount) return;
    const grew = count > lastCount;
    lastCount = count;
    if (!grew || chat.highlightedId) return;

    const latest = chat.messages[count - 1];
    if (atBottom || latest?.self) {
      hasNew = false;
      void tick().then(scrollToBottom);
    } else {
      hasNew = true;
    }
  });

  $effect(() => {
    const target = chat.highlightedId;
    if (!target) return;
    hasNew = false;
    void tick().then(() => {
      if (!listEl || chat.highlightedId !== target) return;
      const node = Array.from(listEl.querySelectorAll<HTMLElement>("[data-message-id]")).find(
        (element) => element.dataset.messageId === target,
      );
      if (!node) return;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      node.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: reduced ? "auto" : "smooth",
      });
      atBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 24;
    });
  });

  function scrollToBottom(): void {
    if (!listEl) return;
    listEl.scrollTop = listEl.scrollHeight;
  }

  function setPanelWidth(next: number): void {
    panelWidth = clampPanelWidth(next, CHAT_PANEL_WIDTH, window.innerWidth);
    void settings.update({ chatWidth: panelWidth });
  }

  async function copyMessage(message: ChatMessage): Promise<void> {
    if (!message.text) return;
    try {
      await navigator.clipboard.writeText(message.text);
    } catch {
      const area = document.createElement("textarea");
      area.value = message.text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      if (!ok) return;
    }
    copiedId = message.id;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copiedId = null;
      copyTimer = undefined;
    }, 1500);
  }

  function togglePins(): void {
    chat.pinsOpen = !chat.pinsOpen;
    if (chat.pinsOpen) {
      emojiOpen = false;
      chat.closeSearch();
      void chat.loadPins();
    } else {
      chat.clearPinError();
    }
  }

  function toggleSearch(): void {
    if (chat.searchOpen) {
      chat.closeSearch();
      return;
    }
    chat.openSearch();
    chat.pinsOpen = false;
    emojiOpen = false;
    void tick().then(() => searchInputEl?.focus());
  }

  function onSearchInput(event: Event): void {
    chat.setSearchQuery((event.currentTarget as HTMLInputElement).value);
  }

  function clearSearchInput(): void {
    chat.clearSearchInput();
    void tick().then(() => searchInputEl?.focus());
  }

  async function goToSearchResult(messageId: string): Promise<void> {
    if (jumpingId) return;
    jumpingId = messageId;
    chat.clearJumpError();
    try {
      const ok = await chat.jumpToMessage(messageId);
      if (ok) chat.closeSearch();
    } finally {
      jumpingId = null;
    }
  }

  function pinPreview(pin: PinnedMessage): string {
    if (pin.text) return pin.text;
    return pin.attachmentName ? `${ru.chat.pinnedAttachment} · ${pin.attachmentName}` : "";
  }

  async function goToPin(messageId: string): Promise<void> {
    if (jumpingId) return;
    jumpingId = messageId;
    chat.clearJumpError();
    try {
      const ok = await chat.jumpToMessage(messageId);
      if (ok) {
        chat.pinsOpen = false;
        chat.clearPinError();
      }
    } finally {
      jumpingId = null;
    }
  }

  async function unpinFromList(messageId: string): Promise<void> {
    await chat.unpinMessage(messageId);
  }

  function handleScroll(): void {
    if (!listEl) return;
    atBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 24;
    if (atBottom) hasNew = false;
  }

  async function send(): Promise<void> {
    if (!canSend || sending) return;
    sending = true;
    const attachment = prepared ?? undefined;
    let ok = false;
    try {
      ok = await onsend(draft, attachment);
    } finally {
      sending = false;
    }
    if (!ok) {
      if (prepared) URL.revokeObjectURL(prepared.previewUrl);
      prepared = null;
      return;
    }
    // The chat store now owns the preview URL until the message is removed.
    draft = "";
    prepared = null;
    attachError = null;
    atBottom = true;
    hasNew = false;
    void tick().then(scrollToBottom);
  }

  async function loadOlder(): Promise<void> {
    if (!listEl) return;
    const before = listEl.scrollHeight;
    await chat.loadOlder();
    await tick();
    if (listEl) listEl.scrollTop += listEl.scrollHeight - before;
  }

  async function loadNewer(): Promise<void> {
    await chat.loadNewer();
    await tick();
    atBottom = true;
    hasNew = false;
    scrollToBottom();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void send();
  }

  function handleInput(): void {
    if (chat.error) chat.clearError();
    if (chat.jumpError) chat.clearJumpError();
    if (chat.pinError) chat.clearPinError();
  }

  function attachmentMessage(error: unknown): string {
    if (error instanceof AttachmentError) {
      if (error.code === "too-large") return ru.chat.attachTooLarge;
      if (error.code === "bad-type") return ru.chat.attachType;
      if (error.code === "too-many-pixels") return ru.chat.attachPixels;
    }
    return ru.chat.attachFailed;
  }

  async function prepareFile(file: File): Promise<void> {
    if (preparing) return;
    if (file.size > ATTACHMENT_MAX_BYTES) {
      attachError = ru.chat.attachTooLarge;
      return;
    }
    preparing = true;
    attachError = null;
    try {
      const next = await prepareAttachment(file);
      if (prepared) URL.revokeObjectURL(prepared.previewUrl);
      prepared = next;
      void tick().then(() => inputEl?.focus());
    } catch (error) {
      attachError = attachmentMessage(error);
    } finally {
      preparing = false;
    }
  }

  function onFileChange(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) void prepareFile(file);
  }

  function onPaste(event: ClipboardEvent): void {
    const file = Array.from(event.clipboardData?.files ?? []).find((item) =>
      item.type.startsWith("image/"),
    );
    if (!file) return;
    event.preventDefault();
    void prepareFile(file);
  }

  function isFileDrag(event: DragEvent): boolean {
    const transfer = event.dataTransfer;
    if (!transfer) return false;
    return (
      Array.from(transfer.types ?? []).includes("Files") ||
      (transfer.items ? Array.from(transfer.items).some((item) => item.kind === "file") : false)
    );
  }

  function onDragEnter(event: DragEvent): void {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepth += 1;
    dragging = true;
  }

  function onDragOver(event: DragEvent): void {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  }

  function onDragLeave(event: DragEvent): void {
    if (!dragging) return;
    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dragging = false;
  }

  function onDrop(event: DragEvent): void {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepth = 0;
    dragging = false;
    const file =
      Array.from(event.dataTransfer?.files ?? []).find((item) => item.type.startsWith("image/")) ??
      event.dataTransfer?.files?.[0];
    if (file) void prepareFile(file);
  }

  function removeAttachment(): void {
    if (prepared) URL.revokeObjectURL(prepared.previewUrl);
    prepared = null;
    attachError = null;
  }

  function openImage(message: ChatMessage): void {
    if (!message.attachmentUrl || !message.attachment) return;
    lightbox = {
      url: message.attachmentUrl,
      mime: message.attachment.mime,
      name: message.attachment.name,
    };
  }

  function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  }

  function chooseEmoji(entry: EmojiEntry): void {
    const element = inputEl;
    if (!element) return;
    const start = element.selectionStart ?? draft.length;
    const end = element.selectionEnd ?? start;
    const next = insertEmoji(draft, start, end, entry.char, CHAT_MAX_LENGTH);
    if (!next) return;
    draft = next.text;
    settings.update({
      emoji: { recent: pushRecent(settings.values.emoji.recent, entry.char) },
    });
    emojiOpen = false;
    void tick().then(() => {
      element.focus();
      element.setSelectionRange(next.caret, next.caret);
    });
  }

  function clearRecentEmoji(): void {
    settings.update({ emoji: { recent: [] } });
  }

  function messageName(message: ChatMessage): string {
    if (message.name) return message.name;
    if (message.self) return selfNameFor(settings.values.displayName).name;
    const peer = session.peers.find((item) => item.userId === message.userId);
    return peer?.name ?? peerNameFor(message.userId, "").name;
  }

  function messageInitials(message: ChatMessage): string {
    if (message.self) return selfNameFor(settings.values.displayName).initials;
    const peer = session.peers.find((item) => item.userId === message.userId);
    return peer?.initials ?? peerNameFor(message.userId, "").initials;
  }

  function messageAvatar(message: ChatMessage): string | null {
    if (message.self) return profile.dataUrl;
    return session.peers.find((item) => item.userId === message.userId)?.avatar ?? null;
  }

  function formatTime(at: number): string {
    const date = new Date(at);
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
</script>

<aside
  class="absolute inset-y-0 right-0 z-20 flex h-full w-[min(320px,100%)] flex-col border-l border-z-hairline bg-z-surface-1 sm:relative sm:w-[var(--chat-width)] sm:shrink-0"
  style="--chat-width: {panelWidth}px"
  aria-label={ru.chat.title}
  ondragenter={onDragEnter}
  ondragover={onDragOver}
  ondragleave={onDragLeave}
  ondrop={onDrop}
>
  <PanelResizeHandle
    width={panelWidth}
    spec={CHAT_PANEL_WIDTH}
    label={ru.chat.resize}
    onpreview={(next) => (panelWidth = next)}
    oncommit={setPanelWidth}
  />
  <span class="sr-only" aria-live="polite">{copiedId ? ru.chat.copied : ""}</span>
  {#if dragging}
    <div
      class="pointer-events-none absolute inset-0 z-30 grid place-items-center border-2 border-dashed border-z-primary bg-z-canvas/90 p-6 text-center"
    >
      <div>
        <ImagePlus size={28} class="mx-auto text-z-primary" />
        <p class="mt-3 text-[13px] font-medium leading-[1.4] text-z-ink">{ru.chat.attachDrop}</p>
      </div>
    </div>
  {/if}
  <header class="flex h-14 shrink-0 items-center gap-2 border-b border-z-hairline px-4">
    <div class="min-w-0">
      <h2 class="text-[14px] font-semibold leading-[1.4] tracking-[-0.1px] text-z-ink">
        {ru.chat.title}
      </h2>
      <p class="truncate text-[11px] leading-[1.4] text-z-ink-tertiary">{ru.chat.subtitle}</p>
    </div>
    <button
      type="button"
      data-search-toggle
      class="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-z-md transition-colors duration-[120ms] {chat.searchOpen
        ? 'bg-z-primary text-z-on-primary hover:bg-z-primary-hover'
        : 'bg-z-surface-2 text-z-ink hover:bg-z-surface-3'}"
      aria-label={chat.searchOpen ? ru.chat.searchClose : ru.chat.searchOpen}
      aria-expanded={chat.searchOpen}
      aria-controls="chat-search"
      title={ru.chat.searchOpen}
      onclick={toggleSearch}
    >
      <Search size={15} />
    </button>
    <button
      type="button"
      data-pin-toggle
      class="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-z-md transition-colors duration-[120ms] {chat.pinsOpen
        ? 'bg-z-primary text-z-on-primary hover:bg-z-primary-hover'
        : 'bg-z-surface-2 text-z-ink hover:bg-z-surface-3'}"
      aria-label={ru.chat.pinnedCount(chat.pins.length)}
      aria-expanded={chat.pinsOpen}
      aria-controls="chat-pins-popover"
      title={ru.chat.pinnedTitle}
      onclick={togglePins}
    >
      <Pin size={15} />
      {#if chat.pins.length > 0}
        <span
          class="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-z-ink px-1 font-mono text-[9px] font-semibold leading-none text-z-canvas"
          aria-hidden="true"
        >
          {chat.pins.length > 99 ? "99+" : chat.pins.length}
        </span>
      {/if}
    </button>
    <div class="hidden sm:block">
      <IconButton
        label={isPanelWide(panelWidth, CHAT_PANEL_WIDTH) ? ru.chat.collapse : ru.chat.expand}
        size="sm"
        onclick={() =>
          setPanelWidth(togglePanelWidth(panelWidth, CHAT_PANEL_WIDTH, window.innerWidth))}
      >
        {#if isPanelWide(panelWidth, CHAT_PANEL_WIDTH)}
          <Minimize2 size={15} />
        {:else}
          <Maximize2 size={15} />
        {/if}
      </IconButton>
    </div>
    <IconButton label={ru.chat.close} size="sm" onclick={() => chat.closePanel()}>
      <X size={15} />
    </IconButton>
  </header>

  {#if chat.searchOpen}
    <div
      id="chat-search"
      class="flex h-10 shrink-0 items-center gap-2 border-b border-z-hairline px-3"
      role="search"
    >
      <Search size={14} class="shrink-0 text-z-ink-tertiary" aria-hidden="true" />
      <input
        bind:this={searchInputEl}
        type="text"
        value={chat.searchQuery}
        oninput={onSearchInput}
        placeholder={ru.chat.searchPlaceholder}
        aria-label={ru.chat.searchPlaceholder}
        maxlength={200}
        autocomplete="off"
        spellcheck="false"
        class="min-w-0 flex-1 bg-transparent text-z-ink placeholder:text-z-ink-tertiary focus:outline-none"
        style="font-size: 12px"
      />
      {#if chat.searchQuery}
        <button
          type="button"
          class="grid h-6 w-6 shrink-0 place-items-center rounded-[4px] text-z-ink-tertiary transition-colors hover:bg-z-surface-3 hover:text-z-ink"
          aria-label={ru.chat.searchClear}
          title={ru.chat.searchClear}
          onclick={clearSearchInput}
        >
          <X size={13} />
        </button>
      {/if}
    </div>
  {/if}

  {#if chat.pinsOpen}
    <section
      id="chat-pins-popover"
      data-pin-popover
      class="absolute left-2 right-2 top-[60px] z-40 flex max-h-[min(60vh,380px)] flex-col overflow-hidden rounded-z-lg border border-z-hairline-strong bg-z-surface-3 sm:left-3 sm:right-auto sm:w-[300px]"
      aria-label={ru.chat.pinnedTitle}
    >
      <div class="flex h-10 shrink-0 items-center gap-1.5 border-b border-z-hairline px-3">
        <Pin size={13} class="text-z-primary" aria-hidden="true" />
        <h3 class="min-w-0 flex-1 truncate text-[12px] font-semibold leading-[1.4] text-z-ink">
          {ru.chat.pinnedTitle}
        </h3>
        <span class="shrink-0 font-mono text-[10px] text-z-ink-tertiary">{chat.pins.length}</span>
      </div>
      <div class="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {#if chat.pinsLoading && chat.pins.length === 0}
          <p
            class="flex items-center justify-center gap-2 py-6 text-[11px] text-z-ink-subtle"
            role="status"
          >
            <Loader2 size={13} class="animate-spin" />
            {ru.chat.pinnedLoading}
          </p>
        {:else if chat.pins.length === 0}
          <p class="px-2 py-6 text-center text-[11px] leading-[1.5] text-z-ink-subtle">
            {ru.chat.pinnedEmpty}
          </p>
        {:else}
          {#each chat.pins as pin (pin.messageId)}
            <article class="rounded-z-md border border-z-hairline bg-z-surface-2 p-2.5">
              <div class="flex items-baseline gap-2">
                <span class="truncate text-[11px] font-medium leading-[1.4] text-z-ink">
                  {pin.authorName}
                </span>
                <time class="shrink-0 font-mono text-[10px] leading-[1.4] text-z-ink-tertiary">
                  {formatTime(pin.at)}
                </time>
              </div>
              <p
                class="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-[12px] leading-[1.45] text-z-ink-muted"
              >
                {pinPreview(pin)}
              </p>
              {#if pin.text && pin.attachmentName}
                <p class="mt-1 truncate text-[10px] leading-[1.4] text-z-ink-tertiary">
                  {ru.chat.pinnedAttachmentLabel(pin.attachmentName)}
                </p>
              {/if}
              <div class="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  class="inline-flex h-7 items-center gap-1 rounded-z-md bg-z-primary px-2.5 text-[11px] font-medium text-z-on-primary transition-colors duration-[120ms] hover:bg-z-primary-hover disabled:opacity-50"
                  disabled={jumpingId !== null}
                  onclick={() => void goToPin(pin.messageId)}
                >
                  {#if jumpingId === pin.messageId}
                    <Loader2 size={11} class="animate-spin" />
                  {/if}
                  {ru.chat.pinnedGo}
                </button>
                <button
                  type="button"
                  class="inline-flex h-7 items-center gap-1 rounded-z-md border border-z-hairline bg-z-surface-3 px-2 text-[11px] text-z-ink-muted transition-colors duration-[120ms] hover:bg-z-surface-2 hover:text-z-ink disabled:opacity-50"
                  disabled={jumpingId !== null}
                  onclick={() => void unpinFromList(pin.messageId)}
                >
                  <PinOff size={11} />
                  {ru.chat.pinnedUnpin}
                </button>
              </div>
            </article>
          {/each}
        {/if}
      </div>
      {#if chat.pinError || chat.jumpError}
        <p
          class="shrink-0 border-t border-z-hairline px-3 py-2 text-[11px] leading-[1.4] {chat.pinError
            ? 'text-z-danger'
            : 'text-z-warning'}"
          role="alert"
        >
          {chat.pinError ?? chat.jumpError}
        </p>
      {/if}
    </section>
  {/if}

  <div class="relative min-h-0 flex-1">
    <div
      bind:this={listEl}
      class="h-full overflow-y-auto px-4 py-3"
      onscroll={handleScroll}
      aria-live="polite"
      aria-relevant="additions"
    >
      {#if chat.searchOpen}
        <div class="space-y-2" role="region" aria-label={ru.chat.searchOpen}>
          <span class="sr-only" aria-live="polite">{searchStatus}</span>
          {#if !settings.values.history.enabled}
            <p
              class="rounded-z-md border border-z-hairline bg-z-surface-2 px-3 py-2 text-[11px] leading-[1.45] text-z-ink-subtle"
            >
              {ru.chat.searchSessionOnly}
            </p>
          {/if}
          {#if searchQueryEntered && !searchQueryValid}
            <p class="px-2 py-8 text-center text-[11px] leading-[1.5] text-z-ink-subtle">
              {ru.chat.searchHint}
            </p>
          {:else if chat.searchLoading}
            <p
              class="flex items-center justify-center gap-2 py-8 text-[11px] text-z-ink-subtle"
              role="status"
            >
              <Loader2 size={13} class="animate-spin" />
              {ru.chat.searchLoading}
            </p>
          {:else if chat.searchError}
            <p
              class="rounded-z-md border border-z-hairline bg-z-surface-2 px-3 py-2 text-[11px] leading-[1.45] text-z-danger"
              role="alert"
            >
              {chat.searchError}
            </p>
          {:else if chat.searchResults.length === 0}
            <p class="px-2 py-8 text-center text-[11px] leading-[1.5] text-z-ink-subtle">
              {searchQueryValid ? ru.chat.searchEmpty : ru.chat.searchHint}
            </p>
          {:else}
            {#each chat.searchResults as result (result.id)}
              <button
                type="button"
                class="block w-full rounded-z-md border border-z-hairline bg-z-surface-2 p-2.5 text-left transition-colors duration-[120ms] hover:bg-z-surface-3 disabled:cursor-wait disabled:opacity-60"
                disabled={jumpingId !== null}
                onclick={() => void goToSearchResult(result.id)}
                aria-label={`${ru.chat.searchGo}: ${messageName(result)}`}
              >
                <span class="flex items-center gap-2">
                  <span
                    class="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[9px] font-semibold leading-none text-z-ink ring-1 ring-inset ring-white/10"
                    style="background-color: {avatarColor(result.userId)}"
                    aria-hidden="true"
                  >
                    {#if messageAvatar(result)}
                      <img
                        src={messageAvatar(result)}
                        alt=""
                        class="h-full w-full rounded-full object-cover"
                      />
                    {:else}
                      {messageInitials(result)}
                    {/if}
                  </span>
                  <span class="min-w-0 flex-1 truncate text-[11px] font-medium text-z-ink">
                    {#each splitHighlight(messageName(result), chat.searchQuery) as segment}
                      {#if segment.match}<mark
                          class="rounded-[2px] bg-z-primary/35 px-0.5 text-z-ink"
                        >
                          {segment.text}
                        </mark>{:else}{segment.text}{/if}
                    {/each}
                  </span>
                  <time class="shrink-0 font-mono text-[10px] leading-[1.4] text-z-ink-tertiary">
                    {formatTime(result.at)}
                  </time>
                </span>
                {#if result.text}
                  <span
                    class="mt-1 line-clamp-2 block whitespace-pre-wrap break-words text-[12px] leading-[1.45] text-z-ink-muted"
                  >
                    {#each buildSnippet(result.text, chat.searchQuery) as segment}
                      {#if segment.match}<mark
                          class="rounded-[2px] bg-z-primary/35 px-0.5 text-z-ink"
                        >
                          {segment.text}
                        </mark>{:else}{segment.text}{/if}
                    {/each}
                  </span>
                {/if}
                {#if result.attachment}
                  <span
                    class="mt-1 flex items-center gap-1 text-[10px] leading-[1.4] text-z-ink-tertiary"
                  >
                    <ImagePlus size={11} class="shrink-0" aria-hidden="true" />
                    <span class="truncate">
                      {#each splitHighlight(result.attachment.name, chat.searchQuery) as segment}
                        {#if segment.match}<mark
                            class="rounded-[2px] bg-z-primary/35 px-0.5 text-z-ink"
                          >
                            {segment.text}
                          </mark>{:else}{segment.text}{/if}
                      {/each}
                    </span>
                  </span>
                {/if}
              </button>
            {/each}
            {#if chat.searchHasMore}
              <div class="pt-1 text-center">
                <button
                  type="button"
                  class="rounded-full border border-z-hairline bg-z-surface-2 px-3 py-1 text-[11px] text-z-ink-muted transition-colors hover:bg-z-surface-3 disabled:cursor-wait disabled:opacity-60"
                  disabled={chat.searchLoadingMore}
                  onclick={() => void chat.loadMoreSearchResults()}
                >
                  {chat.searchLoadingMore ? ru.chat.loadingOlder : ru.chat.searchShowMore}
                </button>
              </div>
            {/if}
          {/if}
          {#if chat.jumpError}
            <p
              class="rounded-z-md border border-z-hairline bg-z-surface-2 px-3 py-2 text-[11px] leading-[1.45] text-z-warning"
              role="alert"
            >
              {chat.jumpError}
            </p>
          {/if}
        </div>
      {:else if chat.messages.length === 0}
        <div class="grid h-full place-items-center px-4 text-center">
          <div>
            <MessageCircle size={24} class="mx-auto text-z-ink-tertiary" aria-hidden="true" />
            <p class="mt-2 text-[13px] font-medium leading-[1.4] text-z-ink">
              {ru.chat.emptyTitle}
            </p>
            <p class="mt-1 text-[11px] leading-[1.5] text-z-ink-subtle">{ru.chat.emptyBody}</p>
          </div>
        </div>
      {:else}
        <div class="space-y-3">
          {#if chat.historyHasNewer}
            <div class="pb-1 text-center">
              <button
                type="button"
                class="rounded-full border border-z-hairline bg-z-surface-2 px-3 py-1 text-[11px] text-z-ink-muted transition-colors hover:bg-z-surface-3 disabled:cursor-wait disabled:opacity-60"
                disabled={chat.historyLoadingNewer}
                onclick={() => void loadNewer()}
              >
                {chat.historyLoadingNewer ? ru.chat.loadingOlder : ru.chat.backToLatest}
              </button>
            </div>
          {/if}
          {#if chat.historyHasMore}
            <div class="pb-1 text-center">
              <button
                type="button"
                class="rounded-full border border-z-hairline bg-z-surface-2 px-3 py-1 text-[11px] text-z-ink-muted transition-colors hover:bg-z-surface-3 disabled:cursor-wait disabled:opacity-60"
                disabled={chat.historyLoadingOlder}
                onclick={() => void loadOlder()}
              >
                {chat.historyLoadingOlder ? ru.chat.loadingOlder : ru.chat.loadOlder}
              </button>
            </div>
          {/if}
          {#each chat.messages as message, index (message.id)}
            {@const pinned = chat.isPinned(message.id)}
            {#if message.historical && (index === 0 || !chat.messages[index - 1]?.historical)}
              <div
                class="flex items-center gap-2 py-1 text-[10px] uppercase tracking-[0.08em] text-z-ink-tertiary"
                aria-label={ru.chat.historyDivider}
              >
                <span class="h-px flex-1 bg-z-hairline"></span>
                <span>{ru.chat.historyDivider}</span>
                <span class="h-px flex-1 bg-z-hairline"></span>
              </div>
            {/if}
            <div
              class="group flex items-end gap-2 {message.self
                ? 'justify-end'
                : 'justify-start'} {chat.highlightedId === message.id
                ? 'rounded-z-md bg-z-primary/10 ring-1 ring-z-primary/50'
                : ''}"
              data-message-id={message.id}
            >
              {#if !message.self}
                <div
                  class="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-semibold leading-none text-z-ink ring-1 ring-inset ring-white/10"
                  style="background-color: {avatarColor(message.userId)}"
                  aria-hidden="true"
                >
                  {#if messageAvatar(message)}
                    <img
                      src={messageAvatar(message)}
                      alt=""
                      class="h-full w-full rounded-full object-cover"
                    />
                  {:else}
                    {messageInitials(message)}
                  {/if}
                </div>
              {/if}

              <div class="min-w-0 max-w-[82%]">
                <div
                  class="mb-0.5 flex items-baseline gap-2 {message.self
                    ? 'justify-end'
                    : 'justify-start'}"
                >
                  <span class="truncate text-[10px] leading-[1.4] text-z-ink-tertiary">
                    {messageName(message)}
                  </span>
                  <time class="shrink-0 font-mono text-[10px] leading-[1.4] text-z-ink-tertiary">
                    {formatTime(message.at)}
                  </time>
                  <button
                    type="button"
                    class="-my-1 grid h-5 w-5 shrink-0 place-items-center rounded-[4px] transition-colors duration-[120ms] hover:bg-z-surface-3 focus-visible:opacity-100 {pinned
                      ? 'text-z-primary hover:text-z-primary-hover'
                      : 'text-z-ink-tertiary hover:text-z-ink opacity-100 sm:opacity-0 sm:group-hover:opacity-100'}"
                    aria-label={pinned ? ru.chat.unpinMessage : ru.chat.pinMessage}
                    aria-pressed={pinned}
                    title={pinned ? ru.chat.unpinMessage : ru.chat.pinMessage}
                    onclick={() => void chat.togglePin(message)}
                  >
                    {#if pinned}
                      <PinOff size={12} />
                    {:else}
                      <Pin size={12} />
                    {/if}
                  </button>
                  {#if message.text}
                    <button
                      type="button"
                      class="-my-1 grid h-5 w-5 shrink-0 place-items-center rounded-[4px] transition-colors duration-[120ms] hover:bg-z-surface-3 focus-visible:opacity-100 {copiedId ===
                      message.id
                        ? 'text-z-success'
                        : 'text-z-ink-tertiary hover:text-z-ink'} opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label={copiedId === message.id ? ru.chat.copied : ru.chat.copyMessage}
                      title={copiedId === message.id ? ru.chat.copied : ru.chat.copyMessage}
                      onclick={() => void copyMessage(message)}
                    >
                      {#if copiedId === message.id}
                        <Check size={12} />
                      {:else}
                        <Copy size={12} />
                      {/if}
                    </button>
                  {/if}
                </div>
                <div
                  class="overflow-hidden rounded-z-md border text-[13px] leading-[1.5] text-z-ink {message.self
                    ? 'border-z-primary/25 bg-z-primary/10'
                    : 'border-z-hairline bg-z-surface-2'}"
                  aria-label={ru.chat.messageFrom(messageName(message))}
                >
                  {#if message.text}
                    <p class="whitespace-pre-wrap break-words px-2.5 py-1.5">
                      <LinkText text={message.text} />
                    </p>
                  {/if}
                  {#if message.attachment}
                    {#if message.attachmentState === "ready" && message.attachmentUrl}
                      {#if message.attachment.mime === "image/gif"}
                        <div class="p-1">
                          <GifImage
                            src={message.attachmentUrl}
                            alt={message.attachment.name}
                            imageClass="max-h-[220px] max-w-full rounded-[4px] object-contain"
                            onopen={() => openImage(message)}
                          />
                        </div>
                      {:else}
                        <button
                          type="button"
                          class="block max-w-full p-1"
                          onclick={() => openImage(message)}
                          aria-label={message.attachment.name}
                          title={message.attachment.name}
                        >
                          <img
                            src={message.attachmentUrl}
                            alt={message.attachment.name}
                            loading="lazy"
                            class="max-h-[220px] max-w-full rounded-[4px] object-contain"
                          />
                        </button>
                      {/if}
                    {:else if message.attachmentState === "error"}
                      <p class="px-2.5 py-1.5 text-[11px] text-z-danger">
                        {ru.chat.attachmentError}
                      </p>
                    {:else}
                      <p
                        class="flex items-center gap-2 px-2.5 py-1.5 text-[11px] text-z-ink-subtle"
                      >
                        <Loader2 size={12} class="animate-spin" />
                        {ru.chat.attachmentLoading}
                      </p>
                    {/if}
                  {/if}
                  {#if message.self && message.attachmentTransfer}
                    <div
                      class="flex items-center gap-2 border-t border-z-hairline px-2.5 py-1.5 text-[10px]"
                    >
                      {#if message.attachmentTransfer === "sending"}
                        <span
                          class="h-1 flex-1 overflow-hidden rounded-full bg-z-surface-3"
                          role="progressbar"
                          aria-valuemin="0"
                          aria-valuemax="100"
                          aria-valuenow={message.attachmentProgress ?? 0}
                        >
                          <span
                            class="block h-full bg-z-primary transition-[width] duration-150"
                            style={`width:${message.attachmentProgress ?? 0}%`}
                          ></span>
                        </span>
                        <span class="font-mono text-z-ink-tertiary">
                          {message.attachmentProgress ?? 0}%
                        </span>
                        <button
                          type="button"
                          class="text-z-ink-subtle transition-colors hover:text-z-ink"
                          onclick={() => chat.cancelAttachmentTransfer(message.id)}
                        >
                          {ru.chat.attachCancel}
                        </button>
                      {:else}
                        <span class="flex-1 text-z-danger">
                          {message.attachmentTransfer === "canceled"
                            ? ru.chat.attachCanceled
                            : ru.chat.attachmentSendFailed}
                        </span>
                        <button
                          type="button"
                          class="flex items-center gap-1 text-z-ink-subtle transition-colors hover:text-z-ink"
                          onclick={() => onretry(message.id)}
                        >
                          <RotateCcw size={11} />
                          {ru.chat.attachRetry}
                        </button>
                      {/if}
                    </div>
                  {/if}
                </div>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </div>

    {#if hasNew}
      <button
        type="button"
        class="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-z-hairline-strong bg-z-surface-3 px-3 py-1 text-[11px] font-medium text-z-ink transition-colors duration-[120ms] hover:bg-z-surface-2"
        onclick={() => {
          atBottom = true;
          hasNew = false;
          scrollToBottom();
        }}
      >
        {ru.chat.newMessages}
      </button>
    {/if}
  </div>

  <div class="shrink-0 border-t border-z-hairline p-3">
    {#if chat.error}
      <p class="mb-2 text-[11px] leading-[1.4] text-z-danger" role="status">{chat.error}</p>
    {:else if chat.jumpError && !chat.pinsOpen && !chat.searchOpen}
      <p class="mb-2 text-[11px] leading-[1.4] text-z-warning" role="status">{chat.jumpError}</p>
    {:else if chat.pinError && !chat.pinsOpen && !chat.searchOpen}
      <p class="mb-2 text-[11px] leading-[1.4] text-z-danger" role="status">{chat.pinError}</p>
    {:else if chat.rateLimited}
      <p class="mb-2 text-[11px] leading-[1.4] text-z-warning" role="status">
        {ru.chat.rateLimited}
      </p>
    {/if}

    {#if preparing || prepared || attachError}
      <div
        class="mb-2 flex items-center gap-2 rounded-z-md border border-z-hairline bg-z-surface-2 p-1.5"
        aria-live="polite"
      >
        {#if preparing}
          <span class="grid h-12 w-12 shrink-0 place-items-center rounded-[4px] bg-z-surface-3">
            <Loader2 size={16} class="animate-spin text-z-ink-subtle" />
          </span>
          <p class="min-w-0 flex-1 text-[11px] text-z-ink-subtle">{ru.chat.attachPreparing}</p>
        {:else if prepared}
          <img
            src={prepared.previewUrl}
            alt=""
            class="h-12 w-12 shrink-0 rounded-[4px] object-cover"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate text-[12px] font-medium text-z-ink">{prepared.meta.name}</p>
            <p class="text-[10px] text-z-ink-tertiary">
              {prepared.meta.width}×{prepared.meta.height} · {formatSize(prepared.meta.size)}
            </p>
          </div>
          <IconButton label={ru.chat.attachRemove} size="sm" onclick={removeAttachment}>
            <X size={15} />
          </IconButton>
        {:else if attachError}
          <p class="min-w-0 flex-1 text-[11px] leading-[1.4] text-z-danger" role="alert">
            {attachError}
          </p>
          <IconButton label={ru.chat.attachRemove} size="sm" onclick={() => (attachError = null)}>
            <X size={15} />
          </IconButton>
        {/if}
      </div>
    {/if}

    <input
      bind:this={fileInput}
      type="file"
      accept="image/png,image/jpeg,image/webp,image/gif"
      class="hidden"
      onchange={onFileChange}
    />

    <div class="flex items-end gap-2">
      <IconButton label={ru.chat.attach} disabled={preparing} onclick={() => fileInput?.click()}>
        <ImagePlus size={17} />
      </IconButton>
      <div class="relative shrink-0" data-emoji-toggle>
        <IconButton
          label={ru.emoji.open}
          active={emojiOpen}
          onclick={() => {
            emojiOpen = !emojiOpen;
            if (emojiOpen) {
              chat.pinsOpen = false;
              chat.closeSearch();
            }
          }}
        >
          <Smile size={17} />
        </IconButton>
        {#if emojiOpen}
          <EmojiPicker
            onselect={chooseEmoji}
            onclose={() => (emojiOpen = false)}
            onclear={clearRecentEmoji}
            recent={settings.values.emoji.recent}
          />
        {/if}
      </div>
      <textarea
        bind:this={inputEl}
        bind:value={draft}
        maxlength={CHAT_MAX_LENGTH}
        rows="2"
        placeholder={ru.chat.placeholder}
        aria-label={ru.chat.placeholder}
        class="min-h-10 flex-1 resize-none rounded-z-md border border-z-hairline bg-z-surface-2 px-3 py-2 text-[13px] leading-[1.5] text-z-ink placeholder:text-z-ink-tertiary focus:border-z-primary focus-visible:border-z-primary"
        style="outline: none;"
        onkeydown={handleKeydown}
        oninput={handleInput}
        onpaste={onPaste}></textarea>
      <IconButton label={ru.chat.send} disabled={!canSend || sending} onclick={() => void send()}>
        <Send size={17} />
      </IconButton>
    </div>
    <p class="mt-1.5 text-[10px] leading-[1.4] text-z-ink-tertiary">{ru.chat.hint}</p>
  </div>

  {#if lightbox}
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-z-canvas/95 p-6"
      role="dialog"
      aria-modal="true"
      aria-label={ru.chat.lightboxClose}
      tabindex="-1"
    >
      <button
        type="button"
        class="absolute inset-0 cursor-default"
        aria-label={ru.chat.lightboxClose}
        onclick={() => (lightbox = null)}
      ></button>
      <button
        type="button"
        class="absolute right-4 top-4 z-20 grid h-9 w-9 place-items-center rounded-full bg-z-surface-2 text-z-ink ring-1 ring-z-hairline-strong transition-colors duration-[120ms] hover:bg-z-surface-3"
        aria-label={ru.chat.lightboxClose}
        onclick={() => (lightbox = null)}
      >
        <X size={18} />
      </button>
      {#if lightbox.mime === "image/gif"}
        <div class="relative z-10 max-h-full max-w-full">
          <GifImage
            src={lightbox.url}
            alt={lightbox.name}
            imageClass="max-h-full max-w-full object-contain"
          />
        </div>
      {:else}
        <img
          src={lightbox.url}
          alt={lightbox.name}
          class="relative z-10 max-h-full max-w-full object-contain"
        />
      {/if}
    </div>
  {/if}
</aside>
