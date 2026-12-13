<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { AlertCircle } from "@lucide/svelte";
  import { session } from "../stores/session.svelte";
  import { formatRoomCode, isValidRoomCode, normalizeRoomCode } from "../room-code";
  import { ru } from "../i18n/ru";
  import NameInput from "./NameInput.svelte";
  import ZhakoLogo from "./ZhakoLogo.svelte";

  let { onjoin, oncreate }: { onjoin: (code: string) => void; oncreate: () => void } = $props();

  let code = $state(session.roomCode);
  let inputEl = $state<HTMLInputElement>();
  let nameInput = $state<NameInput>();
  let formatted = $derived(formatRoomCode(code));
  let valid = $derived(isValidRoomCode(code));
  let joining = $derived(session.state === "joining");

  onMount(() => {
    inputEl?.focus();
  });

  // A failed join leaves the message on screen; return focus to the field so
  // the user can correct the code immediately.
  $effect(() => {
    if (session.error) inputEl?.focus();
  });

  // A deep link or restored last room updates the shared store; mirror it into
  // the local field without clobbering what the user is typing.
  $effect(() => {
    const incoming = session.roomCode;
    untrack(() => {
      if (incoming && incoming !== code) code = incoming;
    });
  });

  function handleInput(event: Event) {
    // Typing is an explicit retry: drop the previous failure immediately.
    session.reset();
    code = normalizeRoomCode((event.currentTarget as HTMLInputElement).value);
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!valid || joining) return;
    nameInput?.flush();
    onjoin(code);
  }

  function create() {
    nameInput?.flush();
    oncreate();
  }
</script>

<main class="grid min-h-dvh place-items-center px-6 py-8">
  <section class="w-full max-w-[420px]">
    <div class="flex items-center gap-2.5">
      <ZhakoLogo size={32} />
      <p class="text-[20px] font-semibold leading-[1.3] tracking-[-0.2px] text-z-ink">
        {ru.app.name}
      </p>
    </div>

    <h1 class="mt-8 text-[20px] font-semibold leading-[1.3] tracking-[-0.2px] text-z-ink">
      {ru.join.title}
    </h1>
    <p class="mt-2 text-[14px] leading-[1.5] text-z-ink-subtle">
      {ru.join.subtitle}
    </p>

    <form class="mt-8 space-y-3" onsubmit={submit} aria-busy={joining}>
      <NameInput bind:this={nameInput} id="display-name" disabled={joining} />

      <div>
        <label
          for="room-code"
          class="mb-2 block text-[12px] leading-[1.4] tracking-[0.1px] text-z-ink-muted"
        >
          {ru.join.codeLabel}
        </label>
        <input
          id="room-code"
          bind:this={inputEl}
          value={formatted}
          oninput={handleInput}
          disabled={joining}
          placeholder={ru.join.codePlaceholder}
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          aria-describedby="room-code-hint"
          aria-invalid={session.error ? "true" : undefined}
          class="h-12 w-full rounded-z-md border bg-z-canvas px-3 font-mono text-[16px] font-medium tracking-[0.5px] text-z-ink uppercase placeholder:text-z-ink-tertiary focus:border-z-hairline-strong focus:outline-2 focus:outline-offset-2 focus:outline-z-primary {session.error
            ? 'border-z-danger'
            : 'border-z-hairline'}"
        />
      </div>

      <button
        type="submit"
        disabled={!valid || joining}
        class="flex h-10 w-full items-center justify-center gap-2 rounded-z-md bg-z-primary px-3.5 text-[14px] font-medium leading-[1.2] text-z-on-primary transition-colors duration-[120ms] hover:bg-z-primary-hover active:bg-z-primary-active disabled:opacity-40"
      >
        {#if joining}
          <span
            class="h-4 w-4 animate-spin rounded-full border-2 border-z-on-primary/30 border-t-z-on-primary"
            aria-hidden="true"
          ></span>
          {ru.join.joining}
        {:else}
          {ru.join.enter}
        {/if}
      </button>

      <button
        type="button"
        disabled={joining}
        onclick={create}
        class="h-10 w-full rounded-z-md px-3.5 text-[14px] font-medium leading-[1.2] text-z-ink-subtle transition-colors duration-[120ms] hover:bg-z-surface-2 hover:text-z-ink disabled:opacity-40"
      >
        {ru.join.create}
      </button>
    </form>

    <p class="mt-3 text-[12px] leading-[1.4] tracking-[0.1px] text-z-ink-subtle">
      {ru.join.createHint}
    </p>

    <div class="mt-3 min-h-5">
      {#if session.error}
        <p
          id="room-code-hint"
          class="flex items-start gap-1.5 text-[12px] leading-[1.4] text-z-danger"
          role="alert"
        >
          <AlertCircle size={14} class="mt-0.5 shrink-0" aria-hidden="true" />
          {session.error}
        </p>
      {:else}
        <p id="room-code-hint" class="text-[12px] leading-[1.4] tracking-[0.1px] text-z-ink-subtle">
          {#if code.length > 0 && !valid}
            {ru.join.codeHintInvalid}
          {:else}
            {ru.join.codeHintPaste}
          {/if}
        </p>
      {/if}
    </div>

    <p class="mt-10 text-[12px] leading-[1.4] tracking-[0.1px] text-z-ink-tertiary">
      {ru.app.tagline}
    </p>
  </section>
</main>
