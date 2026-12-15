// PATH 공개판짓기 시험(2026-11-28): 공개본 원본 + 자료 파일로만 짓고, 남의 미공개 화면 코드가 섞이면 막는다.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 인자읽기, 원본비교, crlf, 공개판찾기, 자료파일 } from '../tools/path자료/공개판짓기.mjs';
import { pathContentSecurityPolicy } from '../tools/prepare-path-app-public.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
/** 저장소와 견줄 묶음 도구. 구현의 목록을 그대로 가져오면 도구 하나가 빠져도 함께 줄어 단언을 지나므로 글자로 적는다(4차 교차 검수 GA6). */
const 도구목록 = ['tools/prepare-path-app-public.mjs', 'tools/path자료/공개판짓기.mjs', 'tools/path자료/원문대조.mjs', 'tools/lib/묶음명세.cjs', 'tools/path유학자료만료.mjs', 'experiences/path-app/home-feed.mjs'];

test('인자 — 출력 · 설정 둘과 --얹기(경로만 또는 경로=파일)', () => {
  const o = 인자읽기(['out', 'cfg.json', '--얹기', 'experiences/path-app/app.mjs=C:/x/app.mjs', '--얹기', 'experiences/path-app/freshness.mjs']);
  assert.equal(o.출력, 'out');
  assert.equal(o.설정, 'cfg.json');
  assert.deepEqual([...o.얹기], [['experiences/path-app/app.mjs', 'C:/x/app.mjs'], ['experiences/path-app/freshness.mjs', null]]);
  assert.throws(() => 인자읽기(['out']), /쓰는 법/);
  assert.throws(() => 인자읽기(['out', 'cfg', '--얹기', '../밖.mjs']), /저장소 안/);
  assert.throws(() => 인자읽기(['out', 'cfg', '--얹기', 'tools/x.mjs']), /저장소 안/);
  assert.throws(() => 인자읽기(['out', 'cfg', '--얹기', 'experiences/../../밖.mjs']), /저장소 안/);
  assert.deepEqual([...인자읽기(['out', 'cfg', '--얹기', 'experiences/path-app/./study-data.mjs', '--얹기', 'experiences//path-app/x/../app.mjs=C:/x/./app.mjs']).얹기],
    [['experiences/path-app/study-data.mjs', null], ['experiences/path-app/app.mjs', 'C:/x/./app.mjs']], '같은 파일의 다른 표기를 하나로 읽는다');
  assert.equal(o.되돌리기, null);
  assert.equal(o.자료그대로, false);
  assert.equal(인자읽기(['out', 'cfg.json', '--자료그대로']).자료그대로, true);
  const 물림 = 인자읽기(['out', 'cfg.json', '--되돌리기', 'C:/앞 묶음', '--얹기', 'experiences/path-app/app.mjs']);
  assert.equal(물림.되돌리기, 'C:/앞 묶음');
  assert.deepEqual([물림.출력, 물림.설정, [...물림.얹기.keys()]], ['out', 'cfg.json', ['experiences/path-app/app.mjs']]);
  assert.throws(() => 인자읽기(['out', 'cfg', '--되돌리기']), /앞 묶음 폴더/);
  assert.throws(() => 인자읽기(['out', 'cfg', '--되돌리기', '--얹기']), /앞 묶음 폴더/);
  assert.throws(() => 인자읽기(['out', 'cfg', '--되돌리기', 'a', '--되돌리기', 'b']), /한 번만/);
  assert.deepEqual([o.잠금, [...o.빼기]], [null, []]);
  const 겉 = 인자읽기(['out', 'cfg.json', '--자료그대로', '--빼기', 'experiences/path-app/assets/옛그림.webp', '--잠금', '겉 공개']);
  assert.deepEqual([겉.잠금, [...겉.빼기]], ['겉 공개', ['experiences/path-app/assets/옛그림.webp']]);
  assert.throws(() => 인자읽기(['out', 'cfg', '--잠금', '--자료그대로']), /잠금을 잡은 이름/);
  assert.throws(() => 인자읽기(['out', 'cfg', '--빼기']), /원본 경로/);
  assert.throws(() => 인자읽기(['out', 'cfg', '--빼기', 'tools/x.mjs']), /저장소 안/);
  // = 뒤가 비면(없는 변수 따위) 작업본의 것을 말없이 얹지 않는다
  assert.throws(() => 인자읽기(['out', 'cfg', '--얹기', 'experiences/path-app/app.mjs=']), /= 뒤에 로컬 파일/);
  // 저장소의 판을 통째로 짓는 복구는 잠금하고만 쓴다
  assert.equal(o.모두, false);
  const 통째 = 인자읽기(['out', 'cfg.json', '--모두', '--잠금', '겉 공개']);
  assert.deepEqual([통째.모두, 통째.잠금], [true, '겉 공개']);
  for (const 더 of [[], ['--잠금', 'a', '--자료그대로'], ['--잠금', 'a', '--되돌리기', 'b'], ['--잠금', 'a', '--얹기', 'experiences/path-app/app.mjs'], ['--잠금', 'a', '--빼기', 'experiences/path-app/app.mjs']])
    assert.throws(() => 인자읽기(['out', 'cfg', '--모두', ...더]), /--모두는 --잠금/, 더.join(' '));
  // 되돌리기도 자료는 지금 공개본의 판으로 둔다. 둘을 함께 주면 어느 겉을 올리려는지 모르니 받지 않는다(5차 교차 검수 카본 B4)
  assert.throws(() => 인자읽기(['out', 'cfg', '--자료그대로', '--되돌리기', 'C:/앞 묶음']), /--자료그대로와 --되돌리기는 함께 주지 않는다/);
  // 이미 공개한 홈 자료를 바꾸는 겉 공개는 까닭을 밝힌다. 자료 회차에는 주지 않는다(6차 교차 검수 GA7)
  assert.throws(() => 인자읽기(['out', 'cfg', '--홈자료바꿈', '까닭']), /--홈자료바꿈은 --자료그대로나 --되돌리기와 함께 준다/);
  assert.equal(인자읽기(['out', 'cfg', '--자료그대로', '--홈자료바꿈', '홈 자료 함수가 바뀌었다']).홈자료바꿈, '홈 자료 함수가 바뀌었다');
  assert.equal(인자읽기(['out', 'cfg', '--되돌리기', 'C:/앞 묶음', '--홈자료바꿈', '앞 판의 홈 자료로']).홈자료바꿈, '앞 판의 홈 자료로');
  assert.equal(인자읽기(['out', 'cfg', '--자료그대로']).홈자료바꿈, undefined);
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
  // 빠진 원본은 이름으로 밝힌 것만 받고, 밝혔는데 그대로 남아 있으면 멈춘다
  assert.match(원본비교(공, 공.slice(0, 2), 허용).막힘.join(''), /빠진다: experiences\/path-app\/account\.mjs/);
  const 뺌 = 원본비교(공, 공.slice(0, 2), 허용, new Set(['experiences/path-app/account.mjs']));
  assert.deepEqual([뺌.막힘, 뺌.빠짐], [[], ['experiences/path-app/account.mjs']]);
  assert.match(원본비교(공, 공, 허용, new Set(['experiences/path-app/account.mjs'])).막힘.join(''), /빠지지 않았다.*account\.mjs/);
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
  // 저장소에 CRLF로 올라간 판도 LF로 꺼내 맞춰 본다. LF로 읽어 지은 묶음의 원본을 다음 회차가 찾는다(5차 교차 검수 카본 B3)
  const CRLF저장소 = (args) => (args[0] === 'log' ? '' : Buffer.from('윈도에서\r\n올린 판\r\n'));
  const lf = 공개판찾기('f', sha(Buffer.from('윈도에서\n올린 판\n')), { 보기: CRLF저장소 });
  assert.deepEqual([lf?.커밋, String(lf?.바이트)], ['HEAD', '윈도에서\n올린 판\n']);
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
    const 코드 = await main([path.join(자리, '후보'), path.join(자리, '없는설정.json')], { 명세, 쉬기: async () => {}, ...덧 });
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
  let 부름 = 0; const 쉰것 = [];
  const 앱503 = await 막힘실행({ fetch: async () => { 부름 += 1; return { ok: false, status: 503 }; }, 쉬기: async (ms) => { 쉰것.push(ms); } }, 명세);
  assert.equal(앱503.코드, 3);
  assert.match(앱503.글, /막힘 · 공개본 app\.mjs을 받지 못했다\(HTTP 503\)/);
  assert.deepEqual([부름, 쉰것], [3, [1000, 2000]], '잠깐 끊긴 것일 수 있어 세 번까지 받아 본다');
  부름 = 0;
  const 앱404 = await 막힘실행({ fetch: async () => { 부름 += 1; return { ok: false, status: 404 }; } }, 명세);
  assert.deepEqual([앱404.코드, 부름], [3, 1], '없는 파일은 다시 받아도 없다');
  assert.match(앱404.글, /\(HTTP 404\)/);
  const 글던짐 = await 막힘실행({ 공개본글: async () => { throw new Error('app.mjs HTTP 503'); } }, 명세);
  assert.equal(글던짐.코드, 3);
  assert.deepEqual(글던짐.남은, []);
  const 꾸밈끊김 = await 막힘실행({ 공개본글: async () => '앱', fetch: async () => { throw new TypeError('fetch failed'); } }, 명세);
  assert.equal(꾸밈끊김.코드, 3);
  assert.match(꾸밈끊김.글, /공개본 styles\.css을 받지 못했다\(fetch failed\)/);
});

test('공개본 받기 — 한 번 끊기거나 5xx가 와도 이어서 받은 바이트를 쓴다(2026-12-15)', async () => {
  const { 공개본파일받기 } = await import('../tools/path자료/공개판짓기.mjs');
  const 차례 = [() => { throw new TypeError('fetch failed'); }, () => ({ ok: false, status: 502 }), () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array(Buffer.from('셋째에 받음')).buffer })];
  let 부름 = 0;
  const 받은 = await 공개본파일받기(['home-feed.json'], { fetch: async () => 차례[부름++](), 쉬기: async () => {} });
  assert.deepEqual([부름, 받은.get('home-feed.json').toString()], [3, '셋째에 받음']);
});

test('자료 회차의 작업본 — 자료가 저장소의 최신과 같거나 그 위에서 고치는 중일 때만 뒤처지지 않은 것이다(2026-12-15)', async () => {
  const { 뒤처진자료, 저장소와다른 } = await import('../tools/path자료/공개판짓기.mjs');
  // 저장소: 받아 온 커밋(머리)에서 파일마다의 글과 마지막으로 고친 커밋, 그 커밋이 이 작업본의 HEAD에 들어 있는지.
  // 견주는 동안 다른 세션이 origin/master를 또 받아도 한 커밋의 판끼리 견주도록, 받은 커밋을 이름 대신 쓴다(4차 교차 검수 GB6)
  const 저장소글 = { a: '마감 12월 20일\n', b: '서류\n' }, 커밋 = { a: 'a3', b: 'b1' }, 받은것 = [], 쉰 = [], 머리 = 'c'.repeat(40), 조상자리 = [];
  const 보기 = ({ 들어있음 = [], 실패 = 0, 글 = 저장소글, 머리글 = `${머리}\n` } = {}) => (args) => {
    if (args[0] === 'fetch') { 받은것.push(args.slice(-2)); if (실패 > 0) { 실패 -= 1; throw new Error('cannot lock ref'); } return ''; }
    if (args[0] === 'rev-parse') { assert.deepEqual(args, ['rev-parse', '--verify', 'refs/remotes/origin/master^{commit}']); return 머리글; }
    if (args[0] === 'show') { assert.ok(args[1].startsWith(`${머리}:`), args[1]); const f = args[1].slice(머리.length + 1); if (!(f in 글)) throw new Error('없는 파일'); return Buffer.from(글[f]); }
    if (args[0] === 'log') { assert.deepEqual(args.slice(3, 5), [머리, '--']); return `${커밋[args[5]] || ''}\n`; }
    assert.deepEqual([args[0], args[1]], ['merge-base', '--is-ancestor']);
    조상자리.push(args[3]);
    if (!들어있음.includes(args[2])) throw new Error('끝 코드 1');
    return '';
  };
  const 쉬기 = (ms) => { 쉰.push(ms); };
  const 뒤처진 = (작업본, 저장소 = {}) => 뒤처진자료(Object.keys(작업본), { 보기: 보기(저장소), 쉬기, 읽기: (f) => Buffer.from(작업본[f]) });
  assert.deepEqual(뒤처진(저장소글), [], '저장소의 글과 같으면 커밋을 볼 것도 없다(커밋해 올린 뒤 다시 짓는 때)');
  assert.deepEqual(받은것, [['origin', '+refs/heads/master:refs/remotes/origin/master']], '오래 멈췄던 작업본이 아는 origin/master는 옛 것일 수 있어 먼저 한 번 받아 온다');
  assert.deepEqual(뒤처진({ ...저장소글, a: 저장소글.a.replace('\n', '\r\n') }), [], '줄 끝만 다른 것은 같다');
  const 고치는중 = { ...저장소글, a: '마감 12월 22일\n' };
  assert.deepEqual(뒤처진(고치는중, { 들어있음: ['a3'] }), [], '저장소의 최신 위에서 고치는 중이다');
  // 마감을 20일에서 22일로 고쳤다가 다시 20일로 바로잡은 저장소(a3)와, 22일에서 멈춘 작업본. 지금 공개본의 20일은 이 작업본의 옛 기록에도 있다
  assert.deepEqual(뒤처진(고치는중, { 들어있음: ['a1', 'a2', 'b1'] }), ['a']);
  assert.deepEqual(뒤처진(저장소글, { 실패: 2 }), [], '다른 세션이 받는 중이면 잠깐 기다린다');
  assert.deepEqual(쉰, [1500, 3000]);
  // 받지 못하면 뒤처졌다고 하지 않고 받지 못했다고 한다. 틀린 까닭으로 막으면 사람이 엉뚱한 것을 고친다(5차 교차 검수 카본 B2)
  assert.throws(() => 뒤처진(저장소글, { 실패: 3 }), (e) => e.받지못함 === true && /^origin\/master를 받지 못해 자료가 저장소의 최신인지 확인할 수 없다\(cannot lock ref\)$/.test(e.message));
  assert.deepEqual(뒤처진({ ...저장소글, 새것: '기록 없음' }), ['새것'], '저장소에 없는 자료도 모르는 것이다');
  const 원본 = [{ file: 'a', sha256: sha(저장소글.a) }, { file: 'b', sha256: sha('올리지 않은 화면') }, { file: '새 화면', sha256: sha('x') }];
  assert.deepEqual(저장소와다른(원본, { 보기: 보기(), 쉬기 }), ['b', '새 화면']);
  assert.throws(() => 저장소와다른(원본, { 보기: 보기({ 실패: 3 }), 쉬기 }), /cannot lock ref/);
  assert.throws(() => 저장소와다른(원본, { 보기: 보기({ 머리글: 'fatal: bad revision\n' }), 쉬기 }), /받아 온 origin\/master의 커밋을 읽지 못했다/);
  const 받은수 = 받은것.length;
  assert.deepEqual(저장소와다른(원본, { 보기: 보기(), 커밋: 머리 }), ['b', '새 화면'], '커밋을 주면 다시 받지 않고 그 커밋과 견준다');
  assert.equal(받은것.length, 받은수);
  // 바이트를 함께 주면 양쪽의 줄 끝을 LF로 맞춰 견준다. 해시만으로는 줄 끝이 섞인 작업본을 다르다고 본다(5차 교차 검수 GB7)
  const 두줄 = { c: '첫 줄\n둘째 줄\n' }, 섞인 = Buffer.from('첫 줄\r\n둘째 줄\n'), 다른글 = Buffer.from('첫 줄\r\n셋째 줄\n');
  assert.deepEqual(저장소와다른([{ file: 'c', sha256: sha(섞인) }], { 보기: 보기({ 글: 두줄 }), 커밋: 머리 }), ['c']);
  assert.deepEqual(저장소와다른([{ file: 'c', sha256: sha(섞인), 바이트: 섞인 }], { 보기: 보기({ 글: 두줄 }), 커밋: 머리 }), []);
  assert.deepEqual(저장소와다른([{ file: 'c', sha256: sha(다른글), 바이트: 다른글 }], { 보기: 보기({ 글: 두줄 }), 커밋: 머리 }), ['c']);
  assert.deepEqual(뒤처진자료(['c'], { 보기: 보기({ 글: 두줄 }), 쉬기, 읽기: () => 섞인 }), [], '자료 회차의 작업본도 줄 끝이 섞였을 뿐이면 같은 판이다');
  // 조상은 실을 바이트를 읽기 전에 본 작업본의 커밋으로 판다. 읽은 뒤 작업본이 따라가도 옛 바이트를 새 커밋 위의 작업으로 보지 않는다(6차 교차 검수 GA1)
  assert.ok(조상자리.length && 조상자리.every((x) => x === 'HEAD'), '주지 않으면 HEAD로 판다');
  조상자리.length = 0;
  assert.deepEqual(뒤처진자료(['a'], { 보기: 보기({ 들어있음: ['a3'] }), 쉬기, 읽기: () => Buffer.from('마감 12월 22일\n'), 작업머리: 'e'.repeat(40) }), []);
  assert.deepEqual(조상자리, ['e'.repeat(40)]);
  // =로 준 자료는 그 파일을 읽어 견준다. 어느 판에서 고친 것인지 모르니 저장소의 최신 위에 있는 작업본이어도 저장소의 글과 같을 때만 받는다(4차 교차 검수 GB1)
  const 임시 = mkdtempSync(path.join(os.tmpdir(), 'path-stale-')), 준파일 = path.join(임시, '정정 전 a.mjs');
  try {
    writeFileSync(준파일, '마감 12월 18일\n');
    assert.deepEqual(뒤처진자료(['a'], { 보기: 보기({ 들어있음: ['a3'] }), 쉬기, 얹은: new Map([['a', 준파일]]) }), ['a']);
    writeFileSync(준파일, 저장소글.a.replace('\n', '\r\n'));
    assert.deepEqual(뒤처진자료(['a'], { 보기: 보기(), 쉬기, 얹은: new Map([['a', 준파일]]) }), [], '저장소의 글과 같으면 받는다');
    // 읽지 못한 파일은 뒤처진 것이 아니다. 받으러 가기 전에 읽지 못했다고 던진다(5차 교차 검수 카본 B2)
    const 받기전 = 받은것.length;
    assert.throws(() => 뒤처진자료(['a'], { 보기: 보기(), 쉬기, 얹은: new Map([['a', path.join(임시, '없는 파일.mjs')]]) }), /ENOENT/);
    assert.equal(받은것.length, 받기전);
  } finally { rmSync(임시, { recursive: true, force: true }); }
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

// ── 겉 공개와 자료 회차(2026-12-15) ──
const 앱 = 'experiences/path-app', 과정그림 = `${앱}/assets/univ-a.webp`, 화면그림 = `${앱}/assets/campus-hero.webp`;
const 올린커밋 = 'c'.repeat(40), 내잠금 = { 이름: '겉 공개', 때: '2026-12-15T08:00:00.000Z', 남음: 3 * 3600_000 };
const 읽기 = (폴더, 이름) => readFileSync(path.join(폴더, 이름), 'utf8');
const 명세읽기 = (폴더) => JSON.parse(읽기(폴더, 'build-manifest.json'));
let 지은무대 = null, 몇째 = 0;
/** 아래 시험들이 함께 쓰는 무대. 묶음을 짓는 데 오래 걸려 한 번만 짓는다. */
const 무대 = () => (지은무대 ??= 무대짓기());
after(async () => { const 무 = await 지은무대?.catch(() => null); if (무) rmSync(무.자리, { recursive: true, force: true, maxRetries: 5 }); });

/**
 * 앞 판(옛 화면, 옛 자료)과 지금 공개본(새 화면, 정정한 자료) 두 묶음과, 지금 열리는 것을 흉내 내는 주입(덧).
 * 확인일은 작업본까지 셋이 모두 같고 대학 이름만 다르다. 확인일로는 어느 자료가 새것인지 가릴 수 없는 때(같은 날 정정)를 그대로 옮긴 것이다.
 */
async function 무대짓기() {
  const { main } = await import('../tools/path자료/공개판짓기.mjs');
  const { preparePathAppPublic, PATH_PUBLIC_URL } = await import('../tools/prepare-path-app-public.mjs');
  const 저장소 = path.resolve(import.meta.dirname, '..');
  mkdirSync(path.join(저장소, '.tmp'), { recursive: true });
  const 자리 = mkdtempSync(path.join(저장소, '.tmp', 'path-rollback-test-'));
  try {
    const 작업본자료 = readFileSync(path.join(저장소, 앱, 'study-data.mjs'), 'utf8');
    assert.ok(작업본자료.includes('전북대학교'));
    const 요강 = (대학, 그림 = null) => 작업본자료.replaceAll('전북대학교', 대학).replace('image: null, tone', 그림 ? `image: '${그림}', tone` : 'image: null, tone');
    const 설정 = { version: 1, supabaseUrl: 'https://synthetic-auth.example/', supabasePublishableKey: 'sb_publishable_synthetic', accountApiUrl: 'https://synthetic-account.example/',
      portalUrl: 'https://synk.im/id/', clients: { 'path-app': { clientId: 'path-app-fixture', redirectUri: PATH_PUBLIC_URL } } };
    const 설정파일 = path.join(자리, 'config.json');
    writeFileSync(설정파일, JSON.stringify(설정));
    const 뿌리들 = [];
    const 묶음 = async (이름, 화면, 대학, { 안내 = '', 그림들 = [], 모듈 = {} } = {}) => {
      const 뿌리 = path.join(자리, 이름); 뿌리들.push(뿌리);
      mkdirSync(path.join(뿌리, 앱, 'assets'), { recursive: true });
      const 적기 = (파일, 몸) => writeFileSync(path.join(뿌리, 앱, 파일), 몸);
      적기('study-shape.mjs', readFileSync(path.join(저장소, 앱, 'study-shape.mjs')));
      // 서류와 소식 자료도 판마다 글을 달리해 어느 판의 것이 실렸는지 가린다(5차 교차 검수 GA5)
      for (const 파일 of ['docs-data.mjs', 'channel-data.mjs']) 적기(파일, `${readFileSync(path.join(저장소, 앱, 파일), 'utf8')}\n// 판: ${이름}\n`);
      적기('study-data.mjs', 요강(대학, 그림들.includes(과정그림) ? 'univ-a' : null));
      적기('app.mjs', `import * as a from './study-data.mjs';\nimport * as b from './docs-data.mjs';\nimport * as c from './channel-data.mjs';\nimport * as d from './content.mjs';\nwindow.tables = [a, b, c, d]; document.title = '${화면}';\n`);
      적기('content.mjs', `export const OFFICIAL_LINKS = [];\n${안내}`); // 진짜 안내 자료는 화면 그림 이름을 품고 있다. 그림 파일 없이 짓도록 빈 안내를 쓴다.
      for (const [파일, 몸] of Object.entries(모듈)) 적기(파일, 몸);
      for (const f of 그림들) writeFileSync(path.join(뿌리, f), `그림 ${이름} ${f}`);
      적기('index.html', '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="styles.css"><script type="module" src="app.mjs"></script></head><body></body></html>');
      적기('styles.css', 'body{color:#123}');
      const { output } = await preparePathAppPublic({ root: 뿌리, out: path.join(뿌리, '.tmp', '묶음'), config: 설정, restored: true, publishedPage: true });
      return { 폴더: output, 원본: (파일) => path.join(뿌리, ...(파일.includes('/') ? 파일 : `${앱}/${파일}`).split('/')) };
    };
    const 찾기 = (파일, 해시) => {
      for (const 뿌리 of 뿌리들) {
        const 어디 = path.join(뿌리, ...파일.split('/')), b = existsSync(어디) ? readFileSync(어디) : null;
        if (b && sha(b) === 해시) return { 커밋: '시험', 바이트: b };
      }
      return null;
    };
    const 앞 = await 묶음('앞 판', '옛 화면', '옛이름대학교'), 지금 = await 묶음('지금 공개본', '새 화면', '정정한대학교');
    /** 지금 열리는 것: 명세와 명세에 적힌 파일 전부 */
    const 열린것 = ({ 폴더 }) => { const 명세 = 명세읽기(폴더); return { 명세, 공개본파일들: Object.fromEntries(명세.files.map((x) => [x.name, readFileSync(path.join(폴더, x.name))])) }; };
    const 기준본것 = [], 보관 = path.join(자리, '보관');
    const 덧 = { ...열린것(지금), 찾기, 뒤처짐: () => [], 그림읽기: async () => null, 쉬기: async () => {}, 보관, 기준찾기: async (본파일들) => { 기준본것.push(본파일들); return 올린커밋; }, 잠금보기: () => ({ ...내잠금 }), 저장소대조: () => [] };
    const 남은원본 = () => readdirSync(자리).filter((x) => x.startsWith('.공개판원본-'));
    /** 새 출력 자리와 설정 */
    const 낼곳 = () => ({ 출력: path.join(자리, `후보-${몇째 += 1}`), 설정: 설정파일 });
    /** 막히면 모두 끝 코드 3이고 후보도, 되살린 원본도 남기지 않는다 */
    const 막히나 = async (인자, 더, 까닭) => {
      const 원래 = console.error, 글 = [], { 출력 } = 낼곳();
      console.error = (m) => { 글.push(String(m)); };
      try { assert.equal(await main([출력, 설정파일, ...인자], { ...덧, ...더 }), 3, 글.join('\n')); } finally { console.error = 원래; }
      assert.match(글.join('\n'), 까닭);
      assert.equal(existsSync(출력), false);
      assert.equal(existsSync(`${출력}.원본차이.patch`), false, '출력을 내놓지 못했으면 차이 글도 남기지 않는다');
      assert.deepEqual(남은원본(), [], '되살린 원본과 짓던 묶음도 남기지 않는다');
    };
    const 빈안내 = [`${앱}/content.mjs`, 지금.원본('content.mjs')];
    // 어느 판의 요강이 담겼나. 작업본의 이름(전북대학교)은 서류와 소식 자료에도 나오므로 홈 자료에서만 본다.
    const 자료만 = (폴더) => [['app.mjs', 2], ['home-feed.json', 3]].map(([이름, 몇]) => ['옛이름대학교', '정정한대학교', '전북대학교'].slice(0, 몇).filter((x) => 읽기(폴더, 이름).includes(x)));
    return { 자리, 설정파일, 묶음, 요강, 찾기, 앞, 지금, 열린것, 덧, 보관, 기준본것, 남은원본, 낼곳, 막히나, 빈안내, 자료만 };
  } catch (e) { rmSync(자리, { recursive: true, force: true, maxRetries: 5 }); throw e; }
}

test('되돌리기 — 화면은 앞 판, 자료는 지금 공개본 그대로이고, 검수가 읽을 차이는 지금 공개본과의 차이다(2026-12-15)', async () => {
  const { 짓기 } = await import('../tools/path자료/공개판짓기.mjs');
  const { 자리, 앞, 지금, 덧, 보관, 기준본것, 남은원본, 낼곳, 자료만, 찾기 } = await 무대();
  const r = await 짓기({ ...낼곳(), 되돌리기: 앞.폴더, 잠금: '겉 공개', ...덧 });
  assert.deepEqual([r.되돌리기, r.자료, r.바뀐원본, r.새원본], [앞.폴더, '지금 공개본', [`${앱}/app.mjs`], []]);
  const 본이름 = ['app.mjs', 'build-manifest.json', 'config.json', 'home-feed.json', 'index.html', 'styles.css'];
  assert.deepEqual([...기준본것.at(-1).keys()].sort(), 본이름, '명세와 명세에 적힌 파일 전부로 기준을 찾는다');
  for (const 이름 of 본이름) assert.equal(sha(기준본것.at(-1).get(이름)), sha(readFileSync(path.join(지금.폴더, 이름))), `${이름}은 공개된 글자 그대로의 바이트다`);
  assert.deepEqual([r.기준, r.검수용, 명세읽기(r.출력).builtOn], [올린커밋, undefined, 올린커밋], '공개.js는 명세가 적은 이 커밋 위에만 올린다');
  assert.match(읽기(r.출력, 'app.mjs'), /옛 화면/);
  assert.deepEqual(자료만(r.출력), [['정정한대학교'], ['정정한대학교']]);
  assert.equal(읽기(r.출력, 'home-feed.json'), 읽기(지금.폴더, 'home-feed.json'));
  // 서류와 소식 자료도 지금 공개본의 판이다. 판마다 글이 달라 앞 판의 것을 담으면 여기서 드러난다(5차 교차 검수 GA5)
  const 자료해시 = (폴더, 이름) => 명세읽기(폴더).sourceFiles.find((x) => x.file === `${앱}/${이름}`)?.sha256;
  for (const 이름 of ['study-data.mjs', 'docs-data.mjs', 'channel-data.mjs']) {
    assert.notEqual(자료해시(앞.폴더, 이름), 자료해시(지금.폴더, 이름), `${이름}은 앞 판과 지금 공개본이 다르다`);
    assert.equal(자료해시(r.출력, 이름), 자료해시(지금.폴더, 이름), 이름);
  }
  const 물린차이 = readFileSync(r.원본차이, 'utf8');
  assert.match(물린차이, /^-.*새 화면/m);
  assert.match(물린차이, /^\+.*옛 화면/m);
  assert.doesNotMatch(물린차이, /옛이름대학교|^diff --git .*study-data/m, '그대로인 자료는 차이에 없다');
  assert.deepEqual(남은원본(), []);
  const 보관됨 = () => { for (const { file, sha256 } of 명세읽기(r.출력).sourceFiles) assert.equal(sha(readFileSync(path.join(보관, sha256))), sha256, `${file}을 다음 회차가 되살릴 수 있다`); };
  보관됨();
  // 되돌리기는 앞 묶음의 옛 자료를 찾지 않는다. 곧 지금 공개본의 자료로 덮기 때문이다(4차 교차 검수 GB9)
  const 앞자료 = 명세읽기(앞.폴더).sourceFiles.find((x) => x.file.endsWith('/study-data.mjs')).sha256;
  const 옛자료없음 = await 짓기({ ...낼곳(), 되돌리기: 앞.폴더, 잠금: '겉 공개', ...덧, 찾기: (파일, 해시, o) => (해시 === 앞자료 ? null : 찾기(파일, 해시, o)) });
  assert.deepEqual([자료만(옛자료없음.출력), 읽기(옛자료없음.출력, 'app.mjs') === 읽기(r.출력, 'app.mjs')], [[['정정한대학교'], ['정정한대학교']], true]);

  // 줄 끝만 다른 것은 같은 판이다: 공개.js가 줄 끝만 다른 파일을 건너뛴 공개본과, Windows git이 CRLF로 꺼낸 앞 묶음
  const CRLF로 = (b) => Buffer.from(String(b).replaceAll('\n', '\r\n')), { 공개본파일들 } = 덧;
  const 줄끝공개본 = Object.fromEntries(Object.entries(공개본파일들).map(([이름, b]) => [이름, CRLF로(b)]));
  const 꺼낸앞 = path.join(자리, 'CRLF로 꺼낸 앞 묶음');
  cpSync(앞.폴더, 꺼낸앞, { recursive: true });
  for (const 이름 of ['app.mjs', 'index.html', 'styles.css']) writeFileSync(path.join(꺼낸앞, 이름), CRLF로(readFileSync(path.join(앞.폴더, 이름))));
  assert.ok(['app.mjs', 'home-feed.json'].every((이름) => sha(줄끝공개본[이름]) !== sha(공개본파일들[이름])) && 읽기(꺼낸앞, 'app.mjs') !== 읽기(앞.폴더, 'app.mjs'));
  const 줄끝 = await 짓기({ ...낼곳(), 되돌리기: 꺼낸앞, 잠금: '겉 공개', ...덧, 공개본파일들: 줄끝공개본 });
  assert.deepEqual([줄끝.기준, 줄끝.바뀐원본, 읽기(줄끝.출력, 'app.mjs')], [올린커밋, [`${앱}/app.mjs`], 읽기(r.출력, 'app.mjs')]);
  assert.equal(sha(기준본것.at(-1).get('app.mjs')), sha(줄끝공개본['app.mjs']), '기준은 지금 열리는 글자 그대로로 찾는다');
  // 보관하다 끊겨 반만 남은 원본은 다음에 지을 때 다시 쓴다
  for (const { sha256 } of 명세읽기(r.출력).sourceFiles) writeFileSync(path.join(보관, sha256), '반만 쓴 것');
  await 짓기({ ...낼곳(), 되돌리기: 앞.폴더, 잠금: '겉 공개', ...덧 });
  보관됨();
  assert.ok(readdirSync(보관).every((이름) => /^[0-9a-f]{64}$/.test(이름)), '쓰던 파일을 남기지 않는다');
});

test('자료그대로와 자료 회차 — 겉 공개는 지금 공개본의 자료를, 자료 회차는 작업본의 자료를 담는다(2026-12-15)', async () => {
  const { 짓기 } = await import('../tools/path자료/공개판짓기.mjs');
  const { 자리, 지금, 묶음, 열린것, 찾기, 덧, 보관, 낼곳, 빈안내, 자료만 } = await 무대();
  const 새앱 = path.join(자리, '더 새 app.mjs');
  writeFileSync(새앱, readFileSync(지금.원본('app.mjs'), 'utf8').replace('새 화면', '더 새 화면'));
  const 겉 = await 짓기({ ...낼곳(), 자료그대로: true, 얹기: new Map([[`${앱}/app.mjs`, 새앱]]), ...덧, 뒤처짐: () => assert.fail('겉 공개는 작업본의 자료를 쓰지 않으니 보지 않는다') });
  assert.deepEqual([겉.되돌리기, 겉.자료, 겉.바뀐원본], [undefined, '지금 공개본', [`${앱}/app.mjs`]]);
  assert.deepEqual([겉.기준, 겉.검수용, 명세읽기(겉.출력).builtOn], [null, true, null], '잠금 없이 지은 겉은 검수용이라 올릴 기준을 주지 않는다');
  assert.match(읽기(겉.출력, 'app.mjs'), /더 새 화면/);
  assert.deepEqual(자료만(겉.출력), [['정정한대학교'], ['정정한대학교']]);
  const 본자료 = [], 알림 = [], 알리기 = (m) => { 알림.push(m); };
  const 회차 = await 짓기({ ...낼곳(), 얹기: new Map([빈안내]), ...덧, 뒤처짐: (파일들) => { 본자료.push(...파일들); return []; }, 알리기 });
  assert.deepEqual([회차.자료, 회차.기준, 회차.검수용, 명세읽기(회차.출력).builtOn, ...자료만(회차.출력)], ['작업본', 올린커밋, undefined, 올린커밋, [], ['전북대학교']]);
  assert.deepEqual(본자료, [...자료파일], '지금 공개본의 자료가 기록에 있어도 작업본이 저장소의 최신인지 본다');
  assert.ok(!알림.some((m) => m.includes('글자 그대로 없다')));
  // 자료 회차는 작업본의 자료를 싣는다. 대학 이름으로는 서류와 소식 자료를 가릴 수 없으니 명세의 해시로 본다(5차 교차 검수 GA6)
  const 저장소 = path.resolve(import.meta.dirname, '..'), 회차명세 = 명세읽기(회차.출력), 실린해시 = (f) => 회차명세.sourceFiles.find((x) => x.file === f)?.sha256;
  for (const f of 자료파일.filter((x) => x !== 빈안내[0])) assert.equal(실린해시(f), sha(readFileSync(path.join(저장소, ...f.split('/')))), f);
  assert.equal(실린해시(빈안내[0]), sha(readFileSync(빈안내[1])), '=로 준 안내는 그 파일이다');
  // 뒤처짐이 본 바이트를 그대로 싣는다. 본 뒤에 파일이 바뀌어도 바뀐 것을 싣지 않는다(5차 교차 검수 GB1)
  const 준안내 = path.join(자리, '검사하는 content.mjs'), 검사한 = "export const OFFICIAL_LINKS = [];\nexport const 판 = '검사한 판';\n";
  writeFileSync(준안내, 검사한);
  const 본바이트 = [];
  const 사이 = await 짓기({ ...낼곳(), 얹기: new Map([[빈안내[0], 준안내]]), ...덧, 뒤처짐: (파일들, o) => { 본바이트.push(String(o.읽기(빈안내[0]))); writeFileSync(준안내, 검사한.replace('검사한 판', '바뀐 판')); return []; } });
  assert.deepEqual(본바이트, [검사한]);
  assert.match(읽기(사이.출력, 'app.mjs'), /검사한 판/);
  assert.doesNotMatch(읽기(사이.출력, 'app.mjs'), /바뀐 판/);
  assert.equal(명세읽기(사이.출력).sourceFiles.find((x) => x.file === 빈안내[0]).sha256, sha(검사한));
  // 작업본의 커밋은 실을 바이트를 읽기 전에 보고 뒤처짐에 넘긴다. 커밋을 본 뒤에 바뀐 파일은 그 커밋 위의 작업으로 뒤처짐이 판다(6차 교차 검수 GA1)
  writeFileSync(준안내, 검사한);
  const 본머리 = [];
  const 머리먼저 = await 짓기({ ...낼곳(), 얹기: new Map([[빈안내[0], 준안내]]), ...덧, 작업머리읽기: () => { writeFileSync(준안내, 검사한.replace('검사한 판', '머리를 본 뒤의 판')); return 'e'.repeat(40); }, 뒤처짐: (파일들, o) => { 본머리.push(o.작업머리); return []; } });
  assert.deepEqual(본머리, ['e'.repeat(40)]);
  assert.match(읽기(머리먼저.출력, 'app.mjs'), /머리를 본 뒤의 판/);
  await assert.rejects(짓기({ ...낼곳(), 얹기: new Map([빈안내]), ...덧, 작업머리읽기: () => { throw new Error('not a git repository'); } }), /작업본의 HEAD를 읽지 못했다\(not a git repository\)/);
  // 공개한 자료가 저장소 기록에 글자 그대로 없으면(다른 변경과 합쳐졌거나 커밋하지 않고 공개했다) 짓되, 되돌아가는 값이 없는지 보라고 알린다
  const 하나만없음 = (파일, 해시, o) => (o.보관 === null && 파일.endsWith('/docs-data.mjs') ? null : 찾기(파일, 해시, o));
  const 모르는회차 = await 짓기({ ...낼곳(), 얹기: new Map([빈안내]), ...덧, 찾기: 하나만없음, 알리기 });
  assert.equal(모르는회차.기준, 올린커밋);
  assert.match(알림.filter((m) => m.includes('글자 그대로 없다')).join('\n'), /^지금 공개본의 자료가 저장소 기록에 글자 그대로 없다.*원본차이에서.*: experiences\/path-app\/docs-data\.mjs$/);
  // 빈 원본도 보관한다. 없는 파일을 빈 파일로 보고 건너뛰면 다음 회차가 되살리지 못한다
  const 빈모듈판 = await 묶음('빈 모듈이 있는 공개본', '새 화면', '정정한대학교', { 안내: "import './empty.mjs';\n", 모듈: { 'empty.mjs': '' } });
  await 짓기({ ...낼곳(), 자료그대로: true, ...덧, ...열린것(빈모듈판) });
  assert.equal(readFileSync(path.join(보관, sha(''))).length, 0);
});

test('그림 — 과정 그림은 자료를 따라 들고 나고, 화면 그림은 새 겉이 이름으로 밝힐 때만 빠진다(2026-12-15)', async () => {
  const { 짓기 } = await import('../tools/path자료/공개판짓기.mjs');
  const { 자리, 앞, 지금, 묶음, 요강, 열린것, 덧, 낼곳, 빈안내 } = await 무대();
  const 그림판 = await 묶음('그림 있는 공개본', '그림 화면', '정정한대학교', { 안내: "export const SCENE = './assets/campus-hero.webp';\n", 그림들: [과정그림, 화면그림] });
  const 그림덧 = { ...덧, ...열린것(그림판) }, 실린그림 = (폴더) => (existsSync(path.join(폴더, 'assets')) ? readdirSync(path.join(폴더, 'assets')).sort() : []);
  assert.deepEqual(그림덧.명세.sourceFiles.map((x) => x.file).filter((f) => f.endsWith('.webp')), [화면그림, 과정그림]);
  // 자료에서 빠진 과정의 그림은 자료 회차에서 저절로 빠진다. 화면 그림은 자료 회차가 건드리지 않는다
  const 빠진회차 = await 짓기({ ...낼곳(), 얹기: new Map([빈안내]), ...그림덧 });
  assert.deepEqual([빠진회차.뺀원본, 빠진회차.기준, 실린그림(빠진회차.출력)], [[과정그림], 올린커밋, ['campus-hero.webp']]);
  // 짓기는 과정 그림 목록을 출력 대조에 넘긴다. 빠진 과정 그림은 겉의 변화가 아니다(5차 교차 검수 GA8)
  assert.deepEqual(빠진회차.바뀐출력, []);
  assert.match(readFileSync(빠진회차.원본차이, 'utf8'), /univ-a\.webp/);
  // 쉬었던 과정을 다시 공개하는 회차: 지금 공개본에는 없던 그림을 작업본에서 가져온다. 자료가 부르지 않는 그림은 함께 실리지 않는다
  const 다시연요강 = path.join(자리, '다시 공개하는 study-data.mjs');
  writeFileSync(다시연요강, 요강('전북대학교', 'univ-a'));
  const 다시 = { 얹기: new Map([빈안내, [`${앱}/study-data.mjs`, 다시연요강]]), ...덧 };
  const 돌아온회차 = await 짓기({ ...낼곳(), ...다시, 그림읽기: async (f) => Buffer.from(`작업본의 ${f}`) });
  assert.deepEqual([돌아온회차.새원본, 돌아온회차.기준, 실린그림(돌아온회차.출력), 읽기(돌아온회차.출력, 'assets/univ-a.webp')], [[과정그림], 올린커밋, ['univ-a.webp'], `작업본의 ${과정그림}`]);
  assert.deepEqual(돌아온회차.바뀐출력, [], '돌아온 과정 그림도 겉의 변화가 아니다');
  await assert.rejects(짓기({ ...낼곳(), ...다시 }), /짓기 실패: .*univ-a\.webp/, '작업본에도 없는 그림이면 멈춘다');
  // 되돌리기: 앞 판에 있던 과정 그림도 지금 자료가 부르지 않으면 빠지고, 앞 판에 없던 그림도 지금 자료가 부르면 지금 공개본의 것을 싣는다
  const 그림물림 = await 짓기({ ...낼곳(), 되돌리기: 그림판.폴더, 잠금: '겉 공개', ...덧 });
  assert.deepEqual([그림물림.바뀐원본, 그림물림.새원본, 그림물림.뺀원본], [[`${앱}/app.mjs`], [화면그림], undefined], '지금 공개본에 없던 그림이라 뺀 것이 아니다');
  const 과정판 = await 묶음('과정 그림만 있는 공개본', '새 화면', '정정한대학교', { 그림들: [과정그림] });
  const 앞으로물림 = await 짓기({ ...낼곳(), 되돌리기: 앞.폴더, 잠금: '겉 공개', ...덧, ...열린것(과정판) });
  assert.deepEqual([앞으로물림.바뀐원본, 앞으로물림.새원본, 앞으로물림.뺀원본, 읽기(앞으로물림.출력, 'assets/univ-a.webp')], [[`${앱}/app.mjs`], [], undefined, 읽기(과정판.폴더, 'assets/univ-a.webp')]);
  // 되돌리기에 과정 그림을 =로 얹으면 그 그림을 싣는다. 지금 공개본의 그림으로 다시 덮지 않는다(4차 교차 검수 GB10)
  const 얹은그림 = path.join(자리, '얹은 univ-a.webp');
  writeFileSync(얹은그림, '얹은 과정 그림');
  const 얹은물림 = await 짓기({ ...낼곳(), 되돌리기: 앞.폴더, 잠금: '겉 공개', ...덧, ...열린것(과정판), 얹기: new Map([[과정그림, 얹은그림]]) });
  assert.equal(읽기(얹은물림.출력, 'assets/univ-a.webp'), '얹은 과정 그림');
  // 새 겉에서는 --빼기로 밝힌 그림만 빠지고, 밝혔어도 아직 부르면 멈춘다
  const 안부르는앱 = path.join(자리, '그림을 안 부르는 app.mjs');
  writeFileSync(안부르는앱, readFileSync(그림판.원본('app.mjs'), 'utf8').replace('window.tables = [a, b, c, d]', 'window.tables = [a, b, c, d.OFFICIAL_LINKS]'));
  const 새겉 = { 자료그대로: true, 얹기: new Map([[`${앱}/app.mjs`, 안부르는앱]]), ...그림덧 };
  const 둔겉 = await 짓기({ ...낼곳(), ...새겉 });
  assert.deepEqual([둔겉.뺀원본, 실린그림(둔겉.출력)], [undefined, ['campus-hero.webp', 'univ-a.webp']]);
  const 뺀겉 = await 짓기({ ...낼곳(), 빼기: new Set([화면그림]), ...새겉 });
  assert.deepEqual([뺀겉.뺀원본, 실린그림(뺀겉.출력)], [[화면그림], ['univ-a.webp']]);
  await assert.rejects(짓기({ ...낼곳(), 빼기: new Set([화면그림]), ...새겉, 얹기: new Map() }), /짓기 실패\(빼기로 준 원본을 새 겉이 아직 쓰는지 본다\): .*not in this bundle: \.\/assets\/campus-hero\.webp/);
  // 지금 공개본에 없던 그림만 더하는 겉도 검수가 읽을 차이에 나온다
  const 새그림 = await 짓기({ ...낼곳(), 자료그대로: true, 얹기: new Map([[화면그림, 그림판.원본(화면그림)]]), ...덧 });
  assert.deepEqual([새그림.바뀐원본, 새그림.새원본, 실린그림(새그림.출력)], [[], [화면그림], ['campus-hero.webp']]);
  assert.match(readFileSync(새그림.원본차이, 'utf8'), /new file mode[\s\S]*campus-hero\.webp/);
  // 되살린 폴더를 못 지우면 묶음은 주되 어디에 남았는지 알린다
  const 알림 = [];
  const 못지움 = await 짓기({ ...낼곳(), ...새겉, 치우기: async () => { throw new Error('EPERM'); }, 알리기: (m) => 알림.push(m) });
  assert.match(못지움.남은폴더, /\.공개판원본-/);
  assert.ok(existsSync(path.join(못지움.출력, 'app.mjs')) && 알림.some((m) => m.includes('EPERM') && m.includes(못지움.남은폴더)));
  rmSync(못지움.남은폴더, { recursive: true, force: true });
});

test('막힘 — 뒤처진 자료 회차, 자료그대로를 빠뜨린 겉, 공개본에서 원본이 빠지는 묶음은 짓지 않는다(2026-12-15)', async () => {
  const { main, 뒤처진자료 } = await import('../tools/path자료/공개판짓기.mjs');
  const { 자리, 설정파일, 지금, 묶음, 열린것, 덧, 낼곳, 막히나, 빈안내 } = await 무대();
  const 회차 = ['--얹기', 빈안내.join('=')];
  // 오래 멈췄다 깨어난 자료 회차: 지금 공개본의 자료가 작업본의 기록에 있어도, 작업본의 자료가 하나라도 저장소보다 뒤처졌으면 짓지 않는다
  await 막히나(회차, { 뒤처짐: (파일들) => 파일들.filter((f) => f.endsWith('/docs-data.mjs')) }, /작업본의 자료가 저장소보다 뒤처졌다.*따라가기.*: experiences\/path-app\/docs-data\.mjs$/m);
  // =로 준 자료는 뒤처짐 검사가 그 파일을 본다. 저장소의 최신과 다르면 짓지 않는다(4차 교차 검수 GB1)
  await 막히나(회차, { 뒤처짐: (파일들, { 얹은 }) => { assert.deepEqual([...얹은], [빈안내]); return [...얹은.keys()]; } }, /=로 준 자료가 저장소의 최신과 다르다.*=없이 얹는다: experiences\/path-app\/content\.mjs$/m);
  // origin/master를 받지 못하면 뒤처졌다고 하지 않고 받지 못했다고 막는다(5차 교차 검수 카본 B2)
  const 못받음 = (파일들, o) => 뒤처진자료(파일들, { ...o, 보기: () => { throw new Error('cannot lock ref'); }, 쉬기: () => {} });
  await 막히나(회차, { 뒤처짐: 못받음 }, /^막힘 · origin\/master를 받지 못해 자료가 저장소의 최신인지 확인할 수 없다\(cannot lock ref\)$/m);
  // 자료 회차에서 저절로 빠지는 것은 과정 그림뿐이다. 자료가 더는 부르지 않는 모듈이라도 다른 원본이 빠지면 사람이 본다
  const 모듈판 = await 묶음('안내가 모듈을 부르는 공개본', '새 화면', '정정한대학교', { 안내: "export { NOTE } from './extra-note.mjs';\n", 모듈: { 'extra-note.mjs': "export const NOTE = '덧붙임';\n" } });
  await 막히나(회차, 열린것(모듈판), /공개본의 원본이 빠진다: .*extra-note\.mjs/);
  // 겉을 얹으면서 자료그대로를 빠뜨리면, 잠금을 쥐었어도 작업본의 자료가 함께 나가므로 짓지 않는다
  for (const 잠금 of [[], ['--잠금', '겉 공개']]) await 막히나(['--얹기', `${앱}/app.mjs=${지금.원본('app.mjs')}`, ...회차, ...잠금], {}, /--자료그대로를 함께 준다.*: experiences\/path-app\/app\.mjs$/m);
  // 지금 공개본이 검색 정보 없는 옛 첫 쪽이어도, 새로 얹는 첫 쪽에는 대표 주소와 구조화 자료가 있어야 한다
  const 새첫쪽 = path.join(자리, '고친 index.html');
  writeFileSync(새첫쪽, readFileSync(지금.원본('index.html'), 'utf8').replace('<head>', '<head><title>새 첫 쪽</title>'));
  for (const 표기 of ['index.html', './index.html']) await 막히나(['--자료그대로', '--얹기', `${앱}/${표기}=${새첫쪽}`], {}, /search data/);
  // Windows에서는 대소문자가 달라도 같은 파일에 쓰인다. 다른 이름으로 준 원본은 바른 이름을 알린다
  await 막히나(['--자료그대로', '--얹기', `${앱}/Index.html=${새첫쪽}`], {}, /대소문자까지 그대로 준다: experiences\/path-app\/Index\.html → experiences\/path-app\/index\.html$/m);
  await 막히나(['--자료그대로', '--빼기', `${앱}/Styles.css`], {}, /대소문자까지 그대로 준다: .*Styles\.css → .*styles\.css$/m);
  await 막히나(['--얹기', `${앱}/Content.mjs=${빈안내[1]}`], {}, /대소문자까지 그대로 준다: .*Content\.mjs → .*content\.mjs$/m);
  // 명세에 아직 없는 원본도 작업본에 있는 그 이름 그대로 준다(4차 교차 검수 카본 B2)
  await 막히나(['--자료그대로', '--얹기', `${앱}/HOME-FEED.MJS=${새첫쪽}`], {}, /대소문자까지 그대로 준다: experiences\/path-app\/HOME-FEED\.MJS → experiences\/path-app\/home-feed\.mjs$/m);
  // 얹었는데 아무도 부르지 않거나 승인 목록에 없는 파일
  await 막히나(['--자료그대로', '--얹기', `${앱}/assets/not-approved.webp=${지금.원본('app.mjs')}`], {}, /실리지 않았다.*not-approved\.webp/);
  // 지우지 못해도 앞의 막힘을 가리지 않는다
  const 원래 = console.error, 글 = []; console.error = (m) => { 글.push(String(m)); };
  try {
    assert.equal(await main([낼곳().출력, 설정파일, '--자료그대로'], { ...덧, 찾기: () => null, 치우기: async (뿌리) => { rmSync(뿌리, { recursive: true, force: true }); throw new Error('EPERM'); } }), 3);
  } finally { console.error = 원래; }
  assert.match(글.join('\n'), /지우지 못했다\(EPERM\)[\s\S]*막힘 · 공개 판 원본을 git 기록에서 못 찾았다/);
});

test('막힘 — 겉만 바꾸는 공개는 지금 공개본의 명세와 자료를 온전히 확인한 때만 짓는다(2026-12-15)', async () => {
  const { 짓기 } = await import('../tools/path자료/공개판짓기.mjs');
  const { 자리, 앞, 덧, 찾기, 막히나, 낼곳 } = await 무대();
  const { 공개본파일들 } = 덧, 물림 = ['--되돌리기', 앞.폴더], 자료빠짐 = { ...덧.명세, sourceFiles: 덧.명세.sourceFiles.filter((x) => !x.file.endsWith('/study-data.mjs')) };
  for (const 인자 of [물림, ['--자료그대로']]) {
    // 지금 공개본의 명세가 실제 화면과 다르면 그 명세가 적은 자료도 믿지 않는다
    await 막히나(인자, { 공개본파일들: { ...공개본파일들, 'app.mjs': '<html>잠시 뒤에 다시</html>' } }, /app\.mjs 해시가 실제 공개본과 다르다.*\(--모두\)/);
    await 막히나(인자, { 명세: { sourceFiles: 덧.명세.sourceFiles } }, /명세에 화면 해시가 없어/);
    // 올릴 기준을 정하기 전에는 첫 쪽과 화면 코드 말고도 명세에 적힌 파일 전부를 본다
    await 막히나([...인자, '--잠금', '겉 공개'], { 공개본파일들: { ...공개본파일들, 'home-feed.json': '{}' } }, /지금 열리는 home-feed\.json이 공개본 명세와 다르다/);
    await 막히나([...인자, '--잠금', '겉 공개'], { 명세: { ...덧.명세, files: undefined } }, /파일 목록\(files\)이 없어/);
    await 막히나(인자, { 명세: null, fetch: async () => ({ ok: false, status: 503 }) }, /공개본 명세를 못 받았다\(HTTP 503\)/);
    await 막히나(인자, { 명세: 자료빠짐 }, /쓰는 자료를 그 명세에서 못 찾았다: .*study-data\.mjs/);
    for (const 표기 of ['study-data.mjs', './study-data.mjs', '/study-data.mjs', 'assets/../study-data.mjs', 'Study-Data.mjs']) await 막히나([...인자, '--얹기', `${앱}/${표기}`], {}, /자료를 얹지 않는다.*study-data\.mjs/);
    // 어느 길로든 자료가 달라진 채 지어졌으면 마지막에 막는다(여기서는 같은 해시로 다른 판을 돌려주는 찾기로 흉내 낸다)
    await 막히나(인자, { 찾기: (파일, 해시) => { const r = 찾기(파일, 해시); return r && 파일.endsWith('/study-data.mjs') ? { ...r, 바이트: Buffer.from(String(r.바이트).replaceAll('정정한대학교', '옛이름대학교')) } : r; } }, /지은 묶음의 자료가 지금 공개본과 다르다: .*study-data\.mjs/);
    await 막히나(인자, { 찾기: () => null }, /원본을 git 기록에서 못 찾았다/);
  }
  await 막히나(물림, { 찾기: (파일, 해시) => (파일.endsWith('/study-data.mjs') && 해시 === 덧.명세.sourceFiles.find((x) => x.file === 파일).sha256 ? null : 찾기(파일, 해시)) }, /쓰는 자료를 git 기록에서 못 찾았다/);
  const 어긋남 = path.join(자리, '어긋난 앞 묶음');
  cpSync(앞.폴더, 어긋남, { recursive: true });
  writeFileSync(path.join(어긋남, 'styles.css'), 'body{color:red}');
  await 막히나(['--되돌리기', 어긋남], {}, /styles\.css이 그 명세와 다르다/);
  rmSync(path.join(어긋남, 'build-manifest.json'));
  await 막히나(['--되돌리기', 어긋남], {}, /build-manifest\.json을 못 읽었다/);
  // 원본 목록만 고친 앞 묶음은 봉인이 맞지 않아 되살리지 않는다. 핵심 출력은 그대로라 출력 대조로는 가려지지 않는다(4차 교차 검수 GB4)
  const 손댄앞 = path.join(자리, '원본 목록만 고친 앞 묶음');
  cpSync(앞.폴더, 손댄앞, { recursive: true });
  const 앞명세 = 명세읽기(손댄앞), 명세쓰기 = (m) => writeFileSync(path.join(손댄앞, 'build-manifest.json'), `${JSON.stringify(m, null, 2)}\n`);
  명세쓰기({ ...앞명세, sourceFiles: 앞명세.sourceFiles.map((x) => (x.file.endsWith('/index.html') ? { ...x, sha256: sha('다른 첫 쪽') } : x)) });
  await 막히나(['--되돌리기', 손댄앞], {}, /봉인이 맞지 않는다/);
  // 봉인 전 도구가 지은 앞 묶음은 공개 저장소에 그 명세가 그대로 올라간 적이 있을 때만 쓴다
  const { seal, ...봉인없는 } = 앞명세;
  assert.equal(typeof seal, 'string');
  명세쓰기(봉인없는);
  await 막히나(['--되돌리기', 손댄앞], { 명세공개확인: async () => false }, /봉인이 없고.*공개 저장소에 그대로 올라간 적도 없다/);
  const 본명세 = [];
  const 옛도구판 = await 짓기({ ...낼곳(), 되돌리기: 손댄앞, 잠금: '겉 공개', ...덧, 명세공개확인: async (b) => { 본명세.push(String(b)); return true; } });
  assert.deepEqual([본명세, 옛도구판.기준], [[readFileSync(path.join(손댄앞, 'build-manifest.json'), 'utf8')], 올린커밋]);
  // 자료그대로와 되돌리기를 함께 주면 어느 겉을 올리려는지 모르니 짓지 않는다(5차 교차 검수 카본 B4)
  await assert.rejects(짓기({ ...낼곳(), 자료그대로: true, 되돌리기: 앞.폴더, 잠금: '겉 공개', ...덧 }), /--자료그대로와 --되돌리기는 함께 주지 않는다/);
  // 같은 이름의 원본차이 글이 이미 있으면 덮지도 지우지도 않는다(5차 교차 검수 GB8)
  const 자리차지 = 낼곳(), 남의차이 = `${자리차지.출력}.원본차이.patch`;
  writeFileSync(남의차이, '다른 묶음의 차이 글');
  await assert.rejects(짓기({ ...자리차지, 자료그대로: true, ...덧 }), /원본차이 파일이 이미 있다/);
  assert.deepEqual([readFileSync(남의차이, 'utf8'), existsSync(자리차지.출력)], ['다른 묶음의 차이 글', false]);
  // 출력은 옆자리에 다 옮긴 뒤 이름을 바꿔 내놓는다. 옮기다 끊기면 반쯤 찬 출력도 차이 글도 남기지 않아 같은 자리에 다시 지을 수 있다(5차 교차 검수 GB9)
  const 끊긴 = 낼곳();
  await assert.rejects(짓기({ ...끊긴, 자료그대로: true, ...덧, 복사: async (지은, 옆) => { cpSync(지은, 옆, { recursive: true }); throw new Error('ENOSPC: 자리가 모자라다'); } }), /ENOSPC/);
  assert.deepEqual([existsSync(끊긴.출력), existsSync(`${끊긴.출력}.원본차이.patch`), readdirSync(자리).filter((x) => x.endsWith('.쓰는중'))], [false, false, []]);
  assert.match(읽기((await 짓기({ ...끊긴, 자료그대로: true, ...덧 })).출력, 'app.mjs'), /새 화면/);
  // 차이 글을 쓰다 끊기면 반만 쓴 글을 치워 같은 자리에 다시 지을 수 있다. 남이 먼저 쓴 글(EEXIST)은 그대로 둔다(6차 교차 검수 GA5)
  const 차이끊김 = 낼곳();
  await assert.rejects(짓기({ ...차이끊김, 자료그대로: true, ...덧, 차이쓰기: async (자리, 글) => { writeFileSync(자리, String(글).slice(0, 5), { flag: 'wx' }); throw Object.assign(new Error('ENOSPC: 자리가 모자라다'), { code: 'ENOSPC' }); } }), /ENOSPC/);
  assert.deepEqual([existsSync(차이끊김.출력), existsSync(`${차이끊김.출력}.원본차이.patch`)], [false, false]);
  assert.match(읽기((await 짓기({ ...차이끊김, 자료그대로: true, ...덧 })).출력, 'app.mjs'), /새 화면/);
  const 먼저씀 = 낼곳();
  await assert.rejects(짓기({ ...먼저씀, 자료그대로: true, ...덧, 차이쓰기: async (자리) => { writeFileSync(자리, '남이 먼저 쓴 차이 글'); throw Object.assign(new Error('EEXIST: 이미 있다'), { code: 'EEXIST' }); } }), /EEXIST/);
  assert.deepEqual([readFileSync(`${먼저씀.출력}.원본차이.patch`, 'utf8'), existsSync(먼저씀.출력)], ['남이 먼저 쓴 차이 글', false]);
});

test('막힘 — 올릴 묶음은 자료 회차의 잠금을 쥔 채로만 짓고, 빼기는 새 겉에만 쓴다(2026-12-15)', async () => {
  const { 앞, 막히나 } = await 무대();
  const 물림 = ['--되돌리기', 앞.폴더];
  for (const 인자 of [물림, ['--자료그대로']]) {
    await 막히나([...인자, '--잠금', '겉 공개'], { 잠금보기: () => null }, /잠금이 없다.*잠금 잡기 --이름 겉 공개/);
    // 잠금 파일이 있는데 읽지 못하면 없는 것으로 보지 않는다(4차 교차 검수 GB11)
    await 막히나([...인자, '--잠금', '겉 공개'], { 잠금보기: () => { throw new Error('잠금 파일을 읽지 못했다(EPERM). 파일을 물고 있는 프로그램을 닫고 다시 한다'); } }, /잠금 파일을 읽지 못했다\(EPERM\)/);
    await 막히나([...인자, '--잠금', '겉 공개'], { 잠금보기: () => ({ 이름: '1215-17', 남음: 3 * 3600_000 }) }, /1215-17이 잠금을 쥐고 있다/);
    await 막히나([...인자, '--잠금', '겉 공개'], { 잠금보기: () => ({ ...내잠금, 남음: 3599_000 }) }, /한 시간도 남지 않았다/);
    // 짓는 동안 잠금이 풀리거나, 남에게 넘어가거나, 풀렸다가 같은 이름으로 다시 잡힌 때
    for (const [나중, 까닭] of [[null, /잠금이 없다/], [{ 이름: '1215-17', 때: 내잠금.때, 남음: 4 * 3600_000 }, /1215-17이 잠금을 쥐고 있다/], [{ ...내잠금, 때: '2026-12-15T08:00:07.000Z' }, /풀렸다가 다시 잡혔다/]]) {
      let 본 = 0;
      await 막히나([...인자, '--잠금', '겉 공개'], { 잠금보기: () => { 본 += 1; return 본 === 1 ? { ...내잠금 } : 나중; } }, 까닭);
      assert.equal(본, 2);
    }
  }
  // 빼기는 새 겉에만, 자료에는 쓰지 못하고, 공개본에 있던 것을 새 겉이 더는 쓰지 않을 때만 받는다
  await 막히나(['--빼기', `${앱}/styles.css`], {}, /새 겉을 올릴 때/);
  await 막히나([...물림, '--빼기', `${앱}/styles.css`], {}, /새 겉을 올릴 때/);
  await 막히나(['--자료그대로', '--빼기', `${앱}/channel-data.mjs`], {}, /자료는 뺄 수 없다: .*channel-data\.mjs/);
  await 막히나(['--자료그대로', '--빼기', `${앱}/styles.css`], {}, /짓기 실패\(빼기로 준 원본을 새 겉이 아직 쓰는지 본다\).*styles\.css/);
  await 막히나(['--자료그대로', '--빼기', 화면그림], {}, /빠지지 않았다\(공개본에 없거나.*campus-hero\.webp/);
});

test('도구가 같음 — 올릴 겉은 묶음 도구가 origin/master와 같을 때만 짓고, 얹은 원본이 다르면 짓되 알린다(2026-12-15)', async () => {
  const { 짓기, 도구파일 } = await import('../tools/path자료/공개판짓기.mjs');
  const { 자리, 지금, 앞, 덧, 낼곳, 막히나, 빈안내 } = await 무대();
  const 새앱 = path.join(자리, '도구 시험 app.mjs');
  writeFileSync(새앱, readFileSync(지금.원본('app.mjs'), 'utf8').replace('새 화면', '도구 시험 화면'));
  const 겉 = ['--자료그대로', '--얹기', `${앱}/app.mjs=${새앱}`, '--잠금', '겉 공개'];
  // 다음 자료 회차가 쓸 도구와 다르면 올릴 겉도, 되돌리기도 짓지 않는다
  await 막히나(겉, { 저장소대조: (목록) => 목록.map((x) => x.file).filter((f) => f.endsWith('/prepare-path-app-public.mjs')) },
    /묶음 도구가 origin\/master의 것과 다르다.*따라가기 --실행.*: tools\/prepare-path-app-public\.mjs$/m);
  await 막히나(['--되돌리기', 앞.폴더, '--잠금', '겉 공개'], { 저장소대조: () => ['tools/lib/묶음명세.cjs'] }, /묶음 도구가 origin\/master의 것과 다르다.*: tools\/lib\/묶음명세\.cjs$/m);
  await 막히나(겉, { 저장소대조: () => { throw new Error('cannot lock ref\n  fetch'); } }, /origin\/master를 받지 못해 묶음 도구가 저장소의 판인지 확인할 수 없다\(cannot lock ref\)/);
  // 도구가 같으면 짓는다. 도구 전부와 얹은 원본을 한 번에 견주고, 얹은 원본이 다르면 짓되 알린다
  const 본목록 = [], 알림 = [];
  const r = await 짓기({ ...낼곳(), 자료그대로: true, 얹기: new Map([[`${앱}/app.mjs`, 새앱]]), 잠금: '겉 공개', ...덧, 알리기: (m) => { 알림.push(m); },
    저장소대조: (목록) => { 본목록.push(...목록.map((x) => x.file)); return [`${앱}/app.mjs`]; } });
  assert.deepEqual([r.기준, 명세읽기(r.출력).builtOn], [올린커밋, 올린커밋]);
  assert.match(읽기(r.출력, 'app.mjs'), /도구 시험 화면/);
  assert.deepEqual([도구파일, 본목록], [도구목록, [...도구목록, `${앱}/app.mjs`]]);
  assert.match(알림.join('\n'), /^얹은 원본이 origin\/master의 것과 다르다.*공개원본 보관.*: experiences\/path-app\/app\.mjs$/m);
  // 검수용 겉(잠금 없음)과 자료 회차는 견주지 않는다
  const 안봄 = () => assert.fail('검수용 겉과 자료 회차는 도구를 견주지 않는다');
  await 짓기({ ...낼곳(), 자료그대로: true, 얹기: new Map([[`${앱}/app.mjs`, 새앱]]), ...덧, 저장소대조: 안봄 });
  await 짓기({ ...낼곳(), 얹기: new Map([빈안내]), ...덧, 저장소대조: 안봄 });
});

test('도구 싣기 — 견주는 것은 불러온 그 바이트이고, 불러오는 사이 바뀌면 짓지 않는다(5차 교차 검수 GB2)', async () => {
  const { 도구싣개, 도구파일 } = await import('../tools/path자료/공개판짓기.mjs');
  const 디스크 = new Map(도구파일.map((f) => [f, Buffer.from(`판1 ${f}`)])), 부름 = [], 디스크읽기 = (f) => 디스크.get(f);
  const 실음 = 도구싣개({ 읽기: 디스크읽기, 불러오기: async (f) => { 부름.push(f); return { 이름: f }; } });
  assert.throws(() => 실음.판(), /불러오기 전에 견주려 했다/);
  const 실린 = await 실음.싣기();
  assert.deepEqual([실린.묶음.이름, 실린.대조.이름], ['tools/prepare-path-app-public.mjs', 'tools/path자료/원문대조.mjs']);
  // 불러온 뒤 디스크의 도구를 바꾸거나 origin 판으로 되돌려도 견주는 것은 불러온 바이트다
  for (const f of 도구파일) 디스크.set(f, Buffer.from(`판2 ${f}`));
  assert.deepEqual(실음.판().map((x) => [x.file, String(x.바이트), x.sha256]), 도구파일.map((f) => [f, `판1 ${f}`, sha(`판1 ${f}`)]));
  assert.equal(await 실음.싣기(), 실린);
  assert.equal(부름.length, 2, '한 번만 불러온다');
  // 불러오는 사이 바뀌면 어느 판을 불러왔는지 모르니 막고, 다시 불러도 같다(불러온 모듈은 다시 불러올 수 없다)
  const 바뀌는 = 도구싣개({ 읽기: 디스크읽기, 불러오기: async (f) => { if (f.endsWith('/prepare-path-app-public.mjs')) 디스크.set('experiences/path-app/home-feed.mjs', Buffer.from('불러오는 사이 고침')); return {}; } });
  await assert.rejects(바뀌는.싣기(), /불러오는 사이 묶음 도구가 바뀌었다\(experiences\/path-app\/home-feed\.mjs\)/);
  await assert.rejects(바뀌는.싣기(), /불러오는 사이/);
  assert.throws(() => 바뀌는.판(), /불러오기 전에/);
  // 이미 불러온 것(이 모듈과 묶음명세)은 뜰 때 잡은 바이트로 견준다
  const 잡은 = 도구싣개({ 읽기: 디스크읽기, 불러오기: async () => ({}), 잡은: new Map([['tools/lib/묶음명세.cjs', Buffer.from('뜰 때의 명세')]]) });
  await 잡은.싣기();
  assert.equal(String(잡은.판().find((x) => x.file === 'tools/lib/묶음명세.cjs').바이트), '뜰 때의 명세');
  // 같은 프로세스에서 먼저 불러온 묶음 도구는 다시 불러와도 그 판이 쓰인다. 뜰 때 잡은 해시가 읽은 바이트와 다르면 막는다(6차 교차 검수 GA6)
  const 뜬해시 = (tool) => ({ LOADED: { tool, homeFeed: sha(디스크읽기('experiences/path-app/home-feed.mjs')) } });
  const 먼저뜬 = 도구싣개({ 읽기: 디스크읽기, 불러오기: async (f) => (f.endsWith('/prepare-path-app-public.mjs') ? 뜬해시(sha('먼저 불러온 판')) : {}) });
  await assert.rejects(먼저뜬.싣기(), /이 프로세스가 먼저 불러온 묶음 도구가 지금 파일과 다르다\(tools\/prepare-path-app-public\.mjs\)/);
  const 같이뜬 = 도구싣개({ 읽기: 디스크읽기, 불러오기: async (f) => (f.endsWith('/prepare-path-app-public.mjs') ? 뜬해시(sha(디스크읽기('tools/prepare-path-app-public.mjs'))) : {}) });
  assert.ok((await 같이뜬.싣기()).묶음.LOADED);
  // 실제 묶음 도구도 뜰 때의 해시를 내보낸다
  const { LOADED } = await import('../tools/prepare-path-app-public.mjs');
  assert.deepEqual([LOADED.tool, LOADED.homeFeed], ['tools/prepare-path-app-public.mjs', 'experiences/path-app/home-feed.mjs'].map((f) => sha(readFileSync(path.join(import.meta.dirname, '..', ...f.split('/'))))));
});

test('바뀐 출력 — 자료 회차가 자료 말고 겉의 출력까지 바꾸면 막고, 겉 공개는 홈 자료가 바뀌면 적고 알린다(2026-12-15, 5차 교차 검수 GB4, GB5)', async () => {
  const { 짓기, 출력차이 } = await import('../tools/path자료/공개판짓기.mjs');
  const { preparePathAppPublic } = await import('../tools/prepare-path-app-public.mjs');
  const { 자리, 덧, 낼곳, 빈안내, 막히나 } = await 무대();
  const 알림 = [], 알리기 = (m) => { 알림.push(m); };
  const 그대로 = await 짓기({ ...낼곳(), 얹기: new Map([빈안내]), ...덧, 알리기 });
  assert.deepEqual(그대로.바뀐출력, [], '자료가 바꾸는 app.mjs, home-feed.json, 명세와 첫 쪽의 ?v= 꼬리표는 겉의 변화가 아니다');
  assert.ok(!알림.some((m) => m.includes('겉의 출력')));
  // 도구가 바뀌어 스타일 출력이 달라진 자료 회차
  const 새스타일 = 'body{color:#456}\n';
  const 바뀐도구 = async (o) => {
    const r = await preparePathAppPublic(o);
    writeFileSync(path.join(o.out, 'styles.css'), 새스타일);
    r.manifest.files = r.manifest.files.map((x) => (x.name === 'styles.css' ? { ...x, sha256: sha(새스타일) } : x));
    return r;
  };
  // 원본차이에는 자료만 보여 검수가 겉의 변화를 못 보므로 막는다. 새 도구의 겉은 겉 공개로 먼저 올린다(5차 교차 검수 GB4)
  await 막히나(['--얹기', 빈안내.join('=')], { 묶기: 바뀐도구 }, /^막힘 · 자료 회차가 겉의 출력도 바꾼다.*겉 공개\(--자료그대로 --잠금\)로 먼저 올린 뒤.*: styles\.css$/m);
  // 겉 공개는 겉을 바꾸는 것이 일이라 견주지 않는다. 잠금을 쥔 올릴 겉에도 자료 회차의 알림을 내지 않는다
  알림.length = 0;
  assert.equal((await 짓기({ ...낼곳(), 자료그대로: true, 잠금: '겉 공개', ...덧, 묶기: 바뀐도구, 알리기 })).바뀐출력, undefined);
  assert.ok(!알림.some((m) => m.includes('겉의 출력')), 알림.join('\n'));
  assert.equal((await 짓기({ ...낼곳(), 자료그대로: true, ...덧 })).바뀐출력, undefined);
  // 겉 공개도 홈 자료(home-feed.json)는 지금 공개본과 견준다. 같은 도구로 같은 자료를 지었는데 다르면 막고,
  // 홈 자료를 짓는 도구가 바뀌었으면 짓되 결과에 적고 알린다(5차 교차 검수 GB5)
  const 홈바꿈 = (도구도) => async (o) => {
    const r = await preparePathAppPublic(o), 새홈 = '{"version":1,"programs":[]}\n';
    writeFileSync(path.join(o.out, 'home-feed.json'), 새홈);
    r.manifest.files = r.manifest.files.map((x) => (x.name === 'home-feed.json' ? { ...x, sha256: sha(새홈) } : x));
    if (도구도) r.manifest.builder = { ...r.manifest.builder, homeFeed: { ...r.manifest.builder.homeFeed, sha256: 'f'.repeat(64) } };
    return r;
  };
  await 막히나(['--자료그대로', '--잠금', '겉 공개'], { 묶기: 홈바꿈(false) }, /같은 도구로 같은 자료를 지었는데 홈 자료\(home-feed\.json\)가 지금 공개본과 다르다/);
  // 홈 자료를 짓는 도구가 바뀌었어도 이미 공개한 홈 자료를 바꾸는 겉 공개는 까닭을 밝힐 때만 짓는다(6차 교차 검수 GA7)
  await 막히나(['--자료그대로', '--잠금', '겉 공개'], { 묶기: 홈바꿈(true) }, /이미 공개한 홈 자료\(home-feed\.json\)를 바꾼다.*--홈자료바꿈/);
  알림.length = 0;
  const 새홈도구 = await 짓기({ ...낼곳(), 자료그대로: true, 잠금: '겉 공개', 홈자료바꿈: '홈 자료 함수가 모르는 금액을 null로 준다', ...덧, 묶기: 홈바꿈(true), 알리기 });
  assert.deepEqual([새홈도구.바뀐홈자료, 새홈도구.홈자료바꿈, 새홈도구.기준], [true, '홈 자료 함수가 모르는 금액을 null로 준다', 올린커밋]);
  assert.match(알림.join('\n'), /^겉 공개가 홈 자료\(home-feed\.json\)도 바꾼다\(홈 자료를 짓는 도구가 지금 공개본을 지은 도구와 다르다\)/m);
  // 지금 공개본에 홈 자료가 없던 때(홈 자료를 짓기 전의 도구로 지은 공개본)도 새로 생긴다고 알린다
  알림.length = 0;
  const 홈없는파일들 = Object.fromEntries(Object.entries(덧.공개본파일들).filter(([이름]) => 이름 !== 'home-feed.json'));
  const { homeFeed: _옛홈, ...홈없는도구 } = 덧.명세.builder;
  const 홈없는명세 = { ...덧.명세, files: 덧.명세.files.filter((x) => x.name !== 'home-feed.json'), builder: 홈없는도구 };
  const 처음홈 = await 짓기({ ...낼곳(), 자료그대로: true, 잠금: '겉 공개', ...덧, 명세: 홈없는명세, 공개본파일들: 홈없는파일들, 알리기 });
  assert.equal(처음홈.바뀐홈자료, true);
  assert.match(알림.join('\n'), /지금 공개본에는 홈 자료가 없다/);
  // 홈 자료가 그대로인 겉 공개는 아무것도 적지 않는다
  assert.equal((await 짓기({ ...낼곳(), 자료그대로: true, 잠금: '겉 공개', ...덧 })).바뀐홈자료, undefined);
  // 줄 끝이나 꼬리표만 다른 글 파일은 같고, 새로 생기거나 빠진 출력은 든다
  const 폴더 = path.join(자리, '출력차이');
  mkdirSync(path.join(폴더, 'assets'), { recursive: true });
  const 새것 = { 'index.html': '<script src="app.mjs?v=bbb"></script>\n', 'styles.css': 'a{}\n', 'assets/new.webp': 'y', 'app.mjs': '2' };
  for (const [이름, 몸] of Object.entries(새것)) writeFileSync(path.join(폴더, 이름), 몸);
  const 본 = new Map([['index.html', '<script src="app.mjs?v=aaa"></script>\r\n'], ['styles.css', 'a{}\r\n'], ['assets/old.webp', 'x'], ['app.mjs', '1'], ['build-manifest.json', '{}']].map(([k, v]) => [k, Buffer.from(v)]));
  const 새명세 = { files: Object.entries(새것).map(([name, 몸]) => ({ name, sha256: sha(몸) })) };
  assert.deepEqual(출력차이(본, 새명세, 폴더), ['assets/new.webp', 'assets/old.webp']);
  // 과정 그림은 자료가 과정을 열고 닫을 때 들고 난다. 들고 나는 것은 겉의 변화가 아니다(4차 교차 검수 카본 B3)
  assert.deepEqual(출력차이(본, 새명세, 폴더, ['assets/new.webp', 'assets/old.webp']), []);
  const 고친쪽 = '<script src="app.mjs?v=bbb" defer></script>\n';
  writeFileSync(path.join(폴더, 'index.html'), 고친쪽);
  const 고친명세 = { files: 새명세.files.map((x) => (x.name === 'index.html' ? { name: x.name, sha256: sha(고친쪽) } : x)) };
  assert.deepEqual(출력차이(본, 고친명세, 폴더), ['assets/new.webp', 'assets/old.webp', 'index.html'], '꼬리표 말고 바뀐 첫 쪽은 든다');
});

test('원본차이 — git diff의 끝 코드 1은 차이이고, 그 밖의 실패는 빈 차이로 넘기지 않는다(4차 교차 검수 GB12)', async () => {
  const { 차이글 } = await import('../tools/path자료/공개판짓기.mjs');
  const 뿌리 = mkdtempSync(path.join(os.tmpdir(), 'path-diff-'));
  try {
    mkdirSync(path.join(뿌리, 'experiences', 'path-app'), { recursive: true });
    writeFileSync(path.join(뿌리, 'experiences', 'path-app', 'app.mjs'), '새 판\n');
    const 공개판 = new Map([['experiences/path-app/app.mjs', Buffer.from('공개본\n')]]), 바뀐 = ['experiences/path-app/app.mjs'];
    assert.match(await 차이글(뿌리, 공개판, 바뀐), /^-공개본$[\s\S]*^\+새 판$/m, '실제 git으로 차이를 쓴다');
    assert.equal(await 차이글(뿌리, 공개판, 바뀐, [], () => { throw Object.assign(new Error('끝 코드 1'), { status: 1, stdout: '차이 글' }); }), '차이 글');
    await assert.rejects(차이글(뿌리, 공개판, 바뀐, [], () => { throw Object.assign(new Error('git 실패'), { status: 128, stdout: '', stderr: 'fatal: 파일을 읽지 못했다' }); }), /원본차이를 쓰지 못했다\(git diff 끝 코드 128: fatal: 파일을 읽지 못했다\)/);
    await assert.rejects(차이글(뿌리, 공개판, 바뀐, [], () => { throw Object.assign(new Error('spawn git ENOENT'), { code: 'ENOENT' }); }), /끝 코드 없음: spawn git ENOENT/);
  } finally { rmSync(뿌리, { recursive: true, force: true }); }
});

test('모두 — 저장소의 판을 통째로 짓는 복구는 잠금을 쥐고, 읽은 원본이 모두 origin/master의 것일 때만 짓는다(2026-12-15)', async () => {
  const { 짓기, main } = await import('../tools/path자료/공개판짓기.mjs');
  const 자리 = mkdtempSync(path.join(os.tmpdir(), 'path-public-all-'));
  const 원래 = console.error, 글 = [];
  try {
    const 설정파일 = path.join(자리, 'config.json'), 원본 = ['app.mjs', 'study-data.mjs'].map((x) => ({ file: `${앱}/${x}`, sha256: sha(x) }));
    writeFileSync(설정파일, '{"version":1}');
    const 지은 = [], 견준 = [], 본기준 = [], 알림 = [];
    const 덧 = {
      // 지금 공개본에서는 뒷걸음 검사에 쓸 화면 코드만 받는다. 어긋난 명세는 읽지도 않는다
      fetch: async (주소) => { assert.match(주소, /\/path\/app\/app\.mjs\?t=\d+$/); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array(Buffer.from('지금 열리는 앱')).buffer }; },
      쉬기: async () => {}, 잠금보기: () => ({ ...내잠금 }), 기준찾기: async (본것) => { 본기준.push(본것); return 올린커밋; },
      묶기: async (o) => { 지은.push(o); mkdirSync(o.out, { recursive: true }); writeFileSync(path.join(o.out, 'build-manifest.json'), '지은 명세'); return { manifest: { sourceFiles: 원본, regression: { compared: 3 } } }; },
      저장소대조: (목록) => { 견준.push(목록); return []; },
    };
    const r = await 짓기({ 출력: path.join(자리, '후보'), 설정: 설정파일, 모두: true, 잠금: '겉 공개', ...덧 });
    // 묶음 도구도 원본과 함께 저장소의 판인지 본다(4차 교차 검수 GB2 · 카본 A1). 받은 화면 코드가 기준 커밋의 것인지 기준찾기가 글자까지 견준다(4차 GB3)
    assert.deepEqual([r.기준, r.자료, r.화면, r.뒷걸음, 견준.map((목록) => 목록.map((x) => x.file))], [올린커밋, '저장소', '저장소', { compared: 3 }, [[...도구목록, ...원본.map((x) => x.file)]]]);
    assert.deepEqual(본기준.map((본것) => [...본것].map(([이름, b]) => [이름, String(b)])), [[['app.mjs', '지금 열리는 앱']]]);
    assert.deepEqual([지은[0].builtOn, 지은[0].publicApp, 지은[0].config, 지은[0].root, 지은[0].restored], [올린커밋, '지금 열리는 앱', { version: 1 }, undefined, undefined]);
    assert.deepEqual([읽기(r.출력, 'build-manifest.json'), existsSync(지은[0].out)], ['지은 명세', false], '작업본에 지은 것은 옮기고 치운다');
    const 막히나 = async (더, 까닭, 지음 = 0) => {
      글.length = 0; 지은.length = 0;
      const 출력 = path.join(자리, '막힌 후보');
      console.error = (m) => { 글.push(String(m)); };
      try { assert.equal(await main([출력, 설정파일, '--모두', '--잠금', '겉 공개'], { ...덧, ...더 }), 3, 글.join('\n')); } finally { console.error = 원래; }
      assert.match(글.join('\n'), 까닭);
      assert.deepEqual([existsSync(출력), 지은.length, 지은.some((x) => existsSync(x.out))], [false, 지음, false]);
    };
    await 막히나({ 잠금보기: () => null }, /잠금이 없다/);
    await 막히나({ fetch: async () => ({ ok: false, status: 503 }) }, /공개본 app\.mjs을 받지 못했다\(HTTP 503\)/);
    await 막히나({ 묶기: async () => { throw new Error('Unknown PATH asset'); } }, /짓기 실패: Unknown PATH asset/);
    // 아직 올리지 않은 화면이 작업본에 있거나 작업본이 저장소보다 뒤처졌으면, 그것까지 나가므로 짓지 않는다
    await 막히나({ 저장소대조: (목록) => 목록.map((x) => x.file).filter((f) => f === `${앱}/app.mjs`) }, /원본이나 묶음 도구가 origin\/master의 것과 다르다.*따라가기.*: experiences\/path-app\/app\.mjs$/m, 1);
    await 막히나({ 저장소대조: (목록) => 목록.map((x) => x.file).filter((f) => f.endsWith('/home-feed.mjs')) }, /묶음 도구가 origin\/master의 것과 다르다.*: experiences\/path-app\/home-feed\.mjs$/m, 1);
    await 막히나({ 저장소대조: () => { throw new Error('cannot lock ref\n  fetch'); } }, /origin\/master를 받지 못해.*cannot lock ref/, 1);
    let 본 = 0;
    await 막히나({ 잠금보기: () => { 본 += 1; return { ...내잠금, 때: `2026-12-15T08:00:0${본}.000Z` }; } }, /풀렸다가 다시 잡혔다/, 1);
    // 폴더째 지운 뒤에는 화면 코드가 없다(404). 기준 커밋에도 없어야 하고, 견줄 앞 화면이 없으니 뒷걸음 검사 없이 짓는다(4차 교차 검수 GB8)
    본기준.length = 0; 지은.length = 0;
    const 지운뒤 = await 짓기({ 출력: path.join(자리, '지운 뒤'), 설정: 설정파일, 모두: true, 잠금: '겉 공개', ...덧, fetch: async () => ({ ok: false, status: 404 }), 알리기: (m) => { 알림.push(m); } });
    assert.deepEqual([지운뒤.기준, 지은[0].publicApp, [...본기준[0]]], [올린커밋, null, [['app.mjs', null]]]);
    assert.match(알림.join('\n'), /화면 코드가 없다\(폴더째 지운 뒤\)/);
    // 옮기다 끊겨도 반쯤 찬 출력을 남기지 않아 같은 자리에 다시 지을 수 있다(5차 교차 검수 GB9)
    const 끊긴 = path.join(자리, '끊긴 후보');
    await assert.rejects(짓기({ 출력: 끊긴, 설정: 설정파일, 모두: true, 잠금: '겉 공개', ...덧, 복사: async (지은, 옆) => { cpSync(지은, 옆, { recursive: true }); throw new Error('ENOSPC'); } }), /ENOSPC/);
    assert.deepEqual([existsSync(끊긴), readdirSync(자리).filter((x) => x.endsWith('.쓰는중'))], [false, []]);
    assert.equal(읽기((await 짓기({ 출력: 끊긴, 설정: 설정파일, 모두: true, 잠금: '겉 공개', ...덧 })).출력, 'build-manifest.json'), '지은 명세');
    // 작업본의 원본이 아직 묶음이 읽은 바이트면 그 바이트도 넘겨 줄 끝을 맞춰 견주게 한다. 도구는 불러온 바이트로 견준다(5차 교차 검수 GB7)
    const 실제 = `${앱}/docs-data.mjs`, 실제바이트 = readFileSync(path.join(import.meta.dirname, '..', ...실제.split('/')));
    견준.length = 0;
    await 짓기({ 출력: path.join(자리, '바이트로 견줌'), 설정: 설정파일, 모두: true, 잠금: '겉 공개', ...덧,
      묶기: async (o) => { mkdirSync(o.out, { recursive: true }); writeFileSync(path.join(o.out, 'build-manifest.json'), '지은 명세'); return { manifest: { sourceFiles: [{ file: 실제, sha256: sha(실제바이트) }, ...원본], regression: null } }; } });
    const 넘긴 = new Map(견준[0].map((x) => [x.file, x]));
    assert.ok(넘긴.get(실제).바이트?.equals(실제바이트), '묶음이 읽은 그 바이트');
    assert.ok(원본.every((x) => !넘긴.get(x.file).바이트), '작업본이 묶음이 읽은 것과 다르면 해시로만 견준다');
    assert.ok(도구목록.every((f) => Buffer.isBuffer(넘긴.get(f).바이트)), '도구는 불러온 바이트로 견준다');
  } finally { console.error = 원래; rmSync(자리, { recursive: true, force: true }); }
});

test('올릴 기준 — 지금 열리는 명세를 올린 공개 커밋을 찾고, 공개본이 바뀌는 중이면 주지 않는다(2026-12-15)', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdirSync } = await import('node:fs');
  const { 공개기준찾기, 공개했던명세인가 } = await import('../tools/path자료/공개판짓기.mjs');
  const 자리 = mkdtempSync(path.join(os.tmpdir(), 'path-public-base-'));
  try {
    const 원격 = path.join(자리, '원격'), 사본 = path.join(자리, '사본.git');
    const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(자리, '없는설정') };
    for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE)$/.test(k)) delete env[k];
    const g = (...a) => execFileSync('git', ['-C', 원격, '-c', 'core.autocrlf=false', '-c', 'user.name=시험', '-c', 'user.email=test@example.invalid', ...a], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const 올림 = (파일들) => {
      for (const [이름, 몸] of Object.entries(파일들)) { const p = path.join(원격, ...이름.split('/')); mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, 몸); }
      g('add', '-A'); g('commit', '-q', '-m', '공개'); return g('rev-parse', 'HEAD');
    };
    mkdirSync(원격);
    execFileSync('git', ['init', '-q', '-b', 'main', 원격], { env });
    // 한 판: 명세, 화면, 첫 쪽, 그림. 올릴 때는 path/app 아래에, 볼 때는 이름과 바이트로
    const 판 = (값, 더 = {}) => new Map(Object.entries({ 'build-manifest.json': `{"판":"${값}"}\n`, 'app.mjs': '앱', 'index.html': `첫 쪽 ${값}`, 'assets/그림.webp': '그림', ...더 }).map(([이름, 몸]) => [이름, Buffer.from(몸)]));
    const 판올림 = (본) => 올림(Object.fromEntries([...본].map(([이름, 몸]) => [`path/app/${이름}`, 몸])));
    await assert.rejects(공개기준찾기(판('하나'), { 사본 }), /새 판을 받지 못해/, '사본이 없으면 기준을 정할 수 없다');
    const 하나 = 판올림(판('하나'));
    execFileSync('git', ['clone', '-q', '--bare', 원격, 사본], { env, stdio: 'ignore' });
    올림({ 'index.html': '다른 쪽만 바뀐 공개' });
    assert.equal(await 공개기준찾기(판('하나'), { 사본 }), 하나, 'path/app을 마지막으로 올린 커밋');
    // 다른 공개가 막 올라갔고 아직 옛 판이 열리는 때: 옛 판을 새 판 위에 얹게 되므로 주지 않는다
    const 둘 = 판올림(판('둘'));
    await assert.rejects(공개기준찾기(판('하나'), { 사본 }), /마지막 공개 커밋\([0-9a-f]{8}\)의 것과 다르다\(build-manifest\.json · index\.html\)/);
    assert.equal(await 공개기준찾기(판('둘'), { 사본 }), 둘);
    await assert.rejects(공개기준찾기(판('둘'), { 사본, 시한ms: 1 }), /새 판을 받지 못해/, '원격이 답하지 않으면 시한에 멈춘다');
    // 12-10처럼 명세는 두고 첫 쪽만 고쳐 올린 공개. 이어서 다른 공개가 명세만 앞 판으로 되돌려도 첫 쪽은 여전히 본 것과 다르다
    올림({ 'path/app/index.html': '첫 쪽만 고침' });
    await assert.rejects(공개기준찾기(판('둘'), { 사본 }), /다르다\(index\.html\)/);
    올림({ 'path/app/build-manifest.json': '{"판":"첫 쪽까지 적은 명세"}\n' });
    올림({ 'path/app/build-manifest.json': 판('둘').get('build-manifest.json') });
    await assert.rejects(공개기준찾기(판('둘'), { 사본 }), /다르다\(index\.html\)/);
    // 그림 하나만 다르거나 공개 커밋에 없는 파일을 본 때도 같다
    const 셋 = 판올림(판('셋'));
    assert.equal(await 공개기준찾기(판('셋'), { 사본 }), 셋);
    await assert.rejects(공개기준찾기(판('셋', { 'assets/그림.webp': '다른 그림' }), { 사본 }), /다르다\(assets\/그림\.webp\)/);
    await assert.rejects(공개기준찾기(판('셋', { 'home-feed.json': '{}' }), { 사본 }), /다르다\(home-feed\.json\)/);
    // 화면 코드가 양쪽에 다 있고 글만 다른 때도 다르다(5차 교차 검수 GA7)
    await assert.rejects(공개기준찾기(판('셋', { 'app.mjs': '다른 앱' }), { 사본 }), /다르다\(app\.mjs\)/);
    // 봉인 전 도구가 지은 앞 묶음의 명세는 공개 저장소의 명세 기록에 글자 그대로(줄 끝만 다른 판도) 있을 때만 믿는다(4차 교차 검수 GB4)
    const 둘명세 = 판('둘').get('build-manifest.json'), 올렸나 = [];
    for (const b of [둘명세, Buffer.from(String(둘명세).replaceAll('\n', '\r\n')), Buffer.from('{"판":"올린 적 없는 명세"}\n')]) 올렸나.push(await 공개했던명세인가(b, { 사본 }));
    assert.deepEqual(올렸나, [true, true, false]);
    // 폴더째 지운 뒤 다시 짓는 --모두는 화면 코드 자리를 null로 준다. 그 커밋에도 없어야 한다(4차 GB8)
    await assert.rejects(공개기준찾기(new Map([['app.mjs', null]]), { 사본 }), /다르다\(app\.mjs\)/);
    rmSync(path.join(원격, 'path', 'app'), { recursive: true, force: true });
    g('add', '-A'); g('commit', '-q', '-m', 'PATH 앱을 내린다');
    const 지운 = g('rev-parse', 'HEAD');
    assert.equal(await 공개기준찾기(new Map([['app.mjs', null]]), { 사본 }), 지운);
  } finally { rmSync(자리, { recursive: true, force: true, maxRetries: 5 }); }
});

test('올릴 기준 — git이 기록이나 목록을 읽지 못하면 그 까닭으로 멈추고, 빈 목록을 지운 뒤로 읽지 않는다(5차 교차 검수 GB6, 카본 B1)', async () => {
  const { 공개기준찾기 } = await import('../tools/path자료/공개판짓기.mjs');
  const 커밋 = 'd'.repeat(40);
  const 흉내 = (실패) => async () => (args) => {
    if (args[0] === 실패) return { status: 128, stdout: '', stderr: `fatal: ${실패}을 읽지 못함\n` };
    return args[0] === 'log' ? { status: 0, stdout: `${커밋}\n` } : { status: 0, stdout: '' };
  };
  // 지운 뒤 다시 짓는 --모두는 화면 코드 자리를 null로 준다. 목록을 못 읽어 빈 목록이 되면 지운 뒤라고 믿게 된다
  await assert.rejects(공개기준찾기(new Map([['app.mjs', null]]), { 사본받기: 흉내('ls-tree') }), /dddddddd의 path\/app 목록을 읽지 못했다\(fatal: ls-tree을 읽지 못함\)/);
  await assert.rejects(공개기준찾기(new Map([['app.mjs', Buffer.from('앱')]]), { 사본받기: 흉내('log') }), /path\/app의 기록을 읽지 못했다\(fatal: log을 읽지 못함\)/);
  // 실패하지 않은 빈 목록은 지운 뒤다
  assert.equal(await 공개기준찾기(new Map([['app.mjs', null]]), { 사본받기: 흉내('없음') }), 커밋);
});
