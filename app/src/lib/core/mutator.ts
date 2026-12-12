// The operation queue for the coach files in the browser (used by api.ts with RemoteFS; since the server runs
// every action, RemoteFS has nothing to flush and the queue only keeps actions and reloads in order).
// One operation at a time: run it on the in-memory files, then save. If another device saved in the
// meantime (a conflict), reload the latest files and run the operation once more on top of them. If the
// operation or its save fails for any other reason (offline, server busy, session expired, file too
// large), the in-memory files go back to how they were before it, so trying again applies it once, not twice.

export interface TransactionalFS<S> {
  load(): Promise<void>;
  flush(): Promise<void>;
  snapshot(): S;
  restore(snapshot: S): void;
}

export function createMutator<S>(fs: TransactionalFS<S>, ready: () => Promise<void>, isConflict: (err: unknown) => boolean) {
  let queue: Promise<unknown> = Promise.resolve();

  return function mutate<T>(op: () => Promise<T>): Promise<T> {
    const run = queue.then(async () => {
      await ready();
      const before = fs.snapshot();
      try {
        try {
          const result = await op();
          await fs.flush();
          return result;
        } catch (err) {
          if (!isConflict(err)) throw err;
          await fs.load();
          const result = await op();
          await fs.flush();
          return result;
        }
      } catch (err) {
        fs.restore(before);
        throw err;
      }
    });
    queue = run.catch(() => {});
    return run;
  };
}
