// The offline queue: bills kept on the phone and sent when the connection returns. Run: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addToOutbox, flushOutbox, readOutbox, removeFromOutbox, type OutboxItem, type OutboxStore } from '../src/lib/outbox';

function memory(): OutboxStore & { data: Map<string, OutboxItem[]> } {
  const data = new Map<string, OutboxItem[]>();
  return {
    data,
    get: async k => data.has(k) ? structuredClone(data.get(k)!) : null,
    set: async (k, v) => { if (v === null) data.delete(k); else data.set(k, structuredClone(v)); },
  };
}

const item = (id: string, post = true): OutboxItem => ({ id, kind: 'sale', payload: { kind: 'sale', n: id }, post, key: 'key-' + id, label: 'Sale ' + id, total: 100, created_at: '2026-12-16T10:00:00Z' });
const KEY = 'outbox.v1.t.u';

test('sends oldest first, creates then posts with the item key, and empties the queue', async () => {
  const store = memory();
  await addToOutbox(store, KEY, item('a'));
  await addToOutbox(store, KEY, item('b', false));
  const calls: string[] = [];
  const sent = await flushOutbox(store, KEY, {
    create: async (p, key) => { calls.push(`create ${p.n} ${key}`); return { id: 'doc-' + p.n }; },
    post: async (id, key) => { calls.push(`post ${id} ${key}`); },
  });
  assert.deepEqual(calls, ['create a a', 'post doc-a key-a', 'create b b'], 'create sends the item id as its key');
  assert.equal(sent.length, 2);
  assert.deepEqual(await readOutbox(store, KEY), []);
  assert.equal(store.data.has(KEY), false);
});

test('a dropped connection stops the run and keeps the created id, so the retry only posts', async () => {
  const store = memory();
  await addToOutbox(store, KEY, item('a'));
  await addToOutbox(store, KEY, item('b'));
  let creates = 0;
  await flushOutbox(store, KEY, {
    create: async () => { creates++; return { id: 'doc-a' }; },
    post: async () => { throw { status: 0, message: 'No connection' }; },
  });
  assert.equal(creates, 1, 'b is not tried once the network is gone');
  const [a, b] = await readOutbox(store, KEY);
  assert.equal(a.doc_id, 'doc-a');
  assert.equal(a.error, undefined);
  assert.equal(b.doc_id, undefined);

  const posts: string[] = [];
  await flushOutbox(store, KEY, {
    create: async p => { creates++; return { id: 'doc-' + p.n }; },
    post: async (id, key) => { posts.push(`${id} ${key}`); },
  });
  assert.equal(creates, 2, 'a is not created a second time');
  assert.deepEqual(posts, ['doc-a key-a', 'doc-b key-b']);
});

test('a server refusal is kept on the item, skipped automatically, and retried on request', async () => {
  const store = memory();
  await addToOutbox(store, KEY, item('a'));
  await addToOutbox(store, KEY, item('b'));
  const refuse = { create: async (p: Record<string, unknown>) => ({ id: 'doc-' + p.n }), post: async (id: string) => { if (id === 'doc-a') throw { status: 409, message: 'Not enough stock' }; } };
  const sent = await flushOutbox(store, KEY, refuse);
  assert.deepEqual(sent.map(x => x.id), ['b'], 'b still goes through');
  const [a] = await readOutbox(store, KEY);
  assert.equal(a.error, 'Not enough stock');

  let posted = 0;
  await flushOutbox(store, KEY, { create: refuse.create, post: async () => { posted++; } });
  assert.equal(posted, 0, 'automatic send leaves the refused bill alone');
  await flushOutbox(store, KEY, { create: refuse.create, post: async () => { posted++; } }, true);
  assert.equal(posted, 1);
  assert.deepEqual(await readOutbox(store, KEY), []);
});

test('removing an item leaves the others', async () => {
  const store = memory();
  await addToOutbox(store, KEY, item('a'));
  await addToOutbox(store, KEY, item('b'));
  await removeFromOutbox(store, KEY, 'a');
  assert.deepEqual((await readOutbox(store, KEY)).map(x => x.id), ['b']);
  await removeFromOutbox(store, KEY, 'b');
  assert.equal(store.data.has(KEY), false);
});
