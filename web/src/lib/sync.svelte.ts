import { ClientResponseError } from 'pocketbase';
import { db, getMeta, setMeta, setLocalChangeListener, COLLECTIONS } from './db';
import { pb, setServerUrl } from './pb';
import { pendingCount, resetSyncState, syncAll } from './sync';

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'offline' | 'loggedout';

class SyncState {
  status = $state<SyncStatus>('idle');
  error = $state('');
  lastSync = $state('');
  pending = $state(0);
  user = $state<string>(pb.authStore.record?.email ?? '');

  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private again = false;

  init() {
    setLocalChangeListener(() => this.schedule(1500));
    window.addEventListener('online', () => this.schedule(0));
    window.addEventListener('offline', () => (this.status = 'offline'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.schedule(0);
    });
    setInterval(() => document.visibilityState === 'visible' && this.schedule(0), 60_000);
    getMeta('lastSyncAt').then((v) => (this.lastSync = v));
    if (pb.authStore.isValid && navigator.onLine) {
      pb.collection('users').authRefresh().catch(() => {});
    }
    this.schedule(0);
  }

  schedule(delay: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), delay);
  }

  async run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.doRun().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        this.schedule(0);
      }
    });
    return this.running;
  }

  private async doRun() {
    this.pending = await pendingCount(db);
    if (!pb.authStore.isValid) {
      this.status = 'loggedout';
      return;
    }
    if (!navigator.onLine) {
      this.status = 'offline';
      return;
    }
    this.status = 'syncing';
    try {
      await syncAll(pb, db);
      const now = new Date().toISOString();
      await setMeta('lastSyncAt', now);
      this.lastSync = now;
      this.status = 'idle';
      this.error = '';
    } catch (e) {
      if (e instanceof ClientResponseError && e.status === 401) {
        pb.authStore.clear();
        this.user = '';
        this.status = 'loggedout';
      } else if (e instanceof ClientResponseError && e.status === 0) {
        this.status = 'offline';
      } else {
        this.status = 'error';
        this.error = e instanceof Error ? e.message : String(e);
        console.error('sync', e);
      }
    } finally {
      this.pending = await pendingCount(db);
    }
  }

  async login(email: string, password: string) {
    const auth = await pb.collection('users').authWithPassword(email, password);
    const prev = await getMeta('owner');
    if (prev && prev !== auth.record.id) {
      // Account diverso: i dati locali appartengono all'altro utente.
      await db.transaction('rw', [...COLLECTIONS.map((c) => db.table_(c)), db.meta], async () => {
        for (const c of COLLECTIONS) await db.table_(c).clear();
        await db.meta.clear();
      });
      this.lastSync = '';
    }
    await setMeta('owner', auth.record.id);
    this.user = auth.record.email;
    await resetSyncState(db);
    await this.run();
  }

  logout() {
    pb.authStore.clear();
    this.user = '';
    this.status = 'loggedout';
  }

  changeServer(url: string) {
    setServerUrl(url);
    this.user = '';
    this.status = 'loggedout';
  }
}

export const sync = new SyncState();
