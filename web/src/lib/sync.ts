import { ClientResponseError, type RecordModel } from 'pocketbase';
import type PocketBase from 'pocketbase';
import { COLLECTIONS, getMeta, setMeta, type CollectionName, type PalestraDB } from './db';

/** Campi sincronizzati per collection (oltre a id, deleted, owner). */
const FIELDS: Record<CollectionName, string[]> = {
  exercises: ['name', 'muscle_group'],
  routines: ['name', 'exercises'],
  workouts: ['started_at', 'ended_at', 'notes', 'routine'],
  sets: ['workout', 'exercise', 'weight', 'reps', 'position', 'done_at'],
};

const DATE_FIELDS = new Set(['started_at', 'ended_at', 'done_at']);

/** PocketBase restituisce le date come "2026-12-08 09:40:00.000Z": le riportiamo a ISO. */
function normDate(v: unknown): string {
  return typeof v === 'string' && v ? v.replace(' ', 'T') : '';
}

function toServer(c: CollectionName, rec: Record<string, any>, owner: string) {
  const body: Record<string, any> = { id: rec.id, deleted: !!rec.deleted, owner };
  for (const f of FIELDS[c]) body[f] = rec[f];
  return body;
}

function fromServer(c: CollectionName, it: RecordModel) {
  const rec: Record<string, any> = {
    id: it.id,
    deleted: !!it.deleted,
    updated: it.updated,
    dirty: 0,
    rev: 0,
  };
  for (const f of FIELDS[c]) rec[f] = DATE_FIELDS.has(f) ? normDate(it[f]) : it[f];
  return rec;
}

export interface SyncResult {
  pushed: number;
  pulled: number;
}

async function push(pb: PocketBase, database: PalestraDB, c: CollectionName, owner: string) {
  const t = database.table_(c);
  const dirty = await t.where('dirty').equals(1).toArray();
  for (const rec of dirty) {
    const body = toServer(c, rec, owner);
    let saved: RecordModel;
    try {
      saved = await pb.collection(c).update(rec.id, body);
    } catch (e) {
      if (e instanceof ClientResponseError && e.status === 404) {
        saved = await pb.collection(c).create(body);
      } else {
        throw e;
      }
    }
    // Se nel frattempo il record è stato modificato in locale, resta dirty e partirà al giro dopo.
    await database.transaction('rw', t, async () => {
      const cur = await t.get(rec.id);
      if (!cur) return;
      const patch: Record<string, any> = { updated: saved.updated };
      if (cur.rev === rec.rev) patch.dirty = 0;
      await t.update(rec.id, patch as any);
    });
  }
  return dirty.length;
}

async function pull(pb: PocketBase, database: PalestraDB, c: CollectionName) {
  const key = `lastSync:${c}`;
  const since = await getMeta(key, database);
  // >= invece di > per non perdere record con lo stesso millisecondo; ri-applicarli è idempotente.
  const filter = since ? pb.filter('updated >= {:since}', { since }) : '';
  const items = await pb.collection(c).getFullList({ filter, sort: 'updated', batch: 500 });
  const t = database.table_(c);
  await database.transaction('rw', t, async () => {
    for (const it of items) {
      const cur = await t.get(it.id);
      // Modifiche locali non ancora inviate vincono (last write wins lato client).
      if (cur?.dirty) continue;
      await t.put(fromServer(c, it) as any);
    }
  });
  if (items.length) await setMeta(key, items[items.length - 1].updated, database);
  return items.length;
}

/** Push di tutte le modifiche locali, poi pull incrementale. Le collection vanno in ordine
 *  di dipendenza (exercises prima di sets) così le relation puntano a record già esistenti. */
export async function syncAll(pb: PocketBase, database: PalestraDB): Promise<SyncResult> {
  const owner = pb.authStore.record?.id;
  if (!pb.authStore.isValid || !owner) throw new Error('Non autenticato');
  let pushed = 0;
  let pulled = 0;
  for (const c of COLLECTIONS) pushed += await push(pb, database, c, owner);
  for (const c of COLLECTIONS) pulled += await pull(pb, database, c);
  return { pushed, pulled };
}

export async function pendingCount(database: PalestraDB): Promise<number> {
  let n = 0;
  for (const c of COLLECTIONS) n += await database.table_(c).where('dirty').equals(1).count();
  return n;
}

/** Al cambio utente i dati locali di un altro account non devono finire sul nuovo. */
export async function resetSyncState(database: PalestraDB) {
  for (const c of COLLECTIONS) await setMeta(`lastSync:${c}`, '', database);
}
