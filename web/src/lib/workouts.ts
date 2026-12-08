import { db, createRecord, updateRecord, deleteRecord, type Workout, type WorkoutSet } from './db';

export async function activeWorkout(): Promise<Workout | undefined> {
  const all = await db.workouts.orderBy('started_at').reverse().toArray();
  return all.find((w) => !w.deleted && !w.ended_at);
}

export async function startWorkout(): Promise<string> {
  const cur = await activeWorkout();
  if (cur) return cur.id;
  return createRecord('workouts', {
    started_at: new Date().toISOString(),
    ended_at: '',
    notes: '',
    routine: '',
  });
}

export function finishWorkout(id: string) {
  return updateRecord('workouts', id, { ended_at: new Date().toISOString() });
}

export async function deleteWorkout(id: string) {
  const sets = await setsOf(id);
  for (const s of sets) await deleteRecord('sets', s.id);
  await deleteRecord('workouts', id);
}

export async function setsOf(workoutId: string): Promise<WorkoutSet[]> {
  const sets = await db.sets.where('workout').equals(workoutId).toArray();
  return sets.filter((s) => !s.deleted).sort((a, b) => a.position - b.position);
}

export async function addSet(workoutId: string, exercise: string, weight: number, reps: number) {
  const existing = await db.sets.where('workout').equals(workoutId).toArray();
  const position = existing.reduce((m, s) => Math.max(m, s.position), 0) + 1;
  return createRecord('sets', {
    workout: workoutId,
    exercise,
    weight,
    reps,
    position,
    done_at: new Date().toISOString(),
  });
}

/** Ultima serie registrata per un esercizio, per precompilare peso e ripetizioni. */
export async function lastSetFor(exercise: string): Promise<WorkoutSet | undefined> {
  const sets = await db.sets.where('exercise').equals(exercise).toArray();
  return sets.filter((s) => !s.deleted).sort((a, b) => b.done_at.localeCompare(a.done_at))[0];
}

export function volume(sets: WorkoutSet[]): number {
  return sets.reduce((v, s) => v + s.weight * s.reps, 0);
}

export function duration(w: Workout, now = Date.now()): string {
  const end = w.ended_at ? Date.parse(w.ended_at) : now;
  const mins = Math.max(0, Math.round((end - Date.parse(w.started_at)) / 60000));
  const h = Math.floor(mins / 60);
  return h ? `${h} h ${mins % 60} min` : `${mins} min`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('it-IT', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatKg(n: number): string {
  return n.toLocaleString('it-IT', { maximumFractionDigits: 2 });
}
