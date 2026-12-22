/** A value outside React that components follow with useSyncExternalStore and async code can wait on. */
export interface Store<T> {
  get: () => T;
  subscribe: (listener: () => void) => () => void;
}

export interface WritableStore<T> extends Store<T> {
  set: (next: T) => void;
}

export function createStore<T>(initial: T): WritableStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Resolves once `check` returns a value for the current state. `check` may throw to reject. */
export function waitFor<T, R>(store: Store<T>, check: (value: T) => R | undefined, signal?: AbortSignal): Promise<R> {
  return new Promise((resolve, reject) => {
    const finish = (settle: () => void) => {
      stop();
      signal?.removeEventListener("abort", abort);
      settle();
      return true;
    };
    const abort = () => finish(() => reject(signal!.reason));
    const evaluate = () => {
      try {
        const result = check(store.get());
        return result !== undefined && finish(() => resolve(result));
      } catch (error) {
        return finish(() => reject(error));
      }
    };
    const stop = store.subscribe(evaluate);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    else evaluate();
  });
}
