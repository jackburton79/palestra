import Dexie, { type EntityTable } from 'dexie';
import { newId } from './id';

/** Campi comuni. `updated` è il timestamp del server (vuoto finché non sincronizzato),
 *  `dirty` = 1 se ci sono modifiche locali da inviare, `rev` cresce a ogni modifica locale. */
export interface Base {
  id: string;
  deleted: boolean;
  updated: string;
  dirty: 0 | 1;
  rev: number;
}

export interface Exercise extends Base {
  name: string;
  muscle_group: string;
}

export interface Routine extends Base {
  name: string;
  exercises: string[];
}

export interface Workout extends Base {
  started_at: string;
  ended_at: string; // '' = in corso
  notes: string;
  routine: string;
}

export interface WorkoutSet extends Base {
  workout: string;
  exercise: string;
  weight: number;
  reps: number;
  position: number;
  done_at: string;
}

export interface Meta {
  key: string;
  value: string;
}

export const COLLECTIONS = ['exercises', 'routines', 'workouts', 'sets'] as const;
export type CollectionName = (typeof COLLECTIONS)[number];

export type RecordOf<C extends CollectionName> = {
  exercises: Exercise;
  routines: Routine;
  workouts: Workout;
  sets: WorkoutSet;
}[C];

export class PalestraDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  routines!: EntityTable<Routine, 'id'>;
  workouts!: EntityTable<Workout, 'id'>;
  sets!: EntityTable<WorkoutSet, 'id'>;
  meta!: EntityTable<Meta, 'key'>;

  constructor(name = 'palestra') {
    super(name);
    this.version(1).stores({
      exercises: 'id, dirty, name',
      routines: 'id, dirty',
      workouts: 'id, dirty, started_at',
      sets: 'id, dirty, workout, exercise, done_at',
      meta: 'key',
    });
  }

  table_<C extends CollectionName>(c: C): EntityTable<RecordOf<C>, 'id'> {
    return this[c] as unknown as EntityTable<RecordOf<C>, 'id'>;
  }
}

export const db = new PalestraDB();

type Fields<C extends CollectionName> = Omit<RecordOf<C>, keyof Base>;

/** Listener chiamato dopo ogni scrittura locale (la sync lo usa per partire). */
let onLocalChange: () => void = () => {};
export function setLocalChangeListener(fn: () => void) {
  onLocalChange = fn;
}

export async function createRecord<C extends CollectionName>(
  c: C,
  fields: Fields<C>,
  database: PalestraDB = db,
): Promise<string> {
  const id = newId();
  const rec = { ...fields, id, deleted: false, updated: '', dirty: 1, rev: 1 } as RecordOf<C>;
  await database.table_(c).add(rec as any);
  onLocalChange();
  return id;
}

export async function updateRecord<C extends CollectionName>(
  c: C,
  id: string,
  changes: Partial<Fields<C>> & { deleted?: boolean },
  database: PalestraDB = db,
): Promise<void> {
  const t = database.table_(c);
  await database.transaction('rw', t, async () => {
    const cur = (await t.get(id as any)) as RecordOf<C> | undefined;
    if (!cur) throw new Error(`${c}/${id} non trovato`);
    await t.put({ ...cur, ...changes, dirty: 1, rev: cur.rev + 1 } as any);
  });
  onLocalChange();
}

/** Cancellazione logica: il record resta per propagare la cancellazione agli altri dispositivi. */
export function deleteRecord(c: CollectionName, id: string, database: PalestraDB = db) {
  return updateRecord(c, id, { deleted: true } as any, database);
}

export async function getMeta(key: string, database: PalestraDB = db): Promise<string> {
  return (await database.meta.get(key))?.value ?? '';
}

export async function setMeta(key: string, value: string, database: PalestraDB = db) {
  await database.meta.put({ key, value });
}
