import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createMutator, type TransactionalFS } from './mutator.ts';

/** A stand-in for RemoteFS and the server: the client copy holds an XP counter, the server a saved one. */
function fakeRemote() {
  const server = { xp: 0, version: 1 };
  const client = { xp: 0, version: 1, dirty: false };
  let failNext: Error | null = null;
  const fs: TransactionalFS<typeof client> & { client: typeof client; server: typeof server; failNextFlush(e: Error): void } = {
    client,
    server,
    failNextFlush(e) {
      failNext = e;
    },
    async load() {
      Object.assign(client, { xp: server.xp, version: server.version, dirty: false });
    },
    async flush() {
      if (!client.dirty) return;
      if (failNext) {
        const e = failNext;
        failNext = null;
        throw e;
      }
      if (client.version !== server.version) throw Object.assign(new Error('conflict'), { status: 409 });
      Object.assign(server, { xp: client.xp, version: server.version + 1 });
      Object.assign(client, { version: server.version, dirty: false });
    },
    snapshot: () => ({ ...client }),
    restore(s) {
      Object.assign(client, s);
    },
  };
  return fs;
}

const isConflict = (err: unknown) => (err as { status?: number })?.status === 409;
const addXp = (fs: ReturnType<typeof fakeRemote>, n: number) => async () => {
  fs.client.xp += n;
  fs.client.dirty = true;
  return fs.client.xp;
};

test('a save that fails (not a conflict) rolls the change back, so a retry applies it once', async () => {
  const fs = fakeRemote();
  const mutate = createMutator(fs, async () => {}, isConflict);

  fs.failNextFlush(Object.assign(new Error('Server busy'), { status: 503 }));
  await assert.rejects(mutate(addXp(fs, 10)), /Server busy/);
  assert.equal(fs.client.xp, 0, 'the failed change is not left in memory');
  assert.equal(fs.client.dirty, false);

  assert.equal(await mutate(addXp(fs, 10)), 10);
  assert.equal(fs.server.xp, 10, 'the retry is saved once, not twice');
});

test('an operation that throws halfway leaves no partial change behind', async () => {
  const fs = fakeRemote();
  const mutate = createMutator(fs, async () => {}, isConflict);
  await assert.rejects(
    mutate(async () => {
      fs.client.xp += 5;
      fs.client.dirty = true;
      throw new Error('boom');
    }),
    /boom/,
  );
  assert.deepEqual({ xp: fs.client.xp, dirty: fs.client.dirty }, { xp: 0, dirty: false });
  await mutate(addXp(fs, 1));
  assert.equal(fs.server.xp, 1);
});

test('a conflict reloads the latest files and replays the operation once', async () => {
  const fs = fakeRemote();
  const mutate = createMutator(fs, async () => {}, isConflict);
  Object.assign(fs.server, { xp: 100, version: 2 }); // another device saved meanwhile
  assert.equal(await mutate(addXp(fs, 10)), 110);
  assert.deepEqual(fs.server, { xp: 110, version: 3 });
});

test('operations run one at a time, and a failure does not block the next one', async () => {
  const fs = fakeRemote();
  const mutate = createMutator(fs, async () => {}, isConflict);
  fs.failNextFlush(new Error('offline'));
  const results = await Promise.allSettled([mutate(addXp(fs, 1)), mutate(addXp(fs, 2)), mutate(addXp(fs, 3))]);
  assert.deepEqual(results.map((r) => r.status), ['rejected', 'fulfilled', 'fulfilled']);
  assert.equal(fs.server.xp, 5);
});
