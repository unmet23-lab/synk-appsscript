// tools/lib/검수캡처.mjs — 그림 잇기와 정적 서버
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { 그림잇기, png풀기, 정적서버 } from '../tools/lib/검수캡처.mjs';

// 1×1 RGBA 두 장(거르개 1) — 노란 반투명 · 파란 반투명
const 노점 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
const 파점 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test('그림 잇기: PNG 조각을 위에서부터 한 장으로 잇고, PNG가 아니면 멈춘다', () => {
  const p = png풀기(그림잇기([노점, 파점, 노점]));
  assert.deepEqual([p.폭, p.높이, p.색], [1, 3, 6]);
  assert.deepEqual([...p.화소], [255, 255, 0, 127, 0, 0, 255, 127, 255, 255, 0, 127]);
  assert.throws(() => 그림잇기([노점, Buffer.from('그림 아님')]), /PNG가 아니다/);
});

test('정적 서버: 폴더 주소는 끝에 /를 붙여 index.html을 주고, 뿌리 밖의 파일은 주지 않는다', async t => {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-static-'));
  t.after(() => fs.rmSync(자리, { recursive: true, force: true }));
  fs.mkdirSync(path.join(자리, '뿌리', '쪽'), { recursive: true });
  fs.writeFileSync(path.join(자리, '뿌리', '쪽', 'index.html'), '<p>안녕</p>');
  fs.writeFileSync(path.join(자리, '비밀.txt'), '밖의 글');
  const 서버 = await 정적서버(path.join(자리, '뿌리'));
  t.after(() => 서버.닫기());
  const 폴더 = await fetch(`${서버.주소}/${encodeURIComponent('쪽')}`);
  assert.equal(new URL(폴더.url).pathname, `/${encodeURIComponent('쪽')}/`);
  assert.equal(폴더.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(await 폴더.text(), '<p>안녕</p>');
  assert.equal((await fetch(`${서버.주소}/없는것.js`)).status, 404);
  // fetch는 ..을 미리 풀어 버리므로 주소를 그대로 보낸다
  const 밖 = await new Promise((resolve, reject) => http.get(`${서버.주소}/..%2F${encodeURIComponent('비밀.txt')}`, r => { r.resume(); resolve(r.statusCode); }).on('error', reject));
  assert.equal(밖, 403);
});
