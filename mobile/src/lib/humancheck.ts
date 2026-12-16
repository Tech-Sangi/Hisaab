import { sha256 } from 'js-sha256';
import { api } from './api';

/*
 * Hisaab's invisible bot check (api/challenge.py): find a nonce so SHA-256("challenge:nonce")
 * starts with N zero bits. About 65,000 hashes at the normal level; the work is done in
 * slices so the screen stays responsive while the phone searches.
 */
type Challenge = { challenge: string; bits: number; expires_in: number };

function zeroBits(bytes: number[]): number {
  let bits = 0;
  for (const byte of bytes) {
    if (byte === 0) { bits += 8; continue; }
    return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

async function solve({ challenge, bits }: Challenge): Promise<string> {
  const slice = 4000;
  for (let start = 0; ; start += slice) {
    for (let nonce = start; nonce < start + slice; nonce++) {
      if (zeroBits(sha256.array(`${challenge}:${nonce}`)) >= bits) return `${challenge}:${nonce}`;
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

let pending: Promise<{ proof: string; at: number }> | null = null;

/** Start early (when the sign-in screen opens) so the proof is usually ready before the person taps Sign in. */
export function prepareHumanCheck() {
  if (!pending) {
    pending = api<Challenge>('/auth/challenge').then(async c => ({ proof: c.bits ? await solve(c) : '', at: Date.now() }));
    pending.catch(() => { pending = null; });
  }
  return pending;
}

/** A proof for one request. Challenges last five minutes and are spent once, so each call takes a fresh one. */
export async function humanProof(): Promise<Record<string, string>> {
  let ready = await prepareHumanCheck();
  pending = null;
  if (Date.now() - ready.at > 240_000) ready = await prepareHumanCheck().finally(() => { pending = null; });
  return ready.proof ? { 'X-Hisaab-Proof': ready.proof } : {};
}
