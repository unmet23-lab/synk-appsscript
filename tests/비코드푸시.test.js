/* 비코드·영상 편 푸시 판정(tools/lib/비코드푸시.cjs, 2026-12-20) — 바로올리기가 로컬 관련 시험을 생략해도 되는 판만 통과시키고,
 * 코드 · 시험 · 워크플로 · 설정 · 차단 자리가 하나라도 섞이면 생략하지 않는다(fail-closed). 편 표식 판정은 임시 폴더로 잰다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  비코드푸시판정, 비코드경로판정, 경로정규화, 설정파일인가, 차단서브트리, 허용문서확장자, 허용편코드확장자, 편폴더접두식,
  외부문서허용루트, 외부문서차단이름, 외부문서차단경로,
} = require('../tools/lib/비코드푸시.cjs');

const 편 = 'docs/마케팅/LAB_시범_20261220';

test('내보내는 표: 차단 자리 7종 · 문서 확장자에 코드가 없고 · 편 코드 확장자 · 편 접두', () => {
  assert.equal(차단서브트리.length, 7);
  assert.equal(외부문서허용루트.size, 7);
  assert.equal(외부문서차단이름.size, 6);
  assert.equal(외부문서차단경로.length, 4);
  for (const x of ['.js', '.cjs', '.mjs', '.ts', '.py', '.html', '.css', '.yml', '.yaml', '.toml', '.sql', '.lock', '.sh', '.ps1']) {
    assert.equal(허용문서확장자.has(x), false, x);
  }
  for (const x of ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.html', '.py']) assert.ok(허용편코드확장자.has(x), x);
  for (const 이름 of ['LAB_층노래', 'synkbrief-1', 'PULSE_가', 'ORIG5_시즌', '프로필점검_1220']) assert.ok(편폴더접두식.test(이름), 이름);
  assert.equal(편폴더접두식.test('LABX'), false);
});

test('경로 정규화: 역슬래시 · 앞의 ./ 는 고치고, 비었거나 NUL · 절대 · 드라이브 · . · .. · 빈 마디면 null', () => {
  assert.equal(경로정규화('docs\\a.md'), 'docs/a.md');
  assert.equal(경로정규화('././docs/a.md'), 'docs/a.md');
  for (const 나쁜 of ['', '/docs/a.md', 'C:/docs/a.md', 'c:docs', 'docs/../tools/a.js', 'docs/./a.md', 'docs//a.md', 'docs/a\0.md', 'docs/', './', 'docs/a.md:x.js', null, undefined, 3]) {
    assert.equal(경로정규화(나쁜), null, JSON.stringify(String(나쁜)));
  }
});

test('갈래 A(문서·자료): docs 아래 글 · 자료 · 그림 · 소리 · 글꼴은 생략한다', () => {
  const 경로 = ['docs/현장노트/git.md', 'docs/_ops/고르심기록.jsonl', 'docs/디자인/로고.svg', 'docs/a/b.png', 'docs/x/소리.wav',
    'docs/글꼴/가.woff2', 'docs/자막/1.srt', 'docs/표.csv', 'docs/발표물/설명.pdf', 'docs\\오리진\\본질.md'];
  for (const p of 경로) assert.equal(비코드경로판정(p).분류, '문서·자료', p);
  assert.deepEqual(비코드푸시판정(경로), { 생략: true, 분류: '문서·자료' });
  // 편 폴더가 아닌 마케팅 폴더의 글도 문서·자료다
  assert.deepEqual(비코드푸시판정(['docs/마케팅/기획장부/LAB.md', 'docs/마케팅/제작양식/만족사례_장부.md']), { 생략: true, 분류: '문서·자료' });
});

test('갈래 B(영상 편): 표준 접두 편 폴더의 렌더 코드 · remotion 설정 · 기획 글은 「영상 편」으로 생략한다', () => {
  const 경로 = [`${편}/remotion/src/Main.tsx`, `${편}/remotion/package.json`, `${편}/remotion/package-lock.json`, `${편}/remotion/tsconfig.json`,
    `${편}/판본렌더.mjs`, `${편}/기획.md`, `${편}/표지.html`, `${편}/조립.py`, `${편}/게시/검사이력.jsonl`, `${편}/최종.mp4`];
  for (const p of 경로) assert.equal(비코드경로판정(p).분류, '영상 편', p);
  assert.deepEqual(비코드푸시판정(경로), { 생략: true, 분류: '영상 편' });
});

test('갈래 C: docs 밖 허용한 일곱 폴더의 일반 마크다운은 문서로 생략한다', () => {
  const 경로 = [
    'tools/그록마케팅/README.md', 'experiences/play-common/README.md', 'experiences/synk-ai-manual/설계_개인코드.md',
    'desktop/README.md', 'packages/atlas/README.md', '캐러셀/원고/01.md', 'atlas/README.md', 'strata/사용법.md',
    'experiences/x/a.md', 'Tools\\guide\\README.MD',
  ];
  for (const p of 경로) assert.deepEqual(비코드푸시판정([p]), { 생략: true, 분류: '문서·자료' }, p);
  assert.deepEqual(비코드푸시판정(경로), { 생략: true, 분류: '문서·자료' });
});

test('갈래 C: 규칙, 스킬, 호스트, 시험, QA, 지시문과 파싱 대상 문서가 섞이면 생략하지 않는다', () => {
  for (const p of [
    'README.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'DESIGN.md',
    'packages/sub/AGENTS.md', 'tools/x/CLAUDE.md', 'tools/x/GEMINI.md', 'tools/x/DESIGN.md', 'tools/x/SKILL.md', 'experiences/school-front/HOST.md',
    'tests/README.md', 'desktop/tests/README.md', 'experiences/drama/qa/2화재생-20261215/속말_나라.md', 'tools/path자료/지시문/대학.md',
    'tools/x/fixtures/a.md', 'tools/x/prompts/a.md', 'tools/test/a.md', 'tools/__tests__/a.md', 'tools/fixture/a.md', 'tools/prompt/a.md',
    '.claude/skills/deploy/SKILL.md', '.github/README.md', 'tools/.hidden/README.md', 'packages/sub/.vscode/note.md',
    'tools/argon-schedules/README.md', 'tools/shift-ops/gas/README.md', 'unknown-dir/README.md', 'company/README.md',
    'tools/그록마케팅/note.txt', 'tools/그록마케팅/data.json', 'experiences/play-common/a.js',
    'TOOLS/argon-schedules/README.md', 'Tools/x/SKILL.md', 'Experiences/drama/QA/note.md', 'tools/SHIFT-OPS/Gas/Readme.MD',
  ]) {
    const r = 비코드푸시판정(['desktop/README.md', p]);
    assert.equal(r.생략, false, p);
    assert.equal(r.차단경로, p);
    assert.ok(r.까닭, p);
  }
});

test('갈래 C: 경로 정규화와 숨김 자동화, 의존성, 시험 파일 차단이 문서 허용보다 앞선다', () => {
  assert.equal(비코드경로판정('tools/../desktop/README.md').까닭, '유효하지 않은 경로');
  assert.equal(비코드경로판정('tools\\shift-ops\\gas\\README.md').허용, false);
  for (const p of ['.github/workflows/a.yml', '.claude/skills/a/SKILL.md', 'tools/.agents/a.md', 'tools/node_modules/a.md']) {
    assert.equal(비코드경로판정(p).까닭, '자동화·스킬·워크플로·의존성 폴더', p);
  }
  for (const p of ['tests/a.test.js', 'tools/x/a.test.md', 'desktop/a.spec.MD']) {
    assert.equal(비코드경로판정(p).까닭, '시험 파일', p);
  }
});

test('섞임: 문서·자료와 영상 편만 섞이면 「문서·영상 편」으로 생략한다', () => {
  assert.deepEqual(비코드푸시판정([`${편}/기획.md`, 'docs/현장노트/a.md']), { 생략: true, 분류: '문서·영상 편' });
  assert.deepEqual(비코드푸시판정(['tools/그록마케팅/README.md', `${편}/렌더.mjs`]), { 생략: true, 분류: '문서·영상 편' });
});

test('fail-closed: 빈 목록 · 배열 아님 · 경로 이탈 · 루트 파일 · 코드 폴더는 생략하지 않는다', () => {
  assert.deepEqual(비코드푸시판정([]), { 생략: false, 까닭: '변경 경로 없음' });
  assert.deepEqual(비코드푸시판정(undefined), { 생략: false, 까닭: '변경 경로 없음' });
  assert.deepEqual(비코드푸시판정('docs/a.md'), { 생략: false, 까닭: '변경 경로 없음' });
  assert.deepEqual(비코드푸시판정(['docs/../tools/a.js']), { 생략: false, 차단경로: 'docs/../tools/a.js', 까닭: '유효하지 않은 경로' });
  assert.equal(비코드푸시판정(['docs/a.md', '']).생략, false);
  for (const p of ['a.txt', 'README.md', 'AGENTS.md', 'Code.js', 'package.json', 'tools/값.json', 'desktop/src/main.cjs',
    'experiences/x/a.txt', 'company/a.md', 'packages/a/index.js', 'Docs/a.md']) {
    const r = 비코드푸시판정(['docs/a.md', p]);
    assert.equal(r.생략, false, p);
    assert.equal(r.차단경로, p);
    assert.equal(r.까닭, 'docs/ 밖 경로', p);
  }
});

test('fail-closed: docs 차단 자리 7종은 글이라도 생략하지 않는다(대소문자 바꿔도)', () => {
  for (const p of ['docs/마케팅/온라인마케팅지도/index.md', 'docs/마케팅/맞춤도구/a.json', 'docs/마케팅/클라이언트_발주서_20260930/a.md',
    'docs/_ops/qa/a.json', 'docs/tools/a.md', 'docs/디자인/앱시안_20261002/a.png', 'docs/_ops/돈장부.json', 'docs/_OPS/QA/a.json', 'docs/TOOLS/a.md']) {
    const r = 비코드푸시판정([p]);
    assert.equal(r.생략, false, p);
    assert.equal(r.차단경로, p);
  }
  assert.equal(비코드푸시판정(['docs/_ops/돈장부.jsonl']).생략, true, '돈장부.json 한 파일만 막는다');
});

test('fail-closed: 시험 · 스펙 파일과 숨김 자동화 · 의존성 폴더는 편 폴더 안이라도 생략하지 않는다', () => {
  for (const p of [`${편}/remotion/src/a.test.tsx`, `${편}/b.spec.js`, `${편}/tests/a.js`, `${편}/__tests__/a.ts`, `${편}/test/a.py`, 'docs/a.test.md',
    `${편}/.agents/a.md`, `${편}/.claude/a.md`, 'docs/.github/workflows/a.md', `${편}/remotion/node_modules/x/index.js`, `${편}/node_modules/x/package.json`]) {
    const r = 비코드푸시판정([`${편}/기획.md`, p]);
    assert.equal(r.생략, false, p);
    assert.equal(r.차단경로, p);
  }
});

test('fail-closed: 편 폴더가 아닌 docs의 실행 코드 · HTML · 설정 JSON · 낯선 확장자는 생략하지 않는다', () => {
  for (const p of ['docs/a.js', 'docs/b.cjs', 'docs/c.mjs', 'docs/d.ts', 'docs/e.py', 'docs/f.ps1', 'docs/g.sh', 'docs/h.html', 'docs/i.css',
    'docs/j.yml', 'docs/k.toml', 'docs/l.sql', 'docs/m.lock', 'docs/n.bat', 'docs/x/package.json', 'docs/x/tsconfig.json', 'docs/x/.eslintrc.json',
    'docs/마케팅/기획장부/도구.js', 'docs/마케팅/제작양식/틀.html', 'docs/마케팅/아무폴더/조립.mjs', 'docs/a.md ', 'docs/a.md.']) {
    assert.equal(비코드푸시판정([p]).생략, false, p);
  }
  // 편 폴더 바로 아래 설정 JSON은 remotion/ 밖이라 받지 않고, 편 폴더에서도 낯선 확장자는 받지 않는다
  for (const p of [`${편}/package.json`, `${편}/tsconfig.json`, `${편}/a.sh`, `${편}/a.ps1`, `${편}/a.yml`, `${편}/a.bat`]) {
    assert.equal(비코드푸시판정([p]).생략, false, p);
  }
  // 편 폴더 이름 자체(세그먼트 3개)는 편 파일이 아니다
  assert.equal(비코드푸시판정(['docs/마케팅/LAB_시범.js']).생략, false);
});

test('fail-closed: 편 + 코드 섞임은 첫 걸린 경로로 생략하지 않는다', () => {
  assert.deepEqual(비코드푸시판정([`${편}/기획.md`, `${편}/remotion/src/Main.tsx`, 'tools/값.json']),
    { 생략: false, 차단경로: 'tools/값.json', 까닭: 'docs/ 밖 경로' });
});

test('편 표식: 접두가 없는 편 폴더는 저장소에 실제 표식이 있을 때만 영상 편이다 · 링크 표식 · 비편 폴더는 아니다', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-비코드-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 쓰기 = (p, v = '{}\n') => { fs.mkdirSync(path.dirname(path.join(뿌리, p)), { recursive: true }); fs.writeFileSync(path.join(뿌리, p), v); };
  const 판 = (p) => 비코드푸시판정([p], { 저장소: 뿌리 });

  assert.equal(판('docs/마케팅/가편/렌더.mjs').생략, false, '표식 없음');
  assert.equal(비코드푸시판정(['docs/마케팅/가편/렌더.mjs']).생략, false, '저장소를 안 주면 접두로만 본다');

  쓰기('docs/마케팅/가편/컷표.json');
  assert.deepEqual(판('docs/마케팅/가편/렌더.mjs'), { 생략: true, 분류: '영상 편' });
  쓰기('docs/마케팅/나편/게시/준비.json');
  assert.deepEqual(판('docs/마케팅/나편/remotion/src/Main.tsx'), { 생략: true, 분류: '영상 편' });
  쓰기('docs/마케팅/다편/컷순서.json');
  assert.deepEqual(판('docs/마케팅/다편/표지.html'), { 생략: true, 분류: '영상 편' });

  // 표식 자리가 폴더면 표식이 아니다
  fs.mkdirSync(path.join(뿌리, 'docs/마케팅/라편/컷표.json'), { recursive: true });
  assert.equal(판('docs/마케팅/라편/렌더.mjs').생략, false, '폴더는 표식이 아니다');

  // 비편 폴더는 표식이 있어도 편이 아니다 — 글은 문서·자료로 통과하지만 코드는 막는다
  쓰기('docs/마케팅/제작양식/컷표.json');
  assert.equal(판('docs/마케팅/제작양식/틀.mjs').생략, false);
  assert.deepEqual(판('docs/마케팅/제작양식/틀.md'), { 생략: true, 분류: '문서·자료' });

  // 심볼릭 링크 표식 · 링크 편 폴더 · 링크 게시 폴더는 받지 않는다(만들 권한이 없으면 그 칸만 건너뛴다)
  const 링크 = (대상, 자리, 종류) => { try { fs.symlinkSync(대상, path.join(뿌리, 자리), 종류); return true; } catch { return false; } };
  쓰기('바깥/컷표.json');
  fs.mkdirSync(path.join(뿌리, 'docs/마케팅/마편'), { recursive: true });
  if (링크(path.join(뿌리, '바깥/컷표.json'), 'docs/마케팅/마편/컷표.json', 'file')) {
    assert.equal(판('docs/마케팅/마편/렌더.mjs').생략, false, '링크 표식');
  } else t.diagnostic('심볼릭 링크를 만들 수 없어 링크 표식 칸을 건너뜀');
  if (링크(path.join(뿌리, 'docs/마케팅/가편'), 'docs/마케팅/바편', 'junction')) {
    assert.equal(판('docs/마케팅/바편/렌더.mjs').생략, false, '링크 편 폴더');
  } else t.diagnostic('링크 폴더를 만들 수 없어 링크 편 폴더 칸을 건너뜀');
  쓰기('바깥/게시/준비.json');
  fs.mkdirSync(path.join(뿌리, 'docs/마케팅/사편'), { recursive: true });
  if (링크(path.join(뿌리, '바깥/게시'), 'docs/마케팅/사편/게시', 'junction')) {
    assert.equal(판('docs/마케팅/사편/렌더.mjs').생략, false, '링크 게시 폴더');
  } else t.diagnostic('링크 폴더를 만들 수 없어 링크 게시 폴더 칸을 건너뜀');
});

// ── 12-20 r2 교차 검수(아스트라 GA1~GA4 · 카본 A1~A3) 회귀 ─────────────

test('[GA1·A1] node --test · pytest 기본 시험 파일 이름은 편 폴더 안이라도 막고, 미디어의 test 폴더는 받는다', () => {
  for (const 이름 of ['test.js', 'test.mjs', 'test_render.py', 'render_test.py', 'test-foo.js', 'foo-test.ts', 'spec.ts', 'foo_spec.py']) {
    const p = `${편}/remotion/src/${이름}`;
    const r = 비코드푸시판정([`${편}/기획.md`, p]);
    assert.equal(r.생략, false, p);
    assert.equal(r.차단경로, p);
    assert.equal(r.까닭, '시험 파일', p);
  }
  assert.deepEqual(비코드푸시판정([`${편}/remotion/public/vo/test/t1.wav`]), { 생략: true, 분류: '영상 편' });
  assert.deepEqual(비코드푸시판정([`${편}/remotion/src/contest.tsx`, `${편}/latest.mjs`]), { 생략: true, 분류: '영상 편' }, '이름 속 test는 시험이 아니다');
});

test('[GA2·A2] 옵션.표식확인이 있으면 디스크 표식은 보지 않고 콜백 답만 따른다', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-비코드-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  fs.mkdirSync(path.join(뿌리, 'docs/마케팅/가편'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'docs/마케팅/가편/컷표.json'), '{}\n');
  assert.deepEqual(비코드푸시판정(['docs/마케팅/가편/렌더.mjs'], { 저장소: 뿌리 }), { 생략: true, 분류: '영상 편' }, '디스크만 보면 편');

  const 물음 = [];
  const 없음 = (p) => { 물음.push(p); return false; };
  assert.equal(비코드푸시판정(['docs/마케팅/가편/렌더.mjs'], { 저장소: 뿌리, 표식확인: 없음 }).생략, false, '미커밋 표식은 편이 아니다');
  assert.deepEqual(물음, ['docs/마케팅/가편/게시/준비.json', 'docs/마케팅/가편/컷표.json', 'docs/마케팅/가편/컷순서.json']);

  const 있음 = (p) => p === 'docs/마케팅/나편/컷순서.json';
  assert.deepEqual(비코드푸시판정(['docs/마케팅/나편/렌더.mjs'], { 표식확인: 있음 }), { 생략: true, 분류: '영상 편' });
  assert.equal(비코드푸시판정(['docs/마케팅/나편/렌더.mjs'], { 표식확인: () => 'true' }).생략, false, 'true가 아니면 표식이 아니다');
  assert.equal(비코드푸시판정(['docs/마케팅/나편/렌더.mjs'], { 표식확인: () => { throw new Error('x'); } }).생략, false, '던지면 표식이 아니다');
});

test('[GA3] 빌드 설정 · 의존성 잠금 JSON은 막고, 편 remotion/ 아래 package · lock · tsconfig만 받는다', () => {
  for (const p of ['docs/예제/babel.config.json', 'docs/예제/npm-shrinkwrap.json', 'docs/예제/tsconfig.app.json', 'docs/예제/.prettierrc.json',
    'docs/예제/jest.config.json', 'docs/예제/deno.lock.json', 'docs/예제/vercel.json', 'docs/예제/biome.jsonc',
    `${편}/babel.config.json`, `${편}/remotion/babel.config.json`, `${편}/remotion/npm-shrinkwrap.json`, `${편}/remotion/vercel.json`,
    `${편}/tsconfig.app.json`]) {
    assert.equal(비코드푸시판정([p]).생략, false, p);
  }
  for (const p of [`${편}/remotion/package.json`, `${편}/remotion/package-lock.json`, `${편}/remotion/tsconfig.json`, `${편}/remotion/tsconfig.build.json`,
    `${편}/게시/준비.json`, `${편}/컷표.json`, 'docs/_ops/설정메모.json']) {
    assert.equal(비코드푸시판정([p]).생략, true, p);
  }
  for (const 이름 of ['babel.config.json', 'npm-shrinkwrap.json', 'tsconfig.app.json', '.eslintrc.json', 'turbo.json']) assert.ok(설정파일인가(이름), 이름);
  for (const 이름 of ['컷표.json', '준비.json', 'configs.json']) assert.equal(설정파일인가(이름), false, 이름);
});

test('[A3·GA7] macOS NFD 경로는 NFC로 맞춰 주지 않고 유효하지 않은 경로로 막는다', () => {
  for (const p of ['docs/_ops/돈장부.json', 'docs/마케팅/맞춤도구/a.json', 'docs/마케팅/기획장부/a.mjs', 'docs/오리진/본질.md', `${편}/기획.md`]) {
    const nfd = p.normalize('NFD');
    assert.notEqual(nfd, p);
    assert.deepEqual(비코드푸시판정([nfd]), { 생략: false, 차단경로: nfd, 까닭: '유효하지 않은 경로' }, p);
  }
  assert.equal(경로정규화('docs/오리진/본질.md'.normalize('NFD')), null);
  assert.equal(경로정규화('docs/오리진/본질.md'), 'docs/오리진/본질.md');
});

// ── 12-20 r3 교차 검수(아스트라 GA1~GA8 · 카본 A1) 회귀 ─────────────

test('[GA1] NFC 폴더에만 표식이 있을 때 NFD 경로는 표식을 묻지도 않고 생략하지 않는다', () => {
  const 물음 = [];
  const 표식확인 = (p) => { 물음.push(p); return p === 'docs/마케팅/가편/컷표.json'; };
  assert.deepEqual(비코드푸시판정(['docs/마케팅/가편/렌더.mjs'], { 표식확인 }), { 생략: true, 분류: '영상 편' }, 'NFC 경로는 편');
  물음.length = 0;
  const nfd = 'docs/마케팅/가편/렌더.mjs'.normalize('NFD');
  assert.notEqual(nfd, 'docs/마케팅/가편/렌더.mjs');
  assert.equal(비코드푸시판정([nfd], { 표식확인 }).생략, false);
  assert.deepEqual(물음, [], 'NFD 경로는 표식확인을 부르지 않는다');
});

test('[GA3·GA6] unittest test*.py · 빈 꼬리 test_ · _test 파일도 시험 파일로 막는다', () => {
  for (const p of [`${편}/testRender.py`, `${편}/test_.py`, `${편}/remotion/src/test_.js`, `${편}/remotion/src/_test.ts`]) {
    const r = 비코드푸시판정([p]);
    assert.equal(r.생략, false, p);
    assert.equal(r.까닭, '시험 파일', p);
  }
  assert.deepEqual(비코드푸시판정([`${편}/조립.py`, `${편}/remotion/src/contest.tsx`]), { 생략: true, 분류: '영상 편' });
});

test('[A1·GA4·GA8] 점으로 시작하는 JSON · *rc.json · *-config.json은 편 폴더 remotion/ 아래라도 막는다', () => {
  for (const p of ['docs/예제/.postcssrc.json', 'docs/예제/postcssrc.json', 'docs/예제/foo-config.json',
    `${편}/.postcssrc.json`, `${편}/remotion/.postcssrc.json`]) {
    assert.equal(비코드푸시판정([p]).생략, false, p);
  }
  for (const p of [`${편}/게시/준비.json`, `${편}/remotion/package.json`, `${편}/remotion/package-lock.json`, `${편}/remotion/tsconfig.json`,
    `${편}/컷표.json`, 'docs/_ops/설정메모.json']) {
    assert.equal(비코드푸시판정([p]).생략, true, p);
  }
  for (const 이름 of ['.postcssrc.json', '.anything.jsonc', 'postcssrc.json', 'foo-config.json', 'foo_config.json', 'Foo.Config.JSON']) assert.ok(설정파일인가(이름), 이름);
  for (const 이름 of ['', null, undefined, '컷표.json', 'configs.json']) assert.equal(설정파일인가(이름), false, String(이름));
});
