import { api } from './api';

/*
 * Hisaab's invisible bot check (see api/challenge.py). The browser solves a small
 * proof-of-work puzzle: find a nonce so SHA-256(challenge:nonce) starts with N zero bits.
 * People never see it; scripts that hammer the sign-in form pay for every attempt.
 */
import { solve as solveHere, type Challenge } from './humancheck-solve';

/* Solve in a Web Worker so a phone's page stays responsive; fall back to this thread if workers are unavailable. */
function solve(c: Challenge): Promise<string> {
  if (typeof Worker === 'undefined') return solveHere(c);
  return new Promise(resolve => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./humancheck.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(solveHere(c));
      return;
    }
    worker.onmessage = (e: MessageEvent<string>) => {
      worker.terminate();
      resolve(e.data);
    };
    worker.onerror = () => {
      worker.terminate();
      resolve(solveHere(c));
    };
    worker.postMessage(c);
  });
}

let pending: Promise<{ proof: string; at: number }> | null = null;

/** Start solving early (on page load) so the proof is usually ready before the user submits. */
export function prepareHumanCheck() {
  if (!pending) {
    pending = api<Challenge>('/auth/challenge').then(async c => ({
      proof: c.bits ? await solve(c) : '',
      at: Date.now(),
    }));
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
}

/** Headers for one sign-in, sign-up or reset request. Each proof is single-use. */
export async function humanCheckHeaders(): Promise<Record<string, string>> {
  let ready = await prepareHumanCheck().catch(() => null);
  pending = null;
  if (!ready || Date.now() - ready.at > 240_000) ready = await prepareHumanCheck().catch(() => null);
  pending = null;
  prepareHumanCheck(); // solve the next one in the background, for a retry
  return ready?.proof ? { 'X-Hisaab-Proof': ready.proof } : {};
}
