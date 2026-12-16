<script lang="ts">
  import { onDestroy } from "svelte";
  import { MAX_NAME_LENGTH, normalizeDisplayName } from "../rtc/name";
  import { settings } from "../stores/settings.svelte";
  import { ru } from "../i18n/ru";
  import { placeholderName } from "../i18n/names";

  let { id = "display-name", disabled = false }: { id?: string; disabled?: boolean } = $props();

  let draft = $state("");
  let dirty = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Settings load asynchronously; mirror the saved name until the user types.
  $effect(() => {
    const saved = settings.values.displayName;
    if (!dirty) draft = saved;
  });

  function save(): void {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    const next = normalizeDisplayName(draft);
    if (next !== settings.values.displayName) void settings.update({ displayName: next });
  }

  function commit(): void {
    save();
    dirty = false;
    draft = normalizeDisplayName(draft);
  }

  function handleInput(event: Event): void {
    draft = (event.currentTarget as HTMLInputElement).value;
    dirty = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(save, 500);
  }

  /** Saves immediately, e.g. when the join form is submitted. */
  export function flush(): string {
    commit();
    return normalizeDisplayName(draft);
  }

  onDestroy(() => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  });
</script>

<div>
  <label for={id} class="mb-2 block text-[12px] leading-[1.4] tracking-[0.1px] text-z-ink-muted">
    {ru.name.label}
  </label>
  <input
    {id}
    type="text"
    value={draft}
    oninput={handleInput}
    onblur={commit}
    {disabled}
    maxlength={MAX_NAME_LENGTH}
    placeholder={ru.name.placeholder(placeholderName)}
    autocomplete="nickname"
    spellcheck="false"
    aria-describedby="{id}-hint"
    class="h-10 w-full rounded-z-md border border-z-hairline bg-z-canvas px-3 text-[14px] text-z-ink placeholder:text-z-ink-tertiary focus:border-z-hairline-strong focus:outline-2 focus:outline-offset-2 focus:outline-z-primary disabled:cursor-not-allowed disabled:opacity-50"
  />
  <p id="{id}-hint" class="mt-1.5 text-[12px] leading-[1.4] text-z-ink-tertiary">
    {ru.name.hint}
  </p>
</div>
