// 2차 GCS 암호 백업(tools/복원/GCS백업.mjs)과 아침 점검 판정(tools/lib/GCS백업점검.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { createRequire } from 'node:module';
import * as G from '../tools/복원/GCS백업.mjs';

const require = createRequire(import.meta.url);
const 암호 = require('../tools/복원/암호.js');
const { GCS백업점검 } = require('../tools/lib/GCS백업점검.js');

let 임시, 공개키;
before(() => {
  임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'GCS백업-'));
  공개키 = crypto.generateKeyPairSync('rsa', { modulusLength: 4096 }).publicKey.export({ type: 'spki', format: 'pem' });
});
after(() => fs.rmSync(임시, { recursive: true, force: true }));

async function 암호문(파일, 내용 = crypto.randomBytes(5000)) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  await 암호.encryptStream(공개키, Readable.from([내용]), 파일, path.basename(파일));
  return 파일;
}
const md5 = (p) => crypto.createHash('md5').update(fs.readFileSync(p)).digest('base64');
const 쓰기 = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); return p; };

function 안전버킷() {
  const b = G.버킷몸통();
  return { ...b, location: 'ASIA-NORTHEAST3' };
}

function 가짜GCS({ 버킷 = 안전버킷(), iam = { bindings: [{ role: 'roles/storage.admin', members: ['user:owner@example.com'] }] }, 원격 = new Map(), md5바꿈 = false } = {}) {
  const 올린것 = [];
  return {
    올린것,
    async 버킷읽기() { return 버킷; },
    async iam읽기() { return iam; },
    async 목록() { return 원격; },
    async 목록객체() { return 원격; },
    async 올리기(파일, 객체, 크기, m) {
      올린것.push(객체);
      const 실제 = md5(파일);
      원격.set(객체, { md5Hash: 실제, size: 크기 });
      return { name: 객체, md5Hash: md5바꿈 ? 'AAAAAAAAAAAAAAAAAAAAAA==' : 실제, size: String(크기) };
    },
  };
}

test('고정 대상', () => {
  assert.equal(G.PROJECT, 'project-ca6bc991-c9d4-42ba-8b2');
  assert.equal(G.BUCKET, 'synk-vault-backup-unmet25');
  assert.equal(G.LOCATION, 'ASIA-NORTHEAST3');
  assert.equal(G.MAGIC, 'SYNK-ENC-1\n');
});

test('암호문검사: 실제 SYNK-ENC-1만 통과하고 평문 · 비밀값 · 잘린 파일은 거절한다', async () => {
  const 진짜 = await 암호문(path.join(임시, '검사', '작업기록-20261207T000000Z-001-abcdef.tar.zst.enc'));
  const v = G.암호문검사(진짜);
  assert.equal(v.ok, true, v.까닭);
  assert.equal(v.크기, fs.statSync(진짜).size);

  const 평문enc = 쓰기(path.join(임시, '검사', '평문.zip.enc'), 'PK\u0003\u0004 plain zip pretending');
  assert.match(G.암호문검사(평문enc).까닭, /SYNK-ENC-1/);
  for (const n of ['.env', 'secrets.json', 'note.txt', '비밀키_잠금.json']) {
    const p = 쓰기(path.join(임시, '검사', n), 'SYNK-ENC-1\n{}');
    assert.equal(G.암호문검사(p).ok, false, n);
  }
  const 조각 = 쓰기(path.join(임시, '검사', 'x.tar.zst.enc.part'), fs.readFileSync(진짜));
  assert.equal(G.암호문검사(조각).ok, false);

  // 머리만 있고 암호문 + 태그가 없다
  const 원문 = fs.readFileSync(진짜);
  const nl = 원문.indexOf(10, G.MAGIC.length);
  const 잘림 = 쓰기(path.join(임시, '검사', '잘림.enc'), 원문.subarray(0, nl + 1 + 10));
  assert.match(G.암호문검사(잘림).까닭, /태그/);

  // 머리 JSON은 있지만 알고리즘 · iv · 싼 열쇠가 틀리다
  const 머리 = JSON.parse(원문.subarray(G.MAGIC.length, nl).toString());
  const 바꾼 = (고침) => Buffer.concat([Buffer.from(G.MAGIC + JSON.stringify({ ...머리, ...고침 }) + '\n'), crypto.randomBytes(100)]);
  assert.match(G.암호문검사(쓰기(path.join(임시, '검사', 'a.enc'), 바꾼({ alg: 'none' }))).까닭, /알고리즘/);
  assert.match(G.암호문검사(쓰기(path.join(임시, '검사', 'b.enc'), 바꾼({ iv: 'AAAA' }))).까닭, /iv/);
  assert.match(G.암호문검사(쓰기(path.join(임시, '검사', 'c.enc'), 바꾼({ wrappedKey: 'AAAA' }))).까닭, /싼 열쇠/);
  assert.match(G.암호문검사(쓰기(path.join(임시, '검사', 'd.enc'), Buffer.from('SYNK-ENC-1\n{not json\n' + 'x'.repeat(100)))).까닭, /JSON/);
});

test('버킷몸통은 비공개 · 균일 접근 · 버전 · 30일/5세대 수명주기를 담고 보안 검사를 통과한다', () => {
  const b = G.버킷몸통();
  assert.equal(b.iamConfiguration.publicAccessPrevention, 'enforced');
  assert.equal(b.iamConfiguration.uniformBucketLevelAccess.enabled, true);
  assert.equal(b.versioning.enabled, true);
  assert.deepEqual(b.lifecycle.rule.map((r) => r.condition), [{ daysSinceNoncurrentTime: 30 }, { numNewerVersions: 5 }]);
  assert.deepEqual(G.버킷보안검사(b, { bindings: [] }), { ok: true, 문제: [] });
});

test('버킷보안검사: 공개 가능성은 하나라도 실패다', () => {
  const b = G.버킷몸통();
  const 고친 = (iamc) => ({ ...b, iamConfiguration: { ...b.iamConfiguration, ...iamc } });
  assert.equal(G.버킷보안검사(고친({ publicAccessPrevention: 'inherited' })).ok, false);
  assert.equal(G.버킷보안검사(고친({ uniformBucketLevelAccess: { enabled: false } })).ok, false);
  assert.equal(G.버킷보안검사({ ...b, versioning: { enabled: false } }).ok, false);
  assert.equal(G.버킷보안검사({ ...b, location: 'US' }).ok, false);
  assert.equal(G.버킷보안검사({ ...b, lifecycle: { rule: [] } }).ok, false);
  assert.equal(G.버킷보안검사(b, { bindings: [{ role: 'roles/storage.objectViewer', members: ['allUsers'] }] }).ok, false);
  assert.equal(G.버킷보안검사(b, { bindings: [{ role: 'roles/storage.objectViewer', members: ['allAuthenticatedUsers'] }] }).ok, false);
});

test('인자파싱', () => {
  assert.deepEqual(G.인자파싱([]), { 버킷준비: false, 원본: [], 접두사: 'pc-vault', 최대파일MB: 16384, 미리보기: false, 점검: false });
  const r = G.인자파싱(['--원본', 'A', '--원본', 'B', '--접두사', 'pc-2', '--최대파일MB', '64', '--미리보기']);
  assert.deepEqual(r.원본, ['A', 'B']);
  assert.equal(r.접두사, 'pc-2'); assert.equal(r.최대파일MB, 64); assert.equal(r.미리보기, true);
  assert.equal(G.인자파싱(['--버킷준비']).버킷준비, true);
  assert.throws(() => G.인자파싱(['--접두사', '../x']), /접두사/);
  assert.throws(() => G.인자파싱(['--최대파일MB', '0']), /최대파일MB/);
  assert.equal(G.인자파싱(['--최대파일MB', String(G.기본최대MB)]).최대파일MB, G.기본최대MB, '기본값은 손으로 적어도 받는다');
  assert.throws(() => G.인자파싱(['--원본']), /값/);
  assert.throws(() => G.인자파싱(['--버킷준비', '--미리보기']), /혼자/);
  assert.throws(() => G.인자파싱(['--없음']), /모르는/);
});

test('객체이름 · 이름표', () => {
  assert.equal(G.객체이름('pc-vault', 'SYNK_복원', '창고장부\\a.tar.zst.enc'), 'pc-vault/SYNK_복원/창고장부/a.tar.zst.enc');
  assert.throws(() => G.객체이름('pc-vault', 'x', '../a.enc'));
  assert.equal(G.이름표만들기('C:/어딘가/My Vault!'), '원본-My_Vault_');
});

test('수집: .enc만 보고, 위장 평문은 거절하고, 크기 초과와 같은 조각 사본을 가른다', async () => {
  const D = path.join(임시, '수집', 'D'), Gd = path.join(임시, '수집', 'G');
  const a = await 암호문(path.join(D, '창고장부', '창고장부-1.tar.zst.enc'));
  fs.mkdirSync(path.join(Gd, '창고장부'), { recursive: true });
  fs.copyFileSync(a, path.join(Gd, '창고장부', '창고장부-1.tar.zst.enc')); // G: 사본(같은 객체 이름)
  await 암호문(path.join(Gd, '열쇠', '열쇠-1.tar.zst.enc'));
  await 암호문(path.join(Gd, '대화기록', '큰-1.tar.zst.enc'), crypto.randomBytes(300 * 1024));
  쓰기(path.join(D, '창고장부', '.묶음잠금'), '');
  쓰기(path.join(D, '평문.json'), '{"secret":1}');
  쓰기(path.join(D, '.env'), 'TOKEN=1');
  쓰기(path.join(Gd, '위장.zip.enc'), 'plain');
  const r = G.수집({ 원본들: [{ 경로: D, 이름표: 'SYNK_복원' }, { 경로: Gd, 이름표: 'SYNK_복원' }, { 경로: path.join(임시, '없는폴더'), 이름표: 'x', 선택: true }], 최대바이트: 200 * 1024 });
  assert.deepEqual(r.후보.map((x) => x.객체).sort(), ['pc-vault/SYNK_복원/열쇠/열쇠-1.tar.zst.enc', 'pc-vault/SYNK_복원/창고장부/창고장부-1.tar.zst.enc']);
  assert.equal(r.중복, 1);
  assert.equal(r.큰것.length, 1);
  assert.equal(r.거절.length, 1);
  assert.match(r.거절[0].경로, /위장\.zip\.enc$/);
  assert.ok(!r.후보.some((x) => /\.json$|\.env$/.test(x.경로)));
});

test('백업실행: 새것만 올리고, 같은 md5는 건너뛰고, 영수증을 원자적으로 쓴다', async () => {
  const 뿌리 = path.join(임시, '실행1');
  const a = await 암호문(path.join(뿌리, '작업기록', 'a.tar.zst.enc'));
  await 암호문(path.join(뿌리, '작업기록', 'b.tar.zst.enc'));
  쓰기(path.join(뿌리, 'plain.txt'), 'hello');
  const 원격 = new Map([['pc-vault/SYNK_복원/작업기록/a.tar.zst.enc', { md5Hash: md5(a), size: fs.statSync(a).size }]]);
  const gcs = 가짜GCS({ 원격 });
  const 영수증경로 = path.join(임시, '영수증1', 'latest.json');
  const r = await G.백업실행({ gcs, 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로, 지금: () => new Date('2026-12-07T19:20:00Z') });
  assert.deepEqual(gcs.올린것, ['pc-vault/SYNK_복원/작업기록/b.tar.zst.enc']);
  assert.equal(r.ok, true); assert.equal(r.uploaded, 1); assert.equal(r.skipped, 1); assert.equal(r.failed, 0);
  const 쓴 = JSON.parse(fs.readFileSync(영수증경로, 'utf8'));
  assert.equal(쓴.schema, 'synk-gcs-backup/v1');
  assert.equal(쓴.bucket, 'synk-vault-backup-unmet25');
  for (const k of ['ranAt', 'ok', 'uploaded', 'skipped', 'failed', 'totalBytes', 'errors']) assert.ok(k in 쓴, k);
  assert.equal(쓴.totalBytes, fs.statSync(path.join(뿌리, '작업기록', 'b.tar.zst.enc')).size);
  assert.deepEqual(fs.readdirSync(path.dirname(영수증경로)), ['latest.json'], '임시 파일이 남지 않는다');
  // 두 번째 회차는 전송 0
  const r2 = await G.백업실행({ gcs, 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로 });
  assert.equal(r2.uploaded, 0); assert.equal(r2.skipped, 2); assert.equal(gcs.올린것.length, 1);
});

test('백업실행: G:가 붙어 있으면 임시 자리는 보지 않고, G:가 없으면 임시 자리를 보되 그사이 치워진 조각은 실패로 적지 않는다', async () => {
  // 12-25에 두 번 실패했다. 04:51에는 G:에도 있는 열쇠 조각이, 07:05에는 77yuhbs에만 가는 대화기록 조각이 임시 자리에서 치워지자 회차가 실패로 적혔다.
  const 조각들 = ['대화기록/b.tar.zst.enc', '열쇠/a.tar.zst.enc', '작업방식/작업방식-최신.zip.enc'], [대화, 열쇠, 방식] = 조각들;
  let 번 = 0;
  const 회차 = async ({ G에 = [], 치움 = [], 때 = '읽기', 위장 = [] } = {}) => {
    const 뿌리 = path.join(임시, '치워짐', String(++번)), 자리 = (x) => path.join(뿌리, x), gcs = 가짜GCS(), 원래 = { ...gcs };
    for (const x of 조각들) await 암호문(자리(`D/${x}`));
    for (const x of G에) 쓰기(자리(`G/${x}`), fs.readFileSync(자리(`D/${x}`)));
    for (const x of 위장) 쓰기(자리(x), 'plain');
    const 치우기 = () => { for (const x of 치움) fs.rmSync(자리(x), { recursive: true, force: true }); };
    if (때 === '목록') gcs.목록 = async () => Object.assign(new Map(), { get: 치우기 }); // 목록을 만들며 첫 조각을 여는 사이
    if (때 === '읽기') gcs.목록 = async () => { setImmediate(치우기); return 원래.목록(); }; // 목록은 한 번에 만들어지므로, 만든 뒤 첫 md5를 기다리는 사이
    if (때 === '올리기') gcs.올리기 = async (...값) => { const 답 = await 원래.올리기(...값); 치우기(); return 답; }; // 첫 조각을 올리는 사이
    const 원본들 = [{ 경로: 자리('D'), 이름표: 'SYNK_복원', 선택: true, 임시: true }, { 경로: 자리('G'), 이름표: 'SYNK_복원', 선택: true }];
    const r = await G.백업실행({ gcs, 원본들, 영수증경로: 자리('영수증/latest.json') });
    assert.ok(치움.every((x) => !fs.existsSync(자리(x))), '회차 도중에 치워졌다');
    return [r.ok, r.failed, r.rejected, gcs.올린것.map((x) => x.replace('pc-vault/SYNK_복원/', '')).sort()];
  };
  assert.deepEqual(await 회차(), [true, 0, 0, 조각들], 'G:가 없으면 임시 자리를 본다');
  assert.deepEqual(await 회차({ G에: [열쇠], 치움: 조각들.map((x) => `D/${x}`) }), [true, 0, 0, [열쇠]], 'G:가 붙어 있으면 임시 자리가 비워져도 상관없다');
  assert.deepEqual(await 회차({ 치움: [`D/${대화}`], 때: '목록' }), [true, 0, 0, [열쇠, 방식]]);
  assert.deepEqual(await 회차({ 치움: [`D/${열쇠}`], 때: '읽기' }), [true, 0, 0, [대화, 방식]]);
  assert.deepEqual(await 회차({ 치움: [`D/${열쇠}`], 때: '올리기' }), [true, 0, 0, [대화, 방식]]);
  assert.deepEqual(await 회차({ G에: [대화, 열쇠], 치움: [`G/${열쇠}`] }), [false, 1, 0, [대화]], 'G:의 조각이 없어진 것은 실패다');
  assert.deepEqual(await 회차({ 위장: ['D/열쇠/위장.zip.enc'] }), [false, 1, 1, 조각들], '임시 자리에 그대로 있는 가짜는 실패다');
  assert.deepEqual(await 회차({ 치움: ['D'], 때: '올리기' }), [false, 2, 0, [대화]], '임시 자리째 없어진 것은 치운 것이 아니다');
  assert.deepEqual(G.기본원본().map((x) => [x.이름표, x.임시 === true]), [['SYNK_복원', true], ['SYNK_복원', true], ['SYNK_복원', false], ['원본창고상태', false]]);
});

test('백업실행: GCS md5가 다르면 실패로 센다', async () => {
  const 뿌리 = path.join(임시, '실행2');
  await 암호문(path.join(뿌리, 'x', 'a.zip.enc'));
  const gcs = 가짜GCS({ md5바꿈: true });
  const 영수증경로 = path.join(임시, '영수증2', 'latest.json');
  const r = await G.백업실행({ gcs, 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로 });
  assert.equal(r.ok, false); assert.equal(r.failed, 1); assert.equal(r.uploaded, 0);
  assert.match(r.errors[0], /md5 불일치/);
});

test('백업실행: 위장 .enc는 올리지 않고 실패로 센다', async () => {
  const 뿌리 = path.join(임시, '실행3');
  쓰기(path.join(뿌리, '비밀.docs.json.enc'), '{"token":"secret"}');
  const gcs = 가짜GCS();
  const r = await G.백업실행({ gcs, 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로: path.join(임시, '영수증3', 'latest.json') });
  assert.deepEqual(gcs.올린것, []);
  assert.equal(r.ok, false); assert.equal(r.rejected, 1);
});

test('백업실행: 버킷이 공개될 수 있으면 아무것도 올리지 않고 던지며 실패 영수증을 남긴다', async () => {
  const 뿌리 = path.join(임시, '실행4');
  await 암호문(path.join(뿌리, 'x', 'a.tar.zst.enc'));
  const 영수증경로 = path.join(임시, '영수증4', 'latest.json');
  const b = 안전버킷();
  for (const gcs of [
    가짜GCS({ 버킷: { ...b, iamConfiguration: { ...b.iamConfiguration, publicAccessPrevention: 'inherited' } } }),
    가짜GCS({ iam: { bindings: [{ role: 'roles/storage.objectViewer', members: ['allUsers'] }] } }),
    가짜GCS({ 버킷: null }),
  ]) {
    await assert.rejects(() => G.백업실행({ gcs, 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로 }), /올리지 않는다|버킷준비/);
    assert.deepEqual(gcs.올린것, []);
    const 쓴 = JSON.parse(fs.readFileSync(영수증경로, 'utf8'));
    assert.equal(쓴.ok, false);
    assert.equal(GCS백업점검({ 경로: 영수증경로 }).상태, '실패');
  }
});

test('백업실행: 미리보기는 올리지도 영수증을 쓰지도 않는다', async () => {
  const 뿌리 = path.join(임시, '실행5');
  await 암호문(path.join(뿌리, 'x', 'a.tar.zst.enc'));
  const gcs = 가짜GCS();
  const 영수증경로 = path.join(임시, '영수증5', 'latest.json');
  const r = await G.백업실행({ gcs, 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로, 미리보기: true });
  assert.equal(r.planned, 1);
  assert.deepEqual(gcs.올린것, []);
  assert.equal(fs.existsSync(영수증경로), false);
});

test('md5캐시: 크기 · 수정 시각이 같으면 다시 읽지 않는다', async () => {
  const p = await 암호문(path.join(임시, '캐시', 'a.enc'));
  const 캐시파일 = path.join(임시, '캐시', 'md5캐시.json');
  const c1 = G.md5캐시({ 파일: 캐시파일 });
  assert.equal(await c1.얻기(p), md5(p));
  c1.저장();
  const 표 = JSON.parse(fs.readFileSync(캐시파일, 'utf8'));
  표[path.resolve(p)].md5 = 'cached';
  fs.writeFileSync(캐시파일, JSON.stringify(표));
  assert.equal(await G.md5캐시({ 파일: 캐시파일 }).얻기(p), 'cached');
});

test('GCS클라이언트.올리기: 프로젝트 헤더 · 이어 올리기 조각, 평문은 보내기 전에 멈춘다', async () => {
  const p = await 암호문(path.join(임시, '올리기', 'a.tar.zst.enc'));
  const 크기 = fs.statSync(p).size;
  const 부름 = [];
  const fetchImpl = async (url, o) => {
    부름.push({ url, o });
    if (o.method === 'POST') return { ok: true, status: 200, headers: new Headers({ location: 'https://storage.googleapis.com/upload/x?upload_id=1' }) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ md5Hash: md5(p), size: String(크기) }) };
  };
  const gcs = G.GCS클라이언트({ tok: 'T', fetchImpl });
  const 답 = await gcs.올리기(p, 'pc-vault/a', 크기, md5(p));
  assert.equal(답.md5Hash, md5(p));
  assert.equal(부름[0].o.headers['x-goog-user-project'], G.PROJECT);
  assert.match(부름[0].url, /\/b\/synk-vault-backup-unmet25\/o\?uploadType=resumable/);
  assert.equal(부름[1].o.headers['content-range'], `bytes 0-${크기 - 1}/${크기}`);

  const 평문 = 쓰기(path.join(임시, '올리기', 'p.enc'), 'plain text '.repeat(10));
  부름.length = 0;
  await assert.rejects(() => gcs.올리기(평문, 'pc-vault/p', fs.statSync(평문).size, 'x'), /SYNK-ENC-1/);
  assert.ok(!부름.some((x) => x.o.method === 'PUT'), '평문 조각은 한 바이트도 보내지 않는다');

  // 올리기 자리가 GCS가 아니면 멈춘다
  const 나쁜 = G.GCS클라이언트({ tok: 'T', fetchImpl: async () => ({ ok: true, status: 200, headers: new Headers({ location: 'https://evil.example/x' }) }) });
  await assert.rejects(() => 나쁜.올리기(p, 'pc-vault/a', 크기, 'x'), /GCS가 아니다/);
});

test('GCS백업점검: 미실행 · 정상 · 실패 · 오래됨 · 읽기실패', () => {
  const d = path.join(임시, '점검');
  fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, 'latest.json');
  const 지금 = Date.parse('2026-12-08T09:00:00+09:00');
  assert.deepEqual(GCS백업점검({ 경로: f, 지금 }), { 상태: '미실행', 문제: [], 경과시간: null, 영수증: null, 안내: [] });
  const 기본 = { schema: 'synk-gcs-backup/v1', ranAt: '2026-12-08T04:20:00+09:00', bucket: G.BUCKET, ok: true, uploaded: 1, skipped: 3, failed: 0, totalBytes: 10, errors: [] };
  fs.writeFileSync(f, JSON.stringify(기본));
  const 정상 = GCS백업점검({ 경로: f, 지금 });
  assert.equal(정상.상태, '정상'); assert.deepEqual(정상.문제, []);
  assert.ok(Math.abs(정상.경과시간 - 4.666) < 0.01);
  fs.writeFileSync(f, JSON.stringify({ ...기본, ok: false, failed: 2, errors: ['올리기 x: md5 불일치'] }));
  const 실패 = GCS백업점검({ 경로: f, 지금 });
  assert.equal(실패.상태, '실패'); assert.equal(실패.문제.length, 1); assert.match(실패.문제[0], /md5 불일치/);
  fs.writeFileSync(f, JSON.stringify({ ...기본, failed: 1 }));
  assert.equal(GCS백업점검({ 경로: f, 지금 }).상태, '실패');
  fs.writeFileSync(f, JSON.stringify(기본));
  const 오래 = GCS백업점검({ 경로: f, 지금: new Date(Date.parse(기본.ranAt) + 49 * 3600000) });
  assert.equal(오래.상태, '오래됨'); assert.equal(오래.문제.length, 1);
  assert.equal(GCS백업점검({ 경로: f, 지금: Date.parse(기본.ranAt) + 49 * 3600000, 최대경과시간: 72 }).상태, '정상');
  fs.writeFileSync(f, '{broken');
  assert.equal(GCS백업점검({ 경로: f, 지금 }).상태, '읽기실패');
  fs.writeFileSync(f, JSON.stringify({ ...기본, schema: 'other' }));
  assert.equal(GCS백업점검({ 경로: f, 지금 }).문제.length, 1);
});

/* ───────── 실전 테스트와 교차 검수 지적 보강 ───────── */

test('원본정하기: --원본을 주면 기본 원본에 덧붙이지 않고 준 폴더만 쓴다', () => {
  const 기본 = [{ 경로: 'G:/내 드라이브/SYNK_복원', 이름표: 'SYNK_복원' }];
  assert.deepEqual(G.원본정하기(G.인자파싱([]), 기본), 기본);
  const r = G.원본정하기(G.인자파싱(['--원본', 'C:/a/금고', '--원본', 'D:/b']), 기본);
  assert.deepEqual(r, [{ 경로: 'C:/a/금고', 이름표: '원본-금고', 선택: false }, { 경로: 'D:/b', 이름표: '원본-b', 선택: false }]);
  assert.ok(!r.some((x) => /G:/.test(x.경로)));
});

test('main: --원본만 주면 그 폴더만 올리고 기본 원본은 보지 않는다', async () => {
  const 내것 = path.join(임시, 'main원본', '금고');
  const 기본자리 = path.join(임시, 'main원본', '기본');
  await 암호문(path.join(내것, 'a.tar.zst.enc'));
  await 암호문(path.join(기본자리, 'b.tar.zst.enc'));
  const gcs = 가짜GCS();
  const 영수증경로 = path.join(임시, 'main원본', '영수증', 'latest.json');
  const 끝 = await G.main(['--원본', 내것], { 토큰: async () => 'T', gcs만들기: () => gcs, 영수증경로, 기본: [{ 경로: 기본자리, 이름표: 'SYNK_복원' }], 기록: () => {} });
  assert.equal(끝, 0);
  assert.deepEqual(gcs.올린것, ['pc-vault/원본-금고/a.tar.zst.enc']);
  // --원본이 없으면 기본 원본을 본다
  const gcs2 = 가짜GCS();
  await G.main([], { 토큰: async () => 'T', gcs만들기: () => gcs2, 영수증경로, 기본: [{ 경로: 기본자리, 이름표: 'SYNK_복원' }], 기록: () => {} });
  assert.deepEqual(gcs2.올린것, ['pc-vault/SYNK_복원/b.tar.zst.enc']);
});

test('수집: 크기 초과 파일은 열지 않고(stat만) 큰것으로 센다', async () => {
  const 뿌리 = path.join(임시, '큰것무열기');
  const 큰 = await 암호문(path.join(뿌리, '큰.tar.zst.enc'), crypto.randomBytes(300 * 1024));
  const 작은 = await 암호문(path.join(뿌리, '작은.tar.zst.enc'));
  const 연것 = [];
  const 원래 = fs.openSync;
  fs.openSync = (p, ...나머지) => { 연것.push(path.resolve(String(p))); return 원래(p, ...나머지); };
  let r;
  try { r = G.수집({ 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 최대바이트: 200 * 1024 }); } finally { fs.openSync = 원래; }
  assert.deepEqual(r.큰것, [{ 경로: 큰, 크기: fs.statSync(큰).size }]);
  assert.ok(!연것.includes(path.resolve(큰)), '512MB 초과(여기서는 200KB 초과) 파일은 열지 않는다');
  assert.ok(연것.includes(path.resolve(작은)), '기준 안쪽 새 파일은 여전히 머리를 연다');
  assert.deepEqual(r.후보.map((x) => x.경로), [작은]);
});

test('수집 · 백업실행: 캐시 md5가 원격 md5와 같은 파일은 다시 열지 않고 건너뛰고, 바뀐 파일은 다시 검사한다', async () => {
  const 뿌리 = path.join(임시, '재실행');
  const a = await 암호문(path.join(뿌리, 'a.tar.zst.enc'));
  const b = await 암호문(path.join(뿌리, 'b.tar.zst.enc'));
  const 캐시파일 = path.join(임시, '재실행캐시', 'md5캐시.json');
  const 영수증경로 = path.join(임시, '재실행영수증', 'latest.json');
  const 원격 = new Map();
  const gcs = 가짜GCS({ 원격 });
  const 원본들 = [{ 경로: 뿌리, 이름표: 'SYNK_복원' }];
  const r1 = await G.백업실행({ gcs, 원본들, 영수증경로, 캐시파일 });
  assert.equal(r1.uploaded, 2);

  // 조회는 파일 I/O 없이 (경로, size, mtimeMs) 일치만 본다
  const c = G.md5캐시({ 파일: 캐시파일 });
  assert.equal(c.조회(a, fs.statSync(a)), md5(a));
  assert.equal(c.조회(a, { ...fs.statSync(a), size: 1, mtimeMs: fs.statSync(a).mtimeMs }), null);

  // 두 번째 회차: a · b 모두 열지 않고 건너뛴다
  const 연것 = [];
  const 원래 = fs.openSync;
  const 원래스트림 = fs.createReadStream;
  fs.openSync = (p, ...나머지) => { 연것.push(path.resolve(String(p))); return 원래(p, ...나머지); };
  fs.createReadStream = (p, ...나머지) => { 연것.push(path.resolve(String(p))); return 원래스트림(p, ...나머지); };
  let r2;
  try { r2 = await G.백업실행({ gcs, 원본들, 영수증경로, 캐시파일 }); } finally { fs.openSync = 원래; fs.createReadStream = 원래스트림; }
  assert.equal(r2.uploaded, 0); assert.equal(r2.skipped, 2); assert.equal(r2.failed, 0);
  assert.ok(!연것.some((p) => p === path.resolve(a) || p === path.resolve(b)), `다시 연 파일: ${연것.join(', ')}`);
  const 모음 = G.수집({ 원본들, 원격, 캐시: G.md5캐시({ 파일: 캐시파일 }) });
  assert.ok(모음.후보.every((x) => x.이미확인됨 === true && x.md5 === 원격.get(x.객체).md5Hash));

  // 원격 md5가 다르면(다른 내용) 캐시가 있어도 다시 검사한다
  원격.set('pc-vault/SYNK_복원/a.tar.zst.enc', { md5Hash: 'AAAAAAAAAAAAAAAAAAAAAA==', size: 1 });
  const 모음2 = G.수집({ 원본들, 원격, 캐시: G.md5캐시({ 파일: 캐시파일 }) });
  assert.equal(모음2.후보.find((x) => x.경로 === a).이미확인됨, undefined);

  // 같은 자리 파일이 위장 평문으로 바뀌면(mtime · 크기가 달라져) 캐시를 믿지 않고 거절한다
  fs.writeFileSync(b, 'plain text now');
  const r3 = await G.백업실행({ gcs, 원본들, 영수증경로, 캐시파일 });
  assert.equal(r3.rejected, 1);
  assert.ok(!gcs.올린것.slice(2).includes('pc-vault/SYNK_복원/b.tar.zst.enc'));
});

test('수집: 같은 객체 · 같은 크기라도 머리 keyId · iv가 다르면 중복이 아니라 거절이다', async () => {
  const D = path.join(임시, '같은크기', 'D'), Gd = path.join(임시, '같은크기', 'G');
  const 내용 = crypto.randomBytes(5000);
  const a = await 암호문(path.join(D, 'x', '조각-1.tar.zst.enc'), 내용);
  const b = await 암호문(path.join(Gd, 'x', '조각-1.tar.zst.enc'), 내용); // 같은 평문 · 다른 iv로 따로 암호화
  assert.equal(fs.statSync(a).size, fs.statSync(b).size);
  const ka = G.암호문검사(a), kb = G.암호문검사(b);
  assert.ok(ka.keyId && ka.iv && ka.iv !== kb.iv);
  const r = G.수집({ 원본들: [{ 경로: D, 이름표: 'SYNK_복원' }, { 경로: Gd, 이름표: 'SYNK_복원' }] });
  assert.equal(r.중복, 0);
  assert.equal(r.거절.length, 1);
  assert.match(r.거절[0].까닭, /keyId · iv/);
  // 진짜 사본(같은 바이트)은 중복으로 친다
  fs.copyFileSync(a, b);
  const r2 = G.수집({ 원본들: [{ 경로: D, 이름표: 'SYNK_복원' }, { 경로: Gd, 이름표: 'SYNK_복원' }] });
  assert.equal(r2.중복, 1); assert.equal(r2.거절.length, 0);
});

test('백업실행: gcs.목록이 실패해도 실패 영수증을 남기고 던진다', async () => {
  const 뿌리 = path.join(임시, '목록실패');
  await 암호문(path.join(뿌리, 'a.tar.zst.enc'));
  const 영수증경로 = path.join(임시, '목록실패영수증', 'latest.json');
  const gcs = { ...가짜GCS(), async 목록() { throw new Error('목록 실패 503: backend'); } };
  await assert.rejects(() => G.백업실행({ gcs, 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로, 최대파일MB: 64 }), /목록 실패/);
  const 쓴 = JSON.parse(fs.readFileSync(영수증경로, 'utf8'));
  assert.equal(쓴.ok, false); assert.equal(쓴.failed, 1); assert.equal(쓴.maxFileMB, 64);
  assert.match(쓴.errors[0], /목록 실패/);
  assert.equal(GCS백업점검({ 경로: 영수증경로 }).상태, '실패');
  // 미리보기는 영수증을 쓰지 않는다
  const 미리경로 = path.join(임시, '목록실패미리', 'latest.json');
  await assert.rejects(() => G.백업실행({ gcs, 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로: 미리경로, 미리보기: true }));
  assert.equal(fs.existsSync(미리경로), false);
});

test('main: 토큰 갱신 실패 같은 백업 전 오류도 실제 회차면 실패 영수증을 남기고, 점검 · 미리보기는 남기지 않는다', async () => {
  const 영수증경로 = path.join(임시, '토큰실패', 'latest.json');
  const 토큰 = async () => { throw new Error('토큰 갱신 실패 400 — npx clasp login'); };
  await assert.rejects(() => G.main([], { 토큰, 영수증경로, 기본: [], 기록: () => {} }), /토큰 갱신 실패/);
  const 쓴 = JSON.parse(fs.readFileSync(영수증경로, 'utf8'));
  assert.equal(쓴.ok, false); assert.match(쓴.errors[0], /토큰 갱신 실패/);
  for (const 인자 of [['--점검'], ['--미리보기'], ['--버킷준비']]) {
    const 경로 = path.join(임시, '토큰실패', `${인자[0].slice(2)}.json`);
    await assert.rejects(() => G.main(인자, { 토큰, 영수증경로: 경로, 기본: [], 기록: () => {} }));
    assert.equal(fs.existsSync(경로), false, 인자[0]);
  }
  // 백업실행 안에서 이미 쓴 실패 영수증은 main이 다시 쓰지 않는다(첫 영수증의 오류가 남는다)
  const 경로2 = path.join(임시, '토큰실패', 'once.json');
  const gcs = { ...가짜GCS(), async 목록() { throw new Error('목록 첫 오류'); } };
  const e = await G.main([], { 토큰: async () => 'T', gcs만들기: () => gcs, 영수증경로: 경로2, 기본: [], 기록: () => {} }).catch((x) => x);
  assert.match(e.message, /목록 첫 오류/);
  assert.equal(e.실패영수증씀, true);
  assert.equal(G.실패영수증쓰기(e, { 영수증경로: 경로2 }), false);
});

test('P1#1 기본 한도 16384MB · 크기 초과가 있으면 회차와 아침 점검 모두 실패다', async () => {
  assert.equal(G.기본최대MB, 16384);
  assert.equal(G.인자파싱([]).최대파일MB, 16384);
  const 뿌리 = path.join(임시, '큰것안내');
  await 암호문(path.join(뿌리, '큰.tar.zst.enc'), crypto.randomBytes(1100 * 1024));
  await 암호문(path.join(뿌리, '작은.tar.zst.enc'));
  const 영수증경로 = path.join(임시, '큰것안내영수증', 'latest.json');
  const r = await G.백업실행({ gcs: 가짜GCS(), 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로, 최대파일MB: 1 });
  assert.equal(r.tooLarge, 1); assert.equal(r.maxFileMB, 1); assert.equal(r.ok, false); assert.equal(r.uploaded, 1);
  const v = GCS백업점검({ 경로: 영수증경로 });
  assert.equal(v.상태, '실패');
  assert.ok(v.문제.includes('GCS 2차 백업에서 크기 초과(1MB↑)로 건너뛴 암호 파일이 1건 있어요.'), v.문제.join(' / '));
  // ok: true로 적힌 옛 영수증도 tooLarge가 있으면 실패, maxFileMB가 없으면 4096으로 적는다
  fs.writeFileSync(영수증경로, JSON.stringify({ schema: 'synk-gcs-backup/v1', ranAt: new Date().toISOString(), ok: true, failed: 0, tooLarge: 3 }));
  const 옛 = GCS백업점검({ 경로: 영수증경로 });
  assert.equal(옛.상태, '실패');
  assert.deepEqual(옛.문제, ['GCS 2차 백업에서 크기 초과(4096MB↑)로 건너뛴 암호 파일이 3건 있어요.']);
  // tooLarge가 0이거나 없는 영수증은 그대로 정상
  for (const 더 of [{ tooLarge: 0 }, {}]) {
    fs.writeFileSync(영수증경로, JSON.stringify({ schema: 'synk-gcs-backup/v1', ranAt: new Date().toISOString(), ok: true, failed: 0, ...더 }));
    const x = GCS백업점검({ 경로: 영수증경로 });
    assert.equal(x.상태, '정상'); assert.deepEqual(x.문제, []);
  }
});

test('P1#2 올리기: 시작 요청에 md5Hash를 싣고, 보낸 바이트 md5와 크기를 대조한다', async () => {
  const p = await 암호문(path.join(임시, '올리기md5', 'a.tar.zst.enc'));
  const 크기 = fs.statSync(p).size;
  const 진짜 = md5(p);
  const 부름 = [];
  const fetchImpl = async (url, o) => {
    부름.push({ url, o });
    if (o.method === 'POST') return { ok: true, status: 200, headers: new Headers({ location: 'https://storage.googleapis.com/upload/x?upload_id=1' }) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ md5Hash: 진짜, size: String(크기) }) };
  };
  const gcs = G.GCS클라이언트({ tok: 'T', fetchImpl });
  await gcs.올리기(p, 'pc-vault/a', 크기, 진짜);
  const 몸 = JSON.parse(부름[0].o.body);
  assert.equal(몸.md5Hash, 진짜, 'GCS가 세대 확정 전에 서버 체크섬을 대조하도록 md5Hash를 싣는다');
  assert.equal(몸.metadata['synk-local-md5'], 진짜);
  // 캐시 md5와 실제 보낸 바이트가 다르면(사이에 바뀜) 던진다
  부름.length = 0;
  await assert.rejects(() => gcs.올리기(p, 'pc-vault/a', 크기, 'AAAAAAAAAAAAAAAAAAAAAA=='), /보낸 바이트 md5가 다르다/);
  // 크기가 다르면 시작 요청도 보내지 않는다
  부름.length = 0;
  await assert.rejects(() => gcs.올리기(p, 'pc-vault/a', 크기 + 1, 진짜), /크기가 다르다/);
  assert.equal(부름.length, 0);
});

test('P2#11 올리기: 308 Range 헤더가 가리키는 자리부터 다시 보낸다', async () => {
  const p = await 암호문(path.join(임시, '올리기range', 'big.tar.zst.enc'), crypto.randomBytes(G.CHUNK + 1000));
  const 크기 = fs.statSync(p).size;
  const 진짜 = md5(p);
  const 범위들 = [];
  let 회 = 0;
  const fetchImpl = async (url, o) => {
    if (o.method === 'POST') return { ok: true, status: 200, headers: new Headers({ location: 'https://storage.googleapis.com/upload/x?upload_id=1' }) };
    범위들.push(o.headers['content-range']);
    회++;
    if (회 === 1) return { ok: false, status: 308, headers: new Headers({ range: 'bytes=0-999' }), arrayBuffer: async () => new ArrayBuffer(0) }; // 1000바이트만 받았다
    if (회 === 2) return { ok: false, status: 308, headers: new Headers({ range: `bytes=0-${1000 + G.CHUNK - 1}` }), arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ md5Hash: 진짜, size: String(크기) }) };
  };
  const 답 = await G.GCS클라이언트({ tok: 'T', fetchImpl }).올리기(p, 'pc-vault/big', 크기, 진짜);
  assert.equal(답.md5Hash, 진짜);
  assert.deepEqual(범위들, [`bytes 0-${G.CHUNK - 1}/${크기}`, `bytes 1000-${1000 + G.CHUNK - 1}/${크기}`, `bytes ${1000 + G.CHUNK}-${크기 - 1}/${크기}`]);
  // 뒤로 가거나 크기를 넘는 Range는 비정상
  const 나쁜 = (범위) => G.GCS클라이언트({ tok: 'T', fetchImpl: async (url, o) => o.method === 'POST'
    ? { ok: true, status: 200, headers: new Headers({ location: 'https://storage.googleapis.com/upload/x' }) }
    : { ok: false, status: 308, headers: new Headers({ range: 범위 }), arrayBuffer: async () => new ArrayBuffer(0) } });
  await assert.rejects(() => 나쁜(`bytes=0-${크기 + 5}`).올리기(p, 'o', 크기, 진짜), /비정상 308/);
});

test('P1#3 버킷보안검사: 최신 객체를 지울 수 있는 수명주기 규칙이 하나라도 있으면 실패다', () => {
  const b = G.버킷몸통();
  const 더한 = (규칙) => ({ ...b, lifecycle: { rule: [...b.lifecycle.rule, 규칙] } });
  for (const 규칙 of [
    { action: { type: 'Delete' }, condition: { age: 365 } },
    { action: { type: 'Delete' }, condition: { createdBefore: '2026-01-01' } },
    { action: { type: 'Delete' }, condition: { isLive: true } },
    { action: { type: 'Delete' }, condition: { daysSinceCustomTime: 1 } },
    { action: { type: 'Delete' }, condition: { customTimeBefore: '2026-01-01' } },
    { action: { type: 'Delete' }, condition: { matchesPrefix: ['pc-vault/'] } },
    { action: { type: 'Delete' }, condition: { matchesSuffix: ['.enc'] } },
    { action: { type: 'Delete' }, condition: { daysSinceNoncurrentTime: 30, age: 1 } },
    { action: { type: 'Delete' }, condition: {} },
    { action: { type: 'SetStorageClass', storageClass: 'ARCHIVE' }, condition: { age: 1 } },
  ]) {
    const v = G.버킷보안검사(더한(규칙));
    assert.equal(v.ok, false, JSON.stringify(규칙));
    assert.ok(v.문제.some((m) => /최신 백업을 지울 수 있는 수명주기 규칙이 있다/.test(m)), JSON.stringify(규칙));
  }
  // 비최신 세대만 지우는 추가 규칙은 괜찮다
  assert.equal(G.버킷보안검사(더한({ action: { type: 'Delete' }, condition: { numNewerVersions: 10 } })).ok, true);
});

test('P1#4 원본목록만들기: 끝 폴더 이름이 같은 두 --원본은 서로 다른 이름표가 되어 덮어쓰지 않는다', async () => {
  const A = path.join(임시, '같은끝', 'a', 'vault'), B = path.join(임시, '같은끝', 'b', 'vault');
  const 목록 = G.원본목록만들기([A, B, path.join(임시, '같은끝', 'other')]);
  assert.notEqual(목록[0].이름표, 목록[1].이름표);
  assert.match(목록[0].이름표, /^원본-vault-[0-9a-f]{6}$/);
  assert.equal(목록[2].이름표, '원본-other');
  assert.ok(목록.every((x) => x.선택 === false));
  // 같은 상대 경로 파일이 두 원본에 따로 있어도 둘 다 후보가 된다(거절 · 중복 없음)
  await 암호문(path.join(A, 'x.tar.zst.enc'));
  await 암호문(path.join(B, 'x.tar.zst.enc'));
  const r = G.수집({ 원본들: 목록.slice(0, 2) });
  assert.equal(r.후보.length, 2); assert.equal(r.거절.length, 0); assert.equal(r.중복, 0);
  assert.notEqual(r.후보[0].객체, r.후보[1].객체);
});

test('P1#4 수집: 크기 · keyId · iv가 같아도 바이트가 다르면 중복이 아니라 거절이다', async () => {
  const D = path.join(임시, '바이트다름', 'D'), Gd = path.join(임시, '바이트다름', 'G');
  const a = await 암호문(path.join(D, 'x', '조각.tar.zst.enc'));
  fs.mkdirSync(path.join(Gd, 'x'), { recursive: true });
  const 바뀐 = Buffer.from(fs.readFileSync(a));
  바뀐[바뀐.length - 1] ^= 0xff; // 머리는 그대로, 끝 바이트(GCM 태그)만 다르다
  const b = path.join(Gd, 'x', '조각.tar.zst.enc');
  fs.writeFileSync(b, 바뀐);
  const 원본들 = [{ 경로: D, 이름표: 'SYNK_복원' }, { 경로: Gd, 이름표: 'SYNK_복원' }];
  const r = G.수집({ 원본들 });
  assert.equal(r.중복, 0); assert.equal(r.거절.length, 1);
  assert.match(r.거절[0].까닭, /바이트 md5가 다른/);
  fs.copyFileSync(a, b);
  const r2 = G.수집({ 원본들 });
  assert.equal(r2.중복, 1); assert.equal(r2.거절.length, 0);
});

test('P2#13 수집: 기본 원본의 부재만 조용히 넘기고, 명시 원본 부재 · 비폴더 · 읽기 오류는 거절이다', async () => {
  const 없는 = path.join(임시, '부재', '없음');
  assert.deepEqual(G.수집({ 원본들: [{ 경로: 없는, 이름표: 'x', 선택: true }] }).거절, []);
  assert.ok(G.기본원본().every((x) => x.선택 === true));
  const r = G.수집({ 원본들: [{ 경로: 없는, 이름표: 'x', 선택: false }] });
  assert.equal(r.거절.length, 1); assert.match(r.거절[0].까닭, /ENOENT/);
  const 파일 = 쓰기(path.join(임시, '부재', '파일.txt'), 'x');
  assert.match(G.수집({ 원본들: [{ 경로: 파일, 이름표: 'x' }] }).거절[0].까닭, /폴더가 아니다/);

  // 권한 오류(EACCES)는 기본 원본이어도 거절
  const 뿌리 = path.join(임시, '부재', '권한');
  await 암호문(path.join(뿌리, '하위', 'a.tar.zst.enc'));
  const 원래stat = fs.statSync, 원래dir = fs.readdirSync;
  const 오류 = (code) => Object.assign(new Error(code), { code });
  fs.statSync = (p, ...n) => (path.resolve(String(p)) === path.resolve(뿌리) ? (() => { throw 오류('EACCES'); })() : 원래stat(p, ...n));
  let r2;
  try { r2 = G.수집({ 원본들: [{ 경로: 뿌리, 이름표: 'x', 선택: true }] }); } finally { fs.statSync = 원래stat; }
  assert.equal(r2.거절.length, 1); assert.match(r2.거절[0].까닭, /EACCES/);
  // 하위 폴더 readdir 실패(EIO)도 삼키지 않는다 → 백업실행 ok:false
  fs.readdirSync = (p, ...n) => (path.resolve(String(p)) === path.resolve(path.join(뿌리, '하위')) ? (() => { throw 오류('EIO'); })() : 원래dir(p, ...n));
  let r3;
  try { r3 = await G.백업실행({ gcs: 가짜GCS(), 원본들: [{ 경로: 뿌리, 이름표: 'x', 선택: true }], 영수증경로: path.join(임시, '부재', '영수증', 'latest.json') }); } finally { fs.readdirSync = 원래dir; }
  assert.equal(r3.ok, false); assert.equal(r3.rejected, 1);
  assert.match(r3.errors[0], /EIO/);
});

test('직접실행인가: 링크를 거쳐 띄워도 realpath로 같은 파일이면 참이다', (t) => {
  const 진짜 = path.resolve('tools/복원/GCS백업.mjs');
  assert.equal(G.직접실행인가(진짜, 진짜), true);
  assert.equal(G.직접실행인가(undefined, 진짜), false);
  const 링크 = path.join(임시, '링크복원');
  try { fs.symlinkSync(path.dirname(진짜), 링크, process.platform === 'win32' ? 'junction' : 'dir'); } catch (e) { t.skip(`링크를 만들 수 없음: ${e.code}`); return; }
  assert.equal(G.직접실행인가(path.join(링크, 'GCS백업.mjs'), 진짜), true);
});

/* ───────── 2026-12-08 토큰 만료 401 재발 방지 ───────── */

const 시작응답 = (상태 = 200) => (상태 === 200
  ? { ok: true, status: 200, headers: new Headers({ location: 'https://storage.googleapis.com/upload/x?upload_id=1' }) }
  : { ok: false, status: 상태, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) });
const 인증 = (o) => o.headers.authorization;

test('GCS클라이언트.부르기: 첫 401이면 토큰을 한 번 새로 받아 다시 보내고, 두 번 연속 401이면 한 번만 재시도하고 실패한다', async () => {
  const 본토큰 = [];
  let 발급 = 0;
  const 토큰얻기 = async () => `NEW${++발급}`;
  const fetchImpl = async (url, o) => {
    본토큰.push(인증(o));
    if (인증(o) === 'Bearer OLD') return { ok: false, status: 401, text: async () => '{"error":{"message":"expired"}}' };
    return { ok: true, status: 200, text: async () => JSON.stringify(G.버킷몸통()) };
  };
  const gcs = G.GCS클라이언트({ tok: 'OLD', 토큰얻기, fetchImpl });
  const b = await gcs.버킷읽기();
  assert.equal(b.name, G.BUCKET);
  assert.deepEqual(본토큰, ['Bearer OLD', 'Bearer NEW1']);
  assert.equal(발급, 1);
  // 새 토큰은 다음 요청에도 쓰고 다시 받지 않는다
  await gcs.버킷읽기();
  assert.equal(본토큰.at(-1), 'Bearer NEW1'); assert.equal(발급, 1);

  // 계속 401이면 재시도는 한 번뿐
  let 부른수 = 0; let 발급2 = 0;
  const 늘401 = G.GCS클라이언트({ tok: 'OLD', 토큰얻기: async () => `N${++발급2}`, fetchImpl: async () => { 부른수++; return { ok: false, status: 401, text: async () => '{}' }; } });
  await assert.rejects(() => 늘401.iam읽기(), /IAM 조회 실패 401/);
  assert.equal(부른수, 2); assert.equal(발급2, 1);

  // 토큰얻기가 없으면 예전처럼 재시도 없이 401
  let 부른수3 = 0;
  const 예전 = G.GCS클라이언트({ tok: 'OLD', fetchImpl: async () => { 부른수3++; return { ok: false, status: 401, text: async () => '{}' }; } });
  await assert.rejects(() => 예전.iam읽기(), /401/);
  assert.equal(부른수3, 1);
});

test('GCS클라이언트.올리기: 시작 요청이 401이면 새 토큰으로 한 번 다시 시작하고, 연속 401이면 올리기 시작 실패다', async () => {
  const p = await 암호문(path.join(임시, '올리기401', 'a.tar.zst.enc'));
  const 크기 = fs.statSync(p).size;
  const 진짜 = md5(p);
  const 시작토큰 = [];
  let 발급 = 0;
  const fetchImpl = async (url, o) => {
    if (o.method === 'POST') { 시작토큰.push(인증(o)); return 시작응답(인증(o) === 'Bearer OLD' ? 401 : 200); }
    return { ok: true, status: 200, text: async () => JSON.stringify({ md5Hash: 진짜, size: String(크기) }) };
  };
  const 답 = await G.GCS클라이언트({ tok: 'OLD', 토큰얻기: async () => `NEW${++발급}`, fetchImpl }).올리기(p, 'pc-vault/a', 크기, 진짜);
  assert.equal(답.md5Hash, 진짜);
  assert.deepEqual(시작토큰, ['Bearer OLD', 'Bearer NEW1']);

  let 시작수 = 0; let 발급2 = 0;
  const 늘401 = G.GCS클라이언트({ tok: 'OLD', 토큰얻기: async () => `N${++발급2}`, fetchImpl: async (url, o) => { if (o.method === 'POST') { 시작수++; return 시작응답(401); } throw new Error('PUT은 가면 안 된다'); } });
  await assert.rejects(() => 늘401.올리기(p, 'pc-vault/a', 크기, 진짜), /올리기 시작 실패 401/);
  assert.equal(시작수, 2); assert.equal(발급2, 1);
});

test('GCS클라이언트: refreshBeforeMs가 지나면 요청 전에 미리 새 토큰을 받고, 동시 요청은 발급 하나를 함께 기다린다', async () => {
  let 시각 = 1_000_000;
  let 발급 = 0;
  let 풀기;
  const 토큰얻기 = () => new Promise((res) => { 발급++; 풀기 = () => res(`NEW${발급}`); });
  const 본토큰 = [];
  const fetchImpl = async (url, o) => { 본토큰.push(인증(o)); return { ok: true, status: 200, text: async () => '{"bindings":[]}' }; };
  const gcs = G.GCS클라이언트({ tok: 'OLD', 토큰얻기, fetchImpl, 지금: () => 시각 });
  await gcs.iam읽기();
  시각 += 44 * 60_000;
  await gcs.iam읽기();
  assert.deepEqual(본토큰, ['Bearer OLD', 'Bearer OLD']);
  assert.equal(발급, 0, '45분 전에는 다시 받지 않는다');
  시각 += 60_000; // 45분
  const 둘 = Promise.all([gcs.iam읽기(), gcs.iam읽기()]);
  await new Promise((r) => setImmediate(r));
  assert.equal(발급, 1, '동시 요청이 발급 하나를 함께 기다린다');
  풀기();
  await 둘;
  assert.deepEqual(본토큰.slice(2), ['Bearer NEW1', 'Bearer NEW1']);

  // 발급이 실패하면 진행 중 표시를 비워 다음 요청이 다시 시도한다(쓸 토큰이 남아 있으면 그대로 보낸다)
  let 실패발급 = 0;
  const 본2 = [];
  let 시각2 = 0;
  const gcs2 = G.GCS클라이언트({ tok: 'OLD', 지금: () => 시각2, refreshBeforeMs: 10, 토큰얻기: async () => { 실패발급++; if (실패발급 === 1) throw new Error('일시 실패'); return 'NEW'; },
    fetchImpl: async (url, o) => { 본2.push(인증(o)); return { ok: true, status: 200, text: async () => '{}' }; } });
  시각2 = 20;
  await gcs2.iam읽기();
  await gcs2.iam읽기();
  assert.equal(실패발급, 2);
  assert.deepEqual(본2, ['Bearer OLD', 'Bearer NEW']);
});

test('main: 실제 클라이언트에 토큰얻기를 이어 주고, gcs만들기 주입은 두 번째 인자로 받는다', async () => {
  let 받은;
  let 토큰수 = 0;
  const gcs = 가짜GCS();
  await G.main(['--원본', path.join(임시, '없는폴더-main토큰')], { 토큰: async () => `T${++토큰수}`, gcs만들기: (t, 더) => { 받은 = { t, 더 }; return gcs; }, 영수증경로: path.join(임시, 'main토큰', 'latest.json'), 기본: [], 기록: () => {} }).catch(() => {});
  assert.equal(받은.t, 'T1');
  assert.equal(typeof 받은.더.토큰얻기, 'function');
  assert.equal(await 받은.더.토큰얻기(), 'T2');
});

test('백업실행: 영수증 ranAt은 끝난 시각, startedAt은 시작 시각이다', async () => {
  const 뿌리 = path.join(임시, '완료시각');
  await 암호문(path.join(뿌리, 'a.tar.zst.enc'));
  const 시각들 = ['2026-12-08T04:20:00.000Z', '2026-12-08T06:05:00.000Z'];
  let i = 0;
  const 영수증경로 = path.join(임시, '완료시각영수증', 'latest.json');
  await G.백업실행({ gcs: 가짜GCS(), 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로, 지금: () => new Date(시각들[Math.min(i++, 1)]) });
  const 쓴 = JSON.parse(fs.readFileSync(영수증경로, 'utf8'));
  assert.equal(쓴.startedAt, 시각들[0]);
  assert.equal(쓴.ranAt, 시각들[1]);
});

test('GA6 백업실행: startedAt은 버킷보안확인 이전 시각, ranAt은 완료 시각이고 미리보기도 startedAt < ranAt이다', async () => {
  const 뿌리 = path.join(임시, 'GA6시각');
  await 암호문(path.join(뿌리, 'a.tar.zst.enc'));
  for (const 미리보기 of [false, true]) {
    let 시계 = Date.parse('2026-12-08T04:20:00.000Z');
    const 흐름 = [];
    const 기본 = 가짜GCS();
    const gcs = {
      ...기본,
      async 버킷읽기() { 흐름.push(['버킷', 시계]); 시계 += 30 * 60_000; return 기본.버킷읽기(); },
      async 목록(x) { 흐름.push(['목록', 시계]); 시계 += 32 * 60_000; return 기본.목록(x); },
      async 올리기(...a) { 흐름.push(['올리기', 시계]); 시계 += 45 * 60_000; return 기본.올리기(...a); },
    };
    const 영수증경로 = path.join(임시, `GA6영수증-${미리보기}`, 'latest.json');
    const r = await G.백업실행({ gcs, 원본들: [{ 경로: 뿌리, 이름표: 'SYNK_복원' }], 영수증경로, 미리보기, 지금: () => new Date(시계) });
    assert.equal(r.startedAt, '2026-12-08T04:20:00.000Z', `미리보기=${미리보기}`);
    assert.ok(Date.parse(r.startedAt) <= 흐름[0][1], '버킷보안확인 이전에 찍는다');
    assert.ok(Date.parse(r.startedAt) < Date.parse(r.ranAt), 'startedAt < ranAt');
    assert.equal(r.ranAt, new Date(시계).toISOString(), 'ranAt은 완료 시각');
    if (미리보기) {
      assert.equal(r.ranAt, '2026-12-08T05:22:00.000Z');
      assert.equal(fs.existsSync(영수증경로), false);
    } else {
      assert.equal(r.ranAt, '2026-12-08T06:07:00.000Z');
      const 쓴 = JSON.parse(fs.readFileSync(영수증경로, 'utf8'));
      assert.equal(쓴.startedAt, r.startedAt);
      assert.equal(쓴.ranAt, r.ranAt);
    }
  }
});

test('GA7 main: gcs만들기 없이 fetchImpl만 주면 main이 만든 실제 GCS클라이언트가 첫 401에 토큰을 다시 받아 재시도한다', async () => {
  let 토큰수 = 0;
  const 본 = [];
  const 영수증경로 = path.join(임시, 'GA7', 'latest.json');
  const 버킷 = 안전버킷();
  const iam = { bindings: [{ role: 'roles/storage.admin', members: ['user:owner@example.com'] }] };
  let 버킷부름 = 0;
  const fetchImpl = async (url, o) => {
    본.push(`${o.method} ${new URL(url).pathname} ${o.headers.authorization}`);
    const 응답 = (status, j) => ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(j) });
    if (/\/iam$/.test(new URL(url).pathname)) return 응답(200, iam);
    버킷부름++;
    if (버킷부름 === 1) return 응답(401, { error: { message: 'expired' } });
    return 응답(200, 버킷);
  };
  const 기록들 = [];
  const 끝 = await G.main(['--점검'], { 토큰: async () => `T${++토큰수}`, fetchImpl, 영수증경로, 기록: (m) => 기록들.push(m) });
  assert.equal(토큰수, 2, '첫 401 뒤 토큰()을 한 번 더 부른다');
  assert.equal(본[0], `GET /storage/v1/b/${G.BUCKET} Bearer T1`);
  assert.equal(본[1], `GET /storage/v1/b/${G.BUCKET} Bearer T2`);
  assert.ok(본.slice(2).every((x) => x.endsWith('Bearer T2')));
  assert.ok(기록들.some((m) => m.startsWith('버킷 보안 정상')), 기록들.join('\n'));
  assert.equal(typeof 끝, 'number');
});

test('토큰: 전용 서비스 계정 키(SYNK_GCS_SA_KEY)로 RS256 JWT를 서명해 바꾸고, 깨진 키는 OAuth로 넘어가지 않고 실패한다', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = { type: 'service_account', client_email: 'backup-test@example.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.googleapis.com/token' };
  const 집 = path.join(임시, 'SA집'); fs.mkdirSync(집, { recursive: true });
  const 보낸 = [];
  const fetchImpl = async (url, o) => { 보낸.push({ url, body: new URLSearchParams(String(o.body)) }); return { ok: true, status: 200, json: async () => ({ access_token: 'SA-TOKEN' }) }; };
  const 지금 = () => Date.parse('2026-12-08T04:20:00Z');
  for (const 값 of [JSON.stringify(sa), 쓰기(path.join(임시, 'SA파일', 'sa.json'), JSON.stringify(sa))]) {
    보낸.length = 0;
    assert.equal(await G.토큰({ fetchImpl, env: { SYNK_GCS_SA_KEY: 값 }, home: 집, 지금 }), 'SA-TOKEN');
    assert.equal(보낸[0].url, 'https://oauth2.googleapis.com/token');
    assert.equal(보낸[0].body.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
    const [h, b, s] = 보낸[0].body.get('assertion').split('.');
    assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'RS256', typ: 'JWT' });
    const 몸 = JSON.parse(Buffer.from(b, 'base64url'));
    assert.equal(몸.iss, sa.client_email);
    assert.equal(몸.scope, 'https://www.googleapis.com/auth/devstorage.full_control');
    assert.equal(몸.aud, sa.token_uri);
    assert.equal(몸.exp - 몸.iat, 3600);
    assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${b}`), publicKey, Buffer.from(s, 'base64url')), 'RS256 서명이 공개키로 검증된다');
  }
  // 기본 자리 ~/SYNK_보안/gcs_vault_backup_sa.json(token_uri 생략 시 기본값)
  const { token_uri, ...uri없음 } = sa;
  쓰기(path.join(집, 'SYNK_보안', 'gcs_vault_backup_sa.json'), JSON.stringify(uri없음));
  보낸.length = 0;
  assert.equal(await G.토큰({ fetchImpl, env: {}, home: 집, 지금 }), 'SA-TOKEN');
  assert.equal(보낸[0].url, 'https://oauth2.googleapis.com/token');

  // 깨진 키는 fail-closed(.clasprc.json이 있어도 넘어가지 않는다)
  const 깨진집 = path.join(임시, 'SA깨진집');
  쓰기(path.join(깨진집, '.clasprc.json'), JSON.stringify({ client_id: 'c', client_secret: 's', refresh_token: 'r' }));
  const 안불림 = async () => { throw new Error('토큰 교환을 부르면 안 된다'); };
  const 나쁜것들 = [
    ['{ 깨짐', /JSON이 깨졌다/],
    [JSON.stringify({ ...sa, type: 'authorized_user' }), /type/],
    [JSON.stringify({ ...sa, client_email: '' }), /client_email/],
    [JSON.stringify({ ...sa, private_key: '-----BEGIN PRIVATE KEY-----\n\n-----END PRIVATE KEY-----\n' }), /private_key/],
    [JSON.stringify({ ...sa, token_uri: 'https://evil.example/token' }), /token_uri/],
  ];
  for (const [값, 꼴] of 나쁜것들) {
    await assert.rejects(() => G.토큰({ fetchImpl: 안불림, env: { SYNK_GCS_SA_KEY: 값 }, home: 깨진집 }), 꼴);
  }
  쓰기(path.join(깨진집, 'SYNK_보안', 'gcs_vault_backup_sa.json'), '{ 깨짐');
  await assert.rejects(() => G.토큰({ fetchImpl: 안불림, env: {}, home: 깨진집 }), /JSON이 깨졌다/);
  await assert.rejects(() => G.토큰({ fetchImpl: 안불림, env: { SYNK_GCS_SA_KEY: path.join(깨진집, '없는.json') }, home: 깨진집 }), /읽지 못했다/);

  // 키가 없으면 예전처럼 ~/.clasprc.json OAuth refresh_token
  const 예전집 = path.join(임시, 'OAuth집');
  쓰기(path.join(예전집, '.clasprc.json'), JSON.stringify({ tokens: { default: { client_id: 'c', client_secret: 's', refresh_token: 'r' } } }));
  보낸.length = 0;
  const oauth = async (url, o) => { 보낸.push({ url, body: new URLSearchParams(String(o.body)) }); return { ok: true, status: 200, json: async () => ({ access_token: 'OAUTH' }) }; };
  assert.equal(await G.토큰({ fetchImpl: oauth, env: {}, home: 예전집 }), 'OAUTH');
  assert.equal(보낸[0].body.get('grant_type'), 'refresh_token');
});
