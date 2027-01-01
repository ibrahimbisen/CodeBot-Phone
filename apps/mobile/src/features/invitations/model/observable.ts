export interface Observable<T> {
  snapshot: () => T;
  subscribe: (listener: () => void) => () => void;
  set: (patch: Partial<T>) => void;
}

export function createObservable<T extends object>(initial: T): Observable<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    snapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(patch) {
      state = { ...state, ...patch };
      for (const listener of listeners) listener();
    },
  };
}

export function without<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = record;
  return rest;
}
