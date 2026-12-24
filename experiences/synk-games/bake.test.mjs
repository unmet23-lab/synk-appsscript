import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { take } from './bake.mjs';

const place = (t) => { const d = mkdtempSync(join(tmpdir(), 'synk-bake-')); t.after(() => rmSync(d, { recursive: true, force: true })); return join(d, 'lock'); };
test('한 창이 잡으면 다른 창은 기다리고, 놓으면 잡는다', (t) => {
  const f = place(t), free = take(f, 11, () => true); assert.equal(typeof free, 'function'); assert.equal(take(f, 22, () => true), 11);
  free(); assert.ok(!existsSync(f)); assert.equal(typeof take(f, 22, () => true), 'function');
});
test('주인이 죽은 자리는 치우고 잡는다', (t) => { const f = place(t); take(f, 11, () => true); assert.equal(typeof take(f, 22, () => false), 'function'); });
test('남이 새로 잡은 자리를 내가 놓지 않는다', (t) => { const f = place(t), mine = take(f, 11, () => true); writeFileSync(f, '22'); mine(); assert.ok(existsSync(f)); });
test('번호를 적는 중인 자리는 기다리고, 오래 빈 자리는 치운다', (t) => { const f = place(t); writeFileSync(f, ''); assert.equal(take(f, 22, () => true), -1); utimesSync(f, new Date(0), new Date(0)); assert.equal(typeof take(f, 22, () => true), 'function'); });
