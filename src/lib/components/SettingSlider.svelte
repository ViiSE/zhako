<script lang="ts">
  let {
    label,
    value,
    min = 0,
    max = 100,
    step = 1,
    unit = "%",
    disabled = false,
    oninput,
  }: {
    label: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    disabled?: boolean;
    oninput: (value: number) => void;
  } = $props();
</script>

<div>
  <div class="mb-2 flex items-center justify-between gap-3">
    <span class="text-[12px] tracking-[0.1px] text-z-ink-muted">{label}</span>
    <span class="font-mono text-[11px] text-z-ink-subtle">{value}{unit}</span>
  </div>
  <input
    type="range"
    {min}
    {max}
    {step}
    {disabled}
    {value}
    aria-label={label}
    oninput={(event) => oninput(Number((event.currentTarget as HTMLInputElement).value))}
    class="h-1.5 w-full cursor-pointer accent-z-primary disabled:cursor-not-allowed disabled:opacity-40"
  />
</div>
