<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { go } from '../lib/router.svelte';
  import { activeWorkout, duration, formatDate, setsOf, startWorkout } from '../lib/workouts';
  import WorkoutRow from './WorkoutRow.svelte';

  const active = live(() => undefined, () => activeWorkout(), undefined);
  const recent = live(
    () => undefined,
    async () => {
      const ws = await db.workouts.orderBy('started_at').reverse().toArray();
      return ws.filter((w) => !w.deleted && w.ended_at).slice(0, 3);
    },
    [],
  );
  const activeSets = live(
    () => active.current?.id,
    (id) => (id ? setsOf(id) : []),
    [],
  );

  async function start() {
    go(`/workout/${await startWorkout()}`);
  }
</script>

{#if active.current}
  <div class="card">
    <div class="muted">Allenamento in corso · {formatDate(active.current.started_at)}</div>
    <p>{duration(active.current)} · {activeSets.current.length} serie</p>
    <button class="primary big" onclick={() => go(`/workout/${active.current!.id}`)}>
      Riprendi allenamento
    </button>
  </div>
{:else}
  <div class="card">
    <button class="primary big" onclick={start}>Inizia allenamento</button>
  </div>
{/if}

<h2>Ultimi allenamenti</h2>
{#if recent.current.length === 0}
  <p class="muted">Ancora nessun allenamento concluso.</p>
{:else}
  <ul class="list">
    {#each recent.current as w (w.id)}
      <WorkoutRow workout={w} />
    {/each}
  </ul>
  <a href="#/history">Vedi tutto lo storico</a>
{/if}
