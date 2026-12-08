<script lang="ts">
  import { db, createRecord, deleteRecord, updateRecord, type Exercise } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { formatKg, lastSetFor } from '../lib/workouts';

  const exercises = live(
    () => undefined,
    async () => {
      const list = (await db.exercises.orderBy('name').toArray()).filter((e) => !e.deleted);
      return Promise.all(list.map(async (e) => ({ ...e, last: await lastSetFor(e.id) })));
    },
    [] as (Exercise & { last?: { weight: number; reps: number } })[],
  );

  let name = $state('');
  let group = $state('');
  let editing = $state<string | null>(null);
  let editName = $state('');
  let editGroup = $state('');

  async function add() {
    if (!name.trim()) return;
    await createRecord('exercises', { name: name.trim(), muscle_group: group.trim() });
    name = '';
    group = '';
  }

  function edit(e: Exercise) {
    editing = e.id;
    editName = e.name;
    editGroup = e.muscle_group;
  }

  async function save() {
    if (editing && editName.trim()) {
      await updateRecord('exercises', editing, { name: editName.trim(), muscle_group: editGroup.trim() });
    }
    editing = null;
  }
</script>

<h2>Esercizi</h2>
<form class="card" onsubmit={(e) => { e.preventDefault(); add(); }}>
  <input placeholder="Nome (es. Squat)" bind:value={name} />
  <input placeholder="Gruppo muscolare (opzionale)" bind:value={group} class="mt" />
  <button class="primary big mt" disabled={!name.trim()}>Aggiungi esercizio</button>
</form>

<ul class="list">
  {#each exercises.current as e (e.id)}
    <li class="card">
      {#if editing === e.id}
        <input bind:value={editName} />
        <input bind:value={editGroup} placeholder="Gruppo muscolare" class="mt" />
        <div class="row mt">
          <button class="primary" onclick={save}>Salva</button>
          <button onclick={() => (editing = null)}>Annulla</button>
          <button class="danger" onclick={() => { deleteRecord('exercises', e.id); editing = null; }}>Elimina</button>
        </div>
      {:else}
        <button class="item row between" onclick={() => edit(e)}>
          <span>
            {e.name}
            {#if e.muscle_group}<span class="muted"> · {e.muscle_group}</span>{/if}
          </span>
          <span class="muted">{e.last ? `${formatKg(e.last.weight)} kg × ${e.last.reps}` : ''}</span>
        </button>
      {/if}
    </li>
  {:else}
    <p class="muted">Nessun esercizio. Puoi crearli anche durante l'allenamento.</p>
  {/each}
</ul>

<style>
  .mt { margin-top: 8px; }
  .item { width: 100%; border: none; background: none; padding: 0; min-height: 32px; text-align: left; }
</style>
