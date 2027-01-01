// A locked file is a 37 byte header followed by AES-256-GCM ciphertext:
//   "ICRY" | version (1) | PBKDF2 rounds (4, big endian) | salt (16) | iv (12)
// The header is authenticated. The picture's name and type are encrypted with it.

const MAGIC = [0x49, 0x43, 0x52, 0x59];
const VERSION = 1;
const ROUNDS = 600_000;
const MAX_ROUNDS = 5_000_000;
const SALT_AT = 9;
const IV_AT = 25;
const TAG_SIZE = 16;
export const HEADER_SIZE = 37;

export class VaultError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export const isLocked = (bytes) => bytes.length > MAGIC.length && MAGIC.every((byte, i) => bytes[i] === byte);

async function deriveKey(password, salt, rounds, usage) {
  const secret = new TextEncoder().encode(password.normalize('NFKC'));
  const material = await crypto.subtle.importKey('raw', secret, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  );
}

export async function lock({ name, type, bytes }, password) {
  const header = new Uint8Array(HEADER_SIZE);
  header.set(MAGIC);
  header[4] = VERSION;
  new DataView(header.buffer).setUint32(5, ROUNDS);
  crypto.getRandomValues(header.subarray(SALT_AT));

  const meta = new TextEncoder().encode(JSON.stringify({ name, type }));
  const plain = new Uint8Array(4 + meta.length + bytes.length);
  new DataView(plain.buffer).setUint32(0, meta.length);
  plain.set(meta, 4);
  plain.set(bytes, 4 + meta.length);

  const key = await deriveKey(password, header.subarray(SALT_AT, IV_AT), ROUNDS, 'encrypt');
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: header.subarray(IV_AT), additionalData: header },
    key,
    plain,
  );

  const file = new Uint8Array(HEADER_SIZE + sealed.byteLength);
  file.set(header);
  file.set(new Uint8Array(sealed), HEADER_SIZE);
  return file;
}

export async function unlock(file, password) {
  if (!isLocked(file)) throw new VaultError('not-locked');
  if (file.length < HEADER_SIZE + TAG_SIZE) throw new VaultError('damaged');
  if (file[4] !== VERSION) throw new VaultError('unsupported');

  const header = file.slice(0, HEADER_SIZE);
  const rounds = new DataView(header.buffer).getUint32(5);
  // A made-up round count would otherwise freeze the tab.
  if (rounds < 1 || rounds > MAX_ROUNDS) throw new VaultError('damaged');

  const key = await deriveKey(password, header.subarray(SALT_AT, IV_AT), rounds, 'decrypt');
  let plain;
  try {
    plain = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: header.subarray(IV_AT), additionalData: header },
        key,
        file.subarray(HEADER_SIZE),
      ),
    );
  } catch {
    throw new VaultError('wrong-password');
  }

  const metaSize = new DataView(plain.buffer).getUint32(0);
  const { name, type } = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + metaSize)));
  return { name, type, bytes: plain.subarray(4 + metaSize) };
}

// 32 letters and digits, none easily confused, so each random byte maps evenly.
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

export function makePassword() {
  const letters = Array.from(crypto.getRandomValues(new Uint8Array(20)), (byte) => ALPHABET[byte % 32]);
  return letters.join('').match(/.{5}/g).join('-');
}
