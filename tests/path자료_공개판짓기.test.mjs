// PATH 공개판짓기 시험(2026-11-28): 공개본 원본 + 자료 파일로만 짓고, 남의 미공개 화면 코드가 섞이면 막는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 인자읽기, 원본비교, crlf, 공개판찾기, 자료파일 } from '../tools/path자료/공개판짓기.mjs';
import { pathContentSecurityPolicy } from '../tools/prepare-path-app-public.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');

test('인자 — 출력 · 설정 둘과 --얹기(경로만 또는 경로=파일)', () => {
  const o = 인자읽기(['out', 'cfg.json', '--얹기', 'experiences/path-app/app.mjs=C:/x/app.mjs', '--얹기', 'experiences/path-app/freshness.mjs']);
  assert.equal(o.출력, 'out');
  assert.equal(o.설정, 'cfg.json');
  assert.deepEqual([...o.얹기], [['experiences/path-app/app.mjs', 'C:/x/app.mjs'], ['experiences/path-app/freshness.mjs', null]]);
  assert.throws(() => 인자읽기(['out']), /쓰는 법/);
  assert.throws(() => 인자읽기(['out', 'cfg', '--얹기', '../밖.mjs']), /저장소 안/);
  assert.throws(() => 인자읽기(['out', 'cfg', '--얹기', 'tools/x.mjs']), /저장소 안/);
});

test('원본 비교 — 자료 파일과 얹은 파일만 달라질 수 있다', () => {
  const 공 = [{ file: 'experiences/path-app/app.mjs', sha256: 'a' }, { file: 'experiences/path-app/study-data.mjs', sha256: 'b' }, { file: 'experiences/path-app/account.mjs', sha256: 'c' }];
  const 허용 = new Set([...자료파일]);
  const 같음 = 원본비교(공, [{ file: 'experiences/path-app/app.mjs', sha256: 'a' }, { file: 'experiences/path-app/study-data.mjs', sha256: 'B' }, { file: 'experiences/path-app/account.mjs', sha256: 'c' }], 허용);
  assert.deepEqual(같음.바뀜, ['experiences/path-app/study-data.mjs']);
  assert.deepEqual(같음.막힘, []);
  // 남의 화면 코드: 얹지 않은 app.mjs가 달라지고 새 모듈이 들어온다
  const 남 = 원본비교(공, [{ file: 'experiences/path-app/app.mjs', sha256: 'A' }, { file: 'experiences/path-app/study-data.mjs', sha256: 'b' }, { file: 'experiences/path-app/account.mjs', sha256: 'c' }, { file: 'experiences/path-app/ask-app.mjs', sha256: 'd' }], 허용);
  assert.equal(남.막힘.length, 2);
  assert.match(남.막힘.join('\n'), /얹지 않은 원본이 공개본과 다르다: experiences\/path-app\/app\.mjs/);
  assert.match(남.막힘.join('\n'), /공개본에 없던 원본이 들어온다\(얹지 않음\): experiences\/path-app\/ask-app\.mjs/);
  // 얹으면 받는다
  const 얹음 = 원본비교(공, [{ file: 'experiences/path-app/app.mjs', sha256: 'A' }, { file: 'experiences/path-app/study-data.mjs', sha256: 'b' }, { file: 'experiences/path-app/account.mjs', sha256: 'c' }, { file: 'experiences/path-app/freshness.mjs', sha256: 'f' }], new Set([...자료파일, 'experiences/path-app/app.mjs', 'experiences/path-app/freshness.mjs']));
  assert.deepEqual(얹음.막힘, []);
  assert.deepEqual(얹음.새것, ['experiences/path-app/freshness.mjs']);
  // 빠진 원본
  assert.match(원본비교(공, 공.slice(0, 2), 허용).막힘.join(''), /빠진다: experiences\/path-app\/account\.mjs/);
});

test('공개 판 찾기 — git 판 그대로나 CRLF로 꺼낸 판의 해시가 맞는 것을 HEAD부터 거슬러 찾는다', () => {
  const 판 = { HEAD: Buffer.from('new\n'), c2: Buffer.from('old\nline\n'), c1: Buffer.from('older\n') };
  const 보기 = (args) => {
    if (args[0] === 'log') return 'c2\nc1\n';
    const [c] = args[1].split(':');
    if (!판[c]) throw new Error('없음');
    return 판[c];
  };
  assert.equal(공개판찾기('f', sha(판.c2), { 보기 }).커밋, 'c2');
  const w = 공개판찾기('f', sha(Buffer.from('old\r\nline\r\n')), { 보기 });
  assert.equal(w.커밋, 'c2');
  assert.equal(w.바이트.toString(), 'old\r\nline\r\n');
  assert.equal(공개판찾기('f', sha(Buffer.from('nothing')), { 보기 }), null);
  // git에 없는 판(남의 미공개 줄을 뺀 판)을 공개한 뒤에는 보관 폴더에서 되살린다
  const 보관 = mkdtempSync(path.join(os.tmpdir(), 'path-public-src-'));
  try {
    const 얹은판 = Buffer.from('mine only\n');
    writeFileSync(path.join(보관, sha(얹은판)), 얹은판);
    writeFileSync(path.join(보관, 'f'.repeat(64)), 'not matching');
    assert.equal(공개판찾기('f', sha(얹은판), { 보기, 보관 }).커밋, '보관');
    assert.equal(공개판찾기('f', 'f'.repeat(64), { 보기, 보관 }), null, '이름만 맞고 내용이 다르면 쓰지 않는다');
    assert.equal(공개판찾기('f', sha(판.c2), { 보기, 보관 }).커밋, 'c2', '보관에 없으면 git 기록');
  } finally { rmSync(보관, { recursive: true, force: true }); }
  assert.equal(crlf(Buffer.from([0, 10])), null, '바이너리는 줄끝을 바꾸지 않는다');
  assert.equal(crlf(Buffer.from('a\r\nb\n')).toString(), 'a\r\nb\r\n');
});

test('CSP — 물어보기 모듈이 없는 판은 Workspace를 열지 않는다', () => {
  const cfg = { supabaseUrl: 'https://auth.example.test', accountApiUrl: 'https://api.example.test' };
  assert.match(pathContentSecurityPolicy(cfg), /https:\/\/workspace\.synk\.im;/);
  assert.match(pathContentSecurityPolicy(cfg, { workspace: false }), /connect-src 'self' https:\/\/auth\.example\.test https:\/\/api\.example\.test;/);
  assert.match(pathContentSecurityPolicy(null, { workspace: false }), /connect-src 'none'/);
});
