import { describe, it, expect, beforeEach } from 'vitest';
import { ClientResponseError } from 'pocketbase';
import { PalestraDB, createRecord, updateRecord, deleteRecord } from '../db';
import { syncAll, pendingCount } from '../sync';

/** PocketBase finto in memoria: imita update/create/getFullList con filtro su `updated`,
 *  formato date con lo spazio e owner obbligatorio come le regole del backend. */
class FakePB {
  store = new Map<string, Map<string, any>>();
  clock = 0;
  authStore = { isValid: true, record: { id: 'user1' } };
  private ts() {
    this.clock++;
    return `2026-12-08 10:00:${String(this.clock).padStart(2, '0')}.000Z`;
  }
  private col(n: string) {
    if (!this.store.has(n)) this.store.set(n, new Map());
    return this.store.get(n)!;
  }
  private norm(body: any) {
    const out = { ...body };
    for (const k of ['started_at', 'ended_at', 'done_at']) if (out[k]) out[k] = out[k].replace('T', ' ');
    return out;
  }
  filter(raw: string, params: Record<string, string>) {
    return raw.replace('{:since}', JSON.stringify(params.since));
  }
  collection(name: string) {
    const c = this.col(name);
    return {
      update: async (id: string, body: any) => {
        const cur = c.get(id);
        if (!cur) throw new ClientResponseError({ status: 404 });
        if (body.owner !== cur.owner) throw new ClientResponseError({ status: 400 });
        const rec = { ...cur, ...this.norm(body), updated: this.ts() };
        c.set(id, rec);
        return rec;
      },
      create: async (body: any) => {
        if (c.has(body.id)) throw new ClientResponseError({ status: 400 });
        if (!body.owner) throw new ClientResponseError({ status: 400 });
        const rec = { ...this.norm(body), collectionName: name, updated: this.ts() };
        c.set(body.id, rec);
        return rec;
      },
      getFullList: async ({ filter }: { filter: string }) => {
        const m = filter.match(/updated >= "(.*)"/);
        const since = m ? m[1] : '';
        return [...c.values()]
          .filter((r) => !since || r.updated >= since)
          .sort((a, b) => a.updated.localeCompare(b.updated));
      },
    };
  }
}

let n = 0;
const freshDb = () => new PalestraDB(`test-${n++}`);

describe('syncAll', () => {
  let pb: FakePB;
  beforeEach(() => (pb = new FakePB()));

  it('invia i record creati offline e li porta su un secondo dispositivo', async () => {
    const a = freshDb();
    const ex = await createRecord('exercises', { name: 'Panca', muscle_group: 'petto' }, a);
    const w = await createRecord(
      'workouts',
      { started_at: '2026-12-08T09:00:00.000Z', ended_at: '', notes: '', routine: '' },
      a,
    );
    await createRecord(
      'sets',
      { workout: w, exercise: ex, weight: 80, reps: 8, position: 1, done_at: '2026-12-08T09:05:00.000Z' },
      a,
    );
    expect(await pendingCount(a)).toBe(3);

    const r = await syncAll(pb as any, a);
    expect(r.pushed).toBe(3);
    expect(await pendingCount(a)).toBe(0);
    expect(pb.store.get('sets')!.size).toBe(1);
    expect(pb.store.get('sets')!.values().next().value.owner).toBe('user1');

    const b = freshDb();
    await syncAll(pb as any, b);
    const sets = await b.sets.toArray();
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ workout: w, exercise: ex, weight: 80, reps: 8, dirty: 0 });
    // le date tornano in formato ISO
    expect((await b.workouts.get(w))!.started_at).toBe('2026-12-08T09:00:00.000Z');
  });

  it('propaga modifiche e cancellazioni logiche', async () => {
    const a = freshDb();
    const b = freshDb();
    const ex = await createRecord('exercises', { name: 'Squat', muscle_group: '' }, a);
    await syncAll(pb as any, a);
    await syncAll(pb as any, b);

    await updateRecord('exercises', ex, { name: 'Squat bilanciere' }, b);
    await syncAll(pb as any, b);
    await syncAll(pb as any, a);
    expect((await a.exercises.get(ex))!.name).toBe('Squat bilanciere');

    await deleteRecord('exercises', ex, a);
    await syncAll(pb as any, a);
    await syncAll(pb as any, b);
    expect((await b.exercises.get(ex))!.deleted).toBe(true);
  });

  it('non sovrascrive modifiche locali non ancora inviate durante il pull', async () => {
    const a = freshDb();
    const b = freshDb();
    const ex = await createRecord('exercises', { name: 'Stacco', muscle_group: '' }, a);
    await syncAll(pb as any, a);
    await syncAll(pb as any, b);

    await updateRecord('exercises', ex, { name: 'da A' }, a);
    await updateRecord('exercises', ex, { name: 'da B' }, b);
    await syncAll(pb as any, a); // server = "da A"
    await syncAll(pb as any, b); // b spinge prima di tirare: vince l'ultima scrittura
    expect((await b.exercises.get(ex))!.name).toBe('da B');
    await syncAll(pb as any, a);
    expect((await a.exercises.get(ex))!.name).toBe('da B');
  });

  it('lascia dirty un record modificato mentre la sync era in corso', async () => {
    const a = freshDb();
    const ex = await createRecord('exercises', { name: 'Curl', muscle_group: '' }, a);
    const orig = pb.collection.bind(pb);
    pb.collection = (name: string) => {
      const c = orig(name);
      const create = c.create;
      c.create = async (body: any) => {
        await updateRecord('exercises', ex, { name: 'Curl manubri' }, a);
        return create(body);
      };
      return c;
    };
    await syncAll(pb as any, a);
    expect((await a.exercises.get(ex))!.dirty).toBe(1);
    pb.collection = orig;
    await syncAll(pb as any, a);
    expect((await a.exercises.get(ex))!.dirty).toBe(0);
    expect(pb.store.get('exercises')!.get(ex).name).toBe('Curl manubri');
  });
});
