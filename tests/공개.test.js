'use strict';
/* 공개 — synk.im(공개 저장소 main)에 내 파일만 얹어 올리는 도구(tools/공개.js).
 * 이 파일은 검사 규칙과 작은 함수, 사용법과 명령줄, 채우기, 관문 모듈 목록, 공용 작업본 자리를 본다. 12-20 한 파일 82건을 성격별로 나눴다.
 * 나머지는 tests/공개_*.test.js에 있고, 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다. 공개 도구를 고치면 모두 돌린다:
 *   node --test tests/공개.test.js "tests/공개_*.test.js" */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { REPO, 원도구, 도구, 속, 블롭id, sha, sha12, 글, 쓰기, 점검원문, 새공개본, 공개서버 } = require('./lib/공개판.cjs');

// ── 검사 ────────────────────────────────────────────────────────────────────────

test('도구 이름 — AI 매뉴얼 웹북 ai/manual/(12-01): 도구 이름 · AI 이름만 빼고 제작 표시 · 이 PC 경로 · 거둔 말은 본다', () => {
  const 새규칙 = 속.점검규칙읽기(점검원문('codex|\\.tmp/'));
  const 옛규칙 = 속.점검규칙읽기(점검원문('codex|\\.tmp/', undefined, 'privacy|terms|data-deletion|brief'));
  const 사본 = 속.점검규칙읽기('');
  assert.equal(새규칙.출처, '.github/site-check/check.mjs');
  assert.equal(사본.skipPage.source, 새규칙.skipPage.source, '도구 사본의 skipPage는 공개 check.mjs와 같은 판이다');
  const 그림 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]), Buffer.from('caBX c2pa.manifest', 'latin1')]);
  const 거둔 = JSON.parse(fs.readFileSync(path.join(REPO, 'tools', 'lib', '거둔말.json'), 'utf8')).말[0].꼴.split('|')[0];
  const 항목들 = [
    { 경로: 'ai/manual/copy.js', 버퍼: 글('const 스위치 = "codex로 짜고 Claude로 검토";\n') },
    { 경로: 'en/ai/manual/index.html', 버퍼: 글('<p>Gemini · codex</p>\n') },
    { 경로: 'ai/manual/assets/cover.png', 버퍼: 그림 },
    { 경로: 'ai/manual/manual.js', 버퍼: 글('// see C:/Users/q1212/Documents/x\n') },
    { 경로: 'ai/manual/data/book.json', 버퍼: 글(`{"t":"${거둔}"}\n`) },
    { 경로: 'ai/index.html', 버퍼: 글('<p>codex</p>\n') },
    // 책 판매 쪽은 한국어 index.html 한 파일만 뺀다(12-20)
    { 경로: 'ai/book/index.html', 버퍼: 글('<p>codex와 Claude를 쓰는 책</p>\n') },
    { 경로: 'ai/book/en/index.html', 버퍼: 글('<p>codex</p>\n') },
    { 경로: 'ai/book/book-ko.mjs', 버퍼: 글('// codex\n') },
    { 경로: 'en/ai/book/index.html', 버퍼: 글('<p>codex</p>\n') },
    { 경로: 'ai/manualx/index.html', 버퍼: 글('<p>codex</p>\n') },
    { 경로: 'ai/guide/index.html', 버퍼: 글('<p>Claude로 정리</p>\n') },
    // 도구안내 쪽 안의 vendor/ · knowledge-engine.js는 전처럼 모두 뺀다(카본 A1)
    { 경로: 'builds/app/vendor/pic.png', 버퍼: 그림 },
    { 경로: 'ai/manual/vendor/pic.png', 버퍼: 그림 },
    { 경로: 'builds/app/knowledge-engine.js', 버퍼: 글(`const t = "${거둔}";\n`) },
  ];
  const 걸린 = (r) => Object.fromEntries(항목들.map((x) => [x.경로, r.걸림.filter((y) => y.경로 === x.경로).map((y) => y.검사)]));
  for (const [이름, 규칙] of [['새 check.mjs', 새규칙], ['도구 사본', 사본]]) {
    assert.deepEqual(걸린(속.검사하기(항목들, 규칙)), {
      'ai/manual/copy.js': [], 'en/ai/manual/index.html': [],
      'ai/manual/assets/cover.png': ['제작 표시'], 'ai/manual/manual.js': ['내부 경로'], 'ai/manual/data/book.json': ['거둔 말'],
      'ai/book/index.html': [], 'ai/book/en/index.html': ['도구 이름', 'AI 이름'], 'ai/book/book-ko.mjs': ['도구 이름', 'AI 이름'], 'en/ai/book/index.html': ['도구 이름', 'AI 이름'],
      'ai/index.html': ['도구 이름', 'AI 이름'], 'ai/manualx/index.html': ['도구 이름', 'AI 이름'], 'ai/guide/index.html': ['AI 이름'],
      'builds/app/vendor/pic.png': [], 'ai/manual/vendor/pic.png': [], 'builds/app/knowledge-engine.js': [],
    },`${이름}: 웹북 폴더만 도구 이름을 빼고, 이웃 쪽과 다른 검사는 그대로다`);
  }
  // 빼 준 판매 쪽에서도 이 PC 경로와 거둔 말은 본다
  const 판매 = 속.검사하기([{ 경로: 'ai/book/index.html', 버퍼: 글(`<p>C:/Users/q1212/Documents/x</p>\n<p>${거둔}</p>\n`) }], 새규칙);
  assert.deepEqual(판매.걸림.map((x) => x.검사).sort(), ['거둔 말', '내부 경로']);
  // 공개 check.mjs가 아직 ai/manual을 빼지 않으면 배포 점검이 실패하므로 도구도 막는다(--허용으로도 넘기지 않는다)
  const 옛 = 속.검사하기(항목들.slice(0, 1), 옛규칙, { 허용: ['ai/manual/copy.js'] });
  assert.deepEqual(옛.걸림.map((x) => x.검사), ['도구 이름']);
});

test('업무 백업 피드의 판(11-23 게시 도구 설계 검토): 공개된 판보다 높을 때만 덮고, 지우거나 낮추면 --허용이 있어도 막는다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const F = 'desktop/releases/workbackup.json';
  const 피드 = (version) => JSON.stringify({ version, notes: '', platforms: {} }, null, 2);
  const 검사 = (새, 옛, 옵션) => 속.검사하기([{ 경로: F, 버퍼: 새 === null ? null : 글(새), 공개있음: 옛 !== undefined, 공개버퍼: 옛 === undefined || 새 === null ? null : 글(옛) }], 규칙, 옵션);
  const 걸린 = (r) => r.걸림.filter((x) => x.검사 === '피드 판').map((x) => x.이유);
  assert.deepEqual(걸린(검사(피드('0.7.1'), 피드('0.7.0'))), [], '높은 판');
  assert.deepEqual(걸린(검사(피드('0.10.0'), 피드('0.9.9'))), [], '자리마다 숫자로 견준다');
  assert.deepEqual(걸린(검사(피드('0.7.0'))), [], '공개본이 없으면 첫 판');
  assert.deepEqual(걸린(검사(피드('0.7.0'), 피드('0.7.0'))), [], '바이트가 같으면 올릴 것이 없다');
  assert.match(걸린(검사(피드('0.7.0').replace('""', '"다시"'), 피드('0.7.0')))[0], /0\.7\.0이 공개된 판 0\.7\.0보다 높지 않다/, '같은 판의 다른 내용');
  assert.match(걸린(검사(피드('0.6.9'), 피드('0.7.0'), { 허용: [F] }))[0], /높지 않다/, '낮은 판은 --허용으로도 넘기지 않는다');
  assert.match(걸린(검사(null, 피드('0.7.0')))[0], /지우지 않는다/);
  assert.match(걸린(검사('{', 피드('0.7.0')))[0], /올릴 피드의 판/);
  assert.match(걸린(검사(피드('0.7.01'), 피드('0.7.0')))[0], /올릴 피드의 판/, '앞자리 0은 판으로 읽지 않는다');
  assert.deepEqual(걸린(검사(피드('999999.999999.999999'), 피드('0.7.0'))), [], '솔리오가 읽는 가장 큰 판');
  assert.match(걸린(검사(피드('1000000.0.0'), 피드('0.7.0')))[0], /올릴 피드의 판/, '솔리오가 거절하는 일곱 자리');
  // 솔리오가 피드의 판을 읽는 꼴과 글자 그대로 같다
  const 꼴 = (파일, 이름) => fs.readFileSync(path.join(REPO, ...파일), 'utf8').match(new RegExp(`const ${이름} = (/\\^[^\\n]*\\$/);`))?.[1];
  assert.ok(꼴(['desktop', 'src', 'solio-backup.cjs'], 'VERSION'));
  assert.equal(꼴(['tools', '공개.js'], '피드판꼴'), 꼴(['desktop', 'src', 'solio-backup.cjs'], 'VERSION'));
  assert.match(걸린(검사(피드('0.7.1'), '{'))[0], /공개된 피드의 판/);
  assert.match(걸린(속.검사하기([{ 경로: F, 버퍼: 글(피드('0.7.1')), 공개있음: true, 공개버퍼: null }], 규칙))[0], /공개된 피드를 읽지 못해/);
  assert.deepEqual(걸린(속.검사하기([{ 경로: 'desktop/releases/preview.json', 버퍼: 글(피드('0.1.0')), 공개있음: true, 공개버퍼: 글(피드('0.2.0')) }], 규칙)), [], 'PC 앱 피드는 이 검사 밖');
});

test('거둔 말(11-06): 결정 표로 거둔 화면 말이 더한 줄에 다시 실리면 막고, 이미 있던 줄 · 코드 안 이름 · --허용은 넘긴다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const 검사 = (줄들, 옵션) => 속.검사하기(줄들.map(([경로, 새, 옛]) => ({ 경로, 버퍼: 글(새), 공개버퍼: 옛 === undefined ? null : 글(옛) })), 규칙, 옵션);
  const r = 검사([
    ['lab/index.html', '<p>AI 감독이 고칠 점이 있으면 테이크 2로 다시 갑니다.</p>\n'],
    ['en/lab/index.html', '<h1>Join the cast of a K-drama</h1>\n'],
    ['index.html', '<span>TAKE 1</span>\n'],
    ['pulse/casting/app.js', 'const 옛 = "#g-OPALINE";\n'],
    ['world/drama/pilot.mjs', 'const 키 = { take2: "한 번 더", take2Start: "한 번 더 하기" };\n'],
    // 공개본에 이미 있던 거둔 말 줄은 그대로 두고 새 줄만 더한 판 — 더한 줄만 보므로 걸리지 않는다(GPT 검수 GA1: 거둔 말 꼴에 맞는 옛 줄이어야 이 조건을 잰다)
    ['shift/index.html', '<p>AI 감독 노트</p>\n<p>새 줄</p>\n', '<p>AI 감독 노트</p>\n'],
    // 같은 거둔 말을 새로 더하면 걸린다
    ['path/index.html', '<p>AI 감독 노트</p>\n<p>AI 감독 노트</p>\n', '<p>AI 감독 노트</p>\n'],
    ['lab2/index.html', '<p>장면이 끝나면 코치가 고칠 점 하나만 짚습니다.</p>\n'],
  ]);
  const 걸린 = r.걸림.filter((x) => x.검사 === '거둔 말').map((x) => x.경로).sort();
  assert.deepEqual(걸린, ['en/lab/index.html', 'index.html', 'lab/index.html', 'path/index.html', 'pulse/casting/app.js'], '감독 틀 · 옛 그룹 표기를 새로 더한 줄만 — 이미 있던 줄 · 코드 키 take2 · 새 코치 글은 넘긴다');
  assert.match(r.걸림.find((x) => x.경로 === 'lab/index.html').이유, /AI 감독/);
  const 허용 = 검사([['pulse/casting/app.js', 'const 옛 = "#g-OPALINE";\n']], { 허용: ['pulse/casting/app.js'] });
  assert.deepEqual(허용.걸림, [], '옛 주소를 잇는 코드 한 줄은 --허용으로 넘긴다');
  assert.ok(허용.알림.some((x) => x.검사 === '거둔 말' && /--허용으로 넘김/.test(x.이유)));
});

test('AI 이름 한글·맨 GPT와 이 PC 경로: 10-19 공개본에서 샌 줄은 잡고, 공개본의 흔한 낱말 줄은 넘긴다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const 검사 = (줄들, 옵션) => 속.검사하기(줄들.map(([경로, 새, 옛]) => ({ 경로, 버퍼: 글(새), 공개버퍼: 옛 === undefined ? null : 글(옛) })), 규칙, 옵션);
  const 걸린 = (r) => r.걸림.map((x) => `${x.경로} ${x.검사}`).sort();
  // 10-19 공개본(synk-policy e3909ee)에 실제로 실려 나간 줄과 같은 꼴
  const 샌줄 = 검사([
    ['world/brand-opening/first-run.mjs', '// 몽글 그림은 GPT 이미지 2.5로 한 판에 구워 나눔\n'],
    ['world/korean-runner/course-motion.mjs', '// 수정을 옮김 — snapshot/gpt-games-local-20261006 course-motion.mjs).\n'],
    ['world/hangul-stage/songs.mjs', '// 시각은 노래에서 목소리만 떼어(Demucs) 잰 음절 시작이다\n// Documents/synk-vendor/hangul-mascot-video/vowel-dance-full-v6/scripts/).\n'],
    ['world/brand-opening/home-town.mjs', '// 다시 잰다(격자 사진: .tmp/world-firstrun-20261014).\n'],
    ['brief/katana/view.js', '// 펠트 그림(10-13 GPT 이미지 2.5로 구워 오림, 판·지시문은 Documents/synk-vendor/katana-tool-felt/).\n'],
    ['vendor/lib.js', '// built in C:\\Users\\me\\lib\n'],
    ['a/path.js', "const 곳 = '/c/Users/me/x';\n"],
    ['a/korean.js', '// 지피티로 만든 판 · (수노 노래) · 클로드가 다시 그림\n'],
    ['a/mono.js', '// MonoGPT Biz-Pro로 구움\n'],
    ['a/video.js', '// Veo 3.1로 만든 장면\n'],
    ['.github/site-check/note.mjs', '// Documents/synk-vendor/x GPT 이미지\n'],
  ]);
  assert.deepEqual(걸린(샌줄), [
    'a/korean.js AI 이름', 'a/mono.js AI 이름', 'a/path.js 내부 경로', 'a/video.js AI 이름',
    'brief/katana/view.js 내부 경로',
    'vendor/lib.js 내부 경로',
    'world/brand-opening/first-run.mjs AI 이름',
    'world/brand-opening/home-town.mjs 내부 경로',
    'world/hangul-stage/songs.mjs AI 이름', 'world/hangul-stage/songs.mjs 내부 경로',
    'world/korean-runner/course-motion.mjs AI 이름',
  ], 'AI 이름은 맞춤 도구(brief/)·vendor에서 빼고, 이 PC 경로는 .github/만 뺀다');
  assert.equal(샌줄.요약.경로줄, 11, '이 PC 경로는 .github/ 말고 모든 글 파일의 더한 줄을 본다');

  // 공개본에 지금 있는 줄 — 흔한 낱말과 겹치는 이름·일부러 둔 글(10-19 e3909ee 948개로 잰 거짓 경보)
  const 흔한줄 = 검사([
    ['try/rhythm/index.html', '<canvas class="hero-runway" id="hero-runway"></canvas>\n'],
    ['nombre/rules.js', "    if (w.startsWith('ll')) { out.push({ rule: 'll', src: 'll' }); i += 2; continue; } // llama 야마\n"],
    ['path/models/whisper-base/tokenizer.json', '{"model": {"vocab": {"llama": 1, "runway": 2, "veo": 3, "sora": 4}}}\n'],
    ['builds/move/content.js', "  { id: 'onedrive', title: 'OneDrive 동기화가 끝났는지 보기' },\n"],
    ['homepage.css', '/* 규칙의 정본은 SYNK-appsscript/docs/디자인/플랫폼_시그널/README.md. */\n'],
    ['a/links.html', '<a href="https://example.com/documents/guide.pdf">안내</a>\n'],
    ['a/race.js', "const 글 = '사이클링 대회와 교수노조 회의';\nconst 임시 = 'cache.tmp/x';\n"],
    ['world/hangul-stage/audio.mjs', '// 10-03 목소리는 Typecast로 정했다\nconst a = 2;\n', '// 10-03 목소리는 Typecast로 정했다\nconst a = 1;\n'],
  ]);
  assert.deepEqual(걸린(흔한줄), [], '흔한 낱말·원고 머리말·주소의 documents·이미 공개본에 있던 줄은 넘긴다');

  const 허용 = 검사([['world/brand-opening/home-town.mjs', '// .tmp/world-firstrun-20261014 · 지피티\n']], { 허용: ['world/brand-opening/home-town.mjs'] });
  assert.deepEqual(허용.걸림, []);
  assert.deepEqual(허용.알림.map((x) => x.검사).sort(), ['AI 이름', '내부 경로'], '--허용은 사람이 본 AI 이름·이 PC 경로를 알림으로 넘긴다');
});

test('검수 AI 이름(10-23): 더한 줄의 Fable·아르곤·아스트라·argon·숫자 붙은 Opus·Sonnet은 잡고, 녹음 코덱·받아쓰기 어휘·붙은 낱말은 넘긴다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const 검사 = (줄들) => 속.검사하기(줄들.map(([경로, 새]) => ({ 경로, 버퍼: 글(새), 공개버퍼: null })), 규칙);
  const 걸린 = (r) => r.걸림.map((x) => `${x.경로} ${x.검사}`).sort();
  // 10-21 말하기 후보·10-23 공개본에 실려 나간 꼴(파일마다 한 꼴 — 이름 검사는 파일마다 처음 걸린 줄 하나만 알린다)
  const 샌 = 검사([
    ['world/app-shell.mjs', '// 자리가 다르면 다시 그린다(10-22 Fable P3).\n'],
    ['world/world-speaking-practice.mjs', '// 녹음 칸을 다시 그린다(10-21 Fable 검수)\n'],
    ['ub/app.js', '  // 줄바꿈이 다른 칸처럼 보이지 않게(10-21 아르곤 검수)\n'],
    ['a/astra.js', '// 백엔드 검수(아스트라 재확인) 반영\n'],
    ['a/argon.json', '{"stage": "argon"}\n'],
    ['a/opus.js', '// 문항 1차는 Opus 5.5\n'],
    ['a/sonnet.js', '// 하위 일은 sonnet-5-5\n'],
  ]);
  assert.deepEqual(걸린(샌), ['a/argon.json AI 이름', 'a/astra.js AI 이름', 'a/opus.js AI 이름', 'a/sonnet.js AI 이름', 'ub/app.js AI 이름',
    'world/app-shell.mjs AI 이름', 'world/world-speaking-practice.mjs AI 이름']);
  // 공개본(7340f37)의 거짓 경보 후보 — WORLD 녹음 코덱, 받아쓰기 모델 어휘, 이름이 붙은 다른 낱말·한글 낱말 속
  const 흔한 = 검사([
    ['world/world-speaking-practice.mjs', "const MIMES=['audio/webm;codecs=opus','audio/ogg;codecs=opus'];\n"],
    ['path/models/whisper-base/tokenizer.json', '{"ĠAstra": 45242, "opus": 23280, "Ġoct opus": 92557}\n'],
    ['a/story.js', "const 이야기 = 'Aesop fables · a fabled town';\n"],
    ['a/hash.js', "import { hash } from './argon2.js';\n"],
    ['a/korean.js', '// 케이블·테이블 정리\n'],
  ]);
  assert.deepEqual(걸린(흔한), []);
});

test('제작 표시 · 영상과 소리(11-06): C2PA를 빼고 남는 handler · 태그 · SEI의 생성 도구 표시를 잡고, ffmpeg · Remotion 영상과 Pixel 사진은 넘긴다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const 검사 = (항목, 옵션) => 속.검사하기(항목.map(([경로, 버퍼]) => ({ 경로, 버퍼, 공개버퍼: null })), 규칙, 옵션);
  const 걸린 = (r) => r.걸림.filter((x) => x.검사 === '제작 표시').map((x) => x.경로).sort();
  const 상자 = (종류, ...몸) => { const b = Buffer.concat(몸.map((x) => (Buffer.isBuffer(x) ? x : Buffer.from(x, 'latin1')))); const 머리 = Buffer.alloc(8); 머리.writeUInt32BE(8 + b.length); 머리.write(종류, 4, 'latin1'); return Buffer.concat([머리, b]); };
  const hdlr = (종류, 이름) => 상자('hdlr', Buffer.alloc(8), 종류, Buffer.alloc(12), `${이름}\0`);
  const 태그 = (열쇠, 값) => 상자(열쇠, 상자('data', Buffer.from([0, 0, 0, 1, 0, 0, 0, 0]), 값));
  const 키태그 = (값들) => 상자('meta', Buffer.alloc(4), hdlr('mdta', ''), 상자('keys', Buffer.alloc(4), ...Object.keys(값들).map((k) => 상자('mdta', k))),
    상자('ilst', ...Object.values(값들).map((v, i) => { const b = 태그('xxxx', v); b.writeUInt32BE(i + 1, 4); return b; })));
  const 무작위 = (n, 씨) => { const b = Buffer.alloc(n); let x = 씨; for (let i = 0; i < n; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; b[i] = x >>> 24; } return b; };
  // ffmpeg가 쓰는 보통 MP4 — 트랙 handler · 인코더 · x264 SEI(재인코딩 판)와 Remotion comment
  const mp4 = (...안) => Buffer.concat([상자('ftyp', 'isom', Buffer.from([0, 0, 2, 0]), 'isomiso2avc1mp41'), 상자('moov', ...안), 상자('mdat', 무작위(4096, 7))]);
  const 보통트랙 = [hdlr('vide', 'VideoHandler'), hdlr('soun', 'SoundHandler')];
  const 보통인코더 = 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9too', 'Lavf63.1.102'))));

  // 11-06 실측: 이 PC의 생성 원본을 ffmpeg로 그릇만 다시 싸거나(-c copy) 재인코딩하면 C2PA는 빠지고 아래가 남았다.
  const 샌 = 검사([
    // Flow · Veo — 트랙 handler(공개본 world-menu-*-omni11-v6-web.mp4 둘, 11-04 캐스팅북 루프 다섯)
    ['flow-copy.mp4', mp4(hdlr('vide', 'ISO Media file produced by Google Inc. Created on: 11/03/2026.'), hdlr('soun', 'ISO Media file produced by Google Inc. Created on: 11/03/2026.'), 보통인코더)],
    // Flow 원본의 인코더 칸 ©too = Google(C2PA를 걷어 낸 판)
    ['flow-encoder.mp4', mp4(...보통트랙, 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9too', 'Google')))))],
    // 드리미나 · Seedance — 재인코딩해도 comment로 남는 생성 번호, 원본의 LvMetaInfo · aigc_label_type
    ['dreamina-reencode.mp4', mp4(...보통트랙, 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9too', 'Lavf63.1.102'), 태그('\xa9cmt', 'vid:v1c762g50003dbm847vog65gs1g9cb70')))))],
    ['dreamina-raw.mp4', mp4(...보통트랙, 키태그({ LvMetaInfo: '{"data":{"os":"","product":"dreamina","exportType":"generation","videoId":"0"}}' }))],
    ['dreamina-label.mp4', mp4(...보통트랙, 키태그({ UserComment: '{"aigc_label_type":0,"source_info":"web"}' }))],
    // Wan · Kling — 중국 표시 규정 AIGC 칸(원본), Kling 비트스트림 SEI(-c copy 뒤에도 남는다)
    ['wan-raw.mp4', mp4(...보통트랙, 키태그({ AIGC: '{"Label":"1","ContentProducer":"001191000000000000000000000","ProduceID":"R-x","ReservedCode1":"K-x"}' }))],
    ['kling-copy.mp4', Buffer.concat([mp4(...보통트랙, 보통인코더), Buffer.from([0, 0, 0, 0x20, 0x06, 0x05]), 무작위(16, 3), Buffer.from('kling-ai', 'latin1'), 무작위(64, 5)])],
    ['xmp.png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from('<rdf:Description TC260:AIGC="{&quot;Label&quot;:&quot;1&quot;}"/>', 'latin1')])],
    // ComfyUI 워크플로(로컬 H3 원본 영상 · ComfyUI PNG의 tEXt)
    ['h3-raw.mp4', mp4(...보통트랙, 키태그({ prompt: '{"1": {"class_type": "UNETLoader", "inputs": {"unet_name": "model.safetensors"}}}' }))],
    ['comfy.png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), 상자('tEXt', 'workflow\0{"nodes": [{"id": 1, "class_type": "KSampler"}]}')])],
    // Suno m4a — AAC로 재인코딩해도 comment가 따라온다
    ['bgm.m4a', mp4(hdlr('soun', 'SoundHandler'), 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9cmt', 'made with suno; created=2026-09-06T19:34:05Z')))))],
    // HyperFrames 렌더 태그(공개본 world/assets/videos/ 셋)
    ['hyperframes.mp4', mp4(...보통트랙, 키태그({ hyperframes_version: '0.8.140', hyperframes_renderer: 'hyperframes' }))],
  ]);
  assert.deepEqual(걸린(샌), ['bgm.m4a', 'comfy.png', 'dreamina-label.mp4', 'dreamina-raw.mp4', 'dreamina-reencode.mp4', 'flow-copy.mp4', 'flow-encoder.mp4',
    'h3-raw.mp4', 'hyperframes.mp4', 'kling-copy.mp4', 'wan-raw.mp4', 'xmp.png'], '11-06 이전 검사는 이 열둘을 모두 넘겼다');
  assert.match(샌.걸림.find((x) => x.경로 === 'flow-copy.mp4').이유, /produced by Google/);
  assert.match(샌.걸림.find((x) => x.경로 === 'flow-encoder.mp4').이유, /“·too.*Google”/, '눈에 안 보이는 바이트는 ·로 보인다');

  // 정상 영상 · 그림 — ffmpeg 재인코딩(x264 SEI), Remotion, -map_metadata -1로 지운 판, Pixel 사진 EXIF, 큰 영상 속 우연한 짧은 낱말
  const 정상 = 검사([
    ['clean.mp4', Buffer.concat([mp4(...보통트랙, 보통인코더), Buffer.from('x264 - core 165 - H.264/MPEG-4 AVC codec - Copyleft 2003-2025 - http://www.videolan.org/x264.html', 'latin1')])],
    ['remotion.mp4', mp4(...보통트랙, 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9too', 'Lavf63.1.102'), 태그('\xa9cmt', 'Made with Remotion 4.0.535')))))],
    ['pixel.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), Buffer.from('Exif\0\0MM\0*Google\0Pixel 9 Pro\0HDR+ 1.0.0', 'latin1')])],
    ['noise.mp4', Buffer.concat([mp4(...보통트랙, 보통인코더), Buffer.from('..veo..Sora..AIGC..kling..chuckling..vid:v12..Seed..Google..', 'latin1')])],
    ['quicktime.mov', mp4(hdlr('vide', 'Core Media Video'), hdlr('soun', 'Core Media Audio'))],
  ]);
  assert.deepEqual(걸린(정상), [], 'ffmpeg · Remotion 영상, 사진의 Google 제조사 칸, 짧은 낱말 조각은 막지 않는다');
  assert.equal(정상.요약.미디어, 5);

  // --허용은 사람이 본 제작 표시를 알림으로 넘긴다(그대로)
  const 허용 = 검사([['flow-copy.mp4', mp4(hdlr('vide', 'ISO Media file produced by Google Inc.'))]], { 허용: ['flow-copy.mp4'] });
  assert.deepEqual(허용.걸림, []);
  assert.ok(허용.알림.some((x) => x.검사 === '제작 표시' && /--허용으로 넘김/.test(x.이유)));
});

test('도구 사본 = 배포 점검 목록(10-23 판): 샌 꼴은 잡고 공개본의 낱말 조각은 넘긴다 · check.mjs와 같으면 조용하다 · WORLD 공개 빌드와 같은 목록', async (t) => {
  const 사본 = 속.점검규칙읽기(null);
  const 풀기 = (b64) => Buffer.from(b64, 'base64').toString('utf8');
  const 낱말 = new RegExp(풀기(사본.낱말), 'i');
  // 10-19 공개본 정리(e3909ee → de4f278)·10-20 음성 목록에서 실제로 샌 꼴
  for (const 샌 of [
    '몽글 그림은 GPT 이미지 2.5로 구워', '지피티로 만든 판', 'Codex로 구운 펠트 판', 'Seedance 2.5 720p', 'Kling 2.1', 'kling-v2-1',
    '목소리만 떼어(Demucs)', '타입캐스트 하나', '힉스필드 카타나', '나노바나나', '나노 바나나 프로', 'Documents/synk-vendor/hangul-songs/',
    '(격자 사진: .tmp/world-firstrun-20261014)', '.tmp\\x', '클로드가 다시 그림', '제미나이 젬', '(수노 노래)', '"provider": "typecast"',
  ]) assert.match(샌, 낱말, 샌);
  // 10-21 말하기 후보·10-23 공개본(7340f37, 점검 범위 글 875개 가운데 10개)에 실려 나간 검수 AI 이름
  for (const 샌 of [
    '(Fable 2차 검수 반영)', '(10-22 Fable P3)', '(10-21 Fable 검수)', '(§6-4; Fable P1-4)', 'Fable검수', '"reviewer": "fable"',
    '(10-21 아르곤 검수)', 'Gemini 4 Argon', 'gemini-4-argon', '(아스트라 재확인)', '페이블·아르곤 검수',
  ]) assert.match(샌, 낱말, 샌);
  // 공개본(1c34773, 점검 범위 글 850개)에 있는 낱말 조각 — 받아쓰기 모델 어휘·한글 낱말 속·다른 경로
  for (const 흔한 of [
    '"chuckling": 32312, "Ġtackling": 344', '"Ġsparkling": 399, "inkling": 452', '사이클링 대회와 교수노조 회의', '가수노래',
    'cache.tmp/x', 'a-.tmp/x', '<canvas class="hero-runway">', '쌍둥이자리 gemini', 'https://example.com/documents/guide.pdf',
  ]) assert.doesNotMatch(흔한, 낱말, 흔한);
  // 10-23 공개본(7340f37)에서 잰 검수 AI 이름 둘레 — 받아쓰기 어휘 ĠAstra·opus, WORLD 녹음 코덱, 계정 묶음 이름 속 astra. 영문 astra·opus는
  // 목록에 넣지 않았고, 붙은 낱말(fables·argon2)과 한글 낱말 속(케이블·테이블)은 넘긴다
  for (const 흔한 of [
    '"ĠAstra": 45242, "opus": 23280', "'audio/webm;codecs=opus','audio/ogg;codecs=opus'", 'globalThis.SynkAtlasTravel',
    'Aesop fables · a fabled town', "import { hash } from './argon2.js'", '케이블·테이블 정리',
  ]) assert.doesNotMatch(흔한, 낱말, 흔한);

  // 후보의 check.mjs 목록이 사본과 같으면 어긋남을 알리지 않는다
  const 공 = 새공개본(t, { '.github/site-check/check.mjs': 점검원문(풀기(사본.낱말), 풀기(사본.태그)), 'a.txt': '하나\n' });
  const r = await 도구.올리기(공.옵션({ 원본: 공.로컬('빌드', { 'a.txt': '둘\n' }), 항목: ['a.txt'] }));
  assert.equal(r.규칙출처, '.github/site-check/check.mjs');
  assert.ok(!r.알림.some((x) => /사본과 다르다/.test(x.이유)), '목록이 같으면 조용하다');

  // WORLD 공개 빌드의 이름 검사(publicToolName)도 같은 두 목록이다
  const 빌드 = fs.readFileSync(path.join(REPO, 'tools', 'build-world-app-public.mjs'), 'utf8');
  const 함수 = /function publicToolName\(relative,bytes\)\{[\s\S]*?\n\}/.exec(빌드);
  assert.ok(함수, 'publicToolName을 찾는다');
  assert.deepEqual([...함수[0].matchAll(/\.match\(\/(.+?)\/i\)/g)].map((m) => m[1]), [풀기(사본.낱말), 풀기(사본.태그)]);
});

// ── 승인 ────────────────────────────────────────────────────────────────────────

test('새 탭 로그인 복구의 직접 승인은 계획 번호가 같아도 다른 바이트와 점검 생략을 거절한다', () => {
  const 후보 = { 계획: '6ad1aeff7057', 공개전점검: { 결과: '통과' }, 항목: [
    { 경로: 'account/dist/platform.js', 종류: '바꿈', 모드: '100644', 버퍼: Buffer.from('다른 파일') },
  ] };
  const 승인 = 원도구._시험.포털복귀승인;
  assert.match(승인(후보, {}).사유[0], /승인과 다르다/);
  assert.equal(승인({ ...후보, 계획: '5bab6c45a6f8' }, {}).통과, false);
  assert.equal(승인({ ...후보, 계획: 'e6e520999c5e' }, {}).통과, false);
  assert.equal(승인({ ...후보, 계획: 'c03a9548f182' }, {}).통과, false);
  assert.equal(승인({ ...후보, 공개전점검: { 결과: '건너뜀' } }, {}).통과, false);
  assert.equal(승인(후보, { 원격주소: 'file:///tmp/repo' }).통과, false);
});

// ── 채우기 ───────────────────────────────────────────────────────────────────────

test('채우기: 기본은 PATH 면접 영상 — 쿼리 없는 주소로 받고 HEAD로 x-cache를 적는다', async (t) => {
  const 영상 = Buffer.alloc(3000, 7);
  const 공 = 새공개본(t, {
    'path/assets/interview/film/strict-question-4k.mp4': 영상, 'path/assets/interview/film/strict-question-720p.mp4': 영상,
    'path/assets/interview/film/other.mp4': 영상, 'world/assets/videos/a.mp4': 영상,
  });
  const 서버 = await 공개서버(t);
  서버.파일.set('path/assets/interview/film/strict-question-4k.mp4', 영상);
  서버.파일.set('path/assets/interview/film/strict-question-720p.mp4', 영상);
  const r = await 도구.채우기(공.옵션({ 주소: 서버.주소 }));
  assert.equal(r.결과, '채움', JSON.stringify(r));
  assert.deepEqual(r.파일.map((x) => [x.경로, x.상태, x.크기, x.캐시]), [
    ['path/assets/interview/film/strict-question-4k.mp4', 200, 3000, 'HIT'],
    ['path/assets/interview/film/strict-question-720p.mp4', 200, 3000, 'HIT'],
  ]);
  const 없음 = await 도구.채우기(공.옵션({ 주소: 서버.주소, 항목: ['world/assets/videos/*.mp4'] }));
  assert.equal(없음.결과, '덜 참', '공개 주소가 404면 덜 참');
});

// ── 사용법·명령줄 ───────────────────────────────────────────────────────────────────

test('사용법: --실행에는 --계획·메시지 · --위에는 미리 보기 전용 · 작업본(비 bare) 사본은 거절', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '2\n' });
  await assert.rejects(도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 메시지: 'x' })), /--계획/);
  await assert.rejects(도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 'abc' })), /메시지/);
  await assert.rejects(도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 'abc', 메시지: 'x', 위에: 'main' })), /--위에/);
  await assert.rejects(도구.올리기(공.옵션({ 항목: ['../a.txt=' + path.join(로컬, 'a.txt')] })), /\.\./);
  const 작업본 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 사본: 공.작업 }));
  assert.equal(작업본.결과, '멈춤');
  assert.match(작업본.이유, /bare 저장소가 아니다/);
  // 지난 공개 재현: --위에 바탕 위에서 만든다
  공.올림({ 'a.txt': '남\n' });
  const 재현 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 위에: 공.바탕 }));
  assert.equal(재현.위, 공.바탕);
  assert.equal(재현.항목[0].전, 블롭id(글('1\n')));
});

test('명령줄: 미리 보기는 계획 해시가 붙은 올리는 명령을 보이고 종료 0, 걸리면 1, 잘못 쓰면 2', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '2\n', 'bad.html': '<p>금지낱말</p>\n' });
  const 찍힘 = [];
  const 원래 = { log: console.log, error: console.error };
  console.log = (s) => 찍힘.push(String(s));
  console.error = () => {};
  try {
    const 공통 = ['--사본', 공.사본, '--원격주소', 공.원격주소];
    assert.equal(await 도구.main(['올리기', '--원본', 로컬, 'a.txt', ...공통]), 0);
    const 출력 = 찍힘.join('\n');
    const m = /계획 ([0-9a-f]{12})/.exec(출력);
    assert.ok(m, 출력);
    assert.match(출력, new RegExp(`--실행 --계획 ${m[1]}`));
    assert.equal(await 도구.main(['올리기', '--원본', 로컬, 'bad.html', ...공통]), 1);
    assert.equal(await 도구.main(['올리기', '--모르는것']), 2);
    assert.equal(await 도구.main(['올리기', '--원본', 로컬, 'a.txt', '--실행', ...공통]), 2);
  } finally {
    Object.assign(console, 원래);
  }
  assert.equal(공.머리(), 공.바탕);
});

test('작은 함수: 참조 풀기·토큰 값·점검 규칙 읽기·glob', () => {
  const 있는 = new Set(['account/dist/platform.js', 'social-conversion.js', 'en/index.html', 'world/a/b.webp']);
  const 있나 = (p) => 있는.has(p);
  const 꼬리 = (u) => [...있는].filter((p) => p === u || p.endsWith(`/${u}`));
  const 호스트 = new Set(['synk.im']);
  assert.deepEqual(속.참조풀기('account/platform.html', './dist/platform.js', 있나, 꼬리, 호스트), { 경로: 'account/dist/platform.js' });
  assert.deepEqual(속.참조풀기('account/platform.html', '/social-conversion.js', 있나, 꼬리, 호스트), { 경로: 'social-conversion.js' });
  assert.deepEqual(속.참조풀기('x/y.html', 'https://synk.im/en/', 있나, 꼬리, 호스트), { 경로: 'en/index.html' });
  assert.equal(속.참조풀기('x/y.html', 'https://www.youtube.com/watch', 있나, 꼬리, 호스트), null);
  assert.equal(속.참조풀기('x/y.html', 'data:image/png;base64', 있나, 꼬리, 호스트), null);
  assert.deepEqual(속.참조풀기('data/m.mjs', 'a/b.webp', 있나, 꼬리, 호스트), { 경로: 'world/a/b.webp', 꼬리: true });
  const b = 글('x');
  assert.equal(속.토큰값(b, '35983c432263'), sha12(b));
  assert.equal(속.토큰값(b, 'atlas-20261017'), sha12(b));
  assert.equal(속.토큰값(b, '2'), sha12(b));
  assert.equal(속.토큰값(b, sha(글('y'))), sha(b));
  assert.equal(속.토큰값(b, 'abc', 'rel-1'), 'rel-1');
  const 사본 = 속.점검규칙읽기(null);
  assert.equal(사본.출처, '도구 사본');
  assert.match('made with suno', new RegExp(Buffer.from(사본.낱말, 'base64').toString(), 'i'));
  const 읽음 = 속.점검규칙읽기(점검원문('x|y'));
  assert.equal(읽음.출처, '.github/site-check/check.mjs');
  assert.ok(읽음.skipPage.test('en/privacy/index.html') && 읽음.글.test('a.webmanifest'));
  assert.ok(속.glob식('path/assets/interview/film/strict-*.mp4').test('path/assets/interview/film/strict-question-4k.mp4'));
  assert.ok(!속.glob식('path/*.mp4').test('path/a/b.mp4'));
  assert.ok(속.glob식('path/**/*.mp4').test('path/a/b/c.mp4') && 속.glob식('path/**/*.mp4').test('path/c.mp4'));
  assert.ok(속.glob식('world/**').test('world/a/b.glb') && !속.glob식('world/**').test('worldx/a'));
  assert.deepEqual(속.참조풀기('x/y.html', 'https://synk.im/', 있나, 꼬리, 호스트), null, '뿌리 index.html이 없으면 null');
  assert.deepEqual(속.참조풀기('x/y.html', '/', (p) => p === 'index.html', 꼬리, 호스트), { 경로: 'index.html' });
  // check.mjs의 목록은 이름으로 읽는다(순서가 바뀌어도)
  const 바꾼순서 = 점검원문('a|b').split('\n');
  const [w, tg] = [바꾼순서.findIndex((l) => l.includes('const words')), 바꾼순서.findIndex((l) => l.includes('const tagWords'))];
  [바꾼순서[w], 바꾼순서[tg]] = [바꾼순서[tg], 바꾼순서[w]];
  const 읽음2 = 속.점검규칙읽기(바꾼순서.join('\n'));
  assert.equal(Buffer.from(읽음2.낱말, 'base64').toString(), 'a|b');
});

test('도구 사본(256자 넘는 base64)은 OneDrive 문서 백업 검토 목록에 그 값이 있어 평문 사본으로 남는다(10-20)', () => {
  // 10-20 판 목록이 452자가 되자 OneDrive 문서 백업이 이 파일을 내장 자료로 막아 19:30부터 실행마다 실패했다.
  const { textPolicy } = require(path.join(REPO, 'tools', '이어하기꾸러미.js'));
  const 원문 = fs.readFileSync(path.join(REPO, 'tools', '공개.js'));
  const 긴값 = (원문.toString('utf8').match(/[A-Za-z0-9+/]{256,}={0,2}/g) || []).map((값) => crypto.createHash('sha256').update(값).digest('hex'));
  assert.equal(textPolicy('tools/공개.js', 원문), null,
    '점검규칙사본을 바꿨으면 값을 풀어 도구 이름 정규식인지 보고 tools/github-backup-reviewed-literals.json에 ' +
    '경로 tools/공개.js · 값 SHA-256 · kind encoded-text · 사유 한 줄을 더한다. 지금 긴 값 SHA: ' + 긴값.join(', '));
});

// ── 관문 모듈 · 공용 작업본 ────────────────────────────────────────────────────────────

test('관문 모듈: 진짜 공개는 검수 · 점검 모듈이 origin/master와 다르면 사본을 열기 전에 멈춘다 — 판정기 앞머리 git diff는 공개.js만 본다(2026-11-09)', async () => {
  const 속 = 원도구._시험;
  // 공개.js에서 따라가며 부르는 저장소 안 모듈은 다 목록에 있어야 한다 — 새 모듈을 부르면 여기서 걸려 목록(과 허용 줄의 설명)을 함께 본다.
  // 검수자를 부르는 통로와 끝 stderr 안내(현장주입.js)는 --실행의 판정에 안 쓰여 뺀다.
  // tools/lib/오픈AI키.mjs는 GPT 구독 몫이 다 찬 날 검수 도구가 GPT 검수자를 API 크레딧으로 부르는 통로다(12-02). 확인 · 증명 판정은 이 모듈을 쓰지 않는다.
  // tools/lib/클로드구독계정.js는 Claude 검수자의 구독 10계정 순환 · 무료 API 크레딧 호출 통로다(12-03). 확인 · 증명 판정은 이 모듈을 쓰지 않는다.
  // tools/lib/agy계정.js는 카본 검수자의 다중 agy 계정 순환 · 역할 차례 호출 통로다(12-07). 확인 · 증명 판정은 이 모듈을 쓰지 않는다.
  // tools/lib/카본웹부르기.js는 카본 검수자를 Gemini Ultra 웹 줄로 부르는 통로다(12-16). 검수묶음.mjs의 「카본」 명령 안에서만 부르고, 확인 · 증명 판정은 이 모듈을 쓰지 않는다(웹 답의 모델 이름도 검수묶음.mjs 안 상수로 본다).
  // tools/lib/고유학습포집.js(와 그 아래 원장스풀러.js)는 검수묶음.mjs를 직접 실행한 「확인」 명령만 통과한 고침을 학습 스풀에 남기는 Fail-Open 통로다(12-12).
  // 공개.js는 검수묶음에서 검수확인 · 보이는이름만 가져오므로 확인 · 증명 판정은 이 모듈을 쓰지 않는다(관문모듈에 넣으면 이 모듈을 고치는 세션마다 공개가 멈춘다).
  // tools/lib/검수고유진단.js(와 그 아래 판단모델연결.js·판단모델.js·cortex-common.cjs)도 검수묶음.mjs를 직접 실행한 「확인」·「집계」 명령만 통과한 사슬에 읽기 전용 Guard 자문을 덧붙이는 Fail-Open 통로다(12-17).
  // desktop/src/claude-auth-lock.cjs는 Claude 검수자를 부를 때(CLAUDE단건부르기)만 계정 폴더 격리 · 활성 세션 잠금을 거는 통로다(f98d026 12-13). 확인 · 증명 판정은 이 모듈을 쓰지 않는다.
  // desktop/tools/update-signing.cjs는 PC 앱 공개 도구가 피드에 서명할 때만 쓰는 모듈이다(12-16). 공개.js는 그 도구의 판 번호 줄 맞춤만 쓰고 서명 · 판정은 이 모듈을 거치지 않는다.
  // desktop/src/platform-update.cjs는 PC 앱 공개 도구가 판을 낼 때 피드 모양 검사(validateRelease)에만 쓴다(12-16). 공개.js의 판 번호 줄 맞춤과 피드 읽기(PC피드읽기)는 이 모듈을 거치지 않는다.
  //   그 도구는 이 모듈을 「있으면 저장소 자리, 없으면 공개 사본 자리」의 조건부 require로 부르므로 아래 따라가기가 그 꼴도 읽는다(교차 검수 GA5).
  const 통로 = new Set(['tools/codex계정.js', 'desktop/src/ai-subscriptions.cjs', 'tools/lib/그록호출.js', 'tools/lib/제미나이구독호출.js', 'tools/lib/오픈AI키.mjs', 'tools/lib/클로드구독계정.js', 'tools/lib/agy계정.js', 'tools/lib/카본웹부르기.js', 'tools/현장주입.js', 'tools/lib/고유학습포집.js', 'tools/lib/검수고유진단.js', 'desktop/src/claude-auth-lock.cjs', 'desktop/tools/update-signing.cjs', 'desktop/src/platform-update.cjs']);
  // 검수 준비·다시에서만 도는 개발 시험의 지연 호출 두 곳이다. 모듈 자체를 통로 목록에 넣지 않는다.
  // 시험돌리기 밖에서 같은 모듈을 다시 부르면 원래의 관문 의존성 검사가 그대로 따라간다.
  const { 시험돌리기 } = await import('../tools/검수묶음.mjs');
  const 시험본문 = 시험돌리기.toString();
  const 시험전용 = new Set(['./일꾼시험.js', './lib/관련시험몰이.cjs']);
  const 확인한호출 = [], 조건부 = [];
  const 본 = new Set(), 줄 = ['tools/공개.js'];
  while (줄.length) {
    const 파일 = 줄.pop();
    if (본.has(파일) || 통로.has(파일)) continue;
    본.add(파일);
    const 글 = fs.readFileSync(path.join(REPO, 파일), 'utf8');
    for (const m of 글.matchAll(/(?:require|import)\(\s*'(\.{1,2}\/[^']+)'\s*\)|from\s+'(\.{1,2}\/[^']+)'|require\(\s*fs\.existsSync\(\s*path\.join\(\s*__dirname\s*,\s*'(\.{1,2}\/[^']+)'\s*\)\s*\)\s*\?/g)) {
      if (m[3]) 조건부.push(`${파일} → ${m[3]}`);
      if (파일 === 'tools/검수묶음.mjs' && 시험전용.has(m[1])) {
        const 시작 = 글.indexOf(시험본문);
        assert.notEqual(시작, -1, '실제 개발 시험 함수의 범위를 확인한다');
        if (m.index >= 시작 && m.index + m[0].length <= 시작 + 시험본문.length && m[0].startsWith('require(')) {
          확인한호출.push(m[1]);
          continue;
        }
      }
      줄.push(path.posix.join(path.posix.dirname(파일), m[1] || m[2] || m[3]));
    }
  }
  assert.deepEqual(확인한호출.sort(), [...시험전용].sort(), '개발 시험 전용 호출 두 곳만 구분한다');
  assert.deepEqual(조건부, ['desktop/tools/publish-platform-release.cjs → ../src/platform-update.cjs'], 'PC 앱 공개 도구의 조건부 require도 따라간다');
  본.delete('tools/공개.js');
  assert.deepEqual([...본].sort(), 속.관문모듈.filter((p) => !p.endsWith('.json')).sort(), '관문모듈과 실제로 따라가며 부르는 모듈이 같다');
  const 도구글 = fs.readFileSync(path.join(REPO, 'tools', '공개.js'), 'utf8');
  assert.match(도구글, /'lib', '거둔말\.json'/, 'fs로 읽는 거둔 말 규칙도 목록에 둔 까닭');

  const 불림 = [];
  const tracked = 속.관문모듈.join('\0') + '\0';
  assert.deepEqual(속.관문모듈다름((인자) => { 불림.push(인자); return { status: 0, stdout: 인자[0] === 'ls-tree' ? tracked : '' }; }), []);
  assert.deepEqual(불림[0].slice(0, 5), ['diff', '--name-only', '-z', 'origin/master', '--']);
  assert.deepEqual(불림[0].slice(5), 속.관문모듈.map((p) => `:/${p}`), '저장소 뿌리 기준으로 견준다');
  assert.deepEqual(속.관문모듈다름(([cmd]) => ({ status: 0, stdout: cmd === 'ls-tree' ? tracked : 'tools/검수묶음.mjs\0tools/lib/검수증명.mjs\0' })), ['tools/검수묶음.mjs', 'tools/lib/검수증명.mjs']);
  const localOnly = 'tools/lib/PC백엔드후보.mjs';
  assert.deepEqual(속.관문모듈다름(([cmd]) => ({ status: 0, stdout: cmd === 'ls-tree' ? tracked.replace(localOnly + '\0', '') : '' })), [localOnly]);

  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '공개-관문-'));
  try {
    const 파일 = path.join(방, 'a.txt');
    fs.writeFileSync(파일, 'x');
    const 사본 = path.join(방, '사본');
    const 입력 = { 항목: [`a.txt=${파일}`], 실행: true, 계획: 'abc', 메시지: 'x', 검수: 'y', 사본 };
    const 다름 = await 원도구.올리기({ ...입력, _관문모듈다름: () => ['tools/검수묶음.mjs'] });
    assert.equal(다름.결과, '멈춤');
    assert.match(다름.이유, /tools\/검수묶음\.mjs/);
    assert.match(다름.이유, /따라가기/, '뒤처졌을 때의 길을 함께 보인다');
    assert.ok(!fs.existsSync(사본), '멈출 때 사본(원격)을 건드리지 않는다');
    // 못 견주면 통과가 아니다(origin/master가 없는 곳 등)
    const 못봄 = await 원도구.올리기({ ...입력, _관문모듈다름: () => 속.관문모듈다름(() => ({ status: 128, stderr: "fatal: bad revision 'origin/master'" })) });
    assert.equal(못봄.결과, '멈춤');
    assert.match(못봄.이유, /견주지 못했다 — fatal: bad revision/);
    assert.ok(!fs.existsSync(사본));
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('공용 작업본에서 상대 경로로 git에 없는 파일을 올리려 하면 멈추고, 추적 파일 · 공용 밖 · 절대 경로 · 세션 사본은 지나간다', (t) => {
  const 속 = 원도구._시험;
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-publish-common-'));
  const 앞자리 = process.cwd();
  t.after(() => { process.chdir(앞자리); fs.rmSync(방, { recursive: true, force: true, maxRetries: 5 }); });
  const 공용 = path.join(방, 'main'), 사본 = path.join(방, 'copy'), 밖 = path.join(방, 'other');
  const 쓰기 = (뿌리, 경로) => { const f = path.join(뿌리, 경로); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x\n'); };
  쓰기(공용, '문서/추적.html');
  쓰기(공용, '섞임/추적.html');
  쓰기(공용, 'Docs/Tracked.html');
  const g = (...a) => execFileSync('git', ['-C', 공용, '-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { stdio: ['pipe', 'pipe', 'pipe'] });
  g('init', '-q');
  g('add', '-A');
  g('commit', '-qm', '바탕');
  쓰기(공용, 'dist/prompts/index.html');     // 공용 작업본에 남은 옛 빌드
  쓰기(공용, '섞임/새것.html');
  쓰기(사본, 'dist/prompts/index.html');     // 세션 사본의 새 빌드
  쓰기(밖, 'x.html');
  const 자리 = { 공용, cwd: 공용 };

  process.chdir(공용);
  assert.throws(() => 속.항목모으기({ 원본: 'dist', 항목: ['prompts'] }, 자리), /git에 없는 파일 1개.*dist\/prompts\/index\.html.*절대 경로/);
  assert.throws(() => 속.항목모으기({ 원본: 'dist', 항목: ['.'] }, 자리), /git에 없는 파일 1개/);
  assert.throws(() => 속.항목모으기({ 항목: ['a.html=dist/prompts/index.html'] }, 자리), /git에 없는 파일 1개/);
  assert.throws(() => 속.항목모으기({ 원본: '.', 항목: ['섞임'] }, 자리), /git에 없는 파일 1개.*섞임\/새것\.html/);
  assert.equal(속.항목모으기({ 항목: ['a.html=문서/추적.html'] }, 자리).올릴.size, 1);
  assert.equal(속.항목모으기({ 원본: '문서', 항목: ['.'] }, 자리).올릴.size, 1);
  assert.equal(속.항목모으기({ 항목: [`a.html=${path.join('..', 'other', 'x.html')}`] }, 자리).올릴.size, 1);
  assert.equal(속.항목모으기({ 원본: path.join(공용, 'dist'), 항목: ['prompts'] }, 자리).올릴.size, 1);
  assert.equal(속.항목모으기({ 원본: path.join(사본, 'dist'), 항목: ['prompts'] }, 자리).올릴.get('prompts/index.html'), path.join(사본, 'dist', 'prompts', 'index.html'));

  process.chdir(사본);
  assert.equal(속.항목모으기({ 원본: 'dist', 항목: ['prompts'] }, { 공용, cwd: 사본 }).올릴.size, 1);

  // 윈도우에서 대소문자만 다른 경로는 같은 추적 파일이다(GPT 검수 GA2)
  process.chdir(공용);
  if (process.platform === 'win32') assert.equal(속.항목모으기({ 항목: ['a.html=docs/TRACKED.html'] }, 자리).올릴.size, 1);

  // 기본 길: 도구 자리에서 git에 물어 공용 작업본을 찾는다 — GIT_CEILING_DIRECTORIES가 있어도, 워크트리의 도구로 불러도(GPT 검수 GA1)
  const 천장앞 = process.env.GIT_CEILING_DIRECTORIES;
  t.after(() => { if (천장앞 === undefined) delete process.env.GIT_CEILING_DIRECTORIES; else process.env.GIT_CEILING_DIRECTORIES = 천장앞; });
  const 옛빌드 = { 원본: 'dist', 항목: ['prompts'] };
  delete process.env.GIT_CEILING_DIRECTORIES;
  assert.throws(() => 속.항목모으기(옛빌드, { 도구자리: 공용, cwd: 공용 }), /git에 없는 파일 1개/);
  process.env.GIT_CEILING_DIRECTORIES = 공용;
  assert.throws(() => 속.항목모으기(옛빌드, { 도구자리: 공용, cwd: 공용 }), /git에 없는 파일 1개/);
  delete process.env.GIT_CEILING_DIRECTORIES;
  const 일감 = path.join(방, 'wt');
  g('worktree', 'add', '-q', 일감);
  assert.throws(() => 속.항목모으기(옛빌드, { 도구자리: 일감, cwd: 공용 }), /git에 없는 파일 1개/, '워크트리의 도구로 공용 작업본에서 불러도 막는다');
  process.chdir(사본);
  assert.equal(속.항목모으기(옛빌드, { 도구자리: 일감, cwd: 사본 }).올릴.size, 1, '공용 작업본이 아닌 자리에서 부른 것');
  assert.equal(속.항목모으기(옛빌드, { 도구자리: 사본, cwd: 사본 }).올릴.size, 1, '저장소 밖의 도구');

  // git을 못 읽으면 지나가지 않는다 — 추적 파일인지 모르는 채 올리지 않는다
  process.chdir(공용);
  fs.rmSync(path.join(공용, '.git'), { recursive: true, force: true, maxRetries: 5 });
  fs.writeFileSync(path.join(공용, '.git'), 'gitdir: 없는/자리\n');
  assert.throws(() => 속.항목모으기({ 항목: ['a.html=문서/추적.html'] }, 자리), /추적 파일을 못 읽었다/);
  assert.throws(() => 속.항목모으기({ 항목: ['a.html=문서/추적.html'] }, { 도구자리: 공용, cwd: 공용 }), /공용 작업본을 못 찾았다/);
});
