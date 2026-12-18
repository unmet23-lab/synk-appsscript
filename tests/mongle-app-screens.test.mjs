// 미리 서울 화면 자료 시험 (2026-12-10)
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 완료 조건 1 · 2 · 6, 화면 글의 두 언어, 그림과 소리가 실제로 있는지
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COPY, SOUND_TEXT } from '../experiences/mongle-app/copy.mjs';
import { EQ, MORE_SPOT, OTHER, SIGN, SOUND_OF, SPOTS, SPOT_OF } from '../experiences/mongle-app/street.mjs';
import { SOUND_FILES } from '../experiences/mongle-app/sound.mjs';
import { loadAtlasMap, lettersOf, FIRST_DAY } from '../experiences/mongle-app/lib/days.mjs';
import * as P from '../experiences/mongle-app/lib/progress.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../experiences/mongle-app');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
const day = (n) => JSON.parse(read(`days/0${n}.json`));
const DAYS = [1, 2, 3];
// CI의 얕은 체크아웃은 그림과 소리를 내려받지 않는다. 파일을 열지 않고 저장소의 목록(아직 올리지 않은 새 파일까지)으로 있는지만 본다.
const listed = (() => {
  const r = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'assets'], { cwd: APP, encoding: 'utf8' });
  if (r.status === 0 && r.stdout.trim()) return new Set(r.stdout.trim().split('\n').map((x) => x.trim()));
  return new Set(['img', 'voice'].flatMap((d) => fs.readdirSync(path.join(APP, 'assets', d)).map((f) => `assets/${d}/${f}`)));
})();
const shape = (v) => (Array.isArray(v) ? v.map(shape) : typeof v === 'function' ? shape(v(3)) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape(v[k])])) : typeof v);

test('화면 글: 영어와 몽골어가 같은 자리를 모두 채운다', () => {
  assert.deepEqual(shape(COPY.mn), shape(COPY.en));
  assert.deepEqual(Object.keys(SOUND_TEXT.mn).sort(), Object.keys(SOUND_TEXT.en).sort());
  const walk = (v, at) => { if (typeof v === 'string') assert.ok(v.trim(), `${at} 빈 글`); else if (typeof v === 'function') walk(v(3), at); else for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`); };
  walk(COPY, 'COPY');
});

test('화면 글: 재촉 · 끊긴 기록 · 밀린 개수 · 점수를 말하지 않는다', () => {
  const all = JSON.stringify(COPY, (k, v) => (typeof v === 'function' ? v(3) : v));
  assert.doesNotMatch(all, /streak|in a row|overdue|backlog|hurry|score|lives|you missed \w+ days|дараалан|хоцорсон|оноо|яараарай/i);
});

test('읽을 낱말마다 자리 · 소리 · 뜻 · 짝이 되는 소리가 있다', () => {
  for (const n of DAYS) {
    const D = day(n);
    for (const h of [...D.homework.must, ...D.homework.more]) {
      const w = h.word;
      assert.ok(SPOTS[SPOT_OF[w]], `${w} 자리`);
      assert.ok(COPY.en.mean[w] && COPY.mn.mean[w], `${w} 뜻`);
      assert.ok(COPY.en.read[SPOT_OF[w]] && COPY.mn.read[SPOT_OF[w]], `${w} 할 일`);
      const other = OTHER[n][w];
      assert.ok(other && other !== w, `${w} 짝`);
      for (const x of [w, other]) assert.ok(SOUND_FILES[SOUND_OF[x]], `${x} 소리`);
    }
    assert.ok(SPOTS[MORE_SPOT[n]] && COPY.en.read[MORE_SPOT[n]]);
  }
});

test('짝이 되는 소리도 그날까지 배운 글자로만 된다', () => {
  const map = loadAtlasMap();
  const known = new Set();
  for (const n of DAYS) {
    for (const u of FIRST_DAY[n]) known.add(`ko.hangul.${u}`);
    for (const [w, other] of Object.entries(OTHER[n])) for (const x of [w, other]) {
      const { units } = lettersOf(x, map);
      assert.deepEqual(units.filter((u) => !known.has(u)), [], `Day ${n} ${x}`);
    }
  }
});

test('화면이 부르는 그림과 소리 파일이 모두 있다', () => {
  for (const f of Object.values(SOUND_FILES)) assert.ok(listed.has(`assets/voice/${f}`), f);
  const names = new Set(Object.values(SPOTS).map((s) => s.img));
  for (const s of Object.values(SPOTS)) for (const k of [...(s.off ?? []), ...(s.on ?? [])]) names.add(k);
  for (const f of ['app.mjs', 'frames.mjs']) {
    const src = read(f);
    for (const m of src.matchAll(/img\('([\w-]+)'\)/g)) names.add(m[1]);
    for (const m of src.matchAll(/img: \['([\w-]+)', '([\w-]+)'\]/g)) { names.add(m[1]); names.add(m[2]); }
    for (const m of src.matchAll(/(?:pic|img|obj|thing|on|glow): '([\w-]+)'/g)) names.add(m[1]);
  }
  for (const n of ['dayend', 'dayend2', 'dayend3', 'f-noya', 'f-yuzu', 'bloom1', 'bloom2', 'bloom3']) names.add(n);
  const gone = [...names].filter((n) => !listed.has(`assets/img/${n}.webp`));
  assert.deepEqual(gone, []);
});

test('간판 읽기의 불 켜지는 조각은 자리표에 있다', () => {
  for (const s of Object.values(SPOTS)) if (s.sign) {
    const box = s.sign === 'day1' ? SIGN : SIGN[s.sign];
    for (const k of [...s.off, ...s.on]) assert.ok(box[k], k);
  } else for (const p of s.panels) assert.ok(p.l >= 0 && p.t >= 0 && p.l + p.w <= 100 && p.t + p.h <= 100);
  for (const parts of Object.values(EQ)) assert.ok(parts.length >= 3);
});

test('화면 코드는 한글 단계의 진도와 간격을 만지지 않고, 저장 칸은 하나뿐이다', () => {
  for (const f of ['app.mjs', 'frames.mjs', 'rounds.mjs', 'sound.mjs', 'street.mjs', 'copy.mjs']) {
    const src = read(f);
    assert.doesNotMatch(src, /synk\.hangul-stage|hangul-stage\/core|\bSTEPS_DAYS\b/, f);
    assert.doesNotMatch(src, /(?:localStorage|storage)\.setItem\(/, `${f}: 저장은 lib/progress.mjs만 한다`);
  }
});

// ── 이어하기 · 밤 정리 · 튜터 말 기록 ──
const at = (d, h = 10) => Date.UTC(2026, 11, 13 + d, h - 8);
const opt = { offsetMinutes: 480 };
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };

test('숙제를 하다 나가면 그 걸음에서 잇고, 차례를 마치면 자리가 지워진다', () => {
  const s = mem();
  let st = P.setHalfway(P.freshState(), { day: 1, order: 'scene', at: 4 });
  P.saveRecord(s, { state: st, recs: { seq: 0, list: [] } });
  st = P.loadRecord(s).state;
  assert.equal(P.halfwayAt(st, 1, 'scene'), 4);
  assert.equal(P.halfwayAt(st, 1, 'homework'), 0);
  st = P.completeOrder(st, 'scene', at(1), opt).state;
  assert.equal(st.halfway, null);
  assert.throws(() => P.setHalfway(st, { day: 1, order: 'morning', at: 1 }), P.ProgressError);
});

test('Day가 닫힌 뒤에 한 밤 정리도 그 Day에 남고, 남아 있는지 알 수 있다', () => {
  let st = P.freshState();
  st = P.completeOrder(st, 'scene', at(1), opt).state;
  const r = P.completeOrder(st, 'homework', at(1), opt);
  assert.equal(r.closedDay, 1);
  assert.equal(P.progressStatus(r.state, at(1), opt).night, true);
  const after = P.completeOrder(r.state, 'night', at(1, 22), opt);
  assert.equal(after.closedDay, null);
  assert.deepEqual(after.state.done[1], ['scene', 'homework', 'night']);
  assert.equal(P.progressStatus(after.state, at(1, 23), opt).night, false);
  const s = mem();
  P.saveRecord(s, { state: after.state, recs: { seq: 0, list: [] } });
  assert.deepEqual(P.loadRecord(s).state, after.state);
});

test('튜터가 한 말은 줄 번호로 남고, 옛 저장 값에는 빈 칸으로 열린다', () => {
  let st = P.addSaid(P.freshState(), { key: '2026-12-14', reason: 'day.open', id: 'open.k01', rec: 'rec-2026-12-14-1' });
  assert.equal(P.saidToday(st, '2026-12-14', 'day.open').id, 'open.k01');
  assert.equal(P.saidToday(st, '2026-12-15', 'day.open'), null);
  // 같은 날 튜터를 바꾸면 앞 튜터의 줄이 아니라 지금 튜터가 이미 한 줄을 찾는다
  const both = P.addSaid(st, { key: '2026-12-14', reason: 'day.open', id: 'open.m01' });
  assert.equal(P.saidToday(both, '2026-12-14', 'day.open', (s) => s.id.startsWith('open.m')).id, 'open.m01');
  for (let i = 0; i < P.SAID_KEEP + 20; i++) st = P.addSaid(st, { key: '2026-12-15', reason: 'unit.due', id: `x${i}` });
  assert.equal(st.said.length, P.SAID_KEEP);
  const s = mem();
  const { halfway, said, prefs, ...old } = P.freshState();
  s.setItem(P.STORAGE_KEY, JSON.stringify({ schema: P.SCHEMA, progress: old, prefs, recs: { seq: 0, list: [] } }));
  const got = P.loadRecord(s).state;
  assert.deepEqual([got.halfway, got.said, got.day], [null, [], 1]);
});

test('코치를 여는 조건: 이름표(label)는 주지 않거나 함수다. 글자를 주면 엔진의 고르기가 멈춘다. 판의 차례 이름과 체험 표시를 켠다', async () => {
  const { COACH_OPTIONS, SET_VARIANTS } = await import('../experiences/mongle-app/lib/record.mjs');
  assert.ok(COACH_OPTIONS.label === undefined || typeof COACH_OPTIONS.label === 'function');
  assert.equal(COACH_OPTIONS.gameId, 'mongle-app');
  assert.deepEqual([COACH_OPTIONS.setVariants, COACH_OPTIONS.appTag, [...COACH_OPTIONS.banks]], [SET_VARIANTS, true, ['mongle-app']]);
  // 코치는 새 한글 주 화면만 연다. 옛 화면은 엔진을 열지 않고 손님 기록 전체를 비우는 옛 reset()을 부르지 않는다(기록 약속 개정안 5-5, 5-6)
  // 여는 조건은 손님이면 guestOptions(책 이름), 계정이면 accountOptions다. 둘 다 COACH_OPTIONS에서 나온다(계정 잇기 설계 D5, D3)
  const week = read('week.mjs');
  assert.match(week, /Atlas\.coach\(\{ \.\.\.opts, banks: \[\.\.\.COACH_OPTIONS\.banks\], setVariants: \[\.\.\.COACH_OPTIONS\.setVariants\]/);
  assert.match(week, /\? accountOptions\(\{/);
  assert.match(week, /: \{ \.\.\.guestOptions\(book\), host: \{ \.\.\.COACH_OPTIONS\.host, onAccount \} \}/);
  const { guestOptions, accountOptions } = await import('../experiences/mongle-app/lib/record.mjs');
  assert.equal(guestOptions(null), COACH_OPTIONS);
  assert.deepEqual({ ...guestOptions('b1') }, { ...COACH_OPTIONS, book: 'b1' });
  const acct = accountOptions({ account: 'a1', revision: 3, transport: {}, appGen: 0 });
  assert.deepEqual([acct.gameId, acct.appTag, acct.host.account, 'guest' in acct.host], ['mongle-app', true, 'a1', false]);
  assert.doesNotMatch(read('app.mjs'), /atlas\/loader|Atlas\.coach|COACH_OPTIONS|\.reset\(/);
});

test('자판과 화면 읽기: 필수 단계의 누르는 자리는 이름과 자판 누르기를 갖는다', async () => {
  const { jamoOf, pieceName, wordOf } = await import('../experiences/mongle-app/glyphs.mjs');
  assert.deepEqual(jamoOf('꽃'), ['ㄲ', 'ㅗ', 'ㅊ']);
  assert.equal(pieceName('방', [2], 3), 'ㅇ');
  assert.equal(pieceName('빵', [1], 4), 'ㅂ');
  assert.equal(pieceName('가', [0], 3), '가'); // 조각 수가 낱자 수와 다르면 만들 글자로 부른다
  assert.equal(wordOf([['가', '#000'], ['방', '#000']]), '가방');
  const frames = read('frames.mjs');
  for (const want of [/id="gO" role="button" tabindex="0" aria-label/, /id="gw" role="img"/, /pressKey\(bx,/, /pressKey\(pc,/, /pressKey\(box,/, /aria-label="방, /]) assert.match(frames, want);
});

test('그림을 기다리는 동안 앞 화면은 눌리지 않고, 옛 화면의 비우기는 제 저장 칸만 비운다', () => {
  const app = read('app.mjs');
  assert.equal(app.match(/if \(wait\) \{ el\.inert = true;/g)?.length, 2);
  assert.match(app, /async function wipe\(\) \{[\s\S]{0,240}P\.clearPracticeRecords\(storage\)/);
  assert.doesNotMatch(app, /coaching|coach\./);
});

test('계정은 첫 화면을 그린 뒤에 읽고, 판이 올라 다시 잇다 실패하면 계정 모드를 정리한다(카본 화면 B1 · B3)', () => {
  const week = read('week.mjs');
  // 글꼴과 그림보다 먼저 끝난 계정 물음을 첫 화면이 덮지 않는다
  assert.match(week, /\r?\n  home\(\);\r?\n  \/\/ [^\r\n]*\r?\n  opened\.then\(\(\) => startAccount\(\)\)/);
  assert.equal(week.match(/opened\.then\(\(\) => startAccount\(\)\)/g)?.length, 1);
  // 이미 계정으로 선 탭의 실패는 세션 끊김, 로그아웃, 저장 꺼짐으로 정리하고, 끊긴 것이면 지금 업로더를 둔다
  assert.match(week, /if \(acct\) \{\r?\n\s+if \(r\.why === 'auth'\) await lostSession\(\); else if \(r\.why === 'signed-out'\) leaveAccount\(\); else if \(r\.why === 'off'\) await turnOff\(\);\r?\n\s+return;\r?\n\s+\}/);
  assert.doesNotMatch(week, /up\?\.stop\(\); up = null;\r?\n\s+await enterAccount/);
});

test('권유 스위치는 들어가는 길 셋(Day 마침 권유, 첫 화면의 이어서 하기, 설정의 계정에 저장하기)을 모두 막는다(GPT 화면 GA13)', () => {
  const week = read('week.mjs');
  assert.match(week, /if \(!again && A\.INVITE_ON && !acct && locks && C\.inviteDue\(state, day\)/);
  assert.match(week, /const resume = A\.INVITE_ON && !acct && locks && A\.linkedAt\(storage\) != null;/);
  assert.match(week, /: A\.INVITE_ON && locks && !state\.kept \?/);
  assert.equal(week.match(/A\.INVITE_ON/g)?.length, 3, '스위치를 보는 곳은 이 셋뿐이다');
});

test('로그인한 화면의 빠진 길과 겹친 판을 막는다 — 빈 첫 화면의 설정, 안내 중 다른 탭 로그아웃, 지우기 확인, 판 뒤 사진 막기, 내림, 로그아웃 때 확인 닫기, Enter 기본 단추(GPT 화면 GB3 · GB4 · GB6 · GB7 · GB8 · GB11 · GB12)', () => {
  const week = read('week.mjs'), css = read('week.css');
  // GB3: 로그인한 채 진도가 없는 첫 화면에도 설정 단추가 있다(로그아웃 길). 진도가 있는 홈처럼 그때 언어는 설정에서 바꾼다(휴대폰 폭에 셋이 들지 않는다)
  assert.match(week, /\$\{acct \? `<div style="flex:1"><\/div><button class="ic" data-set aria-label="\$\{esc\(t\(\)\.settings\)\}">\$\{ICON\.set\}<\/button>` : `<div class="lang" role="group"/);
  assert.match(week, /\r?\n  const set = \$\('#hud \[data-set\]'\); if \(set\) set\.onclick = settings;/);
  // GB4: 계정을 잇기 전 안내가 떠 있는 동안 다른 탭의 로그아웃을 받으면 그 세션을 지우고 폐기한 뒤 안내를 닫는다
  assert.match(week, /noting = \{ who, handle, run \};/);
  assert.match(week, /if \(!acct && noting\?\.run === run && A\.signedOutBy\(e, noting\.who\.id\)\) \{\r?\n\s+const n = noting; noting = null;\r?\n\s+A\.dropStale\(env, n\.who, n\.handle\)/);
  // GB6: 안내의 「계정에 남은 이 앱 기록 지우기」는 가린 이메일과 함께 한 번 더 묻고, 확인을 눌러야 서버를 비운다
  assert.match(week, /on\('\[data-clear\]', \(\) => \{ if \(busy\) return; sure = true; draw\(\); \}\);/);
  assert.match(week, /on\('\[data-clearyes\]', async \(\) => \{[\s\S]{0,120}A\.clearServerApp\(/);
  assert.doesNotMatch(week, /on\('\[data-clear\]', async/);
  // GB7: 판이 길면 판 안에서 내려 확인 단추에 닿는다
  assert.match(css, /\.page\{[^}]*overflow-y:auto;overscroll-behavior:contain;scroll-padding:calc\(64px \+ var\(--st\)\) 0 calc\(22px \+ var\(--sb\)\)\}/);
  // Fable F1: 비우기 확인을 열면 물음과 단추가 보이는 자리로 판을 밀고, 다시 그려도 보던 자리를 지킨다. 스크롤된 글은 머리 줄의 판 색 띠 밑으로 지나
  // 닫기 단추와 겹치지 않는다(띠는 판과 같은 너비, 머리 줄 높이)
  assert.match(week, /const top = drawn \? \$\('#over \.page'\)\?\.scrollTop \?\? 0 : 0;/);
  assert.match(week, /p\.scrollTop = top;/);
  assert.match(week, /on\('\[data-wipe\]', \(\) => \{\r?\n\s+sure = true; draw\(\);[\s\S]{0,200}yes\?\.scrollIntoView\(\{ block: 'nearest' \}\);/);
  assert.match(week, /\$\('#over'\)\.replaceChildren\(p, cap\);/);
  // 계정 상태표 점검(화면 설계 검토 12-18): 로그아웃이나 저장 끄기로 계정을 놓는 동안에는 판 · 세대 알림이 계정을 다시 잇지 않고, 세션 끊김 알림이
  // 「다시 로그인」으로 덮지 않으며, 두 번째 놓기를 시작하지 않는다
  assert.match(week, /let leaving = null;/);
  for (const [name, call] of [['signOut', 'A\\.logout\\(env, who, handle, u, \\{ settle: settleWith\\(\\) \\}\\)'], ['turnOff', 'A\\.logout\\(env, who, handle, u, \\{ settle: settleWith\\(\\), keep: true \\}\\)']]) {
    assert.match(week, new RegExp(`async function ${name}\\(\\) \\{\\r?\\n  if \\(!acct \\|\\| leaving === acct\\) return;\\r?\\n  const who = acct, handle = link, u = up;\\r?\\n  up = null; leaving = who;[\\s\\S]{0,40}try \\{ await ${call}; \\} catch \\(e\\) \\{ console\\.warn\\(e\\); \\} finally \\{ if \\(leaving === who\\) leaving = null; \\}`), name);
  }
  assert.match(week, /async function lostSession\(\) \{\r?\n  if \(!acct \|\| leaving === acct\) return;/);
  assert.match(week, /function recheckAccount\(\) \{\r?\n  if \(!acct \|\| leaving === acct \|\| rereading\) return rereading;/);
  assert.match(week, /function recheckGen\(\) \{\r?\n  if \(!acct \|\| leaving === acct \|\| regen\) return regen;/);
  // Fable F3: 옮기기가 받은 서버 세대가 이 탭의 세대와 다르면(다른 기기가 비웠다) 그 세대로 먼저 다시 선 뒤 다시 묻는다 — 같은 옛 세대로 되풀이하지 않는다
  assert.match(week, /const again = async \(gist\) => \{\r?\n\s+if \(Number\.isSafeInteger\(gist\?\.gen\) && gist\.gen !== atTurn\) \{\r?\n\s+const who = acct;\r?\n\s+await recheckGen\(\); await Promise\.race\(\[Promise\.resolve\(coaching\)/);
  assert.match(week, /if \(r\.why === 'changed'\) \{ await again\(r\.gist\); return; \}/);
  assert.match(css, /\.pagecap\{position:absolute;left:calc\(-1\*var\(--bleed\)\);right:calc\(-1\*var\(--bleed\)\);top:0;height:calc\(56px \+ var\(--st\)\);background:var\(--bg\);z-index:2;pointer-events:none\}/);
  // GB8: 판이 열린 동안 사진 속 단추는 눌리지도 초점을 받지도 않고, 판을 닫으면 풀린다
  assert.match(week, /\$\('\.photo'\)\.inert = true;\r?\n  return p;/);
  assert.match(week, /\$\('#hud'\)\.classList\.remove\('ink'\);\r?\n  \$\('\.photo'\)\.inert = false;/);
  // GB11: 로그아웃을 누르면 열려 있던 비우기 확인을 닫는다
  assert.match(week, /on\('\[data-signout\]', async \(\) => \{ if \(busy \|\| !acct\) return; busy = true; sure = false; draw\(\);/);
  // GB12: 첫 화면에 이어서 하기가 큰 단추로 서면 Enter가 그것을 누른다
  assert.match(week, /if \(e\.key === 'Enter'\) tap\('#sheet \[data-login\]\.push, #sheet \[data-go\], #over \[data-go\]'\);/);
});
