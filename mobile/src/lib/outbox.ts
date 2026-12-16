/*
 * Bills made while the phone is offline. A counter can't stop selling because the internet dropped, so
 * a new bill can be kept here and sent when the connection returns.
 *
 * Sending is two steps, like a normal save: create the draft, then post it. Each step carries its own
 * fixed Idempotency-Key (the item id for creating, `key` for posting), so a retry after a lost reply
 * gets the first result back instead of a second draft or a second posting. The created id is also
 * written back to the item straight away, so a retry after that only posts.
 * (A server older than the create key ignores it; then a create whose reply was lost can leave one
 * extra unposted draft under Drafts. It never touches the books.)
 *
 * No React Native imports, so the logic runs in the Node unit tests.
 */

export type OutboxItem = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  post: boolean;
  key: string;            // Idempotency-Key for posting
  label: string;          // "Sale to Pokhara Mart"
  total: number;
  created_at: string;     // ISO time it was queued
  doc_id?: string;        // set once the server has created the draft
  error?: string;         // last refusal from the server (stock short, period locked…)
  sent?: boolean;
};

export type OutboxStore = { get: (key: string) => Promise<OutboxItem[] | null>; set: (key: string, value: OutboxItem[] | null) => Promise<unknown> };
export type Sender = {
  create: (payload: Record<string, unknown>, key: string) => Promise<{ id: string }>;
  post: (id: string, key: string) => Promise<unknown>;
};

/* Errors with no status (status 0) are the network; anything else is the server saying no. */
export type Failure = { status?: number; message: string };

export const outboxKey = (tenant: string, user: string) => `outbox.v1.${tenant}.${user}`;

export async function readOutbox(store: OutboxStore, key: string) {
  return (await store.get(key)) || [];
}

export async function addToOutbox(store: OutboxStore, key: string, item: OutboxItem) {
  const items = await readOutbox(store, key);
  await store.set(key, [...items, item]);
}

export async function removeFromOutbox(store: OutboxStore, key: string, id: string) {
  const items = (await readOutbox(store, key)).filter(x => x.id !== id);
  await store.set(key, items.length ? items : null);
}

/*
 * Send what's waiting, oldest first. Stops at the first network failure (the rest would fail too) and
 * keeps going past server refusals, which are saved on the item for the person to fix.
 * Items the server refused are skipped unless retryRefused (the person tapped Try again).
 * Returns the items that went through.
 */
export async function flushOutbox(store: OutboxStore, key: string, sender: Sender, retryRefused = false) {
  const sent: OutboxItem[] = [];
  let items = await readOutbox(store, key);
  const save = async () => { items = items.filter(x => !x.sent); await store.set(key, items.length ? items : null); };
  for (const item of [...items]) {
    // A refusal won't change by itself (stock short, period locked), so automatic sends skip it.
    if (item.error && !retryRefused) continue;
    try {
      if (!item.doc_id) {
        const doc = await sender.create(item.payload, item.id);
        item.doc_id = doc.id;
        item.error = undefined;
        await store.set(key, items);
      }
      if (item.post) await sender.post(item.doc_id, item.key);
      item.sent = true;
      sent.push(item);
      await save();
    } catch (e) {
      const failure = e as Failure;
      if (!failure.status) break;
      item.error = failure.message;
      await store.set(key, items);
    }
  }
  return sent;
}
