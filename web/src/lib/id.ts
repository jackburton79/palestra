const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Id nel formato di default di PocketBase (15 caratteri [a-z0-9]), generato sul client
 *  così un record creato offline ha già l'id definitivo. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}
