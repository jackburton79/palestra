<script lang="ts">
  import type { Workout } from '../lib/db';
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { duration, formatDate, formatKg, setsOf, volume } from '../lib/workouts';

  let { workout }: { workout: Workout } = $props();

  const info = live(
    () => workout.id,
    async (id) => {
      const sets = await setsOf(id);
      const exIds = [...new Set(sets.map((s) => s.exercise))];
      const exs = await db.exercises.bulkGet(exIds);
      return { n: sets.length, vol: volume(sets), names: exs.map((e) => e?.name ?? '?') };
    },
    { n: 0, vol: 0, names: [] as string[] },
  );
</script>

<li>
  <a class="card row between" href="#/workout/{workout.id}">
    <div>
      <div>{formatDate(workout.started_at)}</div>
      <div class="muted">{info.current.names.join(', ') || 'Nessun esercizio'}</div>
    </div>
    <div class="right muted">
      <div>{duration(workout)}</div>
      <div>{info.current.n} serie · {formatKg(info.current.vol)} kg</div>
    </div>
  </a>
</li>

<style>
  a.card { color: inherit; text-decoration: none; }
  .right { text-align: right; white-space: nowrap; }
</style>
