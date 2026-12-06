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

test('공개 명세 정합 — outputFiles의 app.mjs 해시가 실제 공개본과 같으면 통과, 다르면 옛 manifest로 막는다', async () => {
  const { 공개명세정합검사, 옛명세막힘글 } = await import('../tools/path자료/공개판짓기.mjs');
  const 공개앱 = "const 안내 = '한국어 · 유학 ✓';\nexport default 안내;\n";
  const 명세 = { sourceFiles: [{ file: 'experiences/path-app/app.mjs', sha256: 'x' }], outputFiles: [{ file: 'app.mjs', sha256: sha(Buffer.from(공개앱, 'utf8')) }, { file: 'index.html', sha256: 'h' }] };
  assert.deepEqual(공개명세정합검사(명세, 공개앱), { 맞음: true, 대조: 'app.mjs' }, 'UTF-8 글로 받아도 같은 해시');
  assert.equal(공개명세정합검사(명세, Buffer.from(공개앱, 'utf8')).맞음, true, '바이트로 줘도 같다');
  const 다름 = 공개명세정합검사(명세, 공개앱 + '// 새 화면\n');
  assert.equal(다름.맞음, false);
  assert.equal(다름.막힘, 옛명세막힘글);
  assert.match(다름.막힘, /옛 manifest/);
  assert.equal(공개명세정합검사(명세, null).맞음, false, '공개본을 못 받으면 통과시키지 않는다');
  // outputFiles가 없어도 기존 manifest.files에 app.mjs가 있으면 대조한다(이미 공개된 명세 보호)
  const 구형명세 = { sourceFiles: 명세.sourceFiles, files: [{ name: 'app.mjs', sha256: sha(Buffer.from(공개앱, 'utf8')) }] };
  assert.deepEqual(공개명세정합검사(구형명세, 공개앱), { 맞음: true, 대조: 'app.mjs' });
  assert.equal(공개명세정합검사(구형명세, 공개앱 + '// 변함').맞음, false);
  // outputFiles·files 모두에 핵심 출력 파일이 없는 구판 명세는 막지 않고 경고만 남긴다(하위 호환)
  assert.deepEqual(공개명세정합검사({ sourceFiles: 명세.sourceFiles }, 공개앱), { 맞음: true, 명세출력미기재: true });
  // app.mjs 해시가 없어도 index.html 해시가 있으면 대조해야 하므로, 낱판만으로는 통과시키지 않는다(GA1)
  assert.equal(공개명세정합검사({ sourceFiles: 명세.sourceFiles, outputFiles: [{ file: 'index.html', sha256: 'h' }] }, 공개앱).맞음, false);
});

test('공개판짓기 main — 옛 manifest(app.mjs 해시 불일치)면 판을 되살리지 않고 끝 코드 3으로 멈춘다', async () => {
  const { main } = await import('../tools/path자료/공개판짓기.mjs');
  const 자리 = mkdtempSync(path.join(os.tmpdir(), 'path-public-stale-'));
  const 원래 = console.error; const 글 = [];
  console.error = (m) => { 글.push(String(m)); };
  try {
    const 출력 = path.join(자리, '후보');
    const 명세 = { sourceFiles: [{ file: 'experiences/path-app/app.mjs', sha256: 'old' }], outputFiles: [{ file: 'app.mjs', sha256: sha(Buffer.from('옛 판\n')) }] };
    const 코드 = await main([출력, path.join(자리, '없는설정.json')], { 명세, 공개본앱: '새 판\n' });
    assert.equal(코드, 3);
    assert.match(글.join('\n'), /막힘 · 공개본 build-manifest\.json의 app\.mjs 해시가 실제 공개본과 다르다\(옛 manifest\) — origin 판으로 manifest 포함 재공개 필요/);
    const { readdirSync } = await import('node:fs');
    assert.deepEqual(readdirSync(자리), [], '원본 되살림 폴더도 후보도 만들지 않는다');
  } finally { console.error = 원래; rmSync(자리, { recursive: true, force: true }); }
});

test('공개 명세 정합 — 여러 파일을 주면 명세의 app.mjs · index.html · styles.css를 모두 바이트로 대조한다', async () => {
  const { 공개명세정합검사 } = await import('../tools/path자료/공개판짓기.mjs');
  const 앱 = "export const 안내 = '유학 ✓';\n", 쪽글 = '<!doctype html><title>PATH · 유학</title>\n', 꾸밈 = ':root { --글: "가나다"; }\n';
  const 명세 = { sourceFiles: [], outputFiles: [
    { file: 'app.mjs', sha256: sha(Buffer.from(앱, 'utf8')) },
    { file: 'index.html', sha256: sha(Buffer.from(쪽글, 'utf8')) },
    { file: 'styles.css', sha256: sha(Buffer.from(꾸밈, 'utf8')) },
  ] };
  assert.deepEqual(공개명세정합검사(명세, { 'app.mjs': 앱, 'index.html': 쪽글, 'styles.css': 꾸밈 }), { 맞음: true, 대조: ['app.mjs', 'index.html', 'styles.css'] });
  assert.equal(공개명세정합검사(명세, new Map([['app.mjs', Buffer.from(앱)], ['index.html', Buffer.from(쪽글)], ['styles.css', new Uint8Array(Buffer.from(꾸밈))]])).맞음, true, 'Map · 바이트도 같다');
  const 꾸밈다름 = 공개명세정합검사(명세, { 'app.mjs': 앱, 'index.html': 쪽글, 'styles.css': 꾸밈 + '.x{}' });
  assert.equal(꾸밈다름.맞음, false);
  assert.equal(꾸밈다름.불일치파일, 'styles.css');
  assert.match(꾸밈다름.막힘, /styles\.css 해시가 실제 공개본과 다르다\(옛 manifest\)/);
  assert.equal(꾸밈다름.명세해시, 명세.outputFiles[2].sha256);
  const 빠짐 = 공개명세정합검사(명세, { 'app.mjs': 앱, 'styles.css': 꾸밈 });
  assert.equal(빠짐.맞음, false);
  assert.equal(빠짐.불일치파일, 'index.html');
  assert.equal(빠짐.공개해시, null);
  // outputFiles가 없으면 files에서 같은 세 파일을 찾는다
  const 구형 = { sourceFiles: [], files: 명세.outputFiles.map((x) => ({ name: x.file, sha256: x.sha256 })) };
  assert.equal(공개명세정합검사(구형, { 'app.mjs': 앱, 'index.html': 쪽글 + ' ', 'styles.css': 꾸밈 }).불일치파일, 'index.html');
  // 낱 글은 예전처럼 app.mjs만 본다
  assert.deepEqual(공개명세정합검사(명세, 앱), { 맞음: true, 대조: 'app.mjs' });
});

async function 막힘실행(덧, 명세) {
  const { main } = await import('../tools/path자료/공개판짓기.mjs');
  const 자리 = mkdtempSync(path.join(os.tmpdir(), 'path-public-files-'));
  const 원래 = console.error; const 글 = [];
  console.error = (m) => { 글.push(String(m)); };
  try {
    const 코드 = await main([path.join(자리, '후보'), path.join(자리, '없는설정.json')], { 명세, ...덧 });
    const { readdirSync } = await import('node:fs');
    return { 코드, 글: 글.join('\n'), 남은: readdirSync(자리) };
  } finally { console.error = 원래; rmSync(자리, { recursive: true, force: true }); }
}

test('공개판짓기 main — app.mjs는 같고 styles.css나 index.html만 다르면 끝 코드 3으로 멈춘다', async () => {
  const 앱 = '같은 판\n', 쪽글 = '<html>새</html>\n', 꾸밈 = 'body{}\n';
  const 명세 = { sourceFiles: [{ file: 'experiences/path-app/app.mjs', sha256: 'x' }], outputFiles: [
    { file: 'app.mjs', sha256: sha(Buffer.from(앱)) }, { file: 'index.html', sha256: sha(Buffer.from(쪽글)) }, { file: 'styles.css', sha256: sha(Buffer.from(꾸밈)) }] };
  const 꾸밈다름 = await 막힘실행({ 공개본파일들: { 'app.mjs': 앱, 'index.html': 쪽글, 'styles.css': 'body{color:red}\n' } }, 명세);
  assert.equal(꾸밈다름.코드, 3);
  assert.match(꾸밈다름.글, /막힘 · 공개본 build-manifest\.json의 styles\.css 해시가 실제 공개본과 다르다/);
  assert.deepEqual(꾸밈다름.남은, []);
  const 쪽다름 = await 막힘실행({ 공개본파일들: new Map([['app.mjs', 앱], ['index.html', '<html>옛</html>\n'], ['styles.css', 꾸밈]]) }, 명세);
  assert.equal(쪽다름.코드, 3);
  assert.match(쪽다름.글, /index\.html 해시가 실제 공개본과 다르다/);
  // 주입 없이 받을 때도 index.html · styles.css를 synk.im/path/app/<파일>?t=에서 받아 대조한다
  const 받은주소 = [];
  const fetch = async (url) => {
    받은주소.push(url);
    const 이름 = new URL(url).pathname.split('/').pop();
    const 몸 = { 'app.mjs': 앱, 'index.html': 쪽글, 'styles.css': 'body{color:red}\n' }[이름];
    return { ok: true, status: 200, text: async () => 몸, arrayBuffer: async () => { const b = Buffer.from(몸); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } };
  };
  const 받음 = await 막힘실행({ fetch }, 명세);
  assert.equal(받음.코드, 3);
  assert.match(받음.글, /styles\.css 해시가 실제 공개본과 다르다/);
  assert.ok(받은주소.some((u) => /^https:\/\/synk\.im\/path\/app\/index\.html\?t=\d+$/.test(u)), 받은주소.join(' '));
  assert.ok(받은주소.some((u) => /^https:\/\/synk\.im\/path\/app\/styles\.css\?t=\d+$/.test(u)), 받은주소.join(' '));
});

test('공개판짓기 main — 공개본을 받다 HTTP 503이나 네트워크 실패면 오류(1)가 아니라 막힘(3)으로 끝난다', async () => {
  const 명세 = { sourceFiles: [{ file: 'experiences/path-app/app.mjs', sha256: 'x' }], outputFiles: [{ file: 'app.mjs', sha256: 'a' }, { file: 'styles.css', sha256: 'c' }] };
  const 앱503 = await 막힘실행({ fetch: async () => ({ ok: false, status: 503 }) }, 명세);
  assert.equal(앱503.코드, 3);
  assert.match(앱503.글, /막힘 · 공개본 app\.mjs을 받지 못했다\(app\.mjs HTTP 503\)/);
  const 글던짐 = await 막힘실행({ 공개본글: async () => { throw new Error('app.mjs HTTP 503'); } }, 명세);
  assert.equal(글던짐.코드, 3);
  assert.deepEqual(글던짐.남은, []);
  const 꾸밈끊김 = await 막힘실행({ 공개본글: async () => '앱', fetch: async () => { throw new TypeError('fetch failed'); } }, 명세);
  assert.equal(꾸밈끊김.코드, 3);
  assert.match(꾸밈끊김.글, /공개본 styles\.css을 받지 못했다\(fetch failed\)/);
});

test('공개 명세 정합 — 명세에 app.mjs 해시가 빠진 불완전 명세(index.html만 있음)는 막는다(GA1 · r2 GA6)', async () => {
  const { 공개명세정합검사 } = await import('../tools/path자료/공개판짓기.mjs');
  const 쪽글 = '<html>공개</html>\n';
  const 명세 = { sourceFiles: [], outputFiles: [{ file: 'index.html', sha256: sha(Buffer.from(쪽글)) }] };
  const 누락 = 공개명세정합검사(명세, { 'app.mjs': '앱', 'index.html': 쪽글 });
  assert.equal(누락.맞음, false);
  assert.equal(누락.불일치파일, 'app.mjs');
  assert.match(누락.막힘, /app\.mjs 해시가 빠졌다/);
  assert.equal(공개명세정합검사(명세, '앱').맞음, false);
  const r = await 막힘실행({ 공개본파일들: { 'app.mjs': '앱', 'index.html': 쪽글 } }, 명세);
  assert.equal(r.코드, 3);
  assert.match(r.글, /app\.mjs 해시가 빠졌다/);
  assert.deepEqual(r.남은, []);
});

test('공개판짓기 main — app.mjs도 원시 바이트로 받아 BOM이 붙은 공개본이 명세와 다르면 막는다(GA2) · 받기마다 시한 신호를 붙인다(GA8)', async () => {
  const 앱글 = "export const 안내 = '유학';\n";
  const 명세 = { sourceFiles: [{ file: 'experiences/path-app/app.mjs', sha256: 'x' }], outputFiles: [{ file: 'app.mjs', sha256: sha(Buffer.from(앱글, 'utf8')) }] };
  const 공개바이트 = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(앱글, 'utf8')]);
  const 신호들 = [];
  const fetch = async (url, opts = {}) => {
    신호들.push(opts.signal);
    return { ok: true, status: 200, text: async () => 앱글 /* r.text()는 BOM을 뗀다 */, arrayBuffer: async () => 공개바이트.buffer.slice(공개바이트.byteOffset, 공개바이트.byteOffset + 공개바이트.length) };
  };
  const r = await 막힘실행({ fetch }, 명세);
  assert.equal(r.코드, 3, r.글);
  assert.match(r.글, /app\.mjs 해시가 실제 공개본과 다르다/);
  assert.deepEqual(r.남은, []);
  assert.ok(신호들.length >= 1 && 신호들.every((s) => s instanceof AbortSignal), '모든 받기에 시한 신호');
  // 시한이 지나면 시간 초과 막힘(3)
  const 느림 = await 막힘실행({ 시한ms: 20, fetch: (url, { signal }) => new Promise((_, 거절) => signal.addEventListener('abort', () => 거절(signal.reason))) }, 명세);
  assert.equal(느림.코드, 3);
  assert.match(느림.글, /공개본 app\.mjs을 받지 못했다\(시간 초과\)/);
});
