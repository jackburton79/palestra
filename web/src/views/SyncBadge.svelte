<script lang="ts">
  import { sync } from '../lib/sync.svelte';

  const label = $derived.by(() => {
    switch (sync.status) {
      case 'syncing': return 'Sincronizzo…';
      case 'offline': return sync.pending ? `Offline · ${sync.pending} da inviare` : 'Offline';
      case 'loggedout': return sync.pending ? `Solo locale · ${sync.pending}` : 'Solo locale';
      case 'error': return 'Errore sync';
      default: return sync.pending ? `${sync.pending} da inviare` : 'Sincronizzato';
    }
  });
</script>

<a href="#/settings" class="badge {sync.status}">{label}</a>

<style>
  .badge {
    font-size: 0.8rem; padding: 4px 10px; border-radius: 999px; text-decoration: none;
    border: 1px solid var(--line); color: var(--muted);
  }
  .idle { color: var(--ok); }
  .error { color: var(--danger); border-color: var(--danger); }
  .syncing { color: var(--accent); }
</style>
