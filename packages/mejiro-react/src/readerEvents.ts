/** @file Listener registry behind the reader handle's `subscribe`, generic over the event map. */

/** Event map whose every entry is a one-argument listener. */
type ListenerMap<M> = { [K in keyof M]: (payload: never) => void };

/** Emitter and subscription of one reader. */
export interface EventRegistry<M extends ListenerMap<M>> {
  /** Calls every listener subscribed to `event` with `payload`. */
  emit<E extends keyof M>(event: E, payload: Parameters<M[E]>[0]): void;
  /** Adds `listener` to `event`; the returned function detaches it. */
  subscribe<E extends keyof M>(event: E, listener: M[E]): () => void;
}

/** Creates an empty registry. */
export function createEventRegistry<M extends ListenerMap<M>>(): EventRegistry<M> {
  type AnyListener = (payload: never) => void;
  const listeners = new Map<keyof M, Set<AnyListener>>();
  return {
    emit: (event, payload) => {
      const set = listeners.get(event);
      if (!set) return;
      for (const cb of set) (cb as M[typeof event])(payload as never);
    },
    subscribe: (event, listener) => {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(listener as AnyListener);
      return () => {
        listeners.get(event)?.delete(listener as AnyListener);
      };
    },
  };
}
