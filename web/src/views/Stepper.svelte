<script lang="ts">
  let {
    value = $bindable(0),
    step = 1,
    min = 0,
    label,
    unit = '',
  }: { value: number; step?: number; min?: number; label: string; unit?: string } = $props();

  function add(d: number) {
    value = Math.max(min, Math.round((value + d) * 100) / 100);
  }
</script>

<div class="stepper">
  <span class="lbl">{label}</span>
  <div class="row">
    <button type="button" onclick={() => add(-step)} aria-label="Diminuisci {label}">−</button>
    <input type="number" inputmode="decimal" step="any" {min} bind:value aria-label={label} />
    <button type="button" onclick={() => add(step)} aria-label="Aumenta {label}">+</button>
  </div>
  {#if unit}<span class="lbl">{unit}</span>{/if}
</div>

<style>
  .stepper { flex: 1; text-align: center; }
  .lbl { font-size: 0.8rem; color: var(--muted); }
  .row { gap: 4px; margin: 4px 0; }
  button { min-width: 48px; font-size: 1.3rem; padding: 0; }
  input { text-align: center; font-size: 1.3rem; padding: 8px 2px; min-width: 0; }
</style>
