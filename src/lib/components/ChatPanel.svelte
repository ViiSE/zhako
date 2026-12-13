<script lang="ts">
  import { onMount, tick } from "svelte";
  import { MessageCircle, Send, Smile, X } from "@lucide/svelte";
  import { CHAT_MAX_LENGTH, type ChatMessage } from "../rtc/chat";
  import { avatarColor } from "../rtc/avatar";
  import { peerNameFor, selfNameFor } from "../rtc/name";
  import { chat } from "../stores/chat.svelte";
  import { session } from "../stores/session.svelte";
  import { settings } from "../stores/settings.svelte";
  import { profile } from "../stores/profile.svelte";
  import { ru } from "../i18n/ru";
  import IconButton from "./IconButton.svelte";
  import EmojiPicker from "./EmojiPicker.svelte";
  import LinkText from "./LinkText.svelte";
  import { insertEmoji, pushRecent } from "../chat/emoji";
  import type { EmojiEntry } from "../chat/emoji-data";

  let { onsend }: { onsend: (text: string) => boolean } = $props();

  let draft = $state("");
  let emojiOpen = $state(false);
  let listEl: HTMLDivElement | undefined;
  let inputEl: HTMLTextAreaElement | undefined;
  let atBottom = true;
  let lastCount = 0;
  let hasNew = $state(false);

  let canSend = $derived(draft.trim().length > 0 && !chat.rateLimited);

  onMount(() => {
    scrollToBottom();
    inputEl?.focus();

    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (emojiOpen) {
        emojiOpen = false;
        event.preventDefault();
        return;
      }
      event.preventDefault();
      chat.closePanel();
    };
    window.addEventListener("keydown", onKeydown);
    return () => window.removeEventListener("keydown", onKeydown);
  });

  $effect(() => {
    const count = chat.messages.length;
    if (count === lastCount) return;
    const grew = count > lastCount;
    lastCount = count;
    if (!grew) return;

    const latest = chat.messages[count - 1];
    if (atBottom || latest?.self) {
      hasNew = false;
      void tick().then(scrollToBottom);
    } else {
      hasNew = true;
    }
  });

  function scrollToBottom(): void {
    if (!listEl) return;
    listEl.scrollTop = listEl.scrollHeight;
  }

  function handleScroll(): void {
    if (!listEl) return;
    atBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 24;
    if (atBottom) hasNew = false;
  }

  function send(): void {
    if (!canSend) return;
    if (!onsend(draft)) return;
    draft = "";
    atBottom = true;
    hasNew = false;
    void tick().then(scrollToBottom);
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    send();
  }

  function handleInput(): void {
    if (chat.error) chat.clearError();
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
  class="absolute inset-y-0 right-0 z-20 flex h-full w-[min(320px,100%)] flex-col border-l border-z-hairline bg-z-surface-1 sm:static sm:w-[300px] sm:shrink-0"
  aria-label={ru.chat.title}
>
  <header class="flex h-14 shrink-0 items-center gap-2 border-b border-z-hairline px-4">
    <div class="min-w-0">
      <h2 class="text-[14px] font-semibold leading-[1.4] tracking-[-0.1px] text-z-ink">
        {ru.chat.title}
      </h2>
      <p class="truncate text-[11px] leading-[1.4] text-z-ink-tertiary">{ru.chat.subtitle}</p>
    </div>
    <IconButton label={ru.chat.close} size="sm" onclick={() => chat.closePanel()}>
      <X size={15} />
    </IconButton>
  </header>

  <div class="relative min-h-0 flex-1">
    <div
      bind:this={listEl}
      class="h-full overflow-y-auto px-4 py-3"
      onscroll={handleScroll}
      aria-live="polite"
      aria-relevant="additions"
    >
      {#if chat.messages.length === 0}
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
          {#each chat.messages as message (message.id)}
            <div class="flex items-end gap-2 {message.self ? 'justify-end' : 'justify-start'}">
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
                </div>
                <p
                  class="whitespace-pre-wrap break-words rounded-z-md border px-2.5 py-1.5 text-[13px] leading-[1.5] text-z-ink {message.self
                    ? 'border-z-primary/25 bg-z-primary/10'
                    : 'border-z-hairline bg-z-surface-2'}"
                  aria-label={ru.chat.messageFrom(messageName(message))}
                >
                  <LinkText text={message.text} />
                </p>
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
    {:else if chat.rateLimited}
      <p class="mb-2 text-[11px] leading-[1.4] text-z-warning" role="status">
        {ru.chat.rateLimited}
      </p>
    {/if}

    <div class="flex items-end gap-2">
      <div class="relative shrink-0" data-emoji-toggle>
        <IconButton
          label={ru.emoji.open}
          active={emojiOpen}
          onclick={() => (emojiOpen = !emojiOpen)}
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
        oninput={handleInput}></textarea>
      <IconButton label={ru.chat.send} disabled={!canSend} onclick={send}>
        <Send size={17} />
      </IconButton>
    </div>
    <p class="mt-1.5 text-[10px] leading-[1.4] text-z-ink-tertiary">{ru.chat.hint}</p>
  </div>
</aside>
