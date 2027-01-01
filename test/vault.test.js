import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEADER_SIZE, isLocked, lock, makePassword, unlock } from '../src/vault.js';

const picture = {
  name: 'शाम at the lake.jpg',
  type: 'image/jpeg',
  bytes: crypto.getRandomValues(new Uint8Array(50_000)),
};
const password = 'correct horse battery';
const locked = await lock(picture, password);
const rejects = (file, secret, code) => assert.rejects(unlock(file, secret), { code });

test('a picture comes back byte for byte, with its name and type', async () => {
  assert.deepEqual(await unlock(locked, password), picture);
});

test('an empty file survives the round trip', async () => {
  const empty = { ...picture, bytes: new Uint8Array() };
  assert.deepEqual(await unlock(await lock(empty, password), password), empty);
});

test('the wrong password is refused', () => rejects(locked, 'correct horse batterz', 'wrong-password'));

test('the same password typed on another keyboard works', async () => {
  const file = await lock(picture, 'caf\u00e9 au lait');
  assert.equal((await unlock(file, 'cafe\u0301 au lait')).name, picture.name);
});

test('any changed byte is noticed', async () => {
  for (const at of [10, 30, HEADER_SIZE, locked.length - 1]) {
    const changed = locked.slice();
    changed[at] ^= 1;
    await rejects(changed, password, 'wrong-password');
  }
});

test('the name does not leak and no two files are alike', async () => {
  const text = Buffer.from(locked).toString('latin1');
  assert.ok(!text.includes('lake') && !text.includes('image/jpeg'));
  const again = await lock(picture, password);
  assert.notDeepEqual(again.slice(9, 100), locked.slice(9, 100));
});

test('files that were never locked, cut short or malformed are refused', async () => {
  assert.equal(isLocked(picture.bytes.slice(0, 2)), false);
  await rejects(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]), password, 'not-locked');
  await rejects(locked.slice(0, 40), password, 'damaged');
  const slow = locked.slice();
  slow.fill(0xff, 5, 9);
  await rejects(slow, password, 'damaged');
  const future = locked.slice();
  future[4] = 9;
  await rejects(future, password, 'unsupported');
});

test('made passwords are long and never repeat', () => {
  const made = new Set(Array.from({ length: 200 }, makePassword));
  assert.equal(made.size, 200);
  for (const one of made) assert.match(one, /^([a-kmnp-z2-9]{5}-){3}[a-kmnp-z2-9]{5}$/);
});
