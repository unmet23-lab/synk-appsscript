'use strict';
// Flow 새 화면(「새 채팅」 + 「Agent settings, Standard」, 12-15 unmet25) 전환 시험 — 브라우저를 부르지 않는다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const LIB_URL = pathToFileURL(path.join(__dirname, '..', 'tools', '플로우영상', 'lib.mjs')).href;

/** lib.mjs를 자식 프로세스에서 불러 code를 돌린다 */
function lib돌리기(편폴더, code) {
  return spawnSync(process.execPath, ['--input-type=module', '-e',
    `globalThis.V4 = { 편: ${JSON.stringify(편폴더)} }; const L = await import(${JSON.stringify(LIB_URL)}); ${code}`,
  ], { encoding: 'utf8', env: { ...process.env, SYNK_FLOW_HOME: 편폴더, SYNK_FLOW_DL_LOCK: path.join(편폴더, 'notes', 'ego_받기.lock') } });
}

test('12-15 Flow 새 화면(Agent settings) — 예전 화면 · 못 읽은 화면에서는 아무것도 누르지 않고, 새 화면에서만 「/」 → /animate로 바꾼다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우새화면-'));
  try {
    const r = lib돌리기(base, `
      // 화면을 흉내낸다: 종류 = 예전 | 새것 | 던짐 | 참값(모르는 질문에 true로 답하는 가짜)
      const 화면 = (종류, 나옴 = true) => {
        const 한일 = []; let 직접 = false;
        const page = {
          evaluate: async (fn) => {
            const s = String(fn);
            if (종류 === '던짐') throw new Error('화면 못 읽음');
            if (종류 === '참값') return true;
            if (s.includes('Agent settings')) return 종류 === '새것' && !직접 ? 'agent' : '';
            if (s.includes('flow-direct-command-chip')) return 직접 ? 'direct' : '';
            if (s.includes('data-synk-cmd')) return 나옴 ? 1 : 0;
            return 0;
          },
          click: async (sel) => { 한일.push(sel); if (sel.includes('data-synk-cmd')) 직접 = true; },
          waitForTimeout: async () => {},
          keyboard: { press: async (k) => { 한일.push(k); }, type: async (t) => { 한일.push('글:' + t); } },
        };
        return { page, 한일 };
      };
      const 답 = {};
      for (const 종류 of ['예전', '던짐', '참값']) { const h = 화면(종류); 답[종류] = [await L.agentComposer(h.page), await L.enterDirectMode(h.page), h.한일.length]; }
      const 새 = 화면('새것'); 답.새것 = [await L.agentComposer(새.page), await L.enterDirectMode(새.page), await L.directMode(새.page), await L.agentComposer(새.page), 새.한일.filter((x) => x === '글:/').length];
      const 없음 = 화면('새것', false); try { await L.enterDirectMode(없음.page); 답.없음 = '넘어감'; } catch (e) { 답.없음 = String(e.message); }
      console.log('@@' + JSON.stringify(답));
    `);
    const m = /@@(.+)/.exec(r.stdout + r.stderr);
    assert.ok(m, r.stdout + r.stderr);
    const 답 = JSON.parse(m[1]);
    for (const 종류 of ['예전', '던짐', '참값']) assert.deepEqual(답[종류], [false, false, 0], 종류);
    assert.deepEqual(답.새것, [true, true, true, false, 1]);
    assert.match(답.없음, /직접 만들기\(\/animate\)로 못 바꿈/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('12-15 Flow 새 화면 — clip.mjs는 /animate일 때만 동영상 · 프레임 탭과 칩의 720p를 창 선택으로 대신 보고, up.mjs는 「미디어 업로드」로 올린다', () => {
  const 폴더 = path.join(__dirname, '..', 'tools', '플로우영상');
  const clip = fs.readFileSync(path.join(폴더, 'clip.mjs'), 'utf8');
  assert.match(clip, /panelSel: \(direct \|\| \(selected\(pi, "동영상"\) && selected\(pi, "프레임"\)\)\) && selected\(pi, RATIO\)/);
  assert.match(clip, /\/\(\?<!\[A-Za-z0-9\]\)720p\(\?:\\d\{2,3\}\)\?\(\?:fps\)\?\(\?!\[A-Za-z0-9\]\)\/i\.test\(chip\) \|\| \(direct && selected\(pi, "720p"\)\)/);
  // r3 GB3: 칩에 다른 해상도가 적혀 있으면 창의 720p 선택과 관계없이 내지 않는다 — clip.mjs의 식을 그대로 떼어 돌린다
  const 식 = /plan\.model === L\.OMNI \? (\(\/\(\?<!\[A-Za-z0-9\]\)720p.+?) : !\/\(\?<!\[A-Za-z0-9\]\)\(\?:1080p/.exec(clip);
  assert.ok(식, '해상도 식');
  const 통과 = new Function('chip', 'direct', 'selected', 'pi', `return Boolean(${식[1]});`);
  const 고름 = () => true, 안고름 = () => false;
  assert.equal(통과('Omni 9:16 720p', false, 안고름, {}), true);
  assert.equal(통과('Omni 9:16', true, 고름, {}), true, '/animate 칩에 해상도가 없으면 창 선택으로 본다');
  assert.equal(통과('Omni 9:16', false, 고름, {}), false);
  for (const 칩 of ['Omni 1080p', 'Omni 4K', 'Omni 4k', 'Omni 360p']) assert.equal(통과(칩, true, 고름, {}), false, 칩);
  // r4 GA12: 720p가 아닌 어떤 명시적 해상도 토큰(480p · 1440p · 2K · 8K)이 칩에 있어도 내지 않는다
  for (const 칩 of ['Omni 9:16 480p', 'Omni 9:16 1440p', 'Omni 9:16 2K', 'Omni 9:16 8k', 'Omni 720p 2K']) {
    assert.equal(통과(칩, true, 고름, {}), false, 칩);
    assert.equal(통과(칩, false, 안고름, {}), false, 칩);
  }
  assert.equal(통과('Omni 9:16 720p x1', false, 안고름, {}), true);
  // r5 GA5 · GA10: 해상도 바로 뒤에 프레임률이 붙어도(1080p60 · 4K60 · 480p30) 내지 않고, 720p · 720p60은 그대로 통과한다
  for (const 칩 of ['Omni 9:16 1080p60', 'Omni 9:16 4K60', 'Omni 9:16 480p30', 'Omni 9:16 1440p60', 'Omni 9:16 720p 4k30']) {
    assert.equal(통과(칩, true, 고름, {}), false, 칩);
    assert.equal(통과(칩, false, 안고름, {}), false, 칩);
  }
  for (const 칩 of ['Omni 9:16 720p', 'Omni 9:16 720p60', 'Omni 9:16 720p30 x1']) assert.equal(통과(칩, false, 안고름, {}), true, 칩);
  // r6 GA1~GA3: fps 단위가 붙은 해상도(1080p60fps, 4K60fps, 480p30fps)와 720p로 끝나는 다른 숫자(1720p)도 내지 않고, 720p60fps는 통과한다
  for (const 칩 of ['Omni 9:16 1080p60fps', 'Omni 9:16 4K60fps', 'Omni 9:16 480p30fps', 'Omni 9:16 1720p']) {
    assert.equal(통과(칩, true, 고름, {}), false, 칩);
    assert.equal(통과(칩, false, 안고름, {}), false, 칩);
  }
  assert.equal(통과('Omni 9:16 720p60fps', false, 안고름, {}), true);
  const veo = /: (!\/\(\?<!\[A-Za-z0-9\]\)\(\?:1080p\|1440p\|2160p\|\[248\]k\)\S*?\/i\.test\(chip\))\),/.exec(clip);
  assert.ok(veo, 'Veo 해상도 식');
  const veo통과 = new Function('chip', `return ${veo[1]};`);
  for (const 칩 of ['Veo 9:16 1080p', 'Veo 4K', 'Veo 2k', 'Veo 8K', 'Veo 9:16 1080p60', 'Veo 9:16 4K60', 'Veo 9:16 1080p60fps', 'Veo 9:16 4K60fps', 'Veo 9:16 1440p', 'Veo 9:16 2160p']) assert.equal(veo통과(칩), false, 칩);
  assert.equal(veo통과('Veo 9:16 720p 8s'), true);
  const up = fs.readFileSync(path.join(폴더, 'up.mjs'), 'utf8');
  assert.match(up, /if \(agent \|\| \(plus\.n !== 1 && \(await L\.directMode\(page\)\)\)\) \{[\s\S]{0,900}미디어 업로드/);
});

test('12-15 Flow 새 화면 — projectRootUrl은 /chat · /chat/<id> 꼬리만 떼어 「전체 미디어」 뿌리로 바꾸고 쿼리 · 해시와 다른 주소는 그대로 둔다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우새화면-'));
  try {
    const r = lib돌리기(base, `
      const 입력 = [
        'https://flow.google.com/u/2/project/abc-123/chat/new',
        'https://flow.google.com/u/2/project/abc-123/chat/9f8e7d',
        'https://flow.google.com/u/2/project/abc-123/chat',
        'https://flow.google.com/u/2/project/abc-123/chat/new?authuser=x#top',
        'https://flow.google.com/u/2/project/abc-123',
        'https://flow.google.com/u/2/project/abc-123?authuser=x',
        'https://labs.google/fx/ko/tools/flow/project/abc-123',
        'https://flow.google.com/u/2/project/abc-123/chatroom',
        'https://flow.google.com/project/P/chat/abc/?authuser=0',
        'https://flow.google.com/project/P/chat/a/b/',
        'https://flow.google.com/project/P?next=/chat/new',
        'https://flow.google.com/project/P/chat/new?next=/chat/z',
        '/project/P/chat/abc/?next=/chat/new',
        '/project/P?next=/chat/new',
        undefined, null, '',
      ];
      console.log('@@' + JSON.stringify(입력.map((u) => L.projectRootUrl(u))));
    `);
    const m = /@@(.+)/.exec(r.stdout + r.stderr);
    assert.ok(m, r.stdout + r.stderr);
    assert.deepEqual(JSON.parse(m[1]), [
      'https://flow.google.com/u/2/project/abc-123',
      'https://flow.google.com/u/2/project/abc-123',
      'https://flow.google.com/u/2/project/abc-123',
      'https://flow.google.com/u/2/project/abc-123?authuser=x#top',
      'https://flow.google.com/u/2/project/abc-123',
      'https://flow.google.com/u/2/project/abc-123?authuser=x',
      'https://labs.google/fx/ko/tools/flow/project/abc-123',
      'https://flow.google.com/u/2/project/abc-123/chatroom',
      'https://flow.google.com/project/P?authuser=0',
      'https://flow.google.com/project/P',
      'https://flow.google.com/project/P?next=/chat/new',
      'https://flow.google.com/project/P?next=/chat/z',
      '/project/P?next=/chat/new',
      '/project/P?next=/chat/new',
      '', '', '',
    ]);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('12-15 Flow 새 화면 — 프로젝트 주소는 늘 뿌리로 열고, clip.mjs는 접수 뒤 /chat 화면이면 전체 미디어로 돌아가며 기접수 줄은 다시 누르지 않고 복구한다', () => {
  const 폴더 = path.join(__dirname, '..', 'tools', '플로우영상');
  const 읽기 = (f) => fs.readFileSync(path.join(폴더, f), 'utf8');
  const clip = 읽기('clip.mjs');
  assert.match(clip, /const PROJ = L\.projectRootUrl\(\(res\._projects \|\| \{\}\)\[L\.projKey\(plan\.proj\)\]\);/);

  // 기접수 복구: 첫 rowState 바로 뒤, 「이미 낸 줄?」 판단과 접수 블록보다 앞에 있고, 생성 시작을 누르지 않는다
  const 첫줄 = clip.indexOf('let st = await L.rowState(page, KEY);');
  const 복구 = clip.indexOf('if (rec.submittedAt && !rec.accepted && st.found === 1 && canRecoverPrev) {');
  const 이미 = clip.indexOf('const already = st.found > 0');
  const 접수블록 = clip.indexOf('if (!already) {');
  assert.ok(첫줄 > 0 && 첫줄 < 복구 && 복구 < 이미 && 이미 < 접수블록, '복구 위치');
  const 복구몸 = clip.slice(복구, clip.indexOf('\n    }', 복구));
  assert.match(복구몸, /rec\.accepted = true;/);
  assert.match(복구몸, /delete rec\.stop;/);
  assert.match(복구몸, /save\(\);/);
  assert.doesNotMatch(복구몸, /생성 시작|page\.click/);

  // r3 GB2 · r4 GA11: 첫 기록(KEY · 지시문 덮기) 전에 앞 계정 · 프로젝트 · KEY를 잡고, 출처가 다르거나 모르는 미확정 기록은 복구하지 않는다 — 진짜 식을 떼어 돌린다
  const 첫덮기 = clip.indexOf('Object.assign(rec, { id, run, model: plan.model');
  for (const 줄 of ['const prevKey = rec.key || null;', 'const prevAccount = rec.account || null;', 'const prevProjectUrl = rec.projectUrl || null;']) {
    const at = clip.indexOf(줄);
    assert.ok(at > 0 && at < 첫덮기, `${줄}는 덮어쓰기 전에 잡음`);
  }
  assert.match(clip, /\.\.\.\(pendingPrev \? \{\} : mine\)/, '미확정 기록의 KEY · 지시문은 바로 덮지 않는다');
  assert.match(clip, /if \(canRecoverPrev \|\| !pendingPrev\) \{\s*Object\.assign\(rec, here\);/);
  assert.match(clip, /const here = \{ account: L\.ACCOUNT, projectUrl: PROJ, \.\.\.mine \};/, '새로 내거나 받을 때 KEY · 지시문도 고쳐 적는다');
  const 같은곳식 = /const canRecoverPrev = (.+);/.exec(clip)[1];
  const 같은곳 = new Function('prevAccount', 'prevProjectUrl', 'prevKey', 'KEY', 'L', 'PROJ', `return ${같은곳식};`);
  const P = 'https://flow.google.com/project/P';
  const L = { ACCOUNT: 'unmet25', sameProjectRoot: (a, b) => a.split('?')[0] === b.split('?')[0] };
  assert.equal(같은곳('unmet25', P + '?authuser=0', 'K1', 'K1', L, P), true);
  assert.equal(같은곳(null, null, 'K1', 'K1', L, P), false, '옛 기록(계정 · 주소 없음)은 출처 미상');
  assert.equal(같은곳('unmet25', null, 'K1', 'K1', L, P), false, '프로젝트 미상');
  assert.equal(같은곳('unmet25', P, null, 'K1', L, P), false, 'KEY 미상');
  assert.equal(같은곳('unmet25', P, 'K0', 'K1', L, P), false, '다른 KEY');
  assert.equal(같은곳('unmet29', P, 'K1', 'K1', L, P), false, '다른 계정');
  assert.equal(같은곳('unmet25', 'https://flow.google.com/project/Q', 'K1', 'K1', L, P), false, '다른 프로젝트');

  // 접수 직후: 6초 기다림 → /chat이면 PROJ로 goto + 4초 → 그 뒤에 rowState. 못 봐서 10초 더 기다린 뒤에도 다시 본다(r3 GB4 · B1)
  const 누름 = clip.indexOf("page.click('loc=css:button[aria-label=\"생성 시작\"]'");
  assert.ok(누름 > 0, '생성 시작 누름');
  const 뒤 = clip.slice(누름, clip.indexOf('rec.accepted = st.found === 1;', 누름));
  assert.match(뒤, /waitForTimeout\(6000\);\s*await backToProjectRoot\(\);\s*st = await L\.rowState\(page, KEY\);\s*if \(st\.found !== 1\) \{ await page\.waitForTimeout\(10000\); await backToProjectRoot\(\); st = await L\.rowState\(page, KEY\); \}/);
  const 복귀 = clip.slice(clip.indexOf('const backToProjectRoot = async'), 누름);
  assert.match(복귀, /await page\.url\(\)[\s\S]*\/chat[\s\S]*page\.goto\(PROJ, \{ timeout: 60000 \}\)[\s\S]*waitForTimeout\(4000\);/);
  assert.match(복귀, /url: afterUrl\.replace\(\/\[\?#\]\.\*\$\/, ""\)/, '기록에는 쿼리를 남기지 않는다');
  assert.equal((뒤.match(/생성 시작/g) || []).length, 1, '접수 뒤 다시 누르지 않음');

  // 정규식 자체: 대화 화면 주소는 걸리고 뿌리 주소는 안 걸린다
  const 채팅식 = /\/chat(\/|$|[?#])/;
  assert.ok(채팅식.test('https://flow.google.com/u/1/project/abc/chat/xyz'));
  assert.ok(채팅식.test('https://flow.google.com/u/1/project/abc/chat'));
  assert.ok(!채팅식.test('https://flow.google.com/u/1/project/abc'));
  assert.ok(clip.includes(String(채팅식)), 'clip.mjs가 같은 식을 쓴다');

  // r01 · up · up4k도 뿌리로 연다
  const r01 = 읽기('r01.mjs');
  assert.match(r01, /res\._projects\[PJ\] = L\.projectRootUrl\(proj\);/);
  assert.match(r01, /page\.goto\(L\.projectRootUrl\(res\._projects\[PJ\]\)/);
  assert.match(r01, /if \(await L\.agentComposer\(page\)\) \{[\s\S]{0,300}\} else \{\s*\/\/ 설정 창 읽기\s*await L\.openSettings\(page\);/);
  assert.match(읽기('up.mjs'), /page\.goto\(L\.projectRootUrl\(res\._projects\[PJ\]\)/);
  const up4k = 읽기('up4k.mjs');
  assert.match(up4k, /const projectUrl = L\.projectRootUrl\(V4\.projectUrl\);/);
  assert.match(up4k, /!v\.projectUrl \|\| L\.sameProjectRoot\(v\.projectUrl, projectUrl\)/);
  // r3 GB6 · B5: 새 프로젝트가 /chat 화면이면 곧바로 뿌리로 옮기고, 크레딧을 읽기 전에 투어를 닫는다
  assert.match(r01, /if \(proj !== res\._projects\[PJ\]\) \{[\s\S]{0,200}page\.goto\(res\._projects\[PJ\], \{ timeout: 60000 \}\)/);
  assert.match(r01, /await L\.skipTour\(page\);[^\n]*\n  if \(크레딧은프로젝트에서\)/);
});

test('r3 lib — sameProjectRoot는 쿼리 · 끝 슬래시 · /chat 차이를 보지 않고, /animate가 늦게 떠도 지우지 않으며, 변경 로그 창을 닫고, 계정 라벨을 가린다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우새화면-'));
  try {
    const r = lib돌리기(base, `
      const P = 'https://flow.google.com/project/P';
      const U = 'https://flow.google.com/u/3/project/P';
      const 답 = { 같음: [[P, P + '?authuser=0'], [P + '/', P], [P + '/chat/new?authuser=0', P], [P, 'https://flow.google.com/project/Q'], [null, P], ['', ''],
        [U + '/chat/new?authuser=0', P], [P, 'https://flow.google.com/u/2/project/P/'], [U, 'https://flow.google.com/u/3/project/Q'],
        [P, 'https://labs.google/u/2/fx/tools/flow/project/P/chat/new'], [P, 'https://labs.google/fx/ko/tools/flow/project/P/'],
        [P, 'https://labs.google/fx/ko/tools/flow/project/Q'], [P, 'https://other.test/project/P']].map(([a, b]) => L.sameProjectRoot(a, b)) };
      // 1차에서 /animate를 골랐지만 칩이 2차 시도 직전에야 뜨는 화면
      const 한일 = []; let 골랐나 = false, 본횟수 = 0;
      const page = {
        evaluate: async (fn) => {
          const s = String(fn);
          if (s.includes('Agent settings')) return 'agent';
          if (s.includes('flow-direct-command-chip')) return 골랐나 && ++본횟수 >= 2 ? 'direct' : '';
          if (s.includes('data-synk-cmd')) return 1;
          return 0;
        },
        click: async (sel) => { if (sel.includes('data-synk-cmd')) 골랐나 = true; },
        waitForTimeout: async () => {},
        keyboard: { press: async (k) => { 한일.push(k); }, type: async () => {} },
      };
      답.늦음 = [await L.enterDirectMode(page), 한일.filter((k) => k === 'Backspace').length];
      // 변경 로그 창: 「시작하기」만 누른다
      const 단추 = (글) => ({ innerText: 글, 표: {}, getBoundingClientRect: () => ({ width: 50, height: 20 }), setAttribute(k, v) { this.표[k] = v; }, removeAttribute(k) { delete this.표[k]; } });
      const 투어 = async (창글) => {
        const b = [단추('모든 변경 로그 보기'), 단추('시작하기')]; let 열림 = true; const 누름 = [];
        const 창 = { innerText: 창글, getBoundingClientRect: () => ({ width: 300, height: 300 }), querySelectorAll: () => b };
        globalThis.document = { querySelectorAll: (q) => q === '[data-synk-tour]' ? b.filter((x) => x.표['data-synk-tour']) : !열림 ? [] : q === '[role=dialog]' ? [창] : b };
        await L.skipTour({ evaluate: async (fn) => fn(), click: async () => { 누름.push(b.find((x) => x.표['data-synk-tour']).innerText); 열림 = false; }, waitForTimeout: async () => {} });
        return 누름;
      };
      답.변경로그 = await 투어('새로운 기능 모든 변경 로그 보기 시작하기');
      답.다른창 = await 투어('요금제 안내 시작하기');
      console.log('@@' + JSON.stringify(답));
    `);
    const m = /@@(.+)/.exec(r.stdout + r.stderr);
    assert.ok(m, r.stdout + r.stderr);
    assert.deepEqual(JSON.parse(m[1]), { 같음: [true, true, true, false, false, false, true, true, false, true, true, false, false], 늦음: [true, 1], 변경로그: ['시작하기'], 다른창: [] });
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
  const lib = fs.readFileSync(path.join(__dirname, '..', 'tools', '플로우영상', 'lib.mjs'), 'utf8');
  const 가림 = new RegExp(/const label = \/(.+?)\/i\.test\(raw\)/.exec(lib)[1], 'i');
  for (const 라벨 of ['Google 계정: 홍길동 (a@example.com)', 'Google Account: Hong (a@example.com)']) assert.ok(가림.test(라벨), 라벨);
  assert.ok(!가림.test('계정 세부정보'));
});

test('주소가 바뀌어도 같은 프로젝트의 4K 접수 잠금은 유지하고, 대화 화면에 남으면 준비를 멈춘다', () => {
  const dir = path.join(__dirname, '..', 'tools', '플로우영상');
  const up = fs.readFileSync(path.join(dir, 'up4k.mjs'), 'utf8');
  const r01 = fs.readFileSync(path.join(dir, 'r01.mjs'), 'utf8');
  // 실제 함수에 가짜 파일 목록과 기록만 준다. 접수와 다운로드는 실행하지 않는다.
  const lock = up.match(/^const 정규식글 = .*$/m)[0] + '\n' +
    up.match(/function 접수잠금들\(editId\) \{[\s\S]*?\n\}/)[0];
  const guard = r01.match(/const opened = await page\.url\(\);[\s\S]*?(?=\s*await L\.skipTour\(page\);)/)[0];
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-project-'));
  try {
    const r = lib돌리기(base, `
      const projectUrl = 'https://flow.google.com/u/2/project/P';
      const old = { account: 'worker', key: 'A', projectUrl: 'https://labs.google/fx/ko/tools/flow/project/P/chat/new' };
      const find = new Function('L', 'fs', 'run', 'key', 'titles', 'projectUrl', ${JSON.stringify(lock + '\nreturn 접수잠금들;')});
      const hits = (change, edit) => find(
        { ...L, ACCOUNT: 'worker' },
        { readdirSync: () => ['old_a_4k.submit.lock'], readFileSync: (p) => p === L.RESF ? JSON.stringify({ old: { ...old, ...change } }) : '' }, 'new', 'A', [], projectUrl
      )(edit).length;
      const check = async url => {
        const page = { url: async () => url }, PJ = 'p', res = { _projects: { p: projectUrl } };
        try { ${guard} return true; } catch (e) { if (!e.message.includes('전체 미디어')) throw e; return false; }
      };
      const seen = [await check(projectUrl), await check(projectUrl + '/chat/new'), await check('https://flow.google.com/project/Q')];
      console.log('@@' + JSON.stringify([seen, hits({}), hits({account:'other'}), hits({projectUrl:'https://flow.google.com/project/Q'}),
        hits({account:null}), hits({key:'B',upscale4k:{take:'a',editUuid:'id'}}, 'id')]));
    `);
    const m = /@@(.+)/.exec(r.stdout + r.stderr);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(m, r.stdout + r.stderr);
    assert.deepEqual(JSON.parse(m[1]), [[true, false, false], 1, 0, 0, 1, 1]);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
