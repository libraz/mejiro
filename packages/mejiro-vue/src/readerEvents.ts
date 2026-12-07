/** @file Listener registry over an event map, shared by the reader's emit and subscribe. */

// Registry over `M`, a map from event name to listener signature.
export function createEventRegistry<M extends { [E in keyof M]: (payload: never) => void }>(): {
  emit: <E extends keyof M>(event: E, payload: Parameters<M[E]>[0]) => void;
  subscribe: <E extends keyof M>(event: E, listener: M[E]) => () => void;
} {
  const listeners = new Map<keyof M, Set<(payload: never) => void>>();
  function emit<E extends keyof M>(event: E, payload: Parameters<M[E]>[0]): void {
    const set = listeners.get(event);
    if (!set) return;
    for (const cb of set) (cb as (value: typeof payload) => void)(payload);
  }
  function subscribe<E extends keyof M>(event: E, listener: M[E]): () => void {
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    set.add(listener);
    return () => {
      listeners.get(event)?.delete(listener);
    };
  }
  return { emit, subscribe };
}
