<script lang="ts">
  import { onDestroy } from 'svelte';
  import { db, createRecord, deleteRecord, updateRecord, type Exercise } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { go } from '../lib/router.svelte';
  import {
    addSet, deleteWorkout, duration, finishWorkout, formatDate, formatKg, lastSetFor, setsOf, volume,
  } from '../lib/workouts';
  import Stepper from './Stepper.svelte';

  let { id }: { id: string } = $props();

  const workout = live(() => id, (id) => db.workouts.get(id), undefined);
  const sets = live(() => id, (id) => setsOf(id), []);
  const exercises = live(
    () => undefined,
    async () => (await db.exercises.orderBy('name').toArray()).filter((e) => !e.deleted),
    [] as Exercise[],
  );

  const exName = $derived(new Map(exercises.current.map((e) => [e.id, e.name])));
  const groups = $derived.by(() => {
    const m = new Map<string, typeof sets.current>();
    for (const s of sets.current) {
      if (!m.has(s.exercise)) m.set(s.exercise, []);
      m.get(s.exercise)!.push(s);
    }
    return [...m.entries()];
  });

  let now = $state(Date.now());
  const tick = setInterval(() => (now = Date.now()), 15_000);
  onDestroy(() => clearInterval(tick));

  let exercise = $state('');
  let newName = $state('');
  let weight = $state(20);
  let reps = $state(8);
  let notes = $state<string | null>(null);
  let confirmDelete = $state(false);
  let saving = $state(false);

  // Alla prima apertura seleziona l'ultimo esercizio usato in questo allenamento.
  $effect(() => {
    if (!exercise && sets.current.length) choose(sets.current[sets.current.length - 1].exercise);
  });

  async function choose(exId: string) {
    exercise = exId;
    if (!exId || exId === '__new') return;
    const last = await lastSetFor(exId);
    if (last) {
      weight = last.weight;
      reps = last.reps;
    }
  }

  async function add() {
    saving = true;
    try {
      let exId = exercise;
      if (exId === '__new') {
        const name = newName.trim();
        if (!name) return;
        const existing = exercises.current.find((e) => e.name.toLowerCase() === name.toLowerCase());
        exId = existing?.id ?? (await createRecord('exercises', { name, muscle_group: '' }));
        exercise = exId;
        newName = '';
      }
      if (!exId) return;
      await addSet(id, exId, Number(weight) || 0, Math.round(Number(reps) || 0));
    } finally {
      saving = false;
    }
  }

  async function finish() {
    await finishWorkout(id);
    go('/');
  }

  async function remove() {
    await deleteWorkout(id);
    go('/history');
  }

  function saveNotes() {
    if (notes !== null && workout.current && notes !== workout.current.notes) {
      updateRecord('workouts', id, { notes });
    }
  }
</script>

{#if workout.current === undefined}
  <p class="muted">Caricamento…</p>
{:else if workout.current.deleted}
  <p class="muted">Allenamento eliminato. <a href="#/history">Torna allo storico</a></p>
{:else}
  {@const w = workout.current}
  <div class="row between">
    <h2>{formatDate(w.started_at)}</h2>
    <span class="muted">{duration(w, now)}{w.ended_at ? '' : ' · in corso'}</span>
  </div>
  <div class="muted">{sets.current.length} serie · volume {formatKg(volume(sets.current))} kg</div>

  {#each groups as [exId, list] (exId)}
    <div class="card">
      <div class="row between">
        <strong>{exName.get(exId) ?? 'Esercizio sconosciuto'}</strong>
        <button class="icon" onclick={() => choose(exId)} aria-label="Altra serie">＋</button>
      </div>
      <ol class="sets">
        {#each list as s (s.id)}
          <li class="row between">
            <span>{formatKg(s.weight)} kg × {s.reps}</span>
            <button class="icon" onclick={() => deleteRecord('sets', s.id)} aria-label="Elimina serie">✕</button>
          </li>
        {/each}
      </ol>
    </div>
  {/each}

  <div class="card add">
    <label for="ex">Esercizio</label>
    <select id="ex" value={exercise} onchange={(e) => choose(e.currentTarget.value)}>
      <option value="" disabled>Scegli…</option>
      {#each exercises.current as e (e.id)}
        <option value={e.id}>{e.name}</option>
      {/each}
      <option value="__new">+ Nuovo esercizio…</option>
    </select>
    {#if exercise === '__new'}
      <input placeholder="Nome esercizio (es. Panca piana)" bind:value={newName} />
    {/if}
    <div class="row steppers">
      <Stepper label="Peso" unit="kg" step={2.5} bind:value={weight} />
      <Stepper label="Ripetizioni" bind:value={reps} />
    </div>
    <button
      class="primary big"
      onclick={add}
      disabled={saving || !exercise || (exercise === '__new' && !newName.trim())}
    >
      Aggiungi serie
    </button>
  </div>

  <label for="notes">Note</label>
  <textarea id="notes" rows="2" value={notes ?? w.notes} oninput={(e) => (notes = e.currentTarget.value)} onblur={saveNotes}></textarea>

  <div class="actions">
    {#if !w.ended_at}
      <button class="big" onclick={finish}>Termina allenamento</button>
    {:else if confirmDelete}
      <button class="big danger" onclick={remove}>Conferma: elimina allenamento</button>
      <button class="big" onclick={() => (confirmDelete = false)}>Annulla</button>
    {:else}
      <button class="big danger" onclick={() => (confirmDelete = true)}>Elimina allenamento</button>
    {/if}
  </div>
{/if}

<style>
  .sets { margin: 6px 0 0; padding-left: 20px; }
  .sets li { min-height: 40px; }
  .steppers { margin: 12px 0; align-items: flex-start; }
  .add { border-color: var(--accent); }
  .add input { margin-top: 8px; }
  .actions { display: grid; gap: 10px; margin-top: 20px; }
</style>
