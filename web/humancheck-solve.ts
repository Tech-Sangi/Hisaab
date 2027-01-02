/*
 * The proof-of-work puzzle (see api/challenge.py): find a nonce so SHA-256(challenge:nonce)
 * starts with N zero bits. Shared by the worker and by the main-thread fallback.
 */
export type Challenge = { challenge: string; bits: number; expires_in: number };

const encoder = new TextEncoder();

export function zeroBits(digest: ArrayBuffer): number {
  const bytes = new Uint8Array(digest);
  let bits = 0;
  for (const byte of bytes) {
    if (byte === 0) {
      bits += 8;
      continue;
    }
    return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

export async function solve({ challenge, bits }: Challenge): Promise<string> {
  const batch = 512;
  for (let start = 0; ; start += batch) {
    const digests = await Promise.all(
      Array.from({ length: batch }, (_, i) =>
        crypto.subtle.digest('SHA-256', encoder.encode(`${challenge}:${start + i}`)),
      ),
    );
    const hit = digests.findIndex(d => zeroBits(d) >= bits);
    if (hit >= 0) return `${challenge}:${start + hit}`;
  }
}
