import { liveQuery } from 'dexie';

/** Risultato reattivo di una query Dexie. `deps` viene letto in modo tracciato: quando cambia,
 *  la query riparte. */
export function live<T, D = undefined>(
  deps: () => D,
  query: (d: D) => Promise<T> | T,
  initial: T,
): { current: T } {
  const state = $state({ current: initial });
  $effect(() => {
    const d = deps();
    const sub = liveQuery(() => query(d)).subscribe({
      next: (v) => (state.current = v),
      error: (e) => console.error(e),
    });
    return () => sub.unsubscribe();
  });
  return state;
}
