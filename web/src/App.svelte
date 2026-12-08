<script lang="ts">
  import { router } from './lib/router.svelte';
  import Home from './views/Home.svelte';
  import WorkoutView from './views/Workout.svelte';
  import History from './views/History.svelte';
  import Exercises from './views/Exercises.svelte';
  import Settings from './views/Settings.svelte';
  import SyncBadge from './views/SyncBadge.svelte';

  const tabs = [
    { page: 'home', href: '#/', label: 'Oggi' },
    { page: 'history', href: '#/history', label: 'Storico' },
    { page: 'exercises', href: '#/exercises', label: 'Esercizi' },
    { page: 'settings', href: '#/settings', label: 'Account' },
  ];
  const active = $derived(router.page === 'workout' ? 'history' : router.page);
</script>

<header>
  <h1>Palestra</h1>
  <SyncBadge />
</header>

<main>
  {#if router.page === 'workout'}
    {#key router.param}
      <WorkoutView id={router.param} />
    {/key}
  {:else if router.page === 'history'}
    <History />
  {:else if router.page === 'exercises'}
    <Exercises />
  {:else if router.page === 'settings'}
    <Settings />
  {:else}
    <Home />
  {/if}
</main>

<nav>
  {#each tabs as t}
    <a href={t.href} class:on={active === t.page}>{t.label}</a>
  {/each}
</nav>
