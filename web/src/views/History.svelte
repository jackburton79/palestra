<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import WorkoutRow from './WorkoutRow.svelte';

  const workouts = live(
    () => undefined,
    async () => (await db.workouts.orderBy('started_at').reverse().toArray()).filter((w) => !w.deleted),
    [],
  );
</script>

<h2>Storico</h2>
{#if workouts.current.length === 0}
  <p class="muted">Nessun allenamento registrato.</p>
{:else}
  <ul class="list">
    {#each workouts.current as w (w.id)}
      <WorkoutRow workout={w} />
    {/each}
  </ul>
{/if}
