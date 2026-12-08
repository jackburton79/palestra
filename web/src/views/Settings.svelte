<script lang="ts">
  import { getServerUrl } from '../lib/pb';
  import { sync } from '../lib/sync.svelte';

  let server = $state(getServerUrl());
  let email = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  async function login(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    busy = true;
    try {
      if (server.trim().replace(/\/+$/, '') !== getServerUrl()) sync.changeServer(server);
      await sync.login(email.trim(), password);
      password = '';
    } catch (err: any) {
      error = err?.status === 400 ? 'Email o password errate' : `Accesso non riuscito: ${err?.message ?? err}`;
    } finally {
      busy = false;
    }
  }

  const last = $derived(sync.lastSync ? new Date(sync.lastSync).toLocaleString('it-IT') : 'mai');
</script>

<h2>Account e sincronizzazione</h2>

<div class="card">
  <div class="muted">Stato: {sync.status} · ultima sync: {last} · modifiche da inviare: {sync.pending}</div>
  {#if sync.error}<p class="error">{sync.error}</p>{/if}
  {#if sync.user}
    <p>Connesso come <strong>{sync.user}</strong></p>
    <p class="muted">Server: {getServerUrl()}</p>
    <div class="row">
      <button class="primary" onclick={() => sync.run()} disabled={sync.status === 'syncing'}>Sincronizza ora</button>
      <button onclick={() => sync.logout()}>Esci</button>
    </div>
  {/if}
</div>

{#if !sync.user}
  <form class="card" onsubmit={login}>
    <p class="muted">L'app funziona anche senza account: i dati restano sul telefono. Accedi per salvarli sul server e usarli da più dispositivi.</p>
    <label for="srv">Server PocketBase</label>
    <input id="srv" type="url" bind:value={server} autocomplete="url" />
    <label for="em">Email</label>
    <input id="em" type="email" bind:value={email} autocomplete="username" required />
    <label for="pw">Password</label>
    <input id="pw" type="password" bind:value={password} autocomplete="current-password" required />
    {#if error}<p class="error">{error}</p>{/if}
    <button class="primary big" style="margin-top:12px" disabled={busy}>Accedi</button>
  </form>
{/if}
