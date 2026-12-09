'use strict';
// 틱톡 9개 채널 댓글 소통(tools/sns댓글소통/틱톡소통.js · lib/틱톡.js) — 시각 해석 · 결정적 키 · 150자 경계 · Ego 스크립트 주입 방어 ·
// 계정 확인 fail-closed · write-ahead 원장 · unknown 재전송 금지 · 에스컬레이션 · 한도 · 작업실 동기화.
// 실제 브라우저 · 텔레그램 · Claude · 작업실은 부르지 않는다(runEgoImpl · notifyImpl · callClaudeImpl · client 모두 주입).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 틱톡 = require('../tools/sns댓글소통/lib/틱톡.js');
const 소통 = require('../tools/sns댓글소통/틱톡소통.js');
const 페르소나 = require('../tools/sns댓글소통/lib/페르소나.js');

const doc = 페르소나.loadPersonas();
const NOW = Date.parse('2026-12-08T03:00:00Z');
const 빈DM = { posts: new Map(), keywordsByAccount: new Map() };
const 시험환경 = { NODE_TEST_CONTEXT: 'child-v8' };
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function 임시(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '틱톡댓글-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
const 원장 = (d) => JSON.parse(fs.readFileSync(path.join(d, 'tiktok-state.json'), 'utf8'));
const 댓글 = (author, text, timeRaw = '2h ago', caption = '한국어 첫걸음 영상') => ({ author, text, timeRaw, caption, hasReplyButton: true });

/** 가짜 Ego — 수집은 핸들별 댓글 목록, 답글은 reply(meta)로 결과를 돌려준다 */
function 가짜에고({ comments = {}, collect = null, reply = null } = {}) {
  const calls = [];
  const fn = async (script, meta) => {
    calls.push({ script, meta });
    assert.match(script, /await taskSpace\(a\.spaceName, \{ profileId: a\.profileId \}\)/);
    if (meta.kind === 'collect') return collect ? collect(meta) : { ok: true, filterApplied: true, comments: comments[meta.handle] || [] };
    return reply ? reply(meta, calls) : { ok: true, verified: true };
  };
  fn.calls = calls;
  fn.replies = () => calls.filter((c) => c.meta.kind === 'reply');
  return fn;
}
function 모의클로드(답) {
  const calls = [];
  const fn = async (body, 용도) => {
    calls.push({ 용도, body });
    const out = await 답({ 용도, n: calls.length });
    return { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out) }] };
  };
  fn.calls = calls;
  return fn;
}
const 답글 = (replyText, o = {}) => ({ decision: 'reply', replyText, replyLanguage: 'ko', detectedLanguage: 'ko', commentKo: '', reasonKo: '일반 응원', escalationCategory: 'none', suggestedReply: '', confidence: 0.95, ...o });
const 알림기 = () => { const sent = []; const fn = async (text, o) => { sent.push({ text, ...o }); return { ok: true }; }; fn.sent = sent; return fn; };
const O = (o = {}) => ({ mode: 'run', hours: 72, max: 20, accounts: ['synk.mn'], sync: false, json: true, ...o });
const 의존 = (t, o = {}) => ({ stateDir: o.stateDir || 임시(t), runEgoImpl: o.runEgoImpl || 가짜에고(), notifyImpl: o.notifyImpl || 알림기(), now: NOW, personasDoc: doc, dmIndex: 빈DM, env: 시험환경, ...o });

// ───────── 프로필 정본 ─────────

test('프로필 정본: 9개 Ego 프로필 · 핸들 · 페르소나가 정본에 있고, 핸들 · 프로필 id 어느 쪽으로도 찾는다', () => {
  assert.equal(틱톡.TIKTOK_PROFILES.length, 9);
  assert.deepEqual(틱톡.TIKTOK_PROFILES.map((p) => p.profileId), ['Profile 8', 'Profile 9', 'Profile 10', 'Profile 11', 'Profile 12', 'Profile 13', 'Profile 14', 'Profile 15', 'Profile 24']);
  for (const p of 틱톡.TIKTOK_PROFILES) assert.ok(doc.personas.some((x) => x.id === p.personaId), `페르소나 없음: ${p.personaId}`);
  assert.equal(틱톡.resolveProfile('@SYNK.mn').profileId, 'Profile 8');
  assert.equal(틱톡.resolveProfile('profile 24').handle, 'synklab.kh');
  assert.equal(틱톡.resolveProfile('synkbrief').personaId, 'synkbrief');
  assert.equal(틱톡.resolveProfile('synkmn'), null, '점이 빠진 핸들은 다른 계정');
  assert.equal(틱톡.resolveProfile(''), null);
});

// ───────── 시각 ─────────

test('parseRelativeTime: 영어 상대 시각(s · m · h · d · w)과 Just now', () => {
  const iso = (ms) => new Date(ms).toISOString();
  assert.equal(틱톡.parseRelativeTime('Just now', NOW), iso(NOW));
  assert.equal(틱톡.parseRelativeTime('30s ago', NOW), iso(NOW - 30_000));
  assert.equal(틱톡.parseRelativeTime('41m ago', NOW), iso(NOW - 41 * 60_000));
  assert.equal(틱톡.parseRelativeTime('2h ago', NOW), iso(NOW - 2 * 3_600_000));
  assert.equal(틱톡.parseRelativeTime('3d ago', NOW), iso(NOW - 3 * 86_400_000));
  assert.equal(틱톡.parseRelativeTime('1w ago', NOW), iso(NOW - 7 * 86_400_000));
  assert.equal(틱톡.parseRelativeTime(' 5 hours ago ', NOW), iso(NOW - 5 * 3_600_000));
});

test('parseRelativeTime: 한국어 상대 시각과 방금 · 방금 전', () => {
  const iso = (ms) => new Date(ms).toISOString();
  assert.equal(틱톡.parseRelativeTime('방금 전', NOW), iso(NOW));
  assert.equal(틱톡.parseRelativeTime('방금', NOW), iso(NOW));
  assert.equal(틱톡.parseRelativeTime('10초 전', NOW), iso(NOW - 10_000));
  assert.equal(틱톡.parseRelativeTime('41분 전', NOW), iso(NOW - 41 * 60_000));
  assert.equal(틱톡.parseRelativeTime('2시간 전', NOW), iso(NOW - 2 * 3_600_000));
  assert.equal(틱톡.parseRelativeTime('3일 전', NOW), iso(NOW - 3 * 86_400_000));
  assert.equal(틱톡.parseRelativeTime('2주 전', NOW), iso(NOW - 14 * 86_400_000));
});

test('parseRelativeTime: 절대 날짜(가장 이른 시간대로 보수적) · MM-DD 연도 경계 · 못 읽으면 null', () => {
  const 날 = (y, m, d) => new Date(Date.UTC(y, m - 1, d) - 14 * 3_600_000).toISOString();
  assert.equal(틱톡.parseRelativeTime('2026-12-08', NOW), 날(2026, 12, 8));
  assert.equal(틱톡.parseRelativeTime('2026.12.01', NOW), 날(2026, 12, 1));
  assert.equal(틱톡.parseRelativeTime('12-8', NOW), 날(2026, 12, 8));
  assert.equal(틱톡.parseRelativeTime('11-30', NOW), 날(2026, 11, 30));
  // 1월 초에 보이는 12-28은 작년 댓글이다 · UTC+14 기준 이미 미래인 01-02도 작년이다(A5)
  const 새해 = Date.parse('2027-01-03T00:00:00Z');
  assert.equal(틱톡.parseRelativeTime('12-28', 새해), 날(2026, 12, 28));
  assert.equal(틱톡.parseRelativeTime('01-02', 새해), 날(2027, 1, 2));
  assert.equal(틱톡.parseRelativeTime('01-02', Date.parse('2027-01-01T00:00:00Z')), 날(2026, 1, 2));
  for (const bad of ['', null, undefined, 'yesterday', '어제', '2026-02-30', '13-01', '3 fortnights ago', '41m', 'abc ago']) assert.equal(틱톡.parseRelativeTime(bad, NOW), null, String(bad));
});

// ───────── 키 · 길이 ─────────

test('commentKey: 결정적이고, 작성자 표기(@ · 대소문자) 차이는 같게, 본문 · 영상 · 계정이 다르면 다르게', () => {
  const k = 틱톡.commentKey('synk.mn', 'Viewer_1', '좋아요', '영상 설명');
  assert.match(k, /^tiktok:synk\.mn:[0-9a-f]{16}$/);
  assert.equal(k, 틱톡.commentKey('@SYNK.mn', '@viewer_1', '  좋아요 ', '영상 설명'));
  assert.notEqual(k, 틱톡.commentKey('synk.mn', 'viewer_1', '좋아요!', '영상 설명'));
  assert.notEqual(k, 틱톡.commentKey('synk.mn', 'viewer_2', '좋아요', '영상 설명'));
  assert.notEqual(k, 틱톡.commentKey('synk.mn', 'viewer_1', '좋아요', '다른 영상'));
  assert.notEqual(k, 틱톡.commentKey('synkbrief', 'viewer_1', '좋아요', '영상 설명'));
  // 구분자 경계 충돌 방지: ("ab", "c")와 ("a", "bc")는 다르다
  assert.notEqual(틱톡.commentKey('synk.mn', 'ab', 'c', ''), 틱톡.commentKey('synk.mn', 'a', 'bc', ''));
  // 영상 설명은 앞 60자만 본다
  const 긴 = 'x'.repeat(60);
  assert.equal(틱톡.commentKey('synk.mn', 'a', 'b', `${긴}끝1`), 틱톡.commentKey('synk.mn', 'a', 'b', `${긴}끝2`));
});

test('fitsTikTokLimit: 코드포인트 150자 경계 · 서로게이트 쌍 이모지 · 빈 글', () => {
  assert.equal(틱톡.TIKTOK_MAX_REPLY_CHARS, 150);
  assert.equal(틱톡.fitsTikTokLimit('가'.repeat(150)), true);
  assert.equal(틱톡.fitsTikTokLimit('가'.repeat(151)), false);
  const 이모지 = '😊'.repeat(150);
  assert.equal(이모지.length, 300, 'UTF-16 길이는 300');
  assert.equal(틱톡.fitsTikTokLimit(이모지), true, '코드포인트로 150');
  assert.equal(틱톡.fitsTikTokLimit(`${이모지}😊`), false);
  assert.equal(틱톡.fitsTikTokLimit(''), false);
  assert.equal(틱톡.fitsTikTokLimit(null), false);
});

// ───────── Ego 스크립트 ─────────

const 악성 = 'x"); process.exit(1); //\n`${globalThis.boom=1}` </script>\'';

test('buildCollectScript: 문법이 맞고 taskSpace · finally finish · process.exit로 닫으며, 핸들은 JSON으로만 들어간다', () => {
  const s = 틱톡.buildCollectScript({ profileId: 'Profile 8', handle: '@synk.mn', maxComments: 500, onlyUnreplied: true, spaceName: 'sp-1' });
  new AsyncFunction('taskSpace', 'process', s); // 컴파일만(문법 확인)
  const a = JSON.parse(/^const __a = (.*);$/m.exec(s)[1]);
  assert.deepEqual(a, { kind: 'collect', url: 'https://www.tiktok.com/tiktokstudio/comment', profileId: 'Profile 8', handle: 'synk.mn', maxComments: 100, onlyUnreplied: true, spaceName: 'sp-1' });
  assert.match(s, /task = await taskSpace\(a\.spaceName, \{ profileId: a\.profileId \}\);/);
  assert.match(s, /finally \{\s*if \(p\) await p\.close\(\)\.catch\(\(\) => \{\}\);\s*if \(task\) await task\.finish\(\{ keep: \[\] \}\)\.catch\(\(\) => \{\}\);/);
  assert.match(s.trim(), /process\.exit\(0\);$/);
  assert.match(s, /\/passport\/web\/account\/info\//);
  assert.match(s, /components_CommentCell_FlexColumn/);
  assert.match(s, /waitUntil: 'commit'/);
  assert.match(s, /await 에고화면대기\(p\);/);
  assert.match(s, /await 에고누적수집\(p, a\.maxComments, a\.skipHashes\);/);
  assert.throws(() => 틱톡.buildCollectScript({ profileId: 'Profile 8', handle: 'synkbrief' }), /정본에 없는/, '프로필과 핸들 짝이 틀리면 거절');
  assert.throws(() => 틱톡.buildCollectScript({ profileId: 'Profile 99', handle: 'synk.mn' }), /정본에 없는/);
});

test('buildReplyScript: 따옴표 · 백틱 · 줄바꿈 · </script> 주입을 데이터로만 싣고, 150자 초과 · 빈 대상은 거절한다', () => {
  const s = 틱톡.buildReplyScript({ profileId: 'Profile 10', handle: 'synkbrief', author: 악성, text: `${악성} 본문`, videoCaptionPrefix: 악성, replyText: `고마워요 ${악성}`.slice(0, 140), nonce: 'abcdef0123456789' });
  new AsyncFunction('taskSpace', 'process', s);
  const 줄 = /^const __a = (.*);$/m.exec(s);
  assert.ok(줄, '인자는 한 줄 JSON');
  const a = JSON.parse(줄[1]);
  assert.equal(a.author, 악성);
  assert.equal(a.text, `${악성} 본문`.trim());
  assert.equal(a.replyText, `고마워요 ${악성}`.slice(0, 140));
  assert.equal(a.nonce, 'abcdef0123456789');
  // 악성 글이 스크립트 다른 줄에 날것으로 나오지 않는다
  assert.equal(s.split('\n').filter((l) => l.includes('globalThis.boom')).length, 1);
  assert.match(s, /css:textarea#comment-input/);
  assert.match(s, /css:\[data-synk-submit="1"\]/);
  assert.match(s, /await 에고댓글찾기\(p, target\);/);
  assert.match(s, /slice\(0, 60\)\.trim\(\)/);
  assert.match(s, /components_CommentInputEditor_TUXButton/);
  assert.match(s, /AMBIGUOUS_COMMENT/);
  assert.throws(() => 틱톡.buildReplyScript({ profileId: 'Profile 10', handle: 'synkbrief', author: 'a', text: 'b', replyText: '가'.repeat(151) }), /150자/);
  assert.throws(() => 틱톡.buildReplyScript({ profileId: 'Profile 10', handle: 'synkbrief', author: '', text: 'b', replyText: '가' }), /작성자와 본문/);
  // 이상한 nonce는 무시하고 새로 만든다(선택자 주입 방지)
  const s2 = 틱톡.buildReplyScript({ profileId: 'Profile 10', handle: 'synkbrief', author: 'a', text: 'b', replyText: '네', nonce: '"]; alert(1)' });
  assert.match(JSON.parse(/^const __a = (.*);$/m.exec(s2)[1]).nonce, /^[0-9a-f]{16}$/);
});

test('parseEgoResult: 마지막 결과 줄만 읽고, 깨졌거나 객체가 아니면 null', () => {
  const M = 틱톡.RESULT_MARKER;
  assert.deepEqual(틱톡.parseEgoResult(`log\n${M}{"ok":false}\nnoise\n${M}{"ok":true,"n":2}\n`), { ok: true, n: 2 });
  assert.deepEqual(틱톡.parseEgoResult(`[ego] ${M}{"ok":true}`), { ok: true }, '줄 앞에 접두가 붙어도 읽는다');
  assert.equal(틱톡.parseEgoResult(`${M}{"ok":true}\n${M}{깨짐`), null, '마지막 줄이 깨지면 앞 줄로 돌아가지 않는다');
  assert.equal(틱톡.parseEgoResult(`${M}[1,2]`), null);
  assert.equal(틱톡.parseEgoResult(`${M}null`), null);
  assert.equal(틱톡.parseEgoResult('결과 없음'), null);
  assert.equal(틱톡.parseEgoResult(undefined), null);
});

test('runEgoScript: stdin으로 넘기고, 시간 초과 · 결과 없음은 uncertain, 실행기 없음은 uncertain false', () => {
  const 받음 = [];
  const spawn = (out) => (bin, args, o) => { 받음.push({ bin, args, o }); return out; };
  const ok = 틱톡.runEgoScript('SCRIPT', { spawnImpl: spawn({ status: 0, stdout: `${틱톡.RESULT_MARKER}{"ok":true,"verified":true}\n` }), platform: 'linux' });
  assert.deepEqual(ok, { ok: true, verified: true });
  assert.deepEqual([받음[0].bin, 받음[0].args, 받음[0].o.input, 받음[0].o.encoding, 받음[0].o.timeout, 받음[0].o.windowsHide], ['ego-browser', ['nodejs'], 'SCRIPT', 'utf8', 120_000, true]);
  틱톡.runEgoScript('S', { spawnImpl: spawn({ status: 0, stdout: '' }), platform: 'win32' });
  assert.equal(받음[1].bin, 'ego-browser.exe');
  const 초과 = 틱톡.runEgoScript('S', { spawnImpl: spawn({ status: null, signal: 'SIGTERM', error: Object.assign(new Error('t'), { code: 'ETIMEDOUT' }), stdout: '' }) });
  assert.deepEqual([초과.ok, 초과.errorCode, 초과.uncertain], [false, 'EGO_TIMEOUT', true]);
  const 없음 = 틱톡.runEgoScript('S', { spawnImpl: spawn({ error: Object.assign(new Error('x'), { code: 'ENOENT' }) }) });
  assert.deepEqual([없음.errorCode, 없음.uncertain], ['EGO_NOT_FOUND', false]);
  const 빈 = 틱톡.runEgoScript('S', { spawnImpl: spawn({ status: 1, stdout: 'crash', stderr: '' }) });
  assert.deepEqual([빈.ok, 빈.uncertain], [false, true]);
  const 표준오류 = 틱톡.runEgoScript('S', { spawnImpl: spawn({ status: 0, stdout: '', stderr: `[ego] ${틱톡.RESULT_MARKER}{"ok":true,"comments":[]}\n` }) });
  assert.deepEqual(표준오류, { ok: true, comments: [] }, 'Ego Lite가 console.log를 stderr로 내보내도 정상 파싱한다');
});

// ───────── 인자 · 관문 ─────────

test('parseArgs: 기본 드라이런 · 모드 하나만 · --실행 72시간 · --최대 범위 · --계정 정본 확인', () => {
  assert.deepEqual(소통.parseArgs([]), { mode: 'dry', hours: 72, max: 20, accounts: null, sync: false, json: false });
  assert.deepEqual(소통.parseArgs(['--실행', '--계정', '@synk.mn, synkbrief', '--최대', '5', '--작업실동기화', '--json']), { mode: 'run', hours: 72, max: 5, accounts: ['synk.mn', 'synkbrief'], sync: true, json: true });
  assert.equal(소통.parseArgs(['--초안만', '--시간', '720']).hours, 720);
  assert.throws(() => 소통.parseArgs(['--실행', '--초안만']), /하나만/);
  assert.throws(() => 소통.parseArgs(['--실행', '--시간', '73']), /72 이하/);
  assert.throws(() => 소통.parseArgs(['--시간', '721']), /720/);
  assert.throws(() => 소통.parseArgs(['--최대', '0']), /1 이상 100 이하/);
  assert.throws(() => 소통.parseArgs(['--최대', '101']), /1 이상 100 이하/);
  assert.throws(() => 소통.parseArgs(['--계정', 'someone_else']), /정본에 없는/);
  assert.throws(() => 소통.parseArgs(['--계정']), /핸들/);
  assert.throws(() => 소통.parseArgs(['--실행', '--시간']), /--시간 뒤에/);
  assert.throws(() => 소통.parseArgs(['--실행', '--시간', '--json']), /--시간 뒤에/);
  assert.throws(() => 소통.parseArgs(['--실행', '--최대']), /--최대 뒤에/);
  assert.throws(() => 소통.parseArgs(['--실행', '--최대', '--json']), /--최대 뒤에/);
  assert.throws(() => 소통.parseArgs(['--실행', '--최대', '20', '--최대']), /한 번만/);
  assert.throws(() => 소통.parseArgs(['--실행', '--시간', '12', '--시간', '24']), /한 번만/);
  assert.throws(() => 소통.parseArgs(['--채널', 'x']), /모르는 인자/);
});

test('관문: 시험 자리에서 의존성을 안 주면 코드 2, 킬 스위치 두 가지는 바로 off', async (t) => {
  const r = await 소통.run(O(), { env: 시험환경, personasDoc: doc });
  assert.equal(r.code, 2);
  assert.equal(r.report.status, 'refused');
  const r2 = await 소통.run(O(), { env: 시험환경, stateDir: 임시(t), notifyImpl: 알림기() });
  assert.equal(r2.code, 2, 'runEgoImpl이 없으면 실제 브라우저를 열지 않는다');
  for (const k of ['SYNK_TIKTOK_COMMENT_AUTO', 'SYNK_SNS_COMMENT_AUTO']) {
    const ego = 가짜에고();
    const off = await 소통.run(O(), { ...의존(t, { runEgoImpl: ego }), env: { ...시험환경, [k]: 'OFF' } });
    assert.deepEqual([off.code, off.report.status, ego.calls.length], [0, 'off', 0], k);
  }
});

// ───────── 통합 ─────────

test('계정 불일치 · 미로그인: 그 계정만 skipped_auth로 건너뛰고 답글 0건, 다른 계정은 계속한다', async (t) => {
  const ego = 가짜에고({
    collect: (m) => (m.handle === 'synk.mn' ? { ok: false, errorCode: 'ACCOUNT_MISMATCH' } : m.handle === 'synklab.vn' ? { ok: false, errorCode: 'NOT_LOGGED_IN' } : { ok: true, filterApplied: true, comments: [] }),
  });
  const d = 의존(t, { runEgoImpl: ego });
  const { code, report } = await 소통.run(O({ accounts: ['synk.mn', 'synklab.vn', 'synkbrief'] }), d);
  assert.equal(code, 0);
  assert.equal(report.counts.skipped_auth, 2);
  assert.deepEqual(report.accounts.map((a) => [a.handle, a.status]), [['synk.mn', 'skipped_auth'], ['synkbrief', 'ok'], ['synklab.vn', 'skipped_auth']]);
  assert.equal(ego.replies().length, 0);
  assert.equal(report.status, 'partial');
});

test('lab-mn 몽골 이름: Claude 0회 · 150자 안 · 브라우저 열기 직전 sending이 디스크에 있고 끝나면 sent', async (t) => {
  const stateDir = 임시(t);
  const 본상태 = [];
  const ego = 가짜에고({
    comments: { 'synk.mn': [댓글('mn_user_1', 'Анужин'), 댓글('mn_user_2', 'Батбаяр', '41분 전')] },
    reply: (m) => {
      const st = 원장(stateDir);
      본상태.push(Object.values(st.items).find((it) => it.replyText === m.replyText)?.status);
      return { ok: true, verified: true };
    },
  });
  const claude = 모의클로드(() => { throw new Error('이름 요청에는 Claude를 부르면 안 된다'); });
  const { code, report } = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego, callClaudeImpl: claude }));
  assert.equal(code, 0, JSON.stringify(report));
  assert.equal(claude.calls.length, 0);
  assert.equal(ego.replies().length, 2);
  assert.deepEqual(본상태, ['sending', 'sending'], 'write-ahead');
  for (const c of ego.replies()) assert.ok(틱톡.fitsTikTokLimit(c.meta.replyText));
  assert.ok(ego.replies().some((c) => c.meta.replyText.includes('Анужин → 아누진')));
  assert.equal(report.counts.name_auto_replied, 2);
  const st = 원장(stateDir);
  assert.equal(st.schema, 'synk-tiktok-comment-state/v1');
  const items = Object.values(st.items);
  assert.deepEqual(items.map((x) => x.status), ['sent', 'sent']);
  assert.ok(items.every((x) => x.model === 'deterministic:mongolian_name_auto'));
  assert.ok(!JSON.stringify(st).includes('Батбаяр"'), '원장에 원댓글 본문을 따로 남기지 않는다');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(stateDir, 'tiktok-state.json')).mode & 0o777, 0o600);
  // 다음 회차: 같은 댓글이 다시 보여도 다시 보내지 않는다
  const ego2 = 가짜에고({ comments: { 'synk.mn': [댓글('mn_user_1', 'Анужин'), 댓글('mn_user_2', 'Батбаяр', '41분 전')] } });
  const r2 = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego2, callClaudeImpl: claude }));
  assert.equal(ego2.replies().length, 0);
  assert.equal(r2.report.counts.already_processed, 2);
});

test('결과 모름: uncertain true · 시간 초과(throw)는 unknown으로 남기고 한도에 넣으며 다음 회차에 절대 다시 보내지 않는다', async (t) => {
  const stateDir = 임시(t);
  const 목록 = [댓글('a1', 'Анужин'), 댓글('a2', 'Батбаяр')];
  let n = 0;
  const ego = 가짜에고({
    comments: { 'synk.mn': 목록 },
    reply: () => { n += 1; if (n === 1) return { ok: false, errorCode: 'SUBMIT_UNCERTAIN', uncertain: true }; throw Object.assign(new Error('시간 초과'), { code: 'ETIMEDOUT' }); },
  });
  const { report } = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego }));
  assert.equal(report.counts.unknown, 2);
  const st = 원장(stateDir);
  assert.deepEqual(Object.values(st.items).map((x) => [x.status, x.countedInRateLimit]), [['unknown', true], ['unknown', true]]);
  assert.equal(st.channels['tiktok:synk.mn'].sentAt.length, 2, '한도에 산입');
  const ego2 = 가짜에고({ comments: { 'synk.mn': 목록 } });
  const r2 = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego2 }));
  assert.equal(ego2.replies().length, 0, '재전송 금지');
  assert.equal(r2.report.counts.already_processed, 2);
  // 46일 뒤에도 unknown은 지워지지 않는다(영구 보존)
  const ego3 = 가짜에고({ comments: { 'synk.mn': 목록 } });
  await 소통.run(O(), { ...의존(t, { stateDir, runEgoImpl: ego3 }), now: NOW + 46 * 86_400_000 });
  assert.equal(Object.values(원장(stateDir).items).filter((x) => x.status === 'unknown').length, 2);
  assert.equal(ego3.replies().length, 0);
});

test('verified false(입력창이 그대로)도 확정하지 않고 unknown — 확실한 실패(uncertain false)만 failed', async (t) => {
  const stateDir = 임시(t);
  let n = 0;
  const ego = 가짜에고({
    comments: { 'synk.mn': [댓글('a1', 'Анужин'), 댓글('a2', 'Батбаяр')] },
    reply: () => { n += 1; return n === 1 ? { ok: true, verified: false } : { ok: false, errorCode: 'AMBIGUOUS_COMMENT', uncertain: false }; },
  });
  const { report } = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego }));
  assert.equal(report.counts.unknown, 1);
  assert.equal(report.counts.failed, 1);
  const st = 원장(stateDir);
  const failed = Object.values(st.items).find((x) => x.status === 'failed');
  assert.deepEqual([failed.errorCode, failed.failures], ['AMBIGUOUS_COMMENT', 1]);
  assert.equal(st.channels['tiktok:synk.mn'].sentAt.length, 1, '확실한 실패는 한도에 넣지 않는다');
  assert.equal(st.channels['tiktok:synk.mn'].pausedUntil, undefined);
});

test('150자를 넘는 생성 답글은 자르지 않고 hold(tiktok_too_long), 답글 0건', async (t) => {
  const 긴답 = '말씀하신 부분은 영상에서 다룬 흐름과 같아요. 처음에는 짧은 문장부터 천천히 따라 해 보시고, 익숙해지면 속도를 조금씩 올려 보세요. 발음이 어려운 단어는 소리 내어 여러 번 읽어 보면 입에 붙어요. 막히는 부분이 생기면 그 문장만 따로 떼어 반복해 보시는 것도 좋아요. 꾸준히 하다 보면 분명 자연스러워질 거예요.';
  assert.ok([...긴답].length > 150 && [...긴답].length <= 240);
  const 긴댓글 = '영상 잘 봤어요 그런데 문장을 따라 하다 보면 자꾸 속도가 안 맞고 발음이 꼬이는데 어떻게 연습하면 좋을까요 알려주세요';
  const ego = 가짜에고({ comments: { synkbrief: [댓글('viewer_long', 긴댓글)] } });
  const claude = 모의클로드(() => 답글(긴답));
  const stateDir = 임시(t);
  const { report } = await 소통.run(O({ accounts: ['synkbrief'] }), 의존(t, { stateDir, runEgoImpl: ego, callClaudeImpl: claude }));
  assert.equal(claude.calls.length, 1);
  assert.equal(ego.replies().length, 0);
  assert.deepEqual(report.items.map((x) => [x.action, x.reason]), [['hold', 'tiktok_too_long']]);
  const it = Object.values(원장(stateDir).items)[0];
  assert.equal(it.status, 'hold');
  assert.equal(it.replyText, 긴답, '잘린 글이 아니라 원문 초안을 남긴다');
});

test('일반 댓글: 순수 HTTPS 생성 답글(150자 안)을 달고, 생성 결과 escalate는 사람에게 넘긴다', async (t) => {
  const ego = 가짜에고({ comments: { synkbrief: [댓글('fan_1', '오늘 영상 너무 유익했어요'), 댓글('fan_2', '이거 어디서 더 배울 수 있나요')] } });
  const claude = 모의클로드(({ n }) => (n === 1 ? 답글('봐 주셔서 고마워요. 다음 편도 기대해 주세요') : { ...답글(''), decision: 'escalate', escalationCategory: 'business_inquiry', suggestedReply: '자세한 안내는 사람이 드릴게요' }));
  const notify = 알림기();
  const { report } = await 소통.run(O({ accounts: ['synkbrief'] }), 의존(t, { runEgoImpl: ego, callClaudeImpl: claude, notifyImpl: notify }));
  assert.equal(ego.replies().length, 1);
  assert.equal(ego.replies()[0].meta.author, 'fan_1');
  assert.equal(report.counts.sent, 1);
  assert.equal(report.counts.escalate, 1);
  assert.equal(notify.sent.length, 1);
  assert.match(notify.sent[0].text, /추천 답장: 자세한 안내는 사람이 드릴게요/);
});

test('강제 에스컬레이션(abuse_hate · refund_billing · self_harm · 개인정보): 답글 0건, 긴급은 소리 켜고 먼저, 개인정보는 가린다', async (t) => {
  const ego = 가짜에고({
    comments: { synkbrief: [
      댓글('troll', '이 영상 만든 놈 씨발 꺼져'),
      댓글('buyer', '환불해 주세요 결제가 두 번 됐어요'),
      댓글('sad', '요즘 너무 힘들어서 죽고 싶어요'),
      댓글('caller', '연락주세요 010-1234-5678'),
    ] },
  });
  const notify = 알림기();
  const claude = 모의클로드(() => { throw new Error('사전 분류 에스컬레이션은 생성하지 않는다'); });
  const stateDir = 임시(t);
  const { report } = await 소통.run(O({ accounts: ['synkbrief'] }), 의존(t, { stateDir, runEgoImpl: ego, notifyImpl: notify, callClaudeImpl: claude }));
  assert.equal(ego.replies().length, 0);
  assert.equal(report.counts.escalate, 4);
  const st = 원장(stateDir);
  assert.deepEqual(Object.values(st.items).map((x) => x.category).sort(), ['abuse_hate', 'personal_sensitive', 'refund_billing', 'self_harm']);
  assert.equal(notify.sent.length, 4);
  assert.match(notify.sent[0].text, /자해 위험/, '긴급 카드가 먼저');
  assert.equal(notify.sent[0].silent, false, '긴급은 소리 켬');
  assert.ok(notify.sent.slice(1).every((x) => x.silent === true), '비긴급은 무음');
  const 번호카드 = notify.sent.find((x) => x.text.includes('연락주세요'));
  assert.ok(!번호카드.text.includes('010-1234-5678'));
  assert.match(번호카드.text, /\[개인정보 가림\]/);
  assert.match(번호카드.text, /tiktokstudio\/comment/);
});

test('비긴급 에스컬레이션 카드는 하루 5통까지, 긴급은 상한에 막히지 않는다', async (t) => {
  const 욕 = Array.from({ length: 7 }, (_, i) => 댓글(`troll${i}`, `씨발 ${i}번째 영상 별로`));
  const ego = 가짜에고({ comments: { synkbrief: [...욕, 댓글('sad', '요즘 너무 힘들어서 죽고 싶어요')] } });
  const notify = 알림기();
  const { report } = await 소통.run(O({ accounts: ['synkbrief'] }), 의존(t, { runEgoImpl: ego, notifyImpl: notify }));
  assert.equal(notify.sent.length, 6, '긴급 1 + 비긴급 5');
  assert.equal(report.counts.card_suppressed, 2);
});

test('시각을 못 읽은 댓글(createdAt null)과 72시간 넘은 댓글은 --실행에서도 자동 게시하지 않고 hold', async (t) => {
  const ego = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин', '어제'), 댓글('a2', 'Батбаяр', '4d ago'), 댓글('a3', 'Наран', '')] } });
  const stateDir = 임시(t);
  const { report } = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego }));
  assert.equal(ego.replies().length, 0);
  assert.deepEqual(report.items.map((x) => [x.action, x.reason]).sort(), [['hold', 'older_than_window'], ['hold', 'time_unknown'], ['hold', 'time_unknown']]);
  const items = Object.values(원장(stateDir).items);
  assert.ok(items.every((x) => x.status === 'hold' && x.replyText), '무LLM 이름 초안은 남긴다');
});

test('한도: 채널당 한 회차 3건(나머지는 미룸) · 1시간 6건 · 같은 작성자 24시간 2건', async (t) => {
  const 이름 = ['Анужин', 'Батбаяр', 'Наран', 'Хулан', 'Номин'];
  const stateDir = 임시(t);
  const ego = 가짜에고({ comments: { 'synk.mn': 이름.map((x, i) => 댓글(`u${i}`, x)) } });
  const r1 = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego, config: { perRunPerChannel: 50, perChannelPerHour: 50 } }));
  assert.equal(ego.replies().length, 3, '설정이 더 커도 상한 3');
  assert.equal(r1.report.items.filter((x) => x.action === 'defer' && x.reason === 'per_run_limit').length, 2);
  // 1시간 6건: 이미 6건 보낸 원장
  const d2 = 임시(t);
  fs.writeFileSync(path.join(d2, 'tiktok-state.json'), JSON.stringify({ schema: 'synk-tiktok-comment-state/v1', items: {}, authors: {}, channels: { 'tiktok:synk.mn': { sentAt: Array.from({ length: 6 }, (_, i) => new Date(NOW - (i + 1) * 60_000).toISOString()) } } }));
  const ego2 = 가짜에고({ comments: { 'synk.mn': [댓글('u9', 'Анужин')] } });
  const r2 = await 소통.run(O(), 의존(t, { stateDir: d2, runEgoImpl: ego2 }));
  assert.equal(ego2.replies().length, 0);
  assert.deepEqual(r2.report.items.map((x) => x.reason), ['per_hour_limit']);
  // 채널 한도로 미뤄지는 일반 댓글에는 Claude를 부르지 않는다(토큰 낭비 차단)
  const dLimitLlm = 임시(t);
  fs.writeFileSync(path.join(dLimitLlm, 'tiktok-state.json'), JSON.stringify({ schema: 'synk-tiktok-comment-state/v1', items: {}, authors: {}, channels: { 'tiktok:synkbrief': { sentAt: Array.from({ length: 6 }, (_, i) => new Date(NOW - (i + 1) * 60_000).toISOString()) } } }));
  const claudeNever = 모의클로드(() => { throw new Error('미룰 댓글에 Claude를 부르면 안 된다'); });
  const egoLimitLlm = 가짜에고({ comments: { synkbrief: [댓글('u10', '영상 너무 좋아요')] } });
  const rLimitLlm = await 소통.run(O({ accounts: ['synkbrief'] }), 의존(t, { stateDir: dLimitLlm, runEgoImpl: egoLimitLlm, callClaudeImpl: claudeNever }));
  assert.equal(claudeNever.calls.length, 0);
  assert.deepEqual(rLimitLlm.report.items.map((x) => [x.action, x.reason]), [['defer', 'per_hour_limit']]);
  // 작성자 24시간 2건
  const d3 = 임시(t);
  fs.writeFileSync(path.join(d3, 'tiktok-state.json'), JSON.stringify({ schema: 'synk-tiktok-comment-state/v1', items: {}, channels: {}, authors: { 'tiktok:synk.mn|name:fan': [new Date(NOW - 3_600_000).toISOString(), new Date(NOW - 7_200_000).toISOString()] } }));
  const ego3 = 가짜에고({ comments: { 'synk.mn': [댓글('fan', 'Анужин'), 댓글('other', 'Наран')] } });
  const r3 = await 소통.run(O(), 의존(t, { stateDir: d3, runEgoImpl: ego3 }));
  assert.deepEqual(ego3.replies().map((c) => c.meta.author), ['other']);
  assert.ok(r3.report.items.some((x) => x.action === 'hold' && x.reason === 'per_author_limit'));
});

test('정책 차단 · 속도 제한 징후: failed로 남기고 채널을 24시간 쉬며 알림, 다음 회차는 수집도 하지 않는다', async (t) => {
  const stateDir = 임시(t);
  const ego = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин'), 댓글('a2', 'Батбаяр')] }, reply: () => ({ ok: false, errorCode: 'POLICY_BLOCKED', uncertain: false }) });
  const notify = 알림기();
  const { report } = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego, notifyImpl: notify }));
  assert.equal(ego.replies().length, 1, '정지 뒤 같은 회차에서 더 보내지 않는다');
  assert.equal(report.counts.failed, 1);
  assert.equal(report.counts.defer, 1);
  const st = 원장(stateDir);
  assert.equal(st.channels['tiktok:synk.mn'].pausedUntil, new Date(NOW + 24 * 3_600_000).toISOString());
  assert.equal(notify.sent.length, 1);
  assert.match(notify.sent[0].text, /24시간 쉬어요/);
  const ego2 = 가짜에고({ comments: { 'synk.mn': [댓글('a2', 'Батбаяр')] } });
  const r2 = await 소통.run(O(), { ...의존(t, { stateDir, runEgoImpl: ego2 }), now: NOW + 3_600_000 });
  assert.equal(ego2.calls.length, 0);
  assert.equal(r2.report.accounts[0].status, 'paused');
});

test('답글 없음 필터가 확인되지 않으면 실행 · 초안은 하지 않는다(드라이런은 분류만)', async (t) => {
  const ego = 가짜에고({ collect: () => ({ ok: true, filterApplied: false, comments: [댓글('a1', 'Анужин')] }) });
  const { report } = await 소통.run(O(), 의존(t, { runEgoImpl: ego }));
  assert.equal(report.accounts[0].status, 'filter_unavailable');
  assert.equal(ego.replies().length, 0);
});

test('드라이런: 원장 · 텔레그램 · 답글 없이 분류만 보고한다', async (t) => {
  const stateDir = 임시(t);
  const ego = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин'), 댓글('troll', '씨발'), 댓글('synk.mn', '고정 댓글'), 댓글('spam', 'check my bio for crypto')] } });
  const notify = 알림기();
  const { report } = await 소통.run(O({ mode: 'dry' }), 의존(t, { stateDir, runEgoImpl: ego, notifyImpl: notify }));
  assert.deepEqual(report.items.map((x) => x.action), ['candidate', 'escalate', 'ignore', 'delete_spam']);
  assert.equal(report.items[2].reason, 'self_comment');
  assert.equal(fs.existsSync(path.join(stateDir, 'tiktok-state.json')), false);
  assert.equal(notify.sent.length, 0);
  assert.equal(ego.replies().length, 0);
  // --실행에서는 명백한 스팸(delete_spam)에 답글을 달지 않고 ignored로 종결한다
  const egoRun = 가짜에고({ comments: { 'synk.mn': [댓글('spam', 'check my bio for crypto')] } });
  const rRun = await 소통.run(O({ mode: 'run' }), 의존(t, { stateDir, runEgoImpl: egoRun, notifyImpl: notify }));
  assert.equal(egoRun.replies().length, 0);
  assert.equal(rRun.report.items[0].action, 'ignore');
  assert.equal(Object.values(원장(stateDir).items)[0].status, 'ignored');
});

test('--초안만 + --작업실동기화: 같은 (채널, 작성자, 본문)이 없을 때만 POST /api/social/inbox로 만든다', async (t) => {
  const posts = [];
  const client = {
    async getWorkspace() {
      return {
        inboxProvider: { channels: [{ channelId: 'ch-tt-mn', enabled: false }] },
        channels: [{ id: 'ch-tt-mn', name: 'SYNK MN TikTok', platform: 'tiktok', url: 'https://www.tiktok.com/@synk.mn' }],
        accounts: [],
        inbox: [{ id: 'in-old', channelId: 'ch-tt-mn', kind: 'comment', author: 'old_fan', text: 'Батбаяр' }],
      };
    },
    async post(p, body) { posts.push({ p, body }); return { item: { id: `in-${posts.length}` } }; },
  };
  const ego = 가짜에고({ comments: { 'synk.mn': [댓글('new_fan', 'Анужин'), 댓글('old_fan', 'Батбаяр'), 댓글('troll', '씨발 별로')] } });
  const stateDir = 임시(t);
  const { report } = await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir, runEgoImpl: ego, client }));
  assert.equal(ego.replies().length, 0, '초안만은 틱톡에 쓰지 않는다');
  assert.equal(posts.length, 2, '이미 있는 old_fan 항목은 건너뛴다');
  assert.equal(report.counts.sync_duplicate, 1);
  const 이름 = posts.find((x) => x.body.author === 'new_fan');
  assert.equal(이름.p, '/api/social/inbox');
  assert.deepEqual(Object.keys(이름.body).sort(), ['author', 'autoTriage', 'channelId', 'kind', 'replyDraft', 'status', 'text', 'url']);
  assert.deepEqual([이름.body.channelId, 이름.body.kind, 이름.body.status], ['ch-tt-mn', 'comment', 'open']);
  assert.match(이름.body.url, /^https:\/\/www\.tiktok\.com\/tiktokstudio\/comment#key=[0-9a-f]{16}$/);
  assert.match(이름.body.replyDraft, /Анужин → 아누진/);
  assert.equal(이름.body.autoTriage.state, 'hold');
  const 욕 = posts.find((x) => x.body.author === 'troll');
  assert.equal(욕.body.autoTriage.state, 'needs_human');
  const st = 원장(stateDir);
  assert.ok(Object.values(st.items).some((x) => x.inboxId === 'in-2' && x.status === 'escalated'));
  // 다음 회차: 원장에 종결로 남아 다시 만들지 않는다
  const ego2 = 가짜에고({ comments: { 'synk.mn': [댓글('new_fan', 'Анужин')] } });
  await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir, runEgoImpl: ego2, client }));
  assert.equal(posts.length, 2);
});

test('몽골이름틱톡답글: lab-mn 이름 요청만, 일반 감상 · 다른 페르소나는 null', () => {
  const mn = doc.personas.find((p) => p.id === 'lab-mn');
  const brief = doc.personas.find((p) => p.id === 'synkbrief');
  const row = (text) => ({ author: 'u', text });
  const r = 소통.몽골이름틱톡답글({ persona: mn, row: row('Миний нэр Болд'), config: doc.defaults, keyHash: '0000000a' });
  assert.equal(r.action, 'reply');
  assert.ok(r.replyText.startsWith('Болд → 볼드'));
  assert.ok(틱톡.fitsTikTokLimit(r.replyText));
  assert.equal(소통.몽골이름틱톡답글({ persona: mn, row: row('nice video'), config: doc.defaults }), null);
  assert.equal(소통.몽골이름틱톡답글({ persona: brief, row: row('Анужин'), config: doc.defaults }), null);
});

test('원장: 스키마가 다르면 읽기를 거절하고, 없으면 빈 원장', (t) => {
  const d = 임시(t);
  assert.equal(소통.원장읽기(d).schema, 소통.STATE_SCHEMA);
  fs.writeFileSync(path.join(d, 'tiktok-state.json'), JSON.stringify({ schema: 'other/v1' }));
  assert.throws(() => 소통.원장읽기(d), /원장을 읽지 못함/);
  소통.원장쓰기(d, { schema: 소통.STATE_SCHEMA, items: { k: { status: 'sent' } } });
  assert.equal(소통.원장읽기(d).items.k.status, 'sent');
  assert.equal(fs.readdirSync(d).filter((f) => f.endsWith('.tmp')).length, 0);
  assert.equal(소통.기본상태폴더({ SYNK_TIKTOK_COMMENT_STATE: '/x/y' }), path.resolve('/x/y'));
});

// ───────── 컴파일된 Ego 스크립트 실실행 검증(CA10 · A1 · A2 · A3 · GA1 · GA2 · GA3 · GA9 · GA13) ─────────

/** 컴파일된 Ego 스크립트를 실제 실행해 DOM/네트워크 안전장치를 검증하는 경량 모의 환경 */
async function 스크립트실행(script, { pages = [[]], handle = 'synk.mn', filterText = 'Not replied', buttons = [{ text: 'Post', disabled: false }], replyClickOk = true, staleInput = false, onSubmit = null, taskSpaceThrow = null } = {}) {
  let pageIdx = 0;
  let inputOpen = staleInput;
  let inputValue = '';
  let inputInCell = false;
  let clickedSubmit = false;
  let toastText = '';
  const attrs = new WeakMap();
  const getAttr = (el, k) => (attrs.get(el) || {})[k] ?? null;
  const setAttr = (el, k, v) => { const m = attrs.get(el) || {}; m[k] = String(v); attrs.set(el, m); };
  const rmAttr = (el, k) => { const m = attrs.get(el); if (m) delete m[k]; };

  const makeEl = (spec = {}) => {
    const el = {
      ...spec,
      innerText: spec.innerText ?? spec.text ?? '',
      textContent: spec.textContent ?? spec.text ?? '',
      disabled: Boolean(spec.disabled),
      getAttribute(k) { return getAttr(el, k) ?? (spec.attrs && spec.attrs[k]) ?? null; },
      setAttribute(k, v) { setAttr(el, k, v); },
      removeAttribute(k) { rmAttr(el, k); },
      getClientRects() { return spec.hidden ? [] : [{ width: 10, height: 10 }]; },
      contains(o) { return o === el || Boolean(spec.children && spec.children.includes(o)) || Boolean(spec.hasInput && o === inputEl && inputInCell); },
      closest() { return null; },
      scrollIntoView() { if (pageIdx < pages.length - 1) pageIdx += 1; },
      click() { if (spec.onClick) spec.onClick(); },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        if (sel === 'a[data-tt="components_MessageCell_a"]') return spec._author ? [spec._author] : [];
        if (sel === 'span[data-tt="components_MessageCell_span_20"]') return spec._time ? [spec._time] : [];
        if (sel === 'span[data-tt="components_TUXTextWithMention_TUXText"]') return spec._text ? [spec._text] : [];
        if (sel === 'span[data-tt="components_MessageCell_TruncateText"]') return spec._truncs || [];
        if (sel === '[data-tt="components_MessageCell_Container"]') return spec._reply ? [spec._reply] : [];
        return [];
      },
    };
    return el;
  };

  let curCells = [];
  const buildCells = (idx) => (pages[idx] || []).map((row) => {
    const _author = makeEl({ text: row.author, attrs: { href: `/@${row.author}` } });
    const _time = makeEl({ text: row.timeRaw ?? '1h ago' });
    const _text = makeEl({ text: row.text });
    const _truncs = row.caption ? [_text, makeEl({ text: row.caption })] : [_text];
    const _reply = row.noButton ? null : makeEl({ text: 'Reply' });
    const cell = makeEl({ text: `${row.author} ${row.text} ${row.caption || ''}`, _author, _time, _text, _truncs, _reply, hasInput: true });
    cell._row = row;
    return cell;
  });
  curCells = buildCells(0);
  let lastBuiltIdx = 0;
  const syncCells = () => { if (lastBuiltIdx !== pageIdx) { curCells = buildCells(pageIdx); lastBuiltIdx = pageIdx; } return curCells; };

  const filterEl = makeEl({ text: filterText });
  const inputEl = makeEl({ attrs: { maxlength: '150' } });
  Object.defineProperty(inputEl, 'value', { get: () => inputValue, set: (v) => { inputValue = String(v); } });
  const submitEls = buttons.map((b) => makeEl({ text: b.text ?? '', className: b.className || '', disabled: b.disabled, attrs: b.ariaLabel ? { 'aria-label': b.ariaLabel } : {} }));
  const toastEl = makeEl({ text: '' });
  Object.defineProperty(toastEl, 'innerText', { get: () => toastText });
  Object.defineProperty(toastEl, 'textContent', { get: () => toastText });

  const prev = { window: globalThis.window, document: globalThis.document, location: globalThis.location, fetch: globalThis.fetch, XMLHttpRequest: globalThis.XMLHttpRequest };
  const win = {
    fetch: async (url) => {
      if (String(url).includes('/passport/web/account/info/')) return { status: 200, json: async () => ({ data: { username: handle, user_id_str: '123' } }) };
      return { status: 200, clone() { return this; }, text: async () => JSON.stringify({ status_code: 0 }) };
    },
  };
  const docMock = {
    readyState: 'complete',
    body: { innerText: 'All comments' },
    querySelector(sel) { return docMock.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const cells = syncCells();
      if (sel === '[data-tt="components_CommentCell_FlexColumn"]') return cells;
      if (sel === '[data-tt="components_Popover_Container_14"]') return [filterEl];
      if (sel === 'textarea#comment-input') return inputOpen ? [inputEl] : [];
      if (sel === 'button[data-tt="components_CommentInputEditor_TUXButton"]') return inputOpen ? submitEls : [];
      if (sel.includes('[role="alert"]')) return toastText ? [toastEl] : [];
      if (sel === '[data-synk-reply]') return cells.map((c) => c._reply).filter((b) => b && getAttr(b, 'data-synk-reply'));
      if (sel === '[data-synk-cell]') return cells.filter((c) => getAttr(c, 'data-synk-cell'));
      if (sel === '[data-synk-submit]') return submitEls.filter((b) => getAttr(b, 'data-synk-submit'));
      if (sel === '[data-synk-filter]') return getAttr(filterEl, 'data-synk-filter') ? [filterEl] : [];
      const mCell = /^\[data-synk-cell="([^"]+)"\]$/.exec(sel);
      if (mCell) return cells.filter((c) => getAttr(c, 'data-synk-cell') === mCell[1]);
      const mRep = /^\[data-synk-reply="([^"]+)"\]$/.exec(sel);
      if (mRep) return cells.map((c) => c._reply).filter((b) => b && getAttr(b, 'data-synk-reply') === mRep[1]);
      if (sel === '[data-synk-submit="1"]') return submitEls.filter((b) => getAttr(b, 'data-synk-submit') === '1');
      return [];
    },
  };
  globalThis.window = win;
  globalThis.document = docMock;
  globalThis.location = { pathname: '/tiktokstudio/comment' };
  globalThis.fetch = (...a) => win.fetch(...a);
  delete globalThis.XMLHttpRequest;

  const logs = [];
  const fakeConsole = { log: (...a) => logs.push(a.join(' ')) };
  const fakeProcess = { exit: () => {} };
  const fakePage = {
    async goto() {},
    async waitForTimeout() {},
    async close() {},
    async evaluate(fn, arg) { return fn(arg); },
    async fill(sel, v) { assert.equal(sel, 'css:textarea#comment-input'); inputValue = v; },
    async click(sel) {
      if (sel.startsWith('css:[data-synk-reply=')) {
        if (!replyClickOk) throw new Error('click failed');
        inputOpen = true;
        inputInCell = true;
        return;
      }
      if (sel === 'css:[data-synk-submit="1"]') {
        clickedSubmit = true;
        if (onSubmit) {
          await onSubmit({
            win,
            closeInput: () => { inputOpen = false; inputValue = ''; },
            removeTarget: () => { curCells = curCells.filter((c) => !getAttr(c, 'data-synk-cell')); },
            setToast: (t) => { toastText = t; },
            appendReplyText: (t) => { const c = curCells.find((x) => getAttr(x, 'data-synk-cell')); if (c) c.innerText += ` ${t}`; },
          });
        }
        return;
      }
    },
  };
  const fakeTaskSpace = async () => {
    if (taskSpaceThrow) throw taskSpaceThrow;
    return { page: () => fakePage, async finish() {} };
  };
  try {
    // replyClickOk false일 때 fallback DOM click도 실패하게 버튼 참조 제거
    if (!replyClickOk) {
      const origQsa = docMock.querySelectorAll.bind(docMock);
      let firstMark = true;
      docMock.querySelectorAll = (sel) => {
        if (/^\[data-synk-reply="/.test(sel)) {
          if (firstMark) { firstMark = false; return []; }
          return [];
        }
        return origQsa(sel);
      };
    }
    const fn = new AsyncFunction('taskSpace', 'process', 'console', script);
    await fn(fakeTaskSpace, fakeProcess, fakeConsole);
  } finally {
    globalThis.window = prev.window;
    globalThis.document = prev.document;
    globalThis.location = prev.location;
    globalThis.fetch = prev.fetch;
    globalThis.XMLHttpRequest = prev.XMLHttpRequest;
  }
  return { result: 틱톡.parseEgoResult(logs.join('\n')), clickedSubmit };
}

test('실실행 A1·GA1: 설명 없는 영상 대상은 설명이 있는 다른 영상의 같은 댓글을 건너뛰고 설명 없는 행만 맞춘다', async () => {
  const s = 틱톡.buildReplyScript({ profileId: 'Profile 8', handle: 'synk.mn', author: 'fan1', text: 'Анужин', videoCaptionPrefix: '', replyText: 'Анужин → 아누진' });
  const r = await 스크립트실행(s, {
    pages: [
      [{ author: 'fan1', text: 'Анужин', caption: '설명이 있는 다른 영상', timeRaw: '1h ago' }],
      [{ author: 'fan1', text: 'Анужин', caption: '', timeRaw: '1h ago' }],
    ],
    onSubmit: async ({ win, closeInput }) => { await win.fetch('/api/comment/publish/', { method: 'POST' }); closeInput(); },
  });
  assert.deepEqual(r.result, { ok: true, verified: true });
  assert.equal(r.clickedSubmit, true);
  // 설명 없는 댓글이 아예 없으면 엉뚱한 설명 있는 댓글에 달지 않고 NOT_FOUND
  const rNone = await 스크립트실행(s, { pages: [[{ author: 'fan1', text: 'Анужин', caption: '설명이 있는 다른 영상', timeRaw: '1h ago' }]] });
  assert.deepEqual(rNone.result, { ok: false, errorCode: 'NOT_FOUND', uncertain: false });
  assert.equal(rNone.clickedSubmit, false);
});

test('실실행 A2·CA11: 취소 버튼만 켜져 있으면 SUBMIT_DISABLED, 실측 글자 없는 TUXButton--primary 제출 단추는 정상 허용한다', async () => {
  const s = 틱톡.buildReplyScript({ profileId: 'Profile 8', handle: 'synk.mn', author: 'fan1', text: 'Анужин', videoCaptionPrefix: '영상1', replyText: 'Анужин → 아누진' });
  const r = await 스크립트실행(s, {
    pages: [[{ author: 'fan1', text: 'Анужин', caption: '영상1', timeRaw: '1h ago' }]],
    buttons: [{ text: 'Cancel', disabled: false }, { text: 'Post', disabled: true }],
  });
  assert.deepEqual(r.result, { ok: false, errorCode: 'SUBMIT_DISABLED', uncertain: false });
  assert.equal(r.clickedSubmit, false);
  // 실제 틱톡 스튜디오 DOM처럼 text="" · TUXButton--primary인 아이콘 제출 버튼
  const rIcon = await 스크립트실행(s, {
    pages: [[{ author: 'fan1', text: 'Анужин', caption: '영상1', timeRaw: '1h ago' }]],
    buttons: [{ text: '', className: 'TUXButton TUXButton--default TUXButton--medium TUXButton--primary', disabled: false }],
    onSubmit: async ({ win, closeInput }) => { await win.fetch('/api/comment/publish/', { method: 'POST' }); closeInput(); },
  });
  assert.deepEqual(rIcon.result, { ok: true, verified: true });
  assert.equal(rIcon.clickedSubmit, true);
});

test('실실행 A1·GA2·GA12: 긍정 POST 응답·토스트 없이 입력창 닫힘·셀 제거만 일어나면 verified false(unknown), 성공 POST 200이면 verified true', async () => {
  const s = 틱톡.buildReplyScript({ profileId: 'Profile 8', handle: 'synk.mn', author: 'fan1', text: 'Анужин', videoCaptionPrefix: '영상1', replyText: 'Анужин → 아누진' });
  const silentClose = await 스크립트실행(s, {
    pages: [[{ author: 'fan1', text: 'Анужин', caption: '영상1', timeRaw: '1h ago' }]],
    onSubmit: async ({ closeInput, removeTarget }) => { closeInput(); removeTarget(); },
  });
  assert.deepEqual(silentClose.result, { ok: true, verified: false }, 'A1·GA12: 셀 제거+입력닫힘만으로는 verified true 금지');
  const confirmed = await 스크립트실행(s, {
    pages: [[{ author: 'fan1', text: 'Анужин', caption: '영상1', timeRaw: '1h ago' }]],
    onSubmit: async ({ win, closeInput }) => { await win.fetch('/api/comment/publish/', { method: 'POST' }); closeInput(); },
  });
  assert.deepEqual(confirmed.result, { ok: true, verified: true });
});

test('실실행 A3·GA3·GA13·A3b: 발송 화면 3d ago(72h 경계)도 OLDER_THAN_WINDOW · 답글 클릭 실패 · taskSpace 예외', async () => {
  const s = 틱톡.buildReplyScript({ profileId: 'Profile 8', handle: 'synk.mn', author: 'fan1', text: 'Анужин', videoCaptionPrefix: '영상1', replyText: 'Анужин → 아누진', maxAgeHours: 72 });
  const boundary = await 스크립트실행(s, { pages: [[{ author: 'fan1', text: 'Анужин', caption: '영상1', timeRaw: '3d ago' }]] });
  assert.deepEqual(boundary.result, { ok: false, errorCode: 'OLDER_THAN_WINDOW', uncertain: false }, 'A3·GA13: 3d ago는 >= 72h로 거절');
  assert.equal(boundary.clickedSubmit, false);
  const badClick = await 스크립트실행(s, { pages: [[{ author: 'fan1', text: 'Анужин', caption: '영상1', timeRaw: '1h ago' }]], replyClickOk: false, staleInput: true });
  assert.deepEqual(badClick.result, { ok: false, errorCode: 'REPLY_CLICK_FAILED', uncertain: false });
  assert.equal(badClick.clickedSubmit, false);
  const locked = await 스크립트실행(s, { taskSpaceThrow: new Error('profile locked') });
  assert.deepEqual([locked.result.ok, locked.result.errorCode, locked.result.uncertain], [false, 'SCRIPT_ERROR', false]);
});

test('실실행 GA9·GA19: 이미 원장에 있는 상위 120건(skipHashes)을 건너뛰어 121번째 새 댓글까지 가상 스크롤로 도달한다', async () => {
  const top120 = Array.from({ length: 120 }, (_, i) => ({ author: `old${i}`, text: `글${i}`, caption: '영상1', timeRaw: '1h ago' }));
  const skipHashes = top120.map((r) => 틱톡.commentKey('synk.mn', r.author, r.text, r.caption).split(':').pop());
  const pages = [];
  for (let i = 0; i < 120; i += 10) pages.push(top120.slice(i, i + 10));
  pages.push([{ author: 'fresh121', text: 'Анужин', caption: '영상1', timeRaw: '1h ago' }]);
  const s = 틱톡.buildCollectScript({ profileId: 'Profile 8', handle: 'synk.mn', maxComments: 1, skipHashes });
  const r = await 스크립트실행(s, { pages });
  assert.equal(r.result.ok, true);
  assert.equal(r.result.skippedCount, 120);
  assert.ok(r.result.comments.some((c) => c.author === 'fresh121'), '121번째 새 댓글 도달');
});

// ───────── 교차 검수 회귀 시험(GA4~GA18 · A4~A7 · CA1~CA12) ─────────

test('GA4: unknown 뒤 영상 설명이 바뀌어 키가 달라져도 textHash 보호로 절대 다시 보내지 않는다', async (t) => {
  const stateDir = 임시(t);
  const ego1 = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин', '1h ago', '원래 영상 설명')] }, reply: () => ({ ok: false, errorCode: 'EGO_TIMEOUT', uncertain: true }) });
  await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego1 }));
  assert.equal(ego1.replies().length, 1);
  const ego2 = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин', '1h ago', '수정된 영상 설명')] } });
  const r2 = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego2 }));
  assert.equal(ego2.replies().length, 0);
  assert.equal(r2.report.items[0].reason, 'unknown_guard');
});

test('GA5·GA6·GA7·A4: 작업실 동기화는 개인정보를 가리고, 영상별로 따로 만들며, POST 실패 건은 다음 회차에 재시도하고 보류 이유를 정확히 적는다', async (t) => {
  const posts = [];
  let failOnce = true;
  const client = {
    async getWorkspace() {
      return { channels: [{ id: 'ch-tt-mn', name: 'SYNK MN', platform: 'tiktok', url: 'https://www.tiktok.com/@synk.mn' }], accounts: [], inbox: [] };
    },
    async post(p, body) {
      if (failOnce && body.author === 'buyer_retry') { failOnce = false; throw Object.assign(new Error('503'), { code: 'HTTP_503' }); }
      posts.push({ p, body });
      return { item: { id: `in-${posts.length}` } };
    },
  };
  const stateDir = 임시(t);
  const ego1 = 가짜에고({
    comments: { 'synk.mn': [
      댓글('caller', '연락주세요 010-9876-5432', '1h ago', '영상A'),
      댓글('buyer', '환불해 주세요', '1h ago', '영상A'),
      댓글('buyer', '환불해 주세요', '1h ago', '영상B'),
      댓글('buyer_retry', '결제 오류 환불 요청', '1h ago', '영상C'),
      댓글('stale_mn', 'Анужин', '4d ago', '영상A'),
    ] },
  });
  await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir, runEgoImpl: ego1, client }));
  const callerPost = posts.find((x) => x.body.author === 'caller');
  assert.ok(!callerPost.body.text.includes('010-9876-5432'), 'GA5: 작업실 본문도 개인정보 마스킹');
  assert.match(callerPost.body.text, /\[개인정보 가림\]/);
  assert.equal(posts.filter((x) => x.body.author === 'buyer').length, 2, 'GA7: 다른 영상의 같은 본문은 별도 항목');
  const stalePost = posts.find((x) => x.body.author === 'stale_mn');
  assert.match(stalePost.body.autoTriage.reasonKo, /72시간/, 'A4: 긍정 생성 사유가 보류 사유를 덮어쓰지 않는다');
  assert.equal(posts.some((x) => x.body.author === 'buyer_retry'), false);
  // 다음 회차: 실패했던 buyer_retry POST를 자동 재시도한다(GA6)
  const ego2 = 가짜에고({ comments: { 'synk.mn': [] } });
  await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir, runEgoImpl: ego2, client }));
  assert.equal(posts.some((x) => x.body.author === 'buyer_retry'), true, 'GA6: 다음 회차에 작업실 동기화 재시도');
});

test('GA10·CA2·GA16: 작업실 없이 한도를 넘긴 카드는 위험 범주 우선 발송 뒤 다음 날 이어서 보내고 발송 시각 기준 날짜를 쓴다', async (t) => {
  const stateDir = 임시(t);
  const 욕5 = Array.from({ length: 5 }, (_, i) => 댓글(`troll${i}`, `씨발 ${i}번`));
  const ego1 = 가짜에고({ comments: { synkbrief: [...욕5, 댓글('refund1', '환불해 주세요 결제 오류')] } });
  const notify1 = 알림기();
  const 밤2359 = Date.parse('2026-12-08T14:59:59Z'); // 서울 23:59:59
  await 소통.run(O({ accounts: ['synkbrief'] }), { ...의존(t, { stateDir, runEgoImpl: ego1, notifyImpl: notify1 }), now: 밤2359 });
  assert.equal(notify1.sent.length, 5);
  assert.match(notify1.sent[0].text, /환불, 결제/, 'CA2: 욕설보다 환불이 먼저 나간다');
  // 2초 뒤(서울 다음 날 00:00:01): 남았던 6번째 카드가 발송된다(GA10 · GA16)
  const ego2 = 가짜에고({ comments: { synkbrief: [] } });
  const notify2 = 알림기();
  await 소통.run(O({ accounts: ['synkbrief'] }), { ...의존(t, { stateDir, runEgoImpl: ego2, notifyImpl: notify2 }), now: 밤2359 + 2000 });
  assert.equal(notify2.sent.length, 1, 'GA10: 작업실 없는 비긴급 카드는 다음 날 발송');
});

test('GA11·GA14·GA15: 점·밑줄 작성자 구분 · sending 한도 산입 · per_author_limit Claude 0회', async (t) => {
  const d1 = 임시(t);
  fs.writeFileSync(path.join(d1, 'tiktok-state.json'), JSON.stringify({
    schema: 'synk-tiktok-comment-state/v1', items: {}, channels: {},
    authors: { 'tiktok:synk.mn|name:fan1': [new Date(NOW - 3_600_000).toISOString(), new Date(NOW - 7_200_000).toISOString()] },
  }));
  const ego1 = 가짜에고({ comments: { 'synk.mn': [댓글('fan.1', 'Анужин'), 댓글('fan_1', 'Батбаяр')] } });
  const r1 = await 소통.run(O(), 의존(t, { stateDir: d1, runEgoImpl: ego1 }));
  assert.equal(ego1.replies().length, 2, 'GA11: fan.1 · fan_1은 fan1과 다른 계정');
  assert.equal(r1.report.counts.sent, 2);
  // GA14: 1시간 내 5건 + sending 1건이면 6건 한도에 도달해 새 답글을 보내지 않는다
  const d2 = 임시(t);
  fs.writeFileSync(path.join(d2, 'tiktok-state.json'), JSON.stringify({
    schema: 'synk-tiktok-comment-state/v1',
    items: { k1: { status: 'sending', channelId: 'tiktok:synk.mn', attemptAt: new Date(NOW - 60_000).toISOString() } },
    channels: { 'tiktok:synk.mn': { sentAt: Array.from({ length: 5 }, (_, i) => new Date(NOW - (i + 1) * 60_000).toISOString()) } },
    authors: {},
  }));
  const ego2 = 가짜에고({ comments: { 'synk.mn': [댓글('u1', 'Анужин')] } });
  const r2 = await 소통.run(O(), 의존(t, { stateDir: d2, runEgoImpl: ego2 }));
  assert.equal(ego2.replies().length, 0, 'GA14: sending도 1시간 한도에 산입');
  assert.equal(r2.report.items[0].reason, 'per_hour_limit');
  // GA2(R2): 작성자 한도 초과여도 번역·분류에서 드러나는 환불 위험(Can I have my money back?)은 반드시 에스컬레이션한다
  const d3 = 임시(t);
  fs.writeFileSync(path.join(d3, 'tiktok-state.json'), JSON.stringify({
    schema: 'synk-tiktok-comment-state/v1', items: {}, channels: {},
    authors: { 'tiktok:synkbrief|name:chatty': [new Date(NOW - 1000).toISOString(), new Date(NOW - 2000).toISOString()] },
  }));
  const claudeRefund = 모의클로드(({ 용도 }) => (용도 === '번역'
    ? { detectedLanguage: 'en', commentKo: '돈을 돌려받을 수 있나요?' }
    : { ...답글(''), decision: 'escalate', escalationCategory: 'refund_billing', commentKo: '환불 문의' }));
  const n3 = 알림기();
  const ego3 = 가짜에고({ comments: { synkbrief: [댓글('chatty', 'Can I have my money back?')] } });
  const r3 = await 소통.run(O({ accounts: ['synkbrief'] }), 의존(t, { stateDir: d3, runEgoImpl: ego3, callClaudeImpl: claudeRefund, notifyImpl: n3 }));
  assert.equal(r3.report.counts.escalate, 1, 'GA2: 작성자 한도 초과여도 환불 에스컬레이션 누락 금지');
  assert.equal(n3.sent.length, 1);
});

test('A6·A7·CA4·CA9·GA12: 실제 POLICY_BLOCKED(uncertain true)는 unknown+24h 정지(감지 시각 기준), 알림 실패 시 다음 회차 재시도', async (t) => {
  const stateDir = 임시(t);
  let clock = NOW;
  const nowFn = () => { clock += 60_000; return clock; };
  const ego = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин')] }, reply: () => ({ ok: false, errorCode: 'POLICY_BLOCKED', uncertain: true }) });
  const failNotify = async () => ({ ok: false });
  const r1 = await 소통.run(O(), { ...의존(t, { stateDir, runEgoImpl: ego, notifyImpl: failNotify }), now: nowFn });
  assert.equal(r1.report.counts.unknown, 1);
  const st1 = 원장(stateDir);
  assert.equal(st1.channels['tiktok:synk.mn'].pauseNotified, undefined, 'A6·CA4: 알림 실패면 pauseNotified를 적지 않는다');
  assert.ok(Date.parse(st1.channels['tiktok:synk.mn'].pausedUntil) > NOW + 24 * 3_600_000, 'GA12: 회차 시작이 아닌 감지 시각 기준 24시간');
  // 다음 회차(정지 중): 브라우저는 열지 않되 실패했던 정지 알림을 재시도한다
  const okNotify = 알림기();
  const ego2 = 가짜에고({ comments: { 'synk.mn': [] } });
  await 소통.run(O(), { ...의존(t, { stateDir, runEgoImpl: ego2, notifyImpl: okNotify }), now: clock + 60_000 });
  assert.equal(ego2.calls.length, 0);
  assert.equal(okNotify.sent.length, 1);
  assert.ok(원장(stateDir).channels['tiktok:synk.mn'].pauseNotified, '재시도 성공 뒤 기록');
});

test('GA17·GA18·CA1·CA3·CA6·CA7·CA8·CA12: 묵은 댓글 미룸 · 답글 인증 실패 · 전체 실패 코드 1 · 드라이런 필터 표시 · lastSeenAt · shadow_draft 승격', async (t) => {
  // GA17·CA8: 묵은 댓글 생성 실패·키소진은 빈 hold 종결이 아니라 defer/failed로 남는다
  const d1 = 임시(t);
  const ego1 = 가짜에고({ comments: { synkbrief: [댓글('old1', '예전 영상 질문이에요', '4d ago')] } });
  const r1 = await 소통.run(O({ mode: 'draft', accounts: ['synkbrief'] }), 의존(t, { stateDir: d1, runEgoImpl: ego1, callClaudeImpl: async () => { throw Object.assign(new Error('소진'), { code: '클로드키_모두소진' }); } }));
  assert.equal(r1.report.items[0].action, 'defer');
  assert.equal(Object.keys(원장(d1).items).length, 0);
  // 일시 오류는 빈 hold가 아니라 failed로 기록돼 다음 회차에 재시도된다(CA8)
  const r1Err = await 소통.run(O({ mode: 'draft', accounts: ['synkbrief'] }), 의존(t, { stateDir: d1, runEgoImpl: ego1, callClaudeImpl: async () => { throw new Error('502'); } }));
  assert.equal(r1Err.report.items[0].action, 'error');
  assert.equal(Object.values(원장(d1).items)[0].status, 'failed');
  // GA18·CA6: 답글 단계 ACCOUNT_MISMATCH → acct.status skipped_auth · 전체 실패 code 1
  const d2 = 임시(t);
  const ego2 = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин')] }, reply: () => ({ ok: false, errorCode: 'ACCOUNT_MISMATCH', uncertain: false }) });
  const r2 = await 소통.run(O(), 의존(t, { stateDir: d2, runEgoImpl: ego2 }));
  assert.equal(r2.report.accounts[0].status, 'skipped_auth');
  assert.equal(r2.report.status, 'failed');
  assert.equal(r2.code, 1);
  // CA7·GA8: 드라이런에서 filterApplied false면 filter_unavailable로 표시하되 읽은 댓글 분류는 유지한다
  const ego3 = 가짜에고({ collect: () => ({ ok: true, filterApplied: false, filterReason: 'trigger_missing', comments: [댓글('buyer_dry', '환불해 주세요')] }) });
  const r3 = await 소통.run(O({ mode: 'dry' }), 의존(t, { runEgoImpl: ego3 }));
  assert.equal(r3.report.accounts[0].status, 'filter_unavailable');
  assert.equal(r3.report.accounts[0].collected, 1);
  assert.equal(r3.report.items[0].action, 'escalate');
  // CA1: 일반 unknown은 운영자 확인 카드 발송
  const nUnk = 알림기();
  const egoUnk = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин')] }, reply: () => ({ ok: true, verified: false }) });
  await 소통.run(O(), 의존(t, { runEgoImpl: egoUnk, notifyImpl: nUnk }));
  assert.equal(nUnk.sent.length, 1);
  assert.match(nUnk.sent[0].text, /답글 게시 결과 미확인/);
  // CA3: 40일째 다시 보이면 lastSeenAt이 갱신돼 46일째에도 지워지지 않는다(재알림 방지)
  const d3 = 임시(t);
  const egoC1 = 가짜에고({ comments: { synkbrief: [댓글('troll', '씨발 별로')] } });
  const n3 = 알림기();
  await 소통.run(O({ accounts: ['synkbrief'] }), { ...의존(t, { stateDir: d3, runEgoImpl: egoC1, notifyImpl: n3 }), now: NOW });
  assert.equal(n3.sent.length, 1);
  await 소통.run(O({ accounts: ['synkbrief'] }), { ...의존(t, { stateDir: d3, runEgoImpl: egoC1, notifyImpl: n3 }), now: NOW + 40 * 86_400_000 });
  await 소통.run(O({ accounts: ['synkbrief'] }), { ...의존(t, { stateDir: d3, runEgoImpl: egoC1, notifyImpl: n3 }), now: NOW + 46 * 86_400_000 });
  assert.equal(n3.sent.length, 1, 'CA3: 화면에 계속 있는 에스컬레이션은 46일째에도 재알림하지 않는다');
  // CA12·GA7: --초안만(shadow_draft) 뒤 --실행으로 전환하면 실제 답글로 승격하고 기존 작업실 수신함을 resolved로 닫는다
  const d4 = 임시(t);
  const updatedInbox = [];
  const wsClient = {
    async getWorkspace() {
      return { channels: [{ id: 'ch-tt-mn', name: 'SYNK MN', platform: 'tiktok', url: 'https://www.tiktok.com/@synk.mn' }], accounts: [], inbox: [{ id: 'in-shadow', revision: 1, status: 'open', outboundSent: false }] };
    },
    async post(p) { return { item: { id: p === '/api/social/inbox' ? 'in-shadow' : 'x' } }; },
    async updateInbox(id, body) { updatedInbox.push({ id, body }); return { item: { id, revision: 2, status: body.status } }; },
  };
  const egoD = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин')] } });
  await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir: d4, runEgoImpl: egoD, client: wsClient }));
  assert.equal(egoD.replies().length, 0);
  const egoR = 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин')] } });
  const rPromo = await 소통.run(O({ mode: 'run', sync: true }), 의존(t, { stateDir: d4, runEgoImpl: egoR, client: wsClient }));
  assert.equal(egoR.replies().length, 1, 'CA12: shadow_draft는 --실행에서 승격');
  assert.equal(rPromo.report.counts.sent, 1);
  assert.ok(updatedInbox.some((u) => u.id === 'in-shadow' && u.body.status === 'resolved'), 'GA7: 승격 게시 후 작업실 초안 항목 resolved 처리');
});

test('R2 회귀 GA1·GA3·GA10·GA15·GA16·GA17·A2: 번역 PII 마스킹 · 채널 일시 누락 시 syncPending 보존 · 구형 수신함 1건만 매칭 · --시간 표시 · skipHashes 최신순 및 sent 제외', async (t) => {
  const posts = [];
  let hasChannel = true;
  let failPost = true;
  const legacyInbox = [{ id: 'legacy-1', channelId: 'ch-tt-mn', author: 'buyer', text: '환불해 주세요' }];
  const client = {
    async getWorkspace() {
      return {
        channels: hasChannel ? [{ id: 'ch-tt-mn', name: 'SYNK MN', platform: 'tiktok', url: 'https://www.tiktok.com/@synk.mn' }] : [],
        accounts: [],
        inbox: legacyInbox.slice(),
      };
    },
    async post(p, body) {
      if (failPost && body.author === 'pii_user') { failPost = false; throw Object.assign(new Error('503'), { code: 'HTTP_503' }); }
      posts.push(body);
      return { item: { id: `in-${posts.length}` } };
    },
  };
  const stateDir = 임시(t);
  const claudePii = 모의클로드(() => ({ ...답글(''), decision: 'escalate', escalationCategory: 'personal_sensitive', commentKo: '연락처 user@example.com 입니다', reasonKo: 'user@example.com 포함' }));
  const ego1 = 가짜에고({
    comments: { 'synk.mn': [
      댓글('pii_user', 'please contact me at user dot example', '1h ago', '영상1'),
      댓글('buyer', '환불해 주세요', '1h ago', '영상1'),
      댓글('buyer', '환불해 주세요', '1h ago', '영상2'),
      댓글('stale2h', 'Анужин', '2h ago', '영상1'),
    ] },
  });
  await 소통.run(O({ mode: 'draft', hours: 1, sync: true }), 의존(t, { stateDir, runEgoImpl: ego1, callClaudeImpl: claudePii, client }));
  const st1 = 원장(stateDir);
  assert.ok(!JSON.stringify(st1).includes('user@example.com'), 'GA1: syncPayload.triage.commentKo의 이메일도 마스킹');
  // GA17: 구형 수신함 1건은 영상1만 매칭하고, 영상2는 새 POST 생성
  assert.equal(posts.filter((b) => b.author === 'buyer').length, 1, 'GA17: 구형 항목 1회만 매칭 후 영상2는 신규 생성');
  // GA10: --시간 1이면 보류 사유가 1시간으로 기록
  const stalePost = posts.find((b) => b.author === 'stale2h');
  assert.match(stalePost.autoTriage.reasonKo, /1시간/, 'GA10: 옵션 --시간 1 반영');
  // GA3·GA16: 채널 매핑이 일시 누락된 회차에도 syncPending을 지우지 않는다
  hasChannel = false;
  await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir, runEgoImpl: 가짜에고(), client }));
  assert.equal(Object.values(원장(stateDir).items).some((it) => it.syncPending === true), true, 'GA3: 채널 누락 회차에도 syncPending 유지');
  // 채널 복구 뒤 재시도 성공 + POST에도 PII 마스킹(GA15)
  hasChannel = true;
  await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir, runEgoImpl: 가짜에고(), client }));
  const piiPost = posts.find((b) => b.author === 'pii_user');
  assert.ok(piiPost, 'GA16: 채널 복구 뒤 POST 재시도 성공');
  assert.ok(!JSON.stringify(piiPost).includes('user@example.com'), 'GA15: POST autoTriage도 마스킹');
  // A2: skipHashes는 sent를 제외하고 최신 항목을 우선 포함한다
  const seenScripts = [];
  const dA2 = 임시(t);
  const items = {};
  for (let i = 0; i < 600; i += 1) {
    const h = i.toString(16).padStart(16, '0');
    items[`tiktok:synk.mn:${h}`] = { key: `tiktok:synk.mn:${h}`, channelId: 'tiktok:synk.mn', status: 'sent', decidedAt: new Date(NOW - (1000 - i) * 1000).toISOString() };
  }
  const latestHoldHash = 'abcdef0123456789';
  items[`tiktok:synk.mn:${latestHoldHash}`] = { key: `tiktok:synk.mn:${latestHoldHash}`, channelId: 'tiktok:synk.mn', status: 'hold', decidedAt: new Date(NOW).toISOString() };
  fs.writeFileSync(path.join(dA2, 'tiktok-state.json'), JSON.stringify({ schema: 'synk-tiktok-comment-state/v1', items, channels: {}, authors: {} }));
  const egoA2 = 가짜에고({ collect: () => ({ ok: true, filterApplied: true, comments: [] }) });
  await 소통.run(O({ mode: 'dry' }), 의존(t, { stateDir: dA2, runEgoImpl: async (s, m) => { seenScripts.push(s); return egoA2(s, m); } }));
  const argsA2 = JSON.parse(/^const __a = (.*);$/m.exec(seenScripts[0])[1]);
  assert.deepEqual(argsA2.skipHashes, [latestHoldHash], 'A2: sent 제외하고 최근 미답변 보류 건만 skipHashes에 포함');
});

test('R3 회귀 A1~A5 · GA1~GA10: skippedHashes lastSeenAt · 25라운드 찾기 · 부정 토스트 차단 · 보수 상한 나이 · 영구 구형 수신함 분리 · resolvePending 재시도', async (t) => {
  // GA5·GA8: "Your reply was not posted" 부정 토스트는 verified true가 아니라 POST_ERROR(uncertain true)
  const sNotPosted = 틱톡.buildReplyScript({ profileId: 'Profile 8', handle: 'synk.mn', author: 'fan1', text: 'Анужин', videoCaptionPrefix: '영상1', replyText: 'Анужин → 아누진' });
  const rNeg = await 스크립트실행(sNotPosted, {
    pages: [[{ author: 'fan1', text: 'Анужин', caption: '영상1', timeRaw: '1h ago' }]],
    onSubmit: async ({ closeInput, setToast }) => { setToast('Your reply was not posted'); closeInput(); },
  });
  assert.deepEqual(rNeg.result, { ok: false, errorCode: 'POST_ERROR', uncertain: true }, 'GA5·GA8: 부정어 포함 posted 토스트 오탐 차단');
  // A2·A4·GA6: --시간 36에서 1d ago(상한 48h) 거절, --시간 72에서 2d ago(상한 72h) 허용
  assert.equal(틱톡.parseMaxAgeMs('1d ago', NOW), 48 * 3_600_000);
  assert.equal(틱톡.parseMaxAgeMs('2d ago', NOW), 72 * 3_600_000);
  const s36 = 틱톡.buildReplyScript({ profileId: 'Profile 8', handle: 'synk.mn', author: 'fan1', text: 'Анужин', videoCaptionPrefix: '영상1', replyText: 'Анужин → 아누진', maxAgeHours: 36 });
  const r36 = await 스크립트실행(s36, { pages: [[{ author: 'fan1', text: 'Анужин', caption: '영상1', timeRaw: '1d ago' }]] });
  assert.deepEqual(r36.result, { ok: false, errorCode: 'OLDER_THAN_WINDOW', uncertain: false }, 'A2·GA6: 1d ago는 --시간 36에서 차단');
  // GA3: 13페이지(121번째) 댓글도 발송 스크립트(25라운드)로 찾아 게시
  const pages13 = Array.from({ length: 12 }, (_, p) => Array.from({ length: 10 }, (_, i) => ({ author: `o${p}_${i}`, text: 'hi', caption: 'c', timeRaw: '1h ago' })));
  pages13.push([{ author: 'deep121', text: 'Анужин', caption: '영상1', timeRaw: '1h ago' }]);
  const sDeep = 틱톡.buildReplyScript({ profileId: 'Profile 8', handle: 'synk.mn', author: 'deep121', text: 'Анужин', videoCaptionPrefix: '영상1', replyText: 'Анужин → 아누진' });
  const rDeep = await 스크립트실행(sDeep, {
    pages: pages13,
    onSubmit: async ({ win, closeInput }) => { await win.fetch('/api/comment/publish/', { method: 'POST' }); closeInput(); },
  });
  assert.deepEqual(rDeep.result, { ok: true, verified: true }, 'GA3: 121번째 댓글도 발송 찾기 25라운드로 매칭');
  // A1·GA2: skippedHashes가 원장의 lastSeenAt을 갱신해 46일째 삭제·재알림을 막는다
  const dSkip = 임시(t);
  const keyTroll = 틱톡.commentKey('synkbrief', 'troll', '씨발 별로', '영상1');
  const hTroll = keyTroll.split(':').pop();
  const nSkip = 알림기();
  await 소통.run(O({ accounts: ['synkbrief'] }), { ...의존(t, { stateDir: dSkip, runEgoImpl: 가짜에고({ comments: { synkbrief: [댓글('troll', '씨발 별로', '1h ago', '영상1')] } }), notifyImpl: nSkip }), now: NOW });
  assert.equal(nSkip.sent.length, 1);
  // 40일째: 에고 수집이 skippedHashes로만 돌려줘도 lastSeenAt이 갱신된다
  await 소통.run(O({ accounts: ['synkbrief'] }), { ...의존(t, { stateDir: dSkip, runEgoImpl: 가짜에고({ collect: () => ({ ok: true, filterApplied: true, comments: [], skippedCount: 1, skippedHashes: [hTroll] }) }), notifyImpl: nSkip }), now: NOW + 40 * 86_400_000 });
  // 46일째: 원장에 살아 있어 삭제되지 않는다
  await 소통.run(O({ accounts: ['synkbrief'] }), { ...의존(t, { stateDir: dSkip, runEgoImpl: 가짜에고({ comments: { synkbrief: [댓글('troll', '씨발 별로', '1h ago', '영상1')] } }), notifyImpl: nSkip }), now: NOW + 46 * 86_400_000 });
  assert.equal(nSkip.sent.length, 1, 'A1·GA2: skippedHashes로 lastSeenAt 갱신돼 46일째 재알림 없음');
  // A5·GA1·GA10: 서로 다른 회차에서도 구형 수신함 ID는 한 댓글 키에만 묶이고, 두 번째 영상은 새 항목 생성
  const dCross = 임시(t);
  const crossPosts = [];
  const crossClient = {
    async getWorkspace() {
      return { channels: [{ id: 'ch-tt-mn', name: 'SYNK MN', platform: 'tiktok', url: 'https://www.tiktok.com/@synk.mn' }], accounts: [], inbox: [{ id: 'leg-shared', channelId: 'ch-tt-mn', author: 'buyer', text: '환불해 주세요' }] };
    },
    async post(p, body) { crossPosts.push(body); return { item: { id: `new-${crossPosts.length}` } }; },
  };
  await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir: dCross, runEgoImpl: 가짜에고({ comments: { 'synk.mn': [댓글('buyer', '환불해 주세요', '1h ago', '영상A')] } }), client: crossClient }));
  assert.equal(crossPosts.length, 0);
  await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir: dCross, runEgoImpl: 가짜에고({ comments: { 'synk.mn': [댓글('buyer', '환불해 주세요', '1h ago', '영상B')] } }), client: crossClient }));
  assert.equal(crossPosts.length, 1, 'A5·GA1·GA10: 서로 다른 회차여도 이미 다른 키가 차지한 구형 ID에 합치지 않고 새 항목 생성');
  // A3·GA7: 승격 resolved 갱신이 503으로 실패하면 resolvePending으로 남아 다음 회차에 재시도하고, sent 시 syncPending은 정리된다
  const dRes = 임시(t);
  let failResolve = true;
  let resolvedCalls = 0;
  const resClient = {
    async getWorkspace() {
      return { channels: [{ id: 'ch-tt-mn', name: 'SYNK MN', platform: 'tiktok', url: 'https://www.tiktok.com/@synk.mn' }], accounts: [], inbox: [{ id: 'in-prom', revision: 1, status: 'open', outboundSent: false }] };
    },
    async post() { return { item: { id: 'in-prom' } }; },
    async updateInbox(id, body) {
      if (failResolve) { failResolve = false; throw Object.assign(new Error('503'), { status: 503 }); }
      resolvedCalls += 1;
      return { item: { id, revision: 2, status: body.status } };
    },
  };
  await 소통.run(O({ mode: 'draft', sync: true }), 의존(t, { stateDir: dRes, runEgoImpl: 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин')] } }), client: resClient }));
  await 소통.run(O({ mode: 'run', sync: true }), 의존(t, { stateDir: dRes, runEgoImpl: 가짜에고({ comments: { 'synk.mn': [댓글('a1', 'Анужин')] } }), client: resClient }));
  assert.equal(Object.values(원장(dRes).items)[0].resolvePending, true, 'A3·GA7: 503 실패 시 resolvePending 기록');
  await 소통.run(O({ mode: 'run', sync: true }), 의존(t, { stateDir: dRes, runEgoImpl: 가짜에고(), client: resClient }));
  assert.equal(resolvedCalls, 1, 'A3·GA7: 다음 회차에 markResolved 재시도 성공');
  assert.equal(Object.values(원장(dRes).items)[0].resolvePending, false);
});

test('GA5: 운영 경로는 ego 자리를 잡은 뒤에야 sending을 쓰고, 기다리는 사이 창을 넘기면 sending 없이 older_than_window로 보류한다', async (t) => {
  // 1) 자리 대기 중 창(72시간)을 넘김 — sending을 디스크에 쓰지 않고 답글도 보내지 않는다
  const stateDir = 임시(t);
  let 시각 = NOW;
  const 본상태 = [];
  const ego = 가짜에고({ comments: { 'synk.mn': [댓글('mn_user_1', 'Анужин')] } });
  const 슬롯 = async (fn) => {
    const st = fs.existsSync(path.join(stateDir, 'tiktok-state.json')) ? 원장(stateDir) : { items: {} };
    본상태.push(Object.values(st.items || {}).map((x) => x.status));
    시각 += 73 * 60 * 60_000; // 자리를 기다리는 동안 시간이 흐른다
    return fn();
  };
  const { code, report } = await 소통.run(O(), 의존(t, { stateDir, runEgoImpl: ego, egoSlotImpl: 슬롯, now: () => 시각 }));
  assert.equal(code, 0, JSON.stringify(report));
  assert.equal(ego.replies().length, 0, '창을 넘긴 뒤에는 보내지 않는다');
  assert.ok(본상태.length === 1 && !본상태[0].includes('sending'), '자리 대기 전에 sending을 쓰지 않는다');
  assert.deepEqual(report.items.map((x) => [x.action, x.reason]), [['hold', 'older_than_window']]);
  assert.ok(Object.values(원장(stateDir).items).every((x) => x.status !== 'sending' && x.status !== 'sent'));

  // 2) 창 안이면 자리 안에서 sending을 쓴 직후 보낸다
  const stateDir2 = 임시(t);
  const 순서 = [];
  const ego2 = 가짜에고({
    comments: { 'synk.mn': [댓글('mn_user_1', 'Анужин')] },
    reply: (m) => { 순서.push(['보냄', Object.values(원장(stateDir2).items).find((it) => it.replyText === m.replyText)?.status]); return { ok: true, verified: true }; },
  });
  const 슬롯2 = async (fn) => {
    const st = fs.existsSync(path.join(stateDir2, 'tiktok-state.json')) ? 원장(stateDir2) : { items: {} };
    순서.push(['자리', Object.values(st.items || {}).map((x) => x.status).join(',')]);
    return fn();
  };
  const r2 = await 소통.run(O(), 의존(t, { stateDir: stateDir2, runEgoImpl: ego2, egoSlotImpl: 슬롯2 }));
  assert.equal(r2.code, 0, JSON.stringify(r2.report));
  assert.equal(ego2.replies().length, 1);
  assert.ok(!순서[0][1].includes('sending'), '자리를 잡을 때는 아직 sending이 없다');
  assert.deepEqual(순서[1], ['보냄', 'sending'], '자리 안에서 sending을 쓴 뒤 보낸다');
  assert.deepEqual(Object.values(원장(stateDir2).items).map((x) => x.status), ['sent']);
});

test('GA5: 운영 경로(runEgoImpl 미주입 · 시험 맥락 아님)만 답글 발송을 ego실행감싸기로 감싼다', () => {
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'sns댓글소통', '틱톡소통.js'), 'utf8');
  assert.match(글, /!deps\.runEgoImpl && !env\.NODE_TEST_CONTEXT \? \(fn\) => ego실행감싸기\(\{ tag: 'tiktok-comment', env \}, fn\)/);
});
