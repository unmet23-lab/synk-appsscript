// 솔리오 「커뮤니티」(12-05): 공용 검사기 두 판(src · renderer), 본체 서비스(src/solio-community.cjs), 커뮤니티 방(renderer/solio-community-room.mjs · view),
// 직원 규칙의 「커뮤니티에 공유」(office-employee-rules-room.mjs · view)와 검정 구 얼굴의 「커뮤니티」 단추를 본다. 자료와 키는 모두 지어낸 것이다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as R from '../renderer/solio-community-scanner.mjs';
import * as W from '../../experiences/solio-community/src/scanner.mjs';
import { createSolioCommunityRoom, composePreview, splitBody, appealable, fenceFor, REPORT_REASONS as ROOM_REASONS, PENDING_MESSAGE, COMMUNITY_BODY_MAX } from '../renderer/solio-community-room.mjs';
import { createSolioCommunityView } from '../renderer/solio-community-view.mjs';
import { CREDIT_COPY, COMMUNITY_MESSAGES, COMMUNITY_SORTS, bountyBadge, bountyAmount, privateBountyBadge, newRequestId, DIAG_STATE_LABELS } from '../renderer/solio-community-room.mjs';
import { createEmployeeRulesRoom, rulesShareDraft } from '../renderer/office-employee-rules-room.mjs';
import { createEmployeeRulesView } from '../renderer/office-employee-rules-view.mjs';
import { createMiniWindow, MiniKeyboardEvent } from './fixtures/mini-dom.mjs';
import * as I from '../renderer/solio-community-import.mjs';

const require = createRequire(import.meta.url);
const C = require('../src/solio-community-scanner.cjs');
const { createSolioCommunity, mapError, resolveApiBase, COMMUNITY_API_BASE, COMMUNITY_ACTIONS } = require('../src/solio-community.cjs');
const memberFile = require('../src/solio-member-file.cjs');
const source = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');

/* 지어낸 비밀값 모양. 실제 키가 아니다 */
const KEY = {
  ant: 'sk-ant-' + 'a1B2c3D4e5F6g7H8i9J0k', proj: 'sk-proj-' + 'Z9y8X7w6V5u4T3s2R1q0', google: 'AIza' + 'Sy'.padEnd(33, 'x'), ghp: 'ghp_' + 'A'.repeat(24),
  pat: 'github_pat_' + 'B'.repeat(24), aws: 'AKIA' + 'ABCDEFGHIJKLMNOP', slack: 'xoxb-' + '1234567890-abcd', pem: '-----BEGIN ' + 'RSA PRIVATE KEY-----',
  jwt: 'eyJhbGciOiJIUzI1NiJ9' + '.' + 'eyJzdWIiOiIxMjM0NTY3ODkwIn0' + '.' + 'c2lnbmF0dXJlLXZhbHVlLXg',
};

/* ── 1. 공용 검사기 30가지 ── */
const CASES = [
  ['Anthropic 키는 막는다', `키: ${KEY.ant}`, { blocked: true }],
  ['OpenAI 프로젝트 키는 막는다', KEY.proj, { blocked: true }],
  ['Google 키는 막는다', `값 ${KEY.google}`, { blocked: true }],
  ['GitHub 토큰은 막는다', KEY.ghp, { blocked: true }],
  ['GitHub 세밀 토큰은 막는다', KEY.pat, { blocked: true }],
  ['AWS 열쇠는 막는다', `id=${KEY.aws}`, { blocked: true }],
  ['Slack 토큰은 막는다', KEY.slack, { blocked: true }],
  ['개인 키 덩이는 막는다', `${KEY.pem}\nMIIE...`, { blocked: true }],
  ['JWT(Supabase 접속 토큰 꼴)는 막는다', `토큰 ${KEY.jwt}`, { blocked: true }],
  ['마디가 짧은 eyJ 글은 JWT가 아니다', 'eyJabc.eyJdef.ghi', { blocked: false }],
  ['키라는 낱말만 있는 글은 막지 않는다', 'API 키를 규칙에 적지 않는다', { blocked: false }],
  ['낱말 안의 sk-는 키가 아니다', 'task-abcdefghijklmnopqrstuv 진행', { blocked: false }],
  ['메일 주소를 가린다', '문의는 owner.kim@example.co.kr 로', { masked: '문의는 ●●● 로', kinds: ['email'] }],
  ['휴대전화 번호를 가린다', '연락 010-1234-5678', { masked: '연락 ●●●', kinds: ['phone'] }],
  ['국가 번호가 붙은 번호를 가린다', '+82 10 1234 5678 로 주세요', { masked: '●●● 로 주세요', kinds: ['phone'] }],
  ['지역 번호를 가린다', '가게 02-123-4567', { masked: '가게 ●●●', kinds: ['phone'] }],
  ['사업자 번호를 가린다(전화로 세지 않는다)', '사업자 123-45-67890', { masked: '사업자 ●●●', kinds: ['bizno'] }],
  ['주민등록번호를 가린다(전화로 세지 않는다)', '번호 900101-1234567', { masked: '번호 ●●●', kinds: ['rrn'] }],
  ['Windows 경로의 사용자 이름만 가린다', 'C:\\Users\\hong\\Documents\\CLAUDE.md', { masked: 'C:\\Users\\●●●\\Documents\\CLAUDE.md', kinds: ['path'] }],
  ['빗금 Windows 경로도 가린다', 'c:/Users/hong/work', { masked: 'c:/Users/●●●/work', kinds: ['path'] }],
  ['Mac 경로의 사용자 이름을 가린다', '열기 /Users/kim/Desktop', { masked: '열기 /Users/●●●/Desktop', kinds: ['path'] }],
  ['Linux 홈 경로의 사용자 이름을 가린다', '/home/lee/.config', { masked: '/home/●●●/.config', kinds: ['path'] }],
  ['주소 안의 /home은 경로로 보지 않는다', 'https://example.com/home/menu', { masked: 'https://example.com/home/menu', kinds: [] }],
  ['날짜는 전화번호가 아니다', '2026-12-05 에 바꿈', { masked: '2026-12-05 에 바꿈', kinds: [] }],
  ['바깥 링크를 찾는다', '참고 https://synk.im/solio/ 와 www.example.com', { links: 2 }],
  ['이름과 연락처가 함께 있으면 알린다', '담당자: 김철수 010-2222-3333', { nameContact: true }],
  ['연락처만 있으면 이름 조합으로 보지 않는다', '대표 번호 010-2222-3333', { nameContact: false }],
];
for (const [name, text, want] of CASES) {
  test('검사기: ' + name, () => {
    const r = C.scanWithLabels(text);
    if ('blocked' in want) assert.equal(r.blocked, want.blocked);
    if ('masked' in want) { assert.equal(r.masked, want.masked); assert.deepEqual(Object.keys(r.maskCounts).sort(), [...want.kinds].sort()); }
    if ('links' in want) assert.equal(r.links.length, want.links);
    if ('nameContact' in want) assert.equal(r.nameContact, want.nameContact);
  });
}
test('검사기: 글 묶음은 제목 · 본문 · 태그를 함께 보고, 찾은 비밀값 글자는 돌려주지 않는다', () => {
  const r = C.scanWithLabels({ title: '규칙', body: `첫 줄\n둘째 줄 ${KEY.ghp}`, meta: { department: '문의 a@b.co' } });
  assert.equal(r.blocked, true);
  assert.deepEqual(r.secrets, [{ kind: 'api-key', line: 2, field: 'body' }]);
  assert.equal(r.masked.meta.department, '문의 ●●●');
  assert.ok(!JSON.stringify(r.secrets).includes(KEY.ghp));
  assert.deepEqual([r.secretLabels, r.maskLabels], [['API 키'], ['메일 주소']]);
});
test('검사기: 화면 이름표는 가린 종류와 비밀값 종류를 사람 말로 알린다', () => {
  const r = C.scanWithLabels(`${KEY.jwt} 900101-1234567 C:\\Users\\hong\\x`);
  assert.deepEqual(r.secretLabels, ['접속 토큰']);
  assert.deepEqual(r.maskLabels.sort(), ['내 컴퓨터 사용자 이름', '주민등록번호'].sort());
});
test('검사기: 넓힌 규칙은 커뮤니티에만 쓰고, 기존 hasSecret은 JWT를 여전히 보지 않는다(불변식)', () => {
  assert.equal(C.hasCommunitySecret(KEY.jwt), true);
  assert.equal(memberFile.hasSecret(KEY.jwt), false);
  assert.equal(memberFile.hasSecret(KEY.ant), true);
  assert.equal(C.SOLIO_SECRET_SOURCE, memberFile.SECRET.source, '기존 SECRET 원문을 그대로 쓴다');
  const diff = execFileSync('git', ['diff', '--', 'src/solio-member-file.cjs'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  assert.equal(diff, '', 'solio-member-file.cjs는 바꾸지 않는다');
});
test('검사기: 본체 판 · 화면 판 · 웹 판이 모든 입력에서 같은 답을 낸다(parity)', () => {
  const inputs = [...CASES.map(c => c[1]), '', '   ', `${KEY.slack}\n${KEY.pem}`, '이름: 박영희 hello@x.io /home/park/a', '전화 031-555-1234 사업자 220-81-12345'];
  for (const text of inputs) {
    const w = JSON.stringify([W.scanText(text), W.scanCommunityText(text), W.maskPrivate(text), W.hasCommunitySecret(text), W.findLinks(text)]);
    assert.equal(JSON.stringify([R.scanText(text), R.scanCommunityText(text), R.maskPrivate(text), R.hasCommunitySecret(text), R.findLinks(text)]), w, text);
    assert.equal(JSON.stringify([C.scanText(text), C.scanCommunityText(text), C.maskPrivate(text), C.hasCommunitySecret(text), C.findLinks(text)]), w, text);
  }
  const post = { title: '연락 010-1111-2222', body: `규칙 ${KEY.aws}`, meta: { department: '/Users/kim/x', n: 3 } };
  const wp = JSON.stringify([W.scanPost(post), W.scanCommunityContent(post), W.scanWithLabels(post)]);
  assert.equal(JSON.stringify([C.scanPost(post), C.scanCommunityContent(post), C.scanWithLabels(post)]), wp);
  assert.equal(JSON.stringify([R.scanPost(post), R.scanCommunityContent(post), R.scanWithLabels(post)]), wp);
  assert.equal(C.JWT.source, W.JWT.source);
  // 세 판(웹 · 본체 · 화면)의 「공용 검사기 본문」은 바이트 단위로 같다(서버 판까지 넷은 웹 시험이 SYNK_TALK_DIR로 본다)
  const core = s => { const t = s.replace(/\r\n/g, '\n'), a = t.indexOf('// <공용 검사기 본문>'), b = t.indexOf('// </공용 검사기 본문>'); assert.ok(a >= 0 && b > a); return t.slice(a, b); };
  const web = core(fs.readFileSync(new URL('../../experiences/solio-community/src/scanner.mjs', import.meta.url), 'utf8'));
  assert.equal(core(source('src/solio-community-scanner.cjs')), web);
  assert.equal(core(source('renderer/solio-community-scanner.mjs')), web);
});

/* ── 2. 본체 서비스 ── */
const ME = { id: '11111111-1111-4111-8111-111111111111', generation: 3 };
const POST_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
// 서버는 글 · 댓글 번호를 UUID로만 받는다(본체도 같은 꼴만 보낸다)
const P1 = '10000000-0000-4000-8000-000000000001', P2 = '10000000-0000-4000-8000-000000000002', C1 = '20000000-0000-4000-8000-000000000001';
function service({ login = ME, reply = () => ({ status: 200, body: { ok: true } }), token = 'tok-1', onToken = null, extra = {} } = {}) {
  const calls = [], opened = [];
  const box = { login };
  const svc = createSolioCommunity({
    current: () => box.login, apikey: 'sb_publishable_test',
    getAccessToken: async () => { if (onToken) onToken(box); if (token instanceof Error) throw token; return token; },
    fetcher: async (url, init) => {
      calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
      const r = reply(url, init, box);
      if (r instanceof Error) throw r;
      return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => JSON.stringify(r.body) };
    },
    openExternal: async url => { opened.push(url); }, ...extra,
  });
  return { svc, calls, opened, box };
}
test('본체: 공개 읽기는 로그인 없이 GET 쿼리로 묻고 토큰을 붙이지 않는다', async () => {
  const { svc, calls } = service({ login: null, reply: () => ({ status: 200, body: { ok: true, posts: [{ id: P1 }], page: 2, pageSize: 20, hasMore: true } }) });
  const r = await svc.call('readFeed', { board: 'qna', sort: 'reactions', q: '말투', page: 2 });
  assert.deepEqual(r, { ok: true, signedIn: false, posts: [{ id: P1 }], page: 2, pageSize: 20, hasMore: true });
  const u = new URL(calls[0].url);
  assert.equal(u.origin + u.pathname, COMMUNITY_API_BASE + '/community-read');
  assert.deepEqual(Object.fromEntries(u.searchParams), { board: 'qna', sort: 'reactions', q: '말투', page: '2' });
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Authorization, undefined);
  assert.equal(calls[0].init.headers.apikey, 'sb_publishable_test');
  assert.deepEqual([calls[0].init.redirect, calls[0].init.credentials], ['error', 'omit']);
  await svc.call('readPost', P1);
  assert.equal(new URL(calls[1].url).searchParams.get('postId'), P1);
});
test('본체: 로그인했으면 읽기에도 토큰을 붙이고, 받는 사이 계정 세대가 바뀌면 그 답을 버린다', async () => {
  const h = service({ reply: () => ({ status: 200, body: { ok: true, post: { id: P1, isAuthor: true }, comments: [] } }) });
  const r = await h.svc.readPost(P1);
  assert.equal(h.calls[0].init.headers.Authorization, 'Bearer tok-1');
  assert.equal(r.signedIn, true);
  const g = service({ reply: (url, init, box) => { box.login = { ...ME, generation: 4 }; return { status: 200, body: { ok: true, posts: [] } }; } });
  assert.deepEqual(await g.svc.readFeed({}), { ok: false, code: 'ACCOUNT_CHANGED' });
  // 토큰을 받다 실패하면 읽기는 손님으로 이어진다
  const t = service({ token: new Error('x'), reply: () => ({ status: 200, body: { ok: true, posts: [] } }) });
  assert.equal((await t.svc.readFeed({})).signedIn, false);
  assert.equal(t.calls[0].init.headers.Authorization, undefined);
});
test('본체: 쓰기는 토큰 앞뒤 계정 세대가 같을 때만 보내고, 로그인하지 않았으면 묻지 않는다', async () => {
  const out = service({ login: null });
  assert.deepEqual(await out.svc.createComment({ postId: P1, body: '좋네요' }), { ok: false, code: 'SIGN_IN_REQUIRED' });
  assert.equal(out.calls.length, 0);
  const sw = service({ onToken: box => { box.login = { ...ME, generation: 9 }; } });
  assert.deepEqual(await sw.svc.toggleReact({ targetType: 'post', targetId: P1 }), { ok: false, code: 'ACCOUNT_CHANGED' });
  assert.equal(sw.calls.length, 0);
  const other = service({ onToken: box => { box.login = { id: '22222222-2222-4222-8222-222222222222', generation: 3 }; } });
  assert.equal((await other.svc.myPosts()).code, 'ACCOUNT_CHANGED');
  const bad = service({ token: 'has space' });
  assert.equal((await bad.svc.myPosts()).code, 'SIGN_IN_REQUIRED');
  const net = service({ token: Object.assign(new Error('offline'), { retryable: true }) });
  assert.equal((await net.svc.myPosts()).code, 'NETWORK');
});
test('본체: 비밀값이 든 글 · 댓글 · 신고 메모 · 이의 내용은 네트워크에 나가기 전에 SECRET_DETECTED로 거절한다', async () => {
  const h = service();
  assert.deepEqual(await h.svc.call('createPost', { board: 'rules', title: '규칙', body: `키 ${KEY.ant}` }), { ok: false, code: 'SECRET_DETECTED' });
  assert.deepEqual(await h.svc.call('editPost', { postId: P1, title: KEY.jwt, body: '본문' }), { ok: false, code: 'SECRET_DETECTED' });
  assert.deepEqual(await h.svc.call('createPost', { board: 'cases', title: '제목', body: '본문', meta: { department: KEY.aws } }), { ok: false, code: 'SECRET_DETECTED' });
  assert.deepEqual(await h.svc.call('createComment', { postId: P1, body: KEY.pem }), { ok: false, code: 'SECRET_DETECTED' });
  assert.deepEqual(await h.svc.call('report', { targetType: 'post', targetId: P1, reason: 'spam', note: KEY.ghp }), { ok: false, code: 'SECRET_DETECTED' });
  assert.deepEqual(await h.svc.call('appeal', { targetType: 'post', targetId: P1, reason: KEY.slack }), { ok: false, code: 'SECRET_DETECTED' });
  assert.equal(h.calls.length, 0, '서버에 한 번도 묻지 않았다');
});
test('본체: 열한 가지 동작이 정해진 함수와 칸으로 나가고, 개인정보는 가린 글만 보낸다', async () => {
  const h = service({ reply: url => ({ status: 200, body: { ok: true, id: P2, reacted: true, count: 2, items: [] } }) });
  const steps = [
    ['readFeed', { board: 'all', sort: 'latest' }, 'community-read', null],
    ['readPost', P1, 'community-read', null],
    ['createPost', { board: 'qna', title: '문의 a@b.co', body: '연락 010-1234-5678', meta: { industry: '카페', junk: 'x' } }, 'community-post', { board: 'qna', title: '문의 ●●●', body: '연락 ●●●', meta: { industry: '카페' } }],
    ['editPost', { postId: P1, title: '고침', body: 'C:\\Users\\hong\\a' }, 'community-edit-post', { postId: P1, title: '고침', body: 'C:\\Users\\●●●\\a', meta: {} }],
    ['createComment', { postId: P1, body: ' 고맙습니다 ' }, 'community-comment', { postId: P1, body: '고맙습니다' }],
    ['acceptComment', C1, 'community-accept', { commentId: C1 }],
    ['toggleReact', { targetType: 'comment', targetId: C1 }, 'community-react', { targetType: 'comment', targetId: C1 }],
    ['report', { targetType: 'post', targetId: P1, reason: 'pii', note: '' }, 'community-report', { targetType: 'post', targetId: P1, reason: 'pii' }],
    ['deleteOwn', { targetType: 'post', targetId: P1 }, 'community-delete', { targetType: 'post', targetId: P1 }],
    ['myPosts', undefined, 'community-my-posts', {}],
    ['appeal', { targetType: 'post', targetId: P1, reason: '다시 봐 주세요' }, 'community-appeal', { targetType: 'post', targetId: P1, reason: '다시 봐 주세요' }],
  ];
  for (const [action, input, endpoint, body] of steps) {
    const r = await h.svc.call(action, input);
    assert.equal(r.ok, true, action);
    const c = h.calls.at(-1);
    assert.equal(new URL(c.url).pathname.split('/').pop(), endpoint, action);
    if (body) { assert.equal(c.init.method, 'POST'); assert.deepEqual(c.body, body, action); assert.equal(c.init.headers.Authorization, 'Bearer tok-1'); }
  }
  assert.equal(h.calls.length, 11);
  assert.deepEqual(COMMUNITY_ACTIONS.slice(0, 11), steps.map(s => s[0]));
  assert.equal((await h.svc.call('createPost', { board: 'cases', title: 'a', body: 'b' })).masked, false);
  for (const bad of [['createPost', { board: 'free', title: 'a', body: 'b' }], ['createPost', { board: 'qna', title: '', body: 'b' }], ['readFeed', { sort: 'old' }], ['toggleReact', { targetType: 'user', targetId: 'x' }],
    ['report', { targetType: 'post', targetId: P1, reason: 'hate' }], ['readPost', '../x'], ['readPost', 'p1'], ['acceptComment', 'a b'], ['report', { targetType: 'post', targetId: P1, reason: 'privacy' }], ['toggleReact', { targetType: 'post', targetId: 'p1' }], ['readFeed', { page: 0 }], ['readFeed', { page: '2' }], ['readFeed', { pageSize: 51 }], ['nope', {}]]) assert.equal((await h.svc.call(...bad)).code, 'VALUE', JSON.stringify(bad));
});
test('본체: 서버 오류 꼴 { ok:false, error:{ code } }의 code를 같은 낱말로 바꾸고, 쓰기는 한 번에 하나만 보낸다', async () => {
  assert.equal(mapError(409, { ok: false, error: { code: 'DUPLICATE' } }), 'DUPLICATE');
  assert.equal(mapError(403, { ok: false, error: { code: 'SANCTIONED', until: null } }), 'SANCTIONED');
  assert.equal(mapError(503, { ok: false, error: { code: 'AUTH_UNAVAILABLE' } }), 'SERVER');
  assert.equal(mapError(500, { ok: false, error: { code: 'STORAGE' } }), 'SERVER');
  assert.equal(mapError(409, { error: 'ALREADY_REPORTED' }), 'UNKNOWN', '문자열 error는 서버 계약이 아니다');
  assert.equal(mapError(409, { code: 'ALREADY_REPORTED' }), 'UNKNOWN');
  assert.deepEqual([mapError(401, null), mapError(404, {}), mapError(429, {}), mapError(503, {}), mapError(422, { error: 'WHAT' }), mapError(418, {})], ['SIGN_IN_REQUIRED', 'NOT_FOUND', 'RATE_LIMIT', 'SERVER', 'VALUE', 'UNKNOWN']);
  const h = service({ reply: () => ({ status: 409, body: { ok: false, error: { code: 'NOT_DELETABLE', detail: 'raw secret' } } }) });
  assert.deepEqual(await h.svc.deleteOwn({ targetType: 'post', targetId: P1 }), { ok: false, code: 'NOT_DELETABLE' });
  const n = service({ reply: () => new Error('down') });
  assert.deepEqual(await n.svc.myPosts(), { ok: false, code: 'NETWORK' });
  let release;
  const slow = service({ reply: () => ({ status: 200, body: { ok: true } }) });
  const gate = new Promise(r => { release = r; });
  const s2 = createSolioCommunity({ current: () => ME, getAccessToken: async () => 'tok', fetcher: async () => { await gate; return { ok: true, status: 200, text: async () => '{"ok":true}' }; } });
  const first = s2.toggleReact({ targetType: 'post', targetId: P1 });
  assert.deepEqual(await s2.toggleReact({ targetType: 'post', targetId: P2 }), { ok: false, code: 'BUSY' });
  release(); assert.equal((await first).ok, true);
  assert.ok(slow.svc);
});
test('본체: 웹에서 열기는 고정 주소만 열고 글 번호는 UUID 꼴만 붙인다. 시험용 주소는 https나 이 PC만 받는다', async () => {
  const h = service();
  assert.deepEqual(await h.svc.call('openWeb'), { ok: true });
  assert.deepEqual(await h.svc.call('openWeb', POST_ID.toUpperCase()), { ok: true });
  for (const bad of ['p1', POST_ID + '&x=1', 'javascript:alert(1)', 12, POST_ID + '\n']) assert.deepEqual(await h.svc.call('openWeb', bad), { ok: false, code: 'VALUE' });
  assert.deepEqual(h.opened, ['https://synk.im/solio/community/', 'https://synk.im/solio/community/?post=' + POST_ID]);
  assert.equal(resolveApiBase('http://127.0.0.1:8787/functions/v1/'), 'http://127.0.0.1:8787/functions/v1');
  assert.equal(resolveApiBase('https://test.example/fn'), 'https://test.example/fn');
  for (const bad of ['http://evil.example/fn', 'file:///c:/x', 'https://u:p@x.example', 'https://x.example/?a=1', 'nope', '']) assert.equal(resolveApiBase(bad), COMMUNITY_API_BASE, bad);
});
test('본체 배선: main은 서버 길(synk:solio-community)과 로컬 진단 길(synk:solio-community-diagnose)을 열고, preload는 정해진 동작과 칸만 건넨다', async () => {
  const main = source('src/main.cjs');
  assert.match(main, /'synk:solio-community':\(action,input\)=>solioCommunityCall\(action,input\)/);
  assert.match(main, /'synk:solio-community-diagnose':\(action,input\)=>solioCommunityDiagnoseCall\(action,input\)/);
  assert.match(main, /createSolioCommunity\(\{getAccessToken:\(\)=>auth\.getAccessToken\(\),apikey:authConfig\?\.publishableKey\|\|'',apiBase:process\.env\.SYNK_COMMUNITY_API_BASE/);
  assert.match(main, /runtime\.clientId!=='platform'\|\|smoke\?\{ok:false,code:'LAUNCHER_ONLY'\}:solioCommunity\(\)\.call\(action,input\)/);
  const preload = source('src/preload.cjs').replace(/\r/g, ''), at = preload.indexOf('  solioCommunity:(()=>{'), end = preload.indexOf('\n  })(),', at) + 7;
  const sent = [];
  const bridge = vm.runInNewContext('({' + preload.slice(at, end) + '})', { Object, Promise, Array, ipcRenderer: { invoke: (...args) => { sent.push(JSON.parse(JSON.stringify(args))); return Promise.resolve({ ok: true }); } } }).solioCommunity;
  assert.deepEqual(Object.keys(bridge).sort(), [...COMMUNITY_ACTIONS, 'diagnoseLocal', 'prepareConsent'].sort());
  await bridge.createPost({ board: 'rules', title: 't', body: 'b', meta: { department: '개발부' }, token: 'x' });
  await bridge.readFeed({ board: 'all', extra: 1 });
  await bridge.openWeb();
  await bridge.report({ targetType: 'post', targetId: P1, reason: 'spam', account: 'x' });
  assert.deepEqual(sent, [['synk:solio-community', 'createPost', { board: 'rules', title: 't', body: 'b', meta: { department: '개발부' } }], ['synk:solio-community', 'readFeed', { board: 'all' }],
    ['synk:solio-community', 'openWeb', null], ['synk:solio-community', 'report', { targetType: 'post', targetId: P1, reason: 'spam' }]]);
  for (const bad of [() => bridge.createPost({ board: 'rules', title: 1, body: 'b' }), () => bridge.readPost({}), () => bridge.toggleReact({ targetType: 'post' }), () => bridge.appeal(null)]) assert.equal((await bad()).code, 'VALUE');
  assert.equal(sent.length, 4);
});

/* ── 3. 커뮤니티 방(상태) ── */
const flush = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
// 서버 계약(SYNK-talk/lib/solio-community-server.js)의 목록 칸 그대로
const FEED = [{ id: POST_ID, boardSlug: 'rules', boardName: '규칙과 지시문 공유', title: '리뷰 답글 규칙', bodyExcerpt: '손님이라고 부른다', meta: null, authorName: '국밥집 사장', isAuthor: false, reactionCount: 3, commentCount: 1, acceptedCommentId: null, myReacted: false, createdAt: new Date().toISOString(), editedAt: null },
  { id: 'p2', boardSlug: 'qna', boardName: '질문과 답변', title: '존댓말이 섞입니다', bodyExcerpt: '', meta: null, authorName: '나', isAuthor: true, reactionCount: 0, commentCount: 1, acceptedCommentId: 'c3', myReacted: true, createdAt: new Date().toISOString(), editedAt: null }];
function fakeApi(over = {}) {
  const calls = [];
  const answer = (name, input) => { calls.push([name, input]); const a = over[name]; return Promise.resolve(typeof a === 'function' ? a(input) : a); };
  const api = Object.fromEntries([...COMMUNITY_ACTIONS, 'diagnoseLocal', 'prepareConsent'].map(n => [n, input => answer(n, input)]));
  over.readFeed ??= () => ({ ok: true, signedIn: true, boards: [], posts: FEED, page: 1, pageSize: 20, hasMore: true, viewer: { signedIn: true } });
  over.readPost ??= id => ({ ok: true, signedIn: true, post: { id, boardSlug: 'rules', boardName: '규칙과 지시문 공유', state: 'visible', deletedPlaceholder: false, title: '리뷰 답글 규칙', body: '쓰는 법\n\n```\n- 손님이라고 부른다\n```', authorName: '나', isAuthor: true, reactionCount: 1, commentCount: 1, acceptedCommentId: null, myReacted: false, createdAt: new Date().toISOString(), editedAt: null, meta: { department: '손님 응대' } },
    comments: [{ id: 'c1', postId: id, body: '잘 맞습니다', authorName: '원장', isAuthor: false, accepted: false, reactionCount: 0, myReacted: false, createdAt: new Date().toISOString() }] });
  return { api, calls };
}
function room(over) {
  const f = fakeApi(over); let paints = 0; const copied = [];
  const r = createSolioCommunityRoom({ api: f.api, changed: () => { paints += 1; }, copy: async t => { copied.push(t); return true; } });
  return { r, ...f, copied, paints: () => paints };
}
test('방: 열면 전체 목록을 읽고, 게시판 · 정렬 · 찾기 · 더 보기 · 내가 쓴 글 탭이 같은 길로 다시 읽는다', async () => {
  const h = room();
  h.r.open(); await flush();
  let sc = h.r.scene();
  assert.deepEqual([sc.view, sc.tab, sc.board, sc.sort, sc.feed.items.length, sc.feed.more], ['list', 'feed', 'all', 'latest', 2, true]);
  assert.deepEqual(sc.boards.map(b => b[0]), ['전체', 'AI 활용 사례', '질문과 답변', '규칙과 지시문 공유']);
  assert.deepEqual(sc.sorts.map(s => s[0]), ['최신순', '크레딧 의뢰순', '공감순', '답변 기다림']);
  assert.deepEqual(sc.feed.items.map(i => [i.board, i.excerpt, i.reacted, i.answered]), [['rules', '손님이라고 부른다', false, false], ['qna', '', true, true]], '서버 칸(boardSlug · bodyExcerpt · myReacted · acceptedCommentId)을 읽는다');
  await h.r.handle({ act: 'cm-board', arg: 'qna' }); await h.r.handle({ act: 'cm-sort', arg: 'unanswered' });
  await h.r.handle({ act: 'cm-search', fields: { 'cm-q': ' 말투 ' } }); await flush();
  assert.deepEqual(h.calls.filter(c => c[0] === 'readFeed').at(-1)[1], { board: 'qna', sort: 'unanswered', q: '말투', page: undefined });
  await h.r.handle({ act: 'cm-more' }); await flush();
  assert.equal(h.calls.filter(c => c[0] === 'readFeed').at(-1)[1].page, 2, '서버 page · hasMore로 다음 쪽(2)을 묻는다');
  await h.r.handle({ act: 'cm-tab', arg: 'mine' }); await flush();
  assert.equal(h.r.scene().view, 'mine');
  assert.equal(h.calls.at(-1)[0], 'myPosts');
  h.r.close();
  assert.equal(h.r.scene(), null);
});
test('방: 글 상세는 원문 복사 · 공감 · 댓글 · 채택 · 고치기 · 지우기 · 신고를 잇고, 작성자가 지운 글은 자리표시자만 보인다', async () => {
  const h = room({ toggleReact: { ok: true, reacted: true, count: 2 }, createComment: { ok: true, id: 'c9' }, acceptComment: { ok: true, accepted: true }, deleteOwn: { ok: true }, report: { ok: true, blinded: false } });
  h.r.open({ postId: POST_ID }); await flush();
  let sc = h.r.scene();
  assert.equal(sc.view, 'post');
  assert.deepEqual(sc.post.blocks.map(b => b.type), ['text', 'code']);
  assert.deepEqual([sc.post.mine, sc.post.canWeb, sc.post.meta], [true, true, [['쓰는 부서', '손님 응대']]]);
  await h.r.handle({ act: 'cm-copy', arg: '0' });
  assert.deepEqual(h.copied, ['- 손님이라고 부른다']);
  await h.r.handle({ act: 'cm-react', arg: 'post:' + POST_ID });
  assert.deepEqual([h.r.scene().post.reacted, h.r.scene().post.reactionCount], [true, 2]);
  await h.r.handle({ act: 'cm-comment', fields: { 'cm-comment': `키 ${KEY.ghp}` } });
  assert.equal(h.calls.some(c => c[0] === 'createComment'), false, '비밀값 댓글은 보내지 않는다');
  await h.r.handle({ act: 'cm-comment', fields: { 'cm-comment': '메일 a@b.co 로' } });
  assert.deepEqual(h.calls.find(c => c[0] === 'createComment')[1], { postId: POST_ID, body: '메일 ●●● 로' });
  await h.r.handle({ act: 'cm-report', arg: 'comment:c1' });
  assert.equal(h.r.scene().modal.kind, 'report');
  await h.r.handle({ act: 'cm-report-send', fields: {} });
  assert.equal(h.r.scene().modal.error, '신고 사유를 하나 골라 주세요.');
  await h.r.handle({ act: 'cm-report-reason', arg: 'spam' }); await h.r.handle({ act: 'cm-report-send', fields: { 'cm-modal-text': '' } });
  assert.deepEqual(h.calls.find(c => c[0] === 'report')[1], { targetType: 'comment', targetId: 'c1', reason: 'spam' });
  assert.equal(h.r.scene().modal, null);
  await h.r.handle({ act: 'cm-delete', arg: 'post:' + POST_ID }); await h.r.handle({ act: 'cm-delete-yes' }); await flush();
  assert.deepEqual([h.r.scene().view, h.r.scene().live], ['list', '글을 지웠습니다.']);
  const g = room({ readPost: id => ({ ok: true, post: { id, boardSlug: 'qna', boardName: '질문과 답변', state: 'deleted', deletedPlaceholder: true, title: null, body: null, meta: null, authorName: null, isAuthor: false, reactionCount: 0, commentCount: 1, acceptedCommentId: null, myReacted: false, createdAt: new Date().toISOString(), editedAt: null }, comments: [{ id: 'c5', postId: id, body: '남은 댓글', authorName: '원장', isAuthor: false, accepted: false, reactionCount: 0, myReacted: false, createdAt: new Date().toISOString() }] }) });
  g.r.open({ postId: 'p9' }); await flush();
  sc = g.r.scene();
  assert.deepEqual([sc.post.placeholder, sc.post.boardName, sc.canComment, sc.comments.length], [true, '질문과 답변', false, 1]);
});
test('방: 글쓰기는 비밀값이면 막고, 개인정보는 가린 미리 보기 그대로 올린 뒤 그 글로 간다. Esc는 한 걸음씩 물러난다', async () => {
  const h = room({ createPost: { ok: true, id: POST_ID, masked: true } });
  h.r.open(); await flush();
  await h.r.handle({ act: 'cm-new' });
  await h.r.handle({ act: 'cm-draft-board', arg: 'rules', fields: {} });
  await h.r.handle({ act: 'cm-input', fields: { 'cm-title': '규칙', 'cm-body': `C:\\Users\\hong\\CLAUDE.md\n${KEY.jwt}`, 'cm-department': '손님 응대' } });
  let pv = h.r.scene().compose.preview;
  assert.deepEqual([pv.blocked, pv.secretLabels, pv.maskLabels], [true, ['접속 토큰'], ['내 컴퓨터 사용자 이름']]);
  await h.r.handle({ act: 'cm-submit', fields: {} });
  assert.equal(h.calls.some(c => c[0] === 'createPost'), false);
  assert.match(h.r.scene().compose.error, /비밀값으로 보이는 글자/);
  await h.r.handle({ act: 'cm-submit', fields: { 'cm-body': 'C:\\Users\\hong\\CLAUDE.md 를 고칩니다' } }); await flush();
  assert.deepEqual(h.calls.find(c => c[0] === 'createPost')[1], { board: 'rules', title: '규칙', body: 'C:\\Users\\●●●\\CLAUDE.md 를 고칩니다', meta: { department: '손님 응대' } });
  let sc = h.r.scene();
  assert.deepEqual([sc.view, sc.live], ['post', '글을 올렸습니다. 개인정보로 보이는 부분은 가린 채로 올렸습니다.']);
  await h.r.handle({ act: 'cm-report', arg: 'post:' + POST_ID });
  assert.equal(h.r.escape(), true); assert.equal(h.r.scene().modal, null);
  assert.equal(h.r.escape(), true); assert.equal(h.r.scene().view, 'list');
  assert.equal(h.r.escape(), false, '목록에서는 방을 닫을 차례다');
  const out = room({ readFeed: { ok: true, signedIn: false, posts: [], page: 1, pageSize: 20, hasMore: false } });
  out.r.open(); await flush();
  await out.r.handle({ act: 'cm-new' });
  assert.deepEqual([out.r.scene().view, out.r.scene().live], ['list', 'SYNK ID로 로그인하면 이어서 할 수 있습니다.']);
});
test('방: 내가 쓴 글은 본문 없이 상태만 보이고, 운영자 삭제 30일 안의 글만 이의 신청을 받는다', async () => {
  const day = 24 * 3600e3, now = Date.now();
  // 서버 community-my-posts 칸 그대로: { targetType, id, state, blind_reason, created_at, deleted_at, appealed }
  const items = [{ targetType: 'post', id: 'p10', state: 'blinded', blind_reason: 'report_spam', created_at: new Date(now - day).toISOString(), deleted_at: null, appealed: false },
    { targetType: 'post', id: 'p11', state: 'deleted_by_admin', blind_reason: 'report_pii', created_at: new Date(now - 2 * day).toISOString(), deleted_at: new Date(now - day).toISOString(), appealed: false },
    { targetType: 'post', id: 'p12', state: 'deleted_by_admin', blind_reason: 'spam', created_at: new Date(now - 45 * day).toISOString(), deleted_at: new Date(now - 40 * day).toISOString(), appealed: false },
    { targetType: 'comment', id: 'c7', state: 'visible', created_at: new Date(now).toISOString(), deleted_at: null, appealed: false },
    { targetType: 'post', id: 'p14', state: 'blinded', blind_reason: 'reports_threshold', created_at: new Date(now).toISOString(), deleted_at: null, appealed: false }];
  const h = room({ myPosts: { ok: true, items }, appeal: { ok: true, appealId: 'a1' } });
  h.r.open(); await flush();
  await h.r.handle({ act: 'cm-tab', arg: 'mine' }); await flush();
  const sc = h.r.scene();
  assert.deepEqual(sc.mine.items.map(i => [i.id, i.stateLabel, i.reason, i.appealable]), [['p10', '검토 중', '스팸이나 광고', false], ['p11', '운영자 삭제', '개인정보나 비밀값 노출', true], ['p12', '운영자 삭제', '스팸이나 광고', false], ['c7', '공개 중', '', false], ['p14', '검토 중', '여러 분의 신고', false]]);
  assert.ok(!JSON.stringify(sc.mine).includes('title'));
  await h.r.handle({ act: 'cm-appeal', arg: 'post:p12' });
  assert.equal(h.r.scene().modal, null, '30일이 지난 글은 열리지 않는다');
  await h.r.handle({ act: 'cm-appeal', arg: 'post:p11' });
  await h.r.handle({ act: 'cm-appeal-send', fields: { 'cm-modal-text': '연락처 010-1234-5678 를 지웠습니다' } });
  assert.deepEqual(h.calls.find(c => c[0] === 'appeal')[1], { targetType: 'post', targetId: 'p11', reason: '연락처 ●●● 를 지웠습니다' });
  assert.equal(appealable({ state: 'deleted_by_admin', appealed: true }), false);
  assert.deepEqual(splitBody('그냥 규칙 한 줄', 'rules'), [{ type: 'code', text: '그냥 규칙 한 줄' }]);
});
test('방: 닫았다 연 뒤 늦게 온 앞 세대의 답은 새 화면을 덮지 않는다', async () => {
  let release;
  const slow = new Promise(r => { release = r; });
  let n = 0;
  const h = room({ readFeed: () => (++n === 1 ? slow : { ok: true, posts: [FEED[1]], page: 1, hasMore: false }) });
  h.r.open(); h.r.close(); h.r.open(); await flush();
  release({ ok: true, posts: FEED, page: 1, hasMore: true }); await flush();
  assert.deepEqual(h.r.scene().feed.items.map(i => i.id), ['p2']);
});

/* ── 4. 그리기(작은 DOM) ── */
function mini() {
  const { window, document } = createMiniWindow();
  const host = document.createElement('section'); host.className = 'room-community oss-host fx-host'; document.body.append(host);
  return { window, document, host };
}
const words = el => el.textContent.replace(/\s+/g, ' ');
test('그리기: 목록에는 탭 · 게시판 · 정렬 · 찾기 · 웹에서 열기 · 새 글 쓰기와 꽉 찬 흰 알약 하나(솔리오에게 먼저 진단받기)가 서고, 글쓰기 미리 보기는 쓰는 대로 바뀐다', async () => {
  const { document, host } = mini();
  const h = room({ createPost: { ok: true, id: POST_ID } });
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open(); await flush(); view.render(h.r.scene());
  assert.equal(host.querySelectorAll('.oss-pill').length, 1);
  assert.equal(host.querySelector('.oss-pill').textContent, '솔리오에게 먼저 진단받기');
  assert.equal(host.querySelector('[data-fx-act="cm-new"]').textContent, '새 글 쓰기');
  assert.ok(host.querySelector('[data-fx-act="cm-web"]'));
  assert.deepEqual([...host.querySelectorAll('[data-fx-act="cm-tab"]')].map(b => b.textContent), ['글 둘러보기', '내 진단 요청', '내가 쓴 글']);
  assert.equal(host.querySelectorAll('[data-fx-act="cm-open"]').length, 2);
  host.querySelector('[data-fx-act="cm-new"]').click(); await flush(); view.render(h.r.scene());
  const body = host.querySelector('[data-fx-f="cm-body"]'), title = host.querySelector('[data-fx-f="cm-title"]'), submit = host.querySelector('[data-cm-submit]');
  assert.equal(submit.disabled, true);
  title.value = '규칙'; body.value = `메일 a@b.co\n${KEY.ant}`;
  body.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  const pv = host.querySelector('[data-cm-preview]');
  assert.match(words(pv), /비밀값으로 보이는 글자가 있어 올릴 수 없습니다\./);
  assert.match(words(pv), /메일 주소 1곳을 ●●●로 가린 채로 올립니다\./);
  assert.equal(submit.disabled, true, '비밀값이 있으면 올리기가 잠긴다');
  body.value = '메일 a@b.co 로 연락';
  body.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  assert.equal(submit.disabled, false);
  assert.match(words(host.querySelector('.cm-final-b')), /메일 ●●● 로 연락/);
  assert.equal(host.querySelectorAll('.oss-pill').length, 1, '글쓰기에서는 올리기만 꽉 찬 알약이다');
  // 화면 글에 가운뎃점과 줄표를 쓰지 않는다
  assert.ok(!/[·—]/.test(host.textContent));
});

/* ── 5. 직원 규칙 「커뮤니티에 공유」 ── */
const SHA = 'a'.repeat(64);
const RULES_SNAP = (role = '고객 문의에 답합니다. 담당 메일 boss@shop.kr', bans = ['환불을 약속하지 않는다', '경로 C:\\Users\\hong\\shop 밖을 건드리지 않는다']) => ({ ok: true,
  department: { id: 'dev001', name: '개발부', tool: 'claude', role, prohibitions: bans, kind: 'folder', folderName: 'shop' },
  globalRules: { reportStyle: 'brief', permissionMode: 'confirm', chosen: true, guidanceLines: [] }, effectiveOrder: [],
  markdownFiles: [{ fileName: 'CLAUDE.md', exists: true, readable: true, content: `# 규칙\n토큰 ${KEY.jwt}\n`, sha256: SHA, bytes: 100, updatedAt: 1, symlinkBlocked: false, tooLarge: false },
    { fileName: 'AGENTS.md', exists: false, readable: false, content: null, sha256: null, bytes: 0, updatedAt: null, symlinkBlocked: false, tooLarge: false }], folderState: 'ok' });
function rulesHarness({ snap = RULES_SNAP(), post = { ok: true, id: POST_ID } } = {}) {
  const posts = [], opened = [];
  const api = { snapshot: async () => snap, saveDepartmentRules: async () => ({ ok: true }), saveMarkdown: async () => ({ ok: true }) };
  const community = { createPost: async input => { posts.push(input); return typeof post === 'function' ? post(input) : post; } };
  let paints = 0;
  const r = createEmployeeRulesRoom({ api, community, openCommunity: id => { opened.push(id); return true; }, changed: () => { paints += 1; } });
  return { r, posts, opened, paints: () => paints };
}
test('직원 규칙: 「커뮤니티에 공유」는 바로 올리지 않고 가림 미리 보기를 열며, 「올리기」를 눌러야 가린 글이 규칙 게시판으로 간다', async () => {
  const h = rulesHarness();
  h.r.open('dev001'); await flush();
  assert.equal(h.r.scene().canShare, true);
  await h.r.handle({ act: 'er-share', fields: {} });
  assert.equal(h.posts.length, 0, '누르기만 해서는 올라가지 않는다');
  const sh = h.r.scene().share;
  assert.equal(sh.title, '개발부 부서 규칙');
  assert.equal(sh.preview.blocked, false);
  assert.deepEqual(sh.preview.maskLabels.sort(), ['내 컴퓨터 사용자 이름', '메일 주소'].sort());
  assert.match(sh.preview.masked.body, /담당 메일 ●●●/);
  assert.match(sh.preview.masked.body, /C:\\Users\\●●●\\shop/);
  await h.r.handle({ act: 'er-input', fields: { 'er-share-title': '쇼핑몰 개발부 규칙' } });
  await h.r.handle({ act: 'er-share-send', fields: {} });
  assert.equal(h.posts.length, 1);
  assert.deepEqual([h.posts[0].board, h.posts[0].title, h.posts[0].meta], ['rules', '쇼핑몰 개발부 규칙', { feature: '부서 규칙', department: '개발부', ruleSource: 'role' }]);
  assert.ok(!h.posts[0].body.includes('boss@shop.kr') && !h.posts[0].body.includes('hong'), '가린 글만 보낸다');
  assert.match(h.posts[0].body, /^쓰는 부서: 개발부\n\n```\n# 부서 역할\n/);
  assert.deepEqual(h.r.scene().share.done, { postId: POST_ID, masked: true, pending: false });
  await h.r.handle({ act: 'er-share-view' });
  assert.deepEqual([h.opened, h.r.scene().share], [[POST_ID], null]);
});
test('직원 규칙: 지침 파일에 비밀값(JWT)이 있으면 붉은 경고와 함께 올리기를 잠그고 보내지 않는다', async () => {
  const h = rulesHarness();
  h.r.open('dev001'); await flush();
  await h.r.handle({ act: 'er-tab', arg: 'md', fields: {} });
  await h.r.handle({ act: 'er-share', fields: {} });
  const sh = h.r.scene().share;
  assert.deepEqual([sh.sourceName, sh.title, sh.preview.blocked, sh.preview.secretLabels], ['CLAUDE.md', '개발부 CLAUDE.md 지침 파일', true, ['접속 토큰']]);
  await h.r.handle({ act: 'er-share-send', fields: {} });
  assert.equal(h.posts.length, 0);
  assert.match(h.r.scene().share.error, /비밀값으로 보이는 글자/);
  // 쓰던 글에서 지우면 다시 열어 올릴 수 있다
  await h.r.handle({ act: 'er-share-close' });
  await h.r.handle({ act: 'er-input', arg: 'CLAUDE.md', fields: { 'er-md': '# 규칙\n존댓말로 답한다\n' } });
  await h.r.handle({ act: 'er-share', fields: {} });
  assert.equal(h.r.scene().share.preview.blocked, false);
  await h.r.handle({ act: 'er-share-send', fields: {} });
  assert.equal(h.posts.length, 1);
  assert.deepEqual(h.posts[0].meta, { feature: '부서 규칙', department: '개발부', ruleSource: 'md', fileName: 'CLAUDE.md' });
  assert.equal(rulesShareDraft({ source: 'role', deptName: '개발부', role: '', bans: [] }).empty, true);
});
test('직원 규칙: 서버가 거절하면 까닭을 알리고, 커뮤니티 다리가 없으면 단추를 세우지 않는다', async () => {
  const h = rulesHarness({ post: { ok: false, code: 'SANCTIONED' } });
  h.r.open('dev001'); await flush();
  await h.r.handle({ act: 'er-share', fields: {} });
  await h.r.handle({ act: 'er-share-send', fields: {} });
  assert.match(h.r.scene().share.error, /쓸 수 없는 계정/);
  assert.equal(h.r.scene().share.done, null);
  const bare = createEmployeeRulesRoom({ api: { snapshot: async () => RULES_SNAP() }, changed: () => {} });
  bare.open('dev001'); await flush();
  assert.equal(bare.scene().canShare, false);
});
test('직원 규칙 그리기: 두 탭 모두 저장 알약 옆에 조용한 「커뮤니티에 공유」가 서고, 미리 보기는 비밀값이면 올리기를 잠근다', async () => {
  const { document, host } = mini();
  const h = rulesHarness();
  const view = createEmployeeRulesView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open('dev001'); await flush(); view.render(h.r.scene());
  const shareBtn = () => host.querySelector('[data-er-share]');
  assert.equal(shareBtn().textContent, '커뮤니티에 공유');
  assert.ok(!shareBtn().classList.contains('oss-pill'), '보조 단추는 흰 알약이 아니다');
  assert.equal(host.querySelectorAll('.oss-pill').length, 1, '탭마다 꽉 찬 흰 알약은 저장 하나다');
  host.querySelector('[data-fx-act="er-tab"][data-fx-arg="md"]').click(); await flush(); view.render(h.r.scene());
  assert.equal(shareBtn().textContent, '커뮤니티에 공유');
  shareBtn().click(); await flush(); view.render(h.r.scene());
  const panel = host.querySelector('[data-er-share-panel]');
  assert.ok(panel);
  assert.ok(panel.querySelector('[data-er-share-blocked]'));
  assert.equal(panel.querySelector('[data-er-share-send]').disabled, true);
  assert.equal(h.posts.length, 0);
  assert.ok(!/[·—]/.test(panel.textContent));
});

/* ── 6. 검정 구 얼굴: 「알림」 옆 「커뮤니티」 단추와 방 ── */
const ACCOUNT = '20000000-0000-4000-8000-000000000002';
const tick = () => new Promise(resolve => setImmediate(resolve));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); await new Promise(r => setTimeout(r, 2)); } }
async function until(check, what, tries = 1000) {
  for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await settle(1); }
  assert.fail(`기다린 모습이 오지 않았습니다: ${what}`);
}
test('얼굴: 회원에게 「알림」 옆 「커뮤니티」가 서고, 누르면 뒤 방을 지킨 채 커뮤니티 방이 열리며 Esc로 돌아간다', async t => {
  const { window, document } = createMiniWindow();
  globalThis.document = document; globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const root = document.createElement('div'); root.id = 'portal-entry'; document.body.append(root);
  const f = fakeApi();
  const face = mountOrbFace(root, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    solioCommunity: f.api, getReducedMotion: () => true,
  });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  const btn = await until(() => { const b = root.querySelector('[data-community-btn]'); return b && !b.hidden ? b : null; }, 'the 커뮤니티 button');
  const inboxBtn = root.querySelector('[data-inbox-btn]');
  assert.equal(inboxBtn.hidden, false);
  assert.equal(btn.textContent, '커뮤니티');
  assert.equal(btn.dataset.orbAct, 'community');
  // DOM은 보이는 차례(찾기, 커뮤니티, 알림, 설정)대로라 커뮤니티 다음이 알림이다(GPT 2차 검수 GA8). 큰 DOM 객체를 견주지 않고 참 거짓만 본다
  assert.ok(btn.nextElementSibling === inboxBtn, '알림 단추 바로 옆(DOM에서는 바로 앞)에 선다');
  const stage = root.querySelector('.orb-stage'), host = root.querySelector('[data-room="solio-community"]');
  assert.equal(host.hidden, true);
  btn.click();
  await until(() => !host.hidden && host.querySelectorAll('[data-fx-act="cm-open"]').length === 2, 'the open community room with its list');
  assert.equal(stage.dataset.community, '1');
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  assert.equal(f.calls[0][0], 'readFeed');
  host.querySelector('[data-fx-act="cm-open"]').click();
  await until(() => host.querySelector('.cm-post-title'), 'the post detail');
  document.activeElement?.dispatchEvent?.(new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settle();
  assert.equal(host.hidden, false, '첫 Esc는 목록으로 물러난다');
  assert.ok(host.querySelector('[data-fx-act="cm-board"]'));
  (document.activeElement || document.body).dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settle();
  assert.equal(host.hidden, true);
  assert.ok(!('community' in stage.dataset));
  assert.equal(document.activeElement, btn, '닫으면 초점이 단추로 돌아온다');
  assert.deepEqual(window.__errors || [], []);
});

/* ── 7. GPT 6.2 검수 지적 반영(12-05): 검사기 네 판 동기화 · 응답 뒤 계정 세대 · pendingReview · meta 보존 · 본문 한도 · 동적 펜스 · 기타 신고 ── */
test('검사기 네 판: 서버 정본(SYNK-talk)과 웹 · 본체 · 화면의 「공용 검사기 본문」이 바이트 단위로 같고, 새 패턴을 함께 잡는다', t => {
  const core = s => { const a = s.indexOf('// <공용 검사기 본문>'), b = s.indexOf('// </공용 검사기 본문>'); assert.ok(a >= 0 && b > a); return Buffer.from(s.slice(a, b), 'utf8'); };
  const read = u => fs.readFileSync(u, 'utf8');
  const web = core(read(new URL('../../experiences/solio-community/src/scanner.mjs', import.meta.url)));
  assert.ok(core(source('src/solio-community-scanner.cjs')).equals(web));
  assert.ok(core(source('renderer/solio-community-scanner.mjs')).equals(web));
  const talk = process.env.SYNK_TALK_DIR;
  if (!talk) { t.diagnostic('SYNK_TALK_DIR가 없어 서버 판 대조는 웹 시험에 맡긴다'); }
  else assert.ok(core(fs.readFileSync(talk + '/lib/solio-community-scanner.js', 'utf8')).equals(web), '서버 정본과 바이트 단위로 같다');
  const bs = '\\';
  const home = ['C:', 'Users', 'Jane Doe', 'file.md'].join(bs);
  for (const S of [C, R, W]) {
    assert.equal(S.scanWithLabels(home).masked, ['C:', 'Users', '●●●', 'file.md'].join(bs), '공백 있는 홈 경로');
    assert.equal(S.scanWithLabels('번호 9001011234567 끝').masked, '번호 ●●● 끝', '하이픈 없는 주민번호');
    assert.equal(S.scanWithLabels('사업자 123 45 67890').masked, '사업자 ●●●');
    assert.equal(S.scanWithLabels('사업자 123.45.67890').masked, '사업자 ●●●');
    assert.equal(S.scanWithLabels('김민수 님 ●●●').nameContact, true, '가린 연락처 옆 한글 실명');
    assert.equal(S.scanWithLabels('Jane Doe ●●●').nameContact, true, '가린 연락처 옆 영문 실명');
    assert.equal(S.scanWithLabels({ title: 't', body: 'b', meta: { ruleSource: ['C:', 'Users', 'hong', 'x'].join(bs) } }).masked.meta.ruleSource, ['C:', 'Users', '●●●', 'x'].join(bs), 'meta 칸도 본다');
  }
});
test('본체: 인증 요청(myPosts · 쓰기)도 답을 받은 뒤 계정 세대를 다시 보고, 그사이 바뀌거나 로그아웃했으면 답 본문을 넘기지 않는다', async () => {
  const leak = { ok: true, items: [{ id: P1, state: 'visible', title: '앞 회원의 글' }] };
  const sw = service({ reply: (url, init, box) => { box.login = { id: '22222222-2222-4222-8222-222222222222', generation: 1 }; return { status: 200, body: leak }; } });
  assert.deepEqual(await sw.svc.myPosts(), { ok: false, code: 'ACCOUNT_CHANGED' });
  assert.equal(sw.calls.length, 1, '요청은 나갔지만 답은 버린다');
  const gen = service({ reply: (url, init, box) => { box.login = { ...ME, generation: 4 }; return { status: 200, body: { ok: true, id: P2, pendingReview: false } }; } });
  assert.deepEqual(await gen.svc.createPost({ board: 'qna', title: '질문', body: '본문' }), { ok: false, code: 'ACCOUNT_CHANGED' });
  const out = service({ reply: (url, init, box) => { box.login = null; return { status: 200, body: { ok: true, reacted: true, count: 1 } }; } });
  assert.deepEqual(await out.svc.toggleReact({ targetType: 'post', targetId: P1 }), { ok: false, code: 'ACCOUNT_CHANGED' });
  for (const action of ['report', 'appeal', 'deleteOwn', 'acceptComment', 'createComment', 'editPost']) {
    const h = service({ reply: (url, init, box) => { box.login = null; return { status: 200, body: { ok: true, secret: 'x' } }; } });
    const input = { report: { targetType: 'post', targetId: P1, reason: 'spam' }, appeal: { targetType: 'post', targetId: P1, reason: '다시 봐 주세요' }, deleteOwn: { targetType: 'post', targetId: P1 },
      acceptComment: C1, createComment: { postId: P1, body: '댓글' }, editPost: { postId: P1, title: '제목', body: '본문' } }[action];
    assert.deepEqual(await h.svc.call(action, input), { ok: false, code: 'ACCOUNT_CHANGED' }, action);
  }
  const same = service({ reply: () => ({ status: 200, body: leak }) });
  assert.deepEqual((await same.svc.myPosts()).items, leak.items, '같은 계정이면 그대로 건넨다');
});
test('본체: 신고 사유는 서버와 같은 여섯 가지(기타 포함)이고, 서버 meta 칸(ruleSource · fileName)을 그대로 보낸다', async () => {
  const { svc, calls } = service({ reply: () => ({ status: 200, body: { ok: true } }) });
  const M = require('../src/solio-community.cjs');
  assert.deepEqual([...M.REPORT_REASONS], ['spam', 'pii', 'abuse', 'copyright', 'illegal', 'other']);
  assert.deepEqual([...M.META_KEYS], ['industry', 'feature', 'department', 'before', 'after', 'ruleSource', 'fileName']);
  assert.equal((await svc.report({ targetType: 'comment', targetId: C1, reason: 'other' })).ok, true);
  assert.equal(calls.at(-1).body.reason, 'other');
  assert.deepEqual(ROOM_REASONS.map(r => r.id), [...M.REPORT_REASONS]);
  assert.equal(ROOM_REASONS.at(-1).name, '기타');
  await svc.editPost({ postId: P1, title: '제목', body: '본문', meta: { department: '개발부', before: '전', after: '후', ruleSource: 'md', fileName: 'CLAUDE.md' } });
  assert.deepEqual(calls.at(-1).body.meta, { department: '개발부', before: '전', after: '후', ruleSource: 'md', fileName: 'CLAUDE.md' });
});
test('방: pendingReview 글은 열리지 않는 상세로 가지 않고 안내와 함께 내가 쓴 글로 돌아가며, 댓글은 글에 머물며 알린다', async () => {
  const h = room({ createPost: { ok: true, id: P2, pendingReview: true }, myPosts: { ok: true, items: [] } });
  h.r.open(); await flush();
  await h.r.handle({ act: 'cm-new' });
  await h.r.handle({ act: 'cm-submit', fields: { 'cm-title': '링크 소개', 'cm-body': '참고 https://example.com' } }); await flush();
  let sc = h.r.scene();
  assert.deepEqual([sc.view, sc.tab, sc.live], ['mine', 'mine', PENDING_MESSAGE]);
  assert.equal(PENDING_MESSAGE, '새 계정의 링크가 들어간 글은 운영 확인 뒤에 공개됩니다.');
  assert.equal(h.calls.some(c => c[0] === 'readPost'), false, '열리지 않는 상세를 읽지 않는다');
  assert.equal(h.calls.at(-1)[0], 'myPosts');
  const e = room({ editPost: { ok: true, pendingReview: true }, myPosts: { ok: true, items: [] } });
  e.r.open({ postId: POST_ID }); await flush();
  await e.r.handle({ act: 'cm-edit' });
  await e.r.handle({ act: 'cm-submit', fields: { 'cm-body': '링크 https://example.com' } }); await flush();
  assert.deepEqual([e.r.scene().view, e.r.scene().live], ['mine', PENDING_MESSAGE]);
  assert.equal(e.calls.filter(c => c[0] === 'readPost').length, 1, '고친 뒤 상세를 다시 읽지 않는다');
  const c = room({ createComment: { ok: true, id: 'c9', pendingReview: true } });
  c.r.open({ postId: POST_ID }); await flush();
  await c.r.handle({ act: 'cm-comment', fields: { 'cm-comment': '참고 https://example.com' } }); await flush();
  assert.deepEqual([c.r.scene().view, c.r.scene().live], ['post', '새 계정의 링크가 들어간 댓글은 운영 확인 뒤에 공개됩니다.']);
});
test('방: 글을 고칠 때 편집기에 없는 기존 meta(before · after · ruleSource · fileName)를 지우지 않고 그 위에 고친 칸만 덮는다', async () => {
  const meta = { department: '손님 응대', industry: '카페', before: '하나씩 답장', after: '자동 답장', ruleSource: 'md', fileName: 'CLAUDE.md' };
  const h = room({ readPost: id => ({ ok: true, signedIn: true, post: { id, boardSlug: 'rules', state: 'visible', deletedPlaceholder: false, title: '규칙', body: '본문', authorName: '나', isAuthor: true, reactionCount: 0, commentCount: 0, myReacted: false, createdAt: new Date().toISOString(), editedAt: null, meta }, comments: [] }),
    editPost: { ok: true } });
  h.r.open({ postId: POST_ID }); await flush();
  await h.r.handle({ act: 'cm-edit' });
  await h.r.handle({ act: 'cm-submit', fields: { 'cm-industry': '', 'cm-feature': '부서 규칙', 'cm-department': '개발부' } }); await flush();
  assert.deepEqual(h.calls.find(x => x[0] === 'editPost')[1].meta, { before: '하나씩 답장', after: '자동 답장', ruleSource: 'md', fileName: 'CLAUDE.md', feature: '부서 규칙', department: '개발부' }, '비운 업종은 빠지고 나머지는 남는다');
  const n = room({ createPost: { ok: true, id: P2 } });
  n.r.open(); await flush();
  await n.r.handle({ act: 'cm-new' });
  await n.r.handle({ act: 'cm-submit', fields: { 'cm-title': '새 글', 'cm-body': '본문' } }); await flush();
  assert.deepEqual(n.calls.find(x => x[0] === 'createPost')[1].meta, {}, '새 글에는 남은 meta가 없다');
});
test('동적 펜스: 원문 안 백틱보다 긴 펜스로 감싸고, 읽는 쪽 splitBody가 원문을 자르지 않고 그대로 돌려준다', () => {
  assert.equal(fenceFor('그냥 글'), '```');
  assert.equal(fenceFor('예시\n```js\nx\n```'), '````');
  assert.equal(fenceFor('````` 다섯'), '``````');
  const text = '# 규칙\n아래처럼 답한다\n```md\n- 존댓말\n```\n끝 `짧은 코드`';
  const role = rulesShareDraft({ source: 'role', deptName: '개발부', role: text, bans: [] });
  assert.match(role.body, /\n````\n# 부서 역할\n/);
  const md = rulesShareDraft({ source: 'md', deptName: '개발부', fileName: 'CLAUDE.md', text });
  assert.match(md.body, /^쓰는 부서: 개발부\n\n````\n# 규칙\n/);
  const blocks = splitBody(md.body, 'rules');
  assert.deepEqual(blocks.map(b => b.type), ['text', 'code', 'text']);
  assert.equal(blocks[1].text, text, '원문이 중간에 잘리지 않는다');
  assert.equal(splitBody(role.body, 'rules').find(b => b.type === 'code').text, '# 부서 역할\n' + text);
  // 예전 세 개 펜스 글은 그대로 읽는다
  assert.deepEqual(splitBody('앞\n```\na\n```\n중간\n```js\nb\n```', 'cases').map(b => [b.type, b.text]), [['text', '앞'], ['code', 'a'], ['text', '중간'], ['code', 'b']]);
});
test('직원 규칙: 안내문과 펜스까지 붙인 최종 글이 2만 자를 넘으면 미리 보기에서 경고하고 올리기를 잠근다', async () => {
  const line = '- 손님께는 존댓말로 답한다\n';
  const big = line.repeat(Math.ceil((COMMUNITY_BODY_MAX + 10) / line.length));
  const h = rulesHarness();
  h.r.open('dev001'); await flush();
  await h.r.handle({ act: 'er-tab', arg: 'md', fields: {} });
  await h.r.handle({ act: 'er-input', arg: 'CLAUDE.md', fields: { 'er-md': big } });
  await h.r.handle({ act: 'er-share', fields: {} });
  const sh = h.r.scene().share;
  assert.equal(sh.tooLong, true);
  assert.ok(sh.length > COMMUNITY_BODY_MAX && sh.max === COMMUNITY_BODY_MAX);
  await h.r.handle({ act: 'er-share-send', fields: {} });
  assert.equal(h.posts.length, 0, '넘는 글은 보내지 않는다');
  assert.match(h.r.scene().share.error, /20,000자를 넘습니다/);
  // 원문만 재면 한도 안이어도 안내문과 펜스까지 붙이면 넘는 경계
  const fit = rulesShareDraft({ source: 'md', deptName: '개발부', fileName: 'CLAUDE.md', text: 'x' });
  const room2 = rulesHarness();
  room2.r.open('dev001'); await flush();
  await room2.r.handle({ act: 'er-tab', arg: 'md', fields: {} });
  const extra = [...fit.body].length - 1;
  const edge = '가'.repeat(COMMUNITY_BODY_MAX - extra + 1);
  await room2.r.handle({ act: 'er-input', arg: 'CLAUDE.md', fields: { 'er-md': edge } });
  await room2.r.handle({ act: 'er-share', fields: {} });
  assert.deepEqual([room2.r.scene().share.length, room2.r.scene().share.tooLong], [COMMUNITY_BODY_MAX + 1, true]);
  await room2.r.handle({ act: 'er-share-close' });
  await room2.r.handle({ act: 'er-input', arg: 'CLAUDE.md', fields: { 'er-md': edge.slice(1) } });
  await room2.r.handle({ act: 'er-share', fields: {} });
  assert.deepEqual([room2.r.scene().share.length, room2.r.scene().share.tooLong], [COMMUNITY_BODY_MAX, false]);
  // 그리기: 경고가 서고 올리기 단추가 잠긴다
  const { document, host } = mini();
  const view = createEmployeeRulesView(host, () => {}, document);
  view.render(h.r.scene());
  const panel = host.querySelector('[data-er-share-panel]');
  assert.ok(panel.querySelector('[data-er-share-too-long]'));
  assert.equal(panel.querySelector('[data-er-share-send]').disabled, true);
  assert.ok(!/[·—]/.test(panel.textContent));
});
test('직원 규칙: 공유 답이 pendingReview면 「커뮤니티에서 보기」를 내지 않고 운영 확인 뒤 공개된다고 알린다', async () => {
  const h = rulesHarness({ post: { ok: true, id: POST_ID, pendingReview: true } });
  h.r.open('dev001'); await flush();
  await h.r.handle({ act: 'er-share', fields: {} });
  await h.r.handle({ act: 'er-share-send', fields: {} });
  const sc = h.r.scene();
  assert.deepEqual(sc.share.done, { postId: null, masked: true, pending: true });
  assert.equal(sc.live, PENDING_MESSAGE);
  const { document, host } = mini();
  const view = createEmployeeRulesView(host, () => {}, document);
  view.render(h.r.scene());
  const panel = host.querySelector('[data-er-share-panel]');
  assert.ok(panel.querySelector('[data-er-share-pending]'));
  assert.equal(panel.querySelector('[data-er-share-view]'), null);
  assert.match(panel.textContent, /운영 확인 뒤에 공개됩니다/);
  await h.r.handle({ act: 'er-share-view' });
  assert.deepEqual([h.opened, h.r.scene().share], [[], null], '열리지 않는 글로 데려가지 않고 창만 닫는다');
});

/* ── 8. 2차 GPT 검수 마감(12-05): meta 꼴 보존 · 댓글 실시간 검사 · 채택 중 목록 이동 ── */
test('방 · 본체: 글을 고칠 때 문자열 배열 · 불리언 · 숫자 meta도 버리지 않고 그대로 보낸다', async () => {
  const meta = { department: '손님 응대', before: ['하나씩 답장', '늦은 답'], after: ['자동 답장'], ruleSource: 'md', fileName: 'CLAUDE.md' };
  const extra = { ...meta, pinned: true, version: 3 };
  const h = room({ readPost: id => ({ ok: true, signedIn: true, post: { id, boardSlug: 'rules', state: 'visible', deletedPlaceholder: false, title: '규칙', body: '본문', authorName: '나', isAuthor: true, reactionCount: 0, commentCount: 0, myReacted: false, createdAt: new Date().toISOString(), editedAt: null, meta: extra }, comments: [] }),
    editPost: { ok: true } });
  h.r.open({ postId: POST_ID }); await flush();
  await h.r.handle({ act: 'cm-edit' });
  await h.r.handle({ act: 'cm-submit', fields: { 'cm-department': '개발부' } }); await flush();
  assert.deepEqual(h.calls.find(x => x[0] === 'editPost')[1].meta, { before: ['하나씩 답장', '늦은 답'], after: ['자동 답장'], ruleSource: 'md', fileName: 'CLAUDE.md', pinned: true, version: 3, department: '개발부' });
  // 본체는 서버 꼴(글 · 글 목록 · 참거짓 · 숫자)을 그대로 보내고, 서버가 받지 않는 꼴은 보내지 않는다
  const { svc, calls } = service({ reply: () => ({ status: 200, body: { ok: true } }) });
  assert.equal((await svc.editPost({ postId: P1, title: '제목', body: '본문', meta: { before: ['전 하나', '전 둘'], after: ['후'], department: '개발부' } })).ok, true);
  assert.deepEqual(calls.at(-1).body.meta, { before: ['전 하나', '전 둘'], after: ['후'], department: '개발부' });
  assert.equal((await svc.editPost({ postId: P1, title: '제목', body: '본문', meta: { before: [1, 2] } })).code, 'VALUE');
  assert.equal((await svc.editPost({ postId: P1, title: '제목', body: '본문', meta: { before: Array.from({ length: 21 }, () => 'x') } })).code, 'VALUE');
  assert.equal((await svc.editPost({ postId: P1, title: '제목', body: '본문', meta: { before: { nested: 'x' } } })).code, 'VALUE');
  // 배열 안의 개인정보도 가린 채로 보낸다
  await svc.editPost({ postId: P1, title: '제목', body: '본문', meta: { before: ['연락 a@b.co'] } });
  assert.deepEqual(calls.at(-1).body.meta, { before: ['연락 ●●●'] });
});
test('그리기: 댓글을 쓰는 동안 비밀값이면 경고하고 댓글 달기를 잠그며, 개인정보는 ●●●로 가린 미리 보기를 바로 보인다', async () => {
  const { document, host } = mini();
  const h = room({ createComment: { ok: true, id: 'c9' } });
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open({ postId: POST_ID }); await flush(); view.render(h.r.scene());
  const area = host.querySelector('[data-fx-f="cm-comment"]'), box = host.querySelector('[data-cm-comment-preview]'), go = host.querySelector('[data-cm-comment-submit]');
  assert.ok(area && box && go);
  assert.equal(box.hidden, true, '빈 댓글에는 미리 보기가 없다');
  area.value = `토큰 ${KEY.ghp}`;
  area.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  assert.match(words(box), /비밀값으로 보이는 글자가 있어 댓글을 달 수 없습니다\./);
  assert.equal(go.disabled, true, '비밀값이면 댓글 달기가 잠긴다');
  area.value = '연락은 a@b.co 로';
  area.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  assert.equal(go.disabled, false);
  assert.match(words(box), /메일 주소 1곳을 ●●●로 가린 채로 올립니다\./);
  assert.match(words(box), /연락은 ●●● 로/);
  area.value = '고맙습니다';
  area.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  assert.equal(box.hidden, true);
  assert.ok(!/[·—]/.test(host.textContent));
});
test('방: 도움된 답 고르기 답을 기다리는 사이 목록으로 가도 예외 없이 지나가고 목록을 덮지 않는다', async () => {
  let release;
  const h = room({ acceptComment: () => new Promise(r => { release = () => r({ ok: true, accepted: true }); }) });
  h.r.open({ postId: POST_ID }); await flush();
  const pending = h.r.handle({ act: 'cm-accept', arg: 'c1' });
  await flush();
  await h.r.handle({ act: 'cm-back' }); await flush();
  const before = h.r.scene().view;
  assert.equal(before, 'list', '채택 답을 기다리는 사이 목록으로 갔다');
  release();
  await assert.doesNotReject(pending);
  await flush();
  assert.equal(h.r.scene().view, before, '목록 화면 그대로');
  assert.equal(h.calls.filter(c => c[0] === 'readPost').length, 1, '떠난 글을 다시 읽지 않는다');
});

/* ── 8. 2단계(12-06): 규칙과 지시문 글의 「내 부서에 넣기」. 원문 해석 · 기본 부서와 자리 · 덧붙이기와 바꾸기 · 창 흐름 · 직원 규칙 방으로 바로 가기 ── */
const IMP_SHA = 'b'.repeat(64), IMP_TOKEN = 'c'.repeat(64), IMP_RULES_SHA = 'e'.repeat(64);
const impSnap = ({ id = 'ddev', name = '개발부', tool = 'claude', role = '', bans = [], md = {}, folderState = 'ok', rulesSha256 = IMP_RULES_SHA } = {}) => ({ ok: true, folderToken: IMP_TOKEN, folderState, ...(rulesSha256 ? { rulesSha256 } : {}),
  department: { id, name, tool, role, prohibitions: bans, kind: 'folder', folderName: 'shop' }, globalRules: { reportStyle: 'brief', permissionMode: 'confirm', chosen: true }, effectiveOrder: [],
  markdownFiles: RULES_MD_FILES_T.map(fileName => ({ fileName, exists: false, readable: false, content: null, sha256: null, bytes: 0, symlinkBlocked: false, tooLarge: false, ...(md[fileName] || {}) })) });
const RULES_MD_FILES_T = ['CLAUDE.md', 'AGENTS.md'];
const STRUCTURED = '# 부서 역할\n리뷰에 정중하게 답한다.\n\n# 금지 사항\n- 환불을 약속하지 않는다\n* 가격을 깎아 주지 않는다\n1. 손님 이름을 적지 않는다';

test('가져오기 해석: 「# 부서 역할 / # 금지 사항」을 둘로 나누고, 일반 본문은 역할 글로, 숨은 글자는 지우며 빈 글은 EMPTY다', () => {
  const p = I.parseRuleBlock('\r\n' + STRUCTURED.replace(/\n/g, '\r\n') + '\r\n');
  assert.deepEqual([p.structured, p.role, p.bans], [true, '리뷰에 정중하게 답한다.', ['환불을 약속하지 않는다', '가격을 깎아 주지 않는다', '손님 이름을 적지 않는다']]);
  const h2 = I.parseRuleBlock('## 부서 역할\n답장 담당\n## 금지 사항\n• 욕하지 않는다');
  assert.deepEqual([h2.structured, h2.role, h2.bans], [true, '답장 담당', ['욕하지 않는다']]);
  const plain = I.parseRuleBlock('  손님을 손님이라고 부른다.\n존댓말을 쓴다.  ');
  assert.deepEqual([plain.structured, plain.role, plain.bans], [false, '손님을 손님이라고 부른다.\n존댓말을 쓴다.', []]);
  const ctl = I.parseRuleBlock('# 부서 역할\n정\u200b중\u0007하게\t답한다\n# 금지 사항\n- 환\u202e불\t약속\u0000 안 함');
  assert.deepEqual([ctl.role, ctl.bans], ['정중하게\t답한다', ['환불 약속 안 함']]);
  assert.ok(!I.ROLE_CONTROL.test(ctl.role) && !ctl.bans.some(b => { I.CONTROL.lastIndex = 0; return I.CONTROL.test(b); }));
  for (const empty of ['', '  \n ', '\u200b\u200b', '# 부서 역할\n\n# 금지 사항\n- \u200b']) { const e = I.parseRuleBlock(empty); assert.deepEqual([e.empty, e.code], [true, 'EMPTY'], JSON.stringify(empty)); }
});

test('가져오기 기본값: 글이 가리킨 지침 파일 → 나뉜 역할 · 금지 사항 → 긴 지침은 도구 파일, 부서는 「쓰는 부서」와 같은 이름이 먼저다', () => {
  assert.equal(I.pickDefaultTarget({ rawText: 'x', meta: { fileName: 'AGENTS.md' } }), 'AGENTS.md');
  assert.equal(I.pickDefaultTarget({ rawText: 'x', meta: { fileName: 'CLAUDE.md' } }), 'CLAUDE.md');
  assert.equal(I.pickDefaultTarget({ rawText: 'x', title: '개발부 AGENTS.md 지침 파일' }), 'AGENTS.md');
  assert.equal(I.pickDefaultTarget({ rawText: 'x', title: '우리 CLAUDE.md를 나눕니다' }), 'CLAUDE.md');
  assert.equal(I.pickDefaultTarget({ rawText: 'x', title: 'MYCLAUDE.md' }), 'role', '낱말 경계가 아니면 파일 이름으로 보지 않는다');
  assert.equal(I.pickDefaultTarget({ rawText: STRUCTURED }), 'role');
  assert.equal(I.pickDefaultTarget({ rawText: '짧은 지시문 한 줄' }), 'role');
  const long = '가'.repeat(1001);
  assert.equal(I.pickDefaultTarget({ rawText: long, department: { tool: 'codex' } }), 'AGENTS.md');
  assert.equal(I.pickDefaultTarget({ rawText: long, department: { tool: 'claude' } }), 'CLAUDE.md');
  assert.equal(I.pickDefaultTarget({ rawText: '# 말투\n존댓말\n## 답장\n짧게' }), 'CLAUDE.md', '제목이 둘 넘는 지침 문서');
  const depts = [{ id: 'ddev', name: '개발부' }, { id: 'dcs', name: '손님 응대' }];
  assert.equal(I.pickDefaultDepartment(depts, '  손님 응대 '), 'dcs');
  assert.equal(I.pickDefaultDepartment([{ id: 'dA', name: 'Support' }], 'support'), 'dA', '대소문자를 가리지 않는다');
  assert.equal(I.pickDefaultDepartment(depts, '없는 부서'), 'ddev');
  assert.equal(I.pickDefaultDepartment(depts), 'ddev');
  assert.equal(I.pickDefaultDepartment([], '개발부'), '');
});

test('가져오기 역할: 덧붙이기는 겹치는 금지 사항을 건너뛰고, 바꾸기는 금지 사항이 없는 원문이면 기존 금지 사항을 지킨다. 한도와 비밀값은 본체와 같은 기준으로 막는다', () => {
  const snap = impSnap({ role: '손님 문의에 답한다.', bans: ['환불을 약속하지 않는다', '욕하지 않는다'] });
  const a = I.buildRoleImport({ snap, rawText: STRUCTURED });
  assert.equal(a.ok, true);
  assert.equal(a.role, '손님 문의에 답한다.\n\n리뷰에 정중하게 답한다.');
  assert.deepEqual(a.bans, ['환불을 약속하지 않는다', '욕하지 않는다', '가격을 깎아 주지 않는다', '손님 이름을 적지 않는다']);
  assert.deepEqual([a.mode, a.roleChanged, a.bansChanged, a.hasExisting, a.addedBansCount, a.skippedDupBansCount, a.banCount, a.banMax, a.roleMax, a.hadMask], ['append', true, true, true, 2, 1, 4, 20, 1000, false]);
  const again = I.buildRoleImport({ snap: impSnap({ role: a.role, bans: a.bans }), rawText: STRUCTURED });
  assert.deepEqual([again.ok, again.code, again.text], [false, 'NO_CHANGE', '이 부서에 이미 같은 내용이 들어 있습니다.']);
  const r = I.buildRoleImport({ snap, rawText: '새 역할 글입니다.', mode: 'replace' });
  assert.deepEqual([r.ok, r.role, r.bans, r.roleChanged, r.bansChanged], [true, '새 역할 글입니다.', ['환불을 약속하지 않는다', '욕하지 않는다'], true, false], '금지 사항을 실수로 날리지 않는다');
  const rb = I.buildRoleImport({ snap, rawText: '# 금지 사항\n- 새 금지', mode: 'replace' });
  assert.deepEqual([rb.role, rb.bans, rb.roleChanged], ['손님 문의에 답한다.', ['새 금지'], false]);
  const empty = I.buildRoleImport({ snap: impSnap(), rawText: STRUCTURED });
  assert.deepEqual([empty.hasExisting, empty.role], [false, '리뷰에 정중하게 답한다.']);
  assert.equal(I.buildRoleImport({ snap, rawText: '가'.repeat(990) }).code, 'ROLE_TOO_LONG');
  assert.match(I.buildRoleImport({ snap, rawText: '가'.repeat(990) }).text, /CLAUDE\.md나 AGENTS\.md로 넣어 보세요/);
  const many = '# 금지 사항\n' + Array.from({ length: 19 }, (_, i) => `- 금지 ${i}`).join('\n');
  assert.equal(I.buildRoleImport({ snap, rawText: many }).code, 'LIMIT', '기존 둘 + 새 열아홉은 스물을 넘는다');
  assert.equal(I.buildRoleImport({ snap, rawText: many, mode: 'replace' }).ok, true);
  assert.equal(I.buildRoleImport({ snap, rawText: '# 금지 사항\n- ' + '나'.repeat(201) }).code, 'BAN_TOO_LONG');
  for (const key of [KEY.ant, KEY.jwt, KEY.pem]) {
    const s = I.buildRoleImport({ snap, rawText: `# 부서 역할\n키는 ${key}` });
    assert.deepEqual([s.ok, s.code], [false, 'SECRET_DETECTED'], key.slice(0, 8));
  }
  assert.deepEqual(I.detectImportSecrets(`토큰 ${KEY.jwt}`).blocked, true, 'JWT는 공용 검사기가 잡는다');
  assert.deepEqual(I.detectImportSecrets('API 키를 적지 않는다').blocked, false);
  assert.equal(I.buildRoleImport({ snap, rawText: '문의는 ●●● 로 받는다' }).hadMask, true);
  assert.equal(I.hasMaskedPlaceholder('●●●'), true);
  assert.equal(I.hasMaskedPlaceholder('●●'), false);
  assert.equal(I.buildRoleImport({ snap, rawText: ' \u200b ' }).code, 'EMPTY');
});

test('가져오기 지침 파일: 새 파일은 확인 번호 없이 만들고, 있는 파일은 덧붙이며 CRLF를 지키고, 바꾸기 · 64KB · 막힌 파일 · 비밀값을 가린다', () => {
  const fresh = I.buildMarkdownImport({ snap: impSnap(), fileName: 'AGENTS.md', rawText: '\n# 지침\n짧게 답한다\n' });
  assert.deepEqual([fresh.ok, fresh.text, fresh.contentToSave, fresh.exists, fresh.hasExisting, fresh.expectedSha256, fresh.expectedFolderToken, fresh.eol], [true, '# 지침\n짧게 답한다\n', '# 지침\n짧게 답한다\n', false, false, null, IMP_TOKEN, '\n']);
  const crlf = impSnap({ md: { 'CLAUDE.md': { exists: true, readable: true, content: '# 기존\r\n존댓말\r\n', sha256: IMP_SHA, bytes: 20 } } });
  const ap = I.buildMarkdownImport({ snap: crlf, fileName: 'CLAUDE.md', rawText: '# 새 지침\n짧게' });
  assert.equal(ap.text, '# 기존\n존댓말\n\n# 새 지침\n짧게\n');
  assert.equal(ap.contentToSave, '# 기존\r\n존댓말\r\n\r\n# 새 지침\r\n짧게\r\n', 'CRLF 파일은 CRLF로 저장한다');
  assert.deepEqual([ap.mode, ap.hasExisting, ap.expectedSha256, ap.bytes, ap.sizeText, ap.maxSizeText], ['append', true, IMP_SHA, Buffer.byteLength(ap.contentToSave), `${ap.bytes}B`, '64KB']);
  assert.equal(I.buildMarkdownImport({ snap: crlf, fileName: 'CLAUDE.md', rawText: '존댓말' }).code, 'NO_CHANGE', '이미 들어 있는 글');
  const rp = I.buildMarkdownImport({ snap: crlf, fileName: 'CLAUDE.md', rawText: '# 새 지침', mode: 'replace' });
  assert.deepEqual([rp.ok, rp.text, rp.contentToSave, rp.mode], [true, '# 새 지침\n', '# 새 지침\r\n', 'replace']);
  const same = impSnap({ md: { 'CLAUDE.md': { exists: true, readable: true, content: '# 새 지침\n', sha256: IMP_SHA, bytes: 10 } } });
  assert.equal(I.buildMarkdownImport({ snap: same, fileName: 'CLAUDE.md', rawText: '# 새 지침', mode: 'replace' }).code, 'NO_CHANGE');
  const big = I.buildMarkdownImport({ snap: impSnap(), fileName: 'CLAUDE.md', rawText: '가'.repeat(22000) });
  assert.deepEqual([big.ok, big.code, big.maxBytes], [false, 'TOO_LARGE', 64 * 1024]);
  assert.equal(I.buildMarkdownImport({ snap: impSnap({ folderState: 'missing' }), fileName: 'CLAUDE.md', rawText: 'x' }).code, 'FOLDER_MISSING');
  assert.equal(I.buildMarkdownImport({ snap: impSnap({ md: { 'AGENTS.md': { exists: true, symlinkBlocked: true } } }), fileName: 'AGENTS.md', rawText: 'x' }).code, 'SYMLINK');
  const enc = I.buildMarkdownImport({ snap: impSnap({ md: { 'AGENTS.md': { exists: true, encodingBlocked: true } } }), fileName: 'AGENTS.md', rawText: 'x' });
  assert.deepEqual([enc.code, enc.text], ['ENCODING_UNSUPPORTED', 'UTF-8 형식이 아닌 파일이라 글자가 깨질 수 있어 여기서는 수정하지 않습니다.']);
  assert.equal(I.buildMarkdownImport({ snap: impSnap(), fileName: 'CLAUDE.md', rawText: `키 ${KEY.jwt}` }).code, 'SECRET_DETECTED');
  assert.equal(I.buildMarkdownImport({ snap: impSnap(), fileName: 'README.md', rawText: 'x' }).ok, false);
  assert.equal(I.buildMarkdownImport({ snap: impSnap(), fileName: 'CLAUDE.md', rawText: '\u0000 \n' }).code, 'EMPTY');
});

/* 가져오기 방 꾸러미: 커뮤니티 다리 + 직원 규칙 다리(부서마다 판) + 사무실 부서 */
const RULES_POST = (over = {}) => id => ({ ok: true, signedIn: true, post: { id, boardSlug: 'rules', boardName: '규칙과 지시문 공유', state: 'visible', deletedPlaceholder: false, title: '리뷰 답글 규칙', body: '쓰는 법\n\n```\n' + STRUCTURED + '\n```', authorName: '국밥집 사장', isAuthor: false, reactionCount: 0, commentCount: 0, acceptedCommentId: null, myReacted: false, createdAt: new Date().toISOString(), editedAt: null, meta: { department: '손님 응대' }, ...over }, comments: [] });
function importRoom({ post = RULES_POST(), depts = [{ id: 'ddev', name: '개발부', tool: 'claude' }, { id: 'dcs', name: '손님 응대', tool: 'codex' }], fetched = null, snaps = {}, save = {}, rules = true } = {}) {
  const f = fakeApi({ readPost: post });
  const calls = [], opened = [], added = [], waits = new Map();
  const answer = (name, input, fallback) => { calls.push([name, input]); const a = save[name]; return Promise.resolve(typeof a === 'function' ? a(input) : a ?? fallback); };
  const rulesApi = rules ? {
    snapshot: dept => { calls.push(['snapshot', dept]); const s = snaps[dept]; if (s === 'wait' && !waits.has(dept)) return new Promise(res => waits.set(dept, res)); return Promise.resolve(typeof s === 'function' ? s() : s && s !== 'wait' ? s : impSnap({ id: dept })); },
    saveDepartmentRules: input => answer('saveDepartmentRules', input, { ok: true }), saveMarkdown: input => answer('saveMarkdown', input, { ok: true }),
  } : null;
  const r = createSolioCommunityRoom({ api: f.api, changed: () => {}, copy: async () => true, rulesApi, getDepartments: () => depts,
    fetchDepartments: fetched ? async () => { calls.push(['fetchDepartments']); return fetched; } : null,
    openRules: (id, opts) => { opened.push([id, opts]); return true; }, openAddDepartment: () => { added.push(1); return true; } });
  return { r, calls, opened, added, waits, f };
}

test('가져오기 방: 규칙 글에서만 「내 부서에 넣기」가 서고, 사례와 질문 글 · 규칙 다리가 없는 방에는 서지 않는다', async () => {
  const { document, host } = mini();
  for (const [board, want] of [['rules', 1], ['cases', 0], ['qna', 0]]) {
    const h = importRoom({ post: RULES_POST({ boardSlug: board, body: '본문\n\n```\n원문\n```' }) });
    const view = createSolioCommunityView(host, p => { void h.r.handle(p); }, document);
    h.r.open({ postId: POST_ID }); await flush(); view.render(h.r.scene());
    assert.equal(host.querySelectorAll('[data-cm-import]').length, want, board);
    assert.equal(host.querySelectorAll('[data-fx-act="cm-copy"]').length, 1, '원문 복사는 그대로 선다');
    if (want) {
      const b = host.querySelector('[data-cm-import]');
      assert.deepEqual([b.textContent, b.dataset.fxAct, b.dataset.fxArg, b.className], ['내 부서에 넣기', 'cm-import', '0', 'oss-ghost cm-import']);
      assert.ok(b.parentNode.classList.contains('cm-code-acts'));
      assert.ok(b.nextElementSibling?.dataset.fxAct === 'cm-copy', '복사 단추와 나란히 선다');
    }
    view.dispose(); h.r.close(); host.replaceChildren();
  }
  const plain = importRoom({ rules: false });
  plain.r.open({ postId: POST_ID }); await flush();
  assert.equal(plain.r.scene().post.canImport, false);
  await plain.r.handle({ act: 'cm-import', arg: '0' });
  assert.equal(plain.r.scene().modal, null, '규칙 다리가 없으면 열지 않는다');
  const out = importRoom({ post: id => ({ ...RULES_POST()(id), signedIn: false }) });
  out.r.open({ postId: POST_ID }); await flush();
  await out.r.handle({ act: 'cm-import', arg: '0' });
  assert.deepEqual([out.r.scene().modal, out.r.scene().live], [null, 'SYNK ID로 로그인하면 이어서 할 수 있습니다.']);
  // CA4: 로그인된 방에서도 없는 코드 블록 번호는 거절한다
  const badIdx = importRoom();
  badIdx.r.open({ postId: POST_ID }); await flush();
  for (const arg of ['5', '-1', 'x']) {
    await badIdx.r.handle({ act: 'cm-import', arg });
    assert.equal(badIdx.r.scene().modal, null, `잘못된 블록 번호 ${arg}`);
  }
  assert.equal(badIdx.calls.length, 0);
});

test('가져오기 방: 부서 판을 읽고, 부서를 바꾸면 늦게 온 앞 부서의 판을 버리며, 자리와 방법을 바꿔 미리 본 뒤 정확한 값으로 저장하고 직원 규칙 방으로 간다', async () => {
  const dcs = impSnap({ id: 'dcs', name: '손님 응대', role: '문의에 답한다.', bans: ['환불을 약속하지 않는다'] });
  const ddevLate = impSnap({ id: 'ddev', name: '개발부', role: '늦게 온 개발부 판' });
  const h = importRoom({ snaps: { ddev: 'wait', dcs } });
  const { document, host } = mini();
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open({ postId: POST_ID }); await flush(); view.render(h.r.scene());
  // 글의 「쓰는 부서」(손님 응대)가 기본 부서다. 먼저 개발부를 골라 판이 늦게 오게 한다
  await h.r.handle({ act: 'cm-import', arg: '0' });
  let m = h.r.scene().modal;
  assert.deepEqual([m.kind, m.deptId, m.into, m.mode, m.departments], ['import', 'dcs', 'role', 'append', [['개발부', 'ddev'], ['손님 응대', 'dcs']]]);
  const pending = h.r.handle({ act: 'cm-import-dept', fields: { 'cm-import-dept': 'ddev' } }); await flush();
  assert.equal(h.r.scene().modal.snapLoading, true);
  await h.r.handle({ act: 'cm-import-dept', arg: 'dcs' });
  h.waits.get('ddev')(ddevLate); await pending; await flush();
  m = h.r.scene().modal;
  assert.deepEqual([m.deptId, m.snapLoading, m.hasExisting], ['dcs', false, true], '늦게 온 개발부 판은 버린다');
  assert.equal(m.preview.kind, 'role');
  assert.match(m.preview.summary, /^부서 역할 \d+ \/ 1,000자, 금지 사항 3 \/ 20건$/);
  assert.deepEqual(m.preview.bans, ['환불을 약속하지 않는다', '가격을 깎아 주지 않는다', '손님 이름을 적지 않는다']);
  assert.equal(m.preview.skipped, 1);
  view.render(h.r.scene());
  assert.equal(host.querySelectorAll('[data-cm-modal] .oss-pill').length, 1, '창 안의 꽉 찬 흰 알약은 「내 부서에 적용」 하나다');
  assert.equal(host.querySelector('[data-cm-import-apply]').disabled, false);
  assert.equal(host.querySelector('[data-fx-f="cm-import-dept"]').value, 'dcs');
  assert.ok(!/[·—]/.test(host.querySelector('[data-cm-modal]').textContent), '창 글에 가운뎃점과 줄표를 쓰지 않는다');
  // 바꾸기: 기존 내용이 있으면 금색 경고
  host.querySelector('[data-fx-act="cm-import-mode"][data-fx-arg="replace"]').click(); await flush();
  assert.deepEqual([h.r.scene().modal.mode, h.r.scene().modal.replaceWarn], ['replace', true]);
  assert.match(words(host.querySelector('[data-cm-modal]')), /지금 적혀 있는 내용을 지우고 이 규칙으로 바꿉니다\./);
  await h.r.handle({ act: 'cm-import-mode', arg: 'append' });
  await h.r.handle({ act: 'cm-import-apply' });
  assert.deepEqual(h.calls.filter(c => c[0].startsWith('save')), [['saveDepartmentRules', { departmentId: 'dcs', role: '문의에 답한다.\n\n리뷰에 정중하게 답한다.', prohibitions: ['환불을 약속하지 않는다', '가격을 깎아 주지 않는다', '손님 이름을 적지 않는다'], expectedRulesSha256: IMP_RULES_SHA }]]);
  m = h.r.scene().modal;
  assert.deepEqual(m.done, { deptId: 'dcs', deptName: '손님 응대', target: 'role', tab: 'role', file: 'CLAUDE.md', targetLabel: '부서 역할과 금지 사항', hadMask: false });
  assert.equal(h.r.scene().live, '손님 응대의 부서 역할과 금지 사항에 적용했습니다.');
  view.render(h.r.scene());
  assert.equal(host.querySelector('#cm-modal-h').textContent, '내 부서에 적용했습니다');
  assert.match(words(host.querySelector('[data-cm-modal]')), /손님 응대의 부서 역할과 금지 사항에 넣었습니다\. 다음 일부터 이 규칙을 따릅니다\./);
  const go = host.querySelector('[data-fx-act="cm-import-open-rules"]');
  assert.deepEqual([go.textContent, go.className], ['부서 규칙에서 확인하기', 'oss-pill']);
  go.click(); await flush();
  assert.deepEqual(h.opened, [['dcs', { tab: 'role', file: 'CLAUDE.md' }]]);
  // AGENTS.md 자리로 넣기: 새 파일, 폴더 확인 번호와 함께 saveMarkdown
  await h.r.handle({ act: 'cm-modal-close' });
  await h.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  await h.r.handle({ act: 'cm-import-dept', fields: { 'cm-import-dept': 'ddev' } }); await flush();
  await h.r.handle({ act: 'cm-import-target', arg: 'AGENTS.md' });
  m = h.r.scene().modal;
  assert.deepEqual([m.into, m.emptyNote, m.preview.kind, m.preview.summary], ['AGENTS.md', true, 'md', `AGENTS.md, 적용 후 ${I.buildMarkdownImport({ snap: impSnap(), fileName: 'AGENTS.md', rawText: STRUCTURED }).sizeText} / 64KB`]);
  await h.r.handle({ act: 'cm-import-apply' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'saveMarkdown'), [['saveMarkdown', { departmentId: 'ddev', fileName: 'AGENTS.md', content: STRUCTURED + '\n', expectedSha256: null, expectedFolderToken: IMP_TOKEN }]]);
  await h.r.handle({ act: 'cm-import-open-rules' });
  assert.deepEqual(h.opened.at(-1), ['ddev', { tab: 'md', file: 'AGENTS.md' }]);
  view.dispose();
});

test('가져오기 방: 고르는 칸을 바꾸면 change로 곧바로 그 부서를 다시 읽는다(그리기)', async () => {
  const h = importRoom();
  const { document, host } = mini();
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open({ postId: POST_ID }); await flush(); view.render(h.r.scene());
  host.querySelector('[data-cm-import]').click(); await flush(); view.render(h.r.scene());
  const sel = host.querySelector('[data-fx-f="cm-import-dept"]');
  assert.deepEqual([...sel.querySelectorAll('option')].map(o => [o.textContent, o.value]), [['개발부', 'ddev'], ['손님 응대', 'dcs']]);
  sel.value = 'ddev';
  sel.dispatchEvent(new document.defaultView.Event('change', { bubbles: true })); await flush();
  assert.equal(h.r.scene().modal.deptId, 'ddev');
  assert.deepEqual(h.calls.filter(c => c[0] === 'snapshot').map(c => c[1]), ['dcs', 'ddev']);
  view.dispose();
});

test('가져오기 방: 그사이 파일이 바뀌면(CONFLICT) 까닭과 「최신 내용 다시 불러오기」를 보이고, 다시 읽은 확인 번호로 저장한다', async () => {
  const sha2 = 'd'.repeat(64);
  let content = '# 기존\n', sha = IMP_SHA;
  const snap = () => impSnap({ id: 'dcs', md: { 'CLAUDE.md': { exists: true, readable: true, content, sha256: sha, bytes: 8 } } });
  let first = true;
  const h = importRoom({ snaps: { dcs: snap }, save: { saveMarkdown: () => (first ? (first = false, { ok: false, code: 'CONFLICT' }) : { ok: true }) } });
  const { document, host } = mini();
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open({ postId: POST_ID }); await flush();
  await h.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  await h.r.handle({ act: 'cm-import-target', arg: 'CLAUDE.md' });
  await h.r.handle({ act: 'cm-import-apply' });
  let m = h.r.scene().modal;
  assert.deepEqual([m.conflict, m.error, m.done], [true, '미리 보기 뒤 부서 규칙이나 파일이 바뀌어 저장하지 않았습니다. 최신 내용을 다시 불러와 확인한 뒤 적용해 주세요.', null]);
  view.render(h.r.scene());
  const again = host.querySelector('[data-fx-act="cm-import-reload"]');
  assert.equal(again.textContent, '최신 내용 다시 불러오기');
  assert.equal(host.querySelector('.cm-err').getAttribute('role'), 'alert');
  content = '# 기존\n# 다른 곳에서 더함\n'; sha = sha2;
  again.click(); await flush();
  m = h.r.scene().modal;
  assert.deepEqual([m.conflict, m.error], [false, '']);
  await h.r.handle({ act: 'cm-import-apply' });
  const sent = h.calls.filter(c => c[0] === 'saveMarkdown').at(-1)[1];
  assert.deepEqual([sent.expectedSha256, sent.content.startsWith('# 기존\n# 다른 곳에서 더함\n\n# 부서 역할')], [sha2, true]);
  assert.equal(h.r.scene().modal.done.file, 'CLAUDE.md');
  view.dispose();
});

test('가져오기 방: 부서가 없으면 사무실 판을 한 번 묻고, 그래도 없으면 「부서 만들러 가기」로 부서 더하기를 연다', async () => {
  const h = importRoom({ depts: [], fetched: { ok: true, available: true, departments: [] } });
  const { document, host } = mini();
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open({ postId: POST_ID }); await flush();
  await h.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  assert.deepEqual(h.calls.map(c => c[0]), ['fetchDepartments']);
  assert.equal(h.r.scene().modal.noDepts, true);
  view.render(h.r.scene());
  const go = host.querySelector('[data-fx-act="cm-import-add-dept"]');
  assert.deepEqual([go.textContent, go.className, host.querySelectorAll('[data-cm-modal] .oss-pill').length], ['부서 만들러 가기', 'oss-pill', 1]);
  go.click(); await flush();
  assert.deepEqual([h.added.length, h.r.scene().modal], [1, null]);
  // 사무실 판에서 부서를 받으면 그 부서로 연다
  const g = importRoom({ depts: [], fetched: { ok: true, available: true, departments: [{ id: 'dnew', name: '새 부서' }] } });
  g.r.open({ postId: POST_ID }); await flush();
  await g.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  assert.deepEqual([g.r.scene().modal.deptId, g.calls.map(c => c.join(':'))], ['dnew', ['fetchDepartments', 'snapshot:dnew']]);
  view.dispose();
});

test('가져오기 방: 비밀값이 든 원문은 적용 단추가 잠기고 저장을 부르지 않으며, 저장하는 동안에는 창이 닫히지 않는다', async () => {
  const h = importRoom({ post: RULES_POST({ body: '```\n# 부서 역할\n키 ' + KEY.jwt + '\n```' }) });
  const { document, host } = mini();
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open({ postId: POST_ID }); await flush();
  await h.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  const m = h.r.scene().modal;
  assert.deepEqual([m.plan.ok, m.plan.code, m.canApply], [false, 'SECRET_DETECTED', false]);
  view.render(h.r.scene());
  assert.equal(host.querySelector('[data-cm-import-apply]').disabled, true);
  assert.match(words(host.querySelector('.cm-err')), /비밀번호나 로그인 키로 보이는 글이 있어 부서에 넣을 수 없습니다/);
  await h.r.handle({ act: 'cm-import-apply' });
  for (const target of ['CLAUDE.md', 'AGENTS.md']) { await h.r.handle({ act: 'cm-import-target', arg: target }); await h.r.handle({ act: 'cm-import-apply' }); }
  assert.equal(h.calls.filter(c => c[0].startsWith('save')).length, 0, '비밀값은 어느 자리로도 보내지 않는다');
  view.dispose();
  // 저장 중: 닫기와 Esc가 창을 거두지 않고, 답이 오면 완료를 보인다
  let release;
  const b = importRoom({ save: { saveDepartmentRules: () => new Promise(res => { release = res; }) } });
  b.r.open({ postId: POST_ID }); await flush();
  await b.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  const saving = b.r.handle({ act: 'cm-import-apply' }); await flush();
  assert.equal(b.r.scene().busy, 'import');
  await b.r.handle({ act: 'cm-import-apply' });
  await b.r.handle({ act: 'cm-modal-close' });
  assert.equal(b.r.escape(), true);
  assert.equal(b.r.scene().modal?.kind, 'import', '저장하는 동안은 닫히지 않는다');
  release({ ok: true }); await saving;
  assert.equal(b.calls.filter(c => c[0] === 'saveDepartmentRules').length, 1, '두 번 눌러도 한 번만 보낸다');
  assert.equal(b.r.scene().modal.done.deptId, 'dcs');
  assert.equal(b.r.escape(), true);
  assert.equal(b.r.scene().modal, null);
  // 로그인이 바뀐 답: 까닭을 알리고 커뮤니티도 로그아웃으로 본다
  const a = importRoom({ save: { saveDepartmentRules: { ok: false, code: 'AUTH_CHANGED' } } });
  a.r.open({ postId: POST_ID }); await flush();
  await a.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  await a.r.handle({ act: 'cm-import-apply' });
  assert.deepEqual([a.r.scene().modal.error, a.r.scene().signedIn], ['로그인이 바뀌어 저장하지 않았습니다.', false]);
});

test('직원 규칙 방: open(부서, { tab, file })은 그 탭과 파일로 바로 열고, 옛 open(부서)는 그대로 역할 탭이다. 사무실 openFeature가 값을 건넨다', async () => {
  const api = { snapshot: async () => impSnap({ id: 'dev001' }), saveDepartmentRules: async () => ({ ok: true }), saveMarkdown: async () => ({ ok: true }) };
  const room = createEmployeeRulesRoom({ api });
  room.open('dev001', { tab: 'md', file: 'AGENTS.md' }); await flush();
  let sc = room.scene();
  assert.deepEqual([sc.tab, sc.md.name, sc.files.find(f => f.on).name], ['md', 'AGENTS.md', 'AGENTS.md']);
  room.open('dev001'); await flush();
  sc = room.scene();
  assert.deepEqual([sc.tab, sc.md.name], ['role', 'CLAUDE.md']);
  room.open('dev001', { tab: 'nope', file: 'README.md' }); await flush();
  assert.deepEqual([room.scene().tab, room.scene().md.name], ['role', 'CLAUDE.md']);
  const { createOfficeRoom } = await import('../renderer/office-room.mjs');
  const snap = { ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null, departments: [{ id: 'dev001', name: '개발부', folder: 'C:\\shop' }, { id: 'dev002', name: '기획부', folder: 'C:\\plan' }], tasking: null };
  const office = createOfficeRoom({ api: null, rulesApi: api, snapshot: () => snap });
  assert.equal(office.openFeature('employee-rules', 'dev002', { tab: 'md', file: 'AGENTS.md' }), true); await flush();
  const f = office.scene(snap, Date.now()).feature;
  assert.deepEqual([f.kind, f.departmentId, f.tab, f.md.name], ['employee-rules', 'dev002', 'md', 'AGENTS.md']);
  assert.equal(office.openFeature('employee-rules', 'dev001'), true); await flush();
  assert.deepEqual([office.scene(snap, Date.now()).feature.tab, office.scene(snap, Date.now()).feature.md.name], ['role', 'CLAUDE.md']);
});

test('얼굴: 3D 사무실의 「다른 메뉴」에서 연 커뮤니티를 닫으면 초점이 접힌 줄이나 문서 몸통이 아니라 그 단추로 돌아온다', async t => {
  const { window, document } = createMiniWindow();
  globalThis.document = document; globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const root = document.createElement('div'); root.id = 'portal-entry'; document.body.append(root);
  const face = mountOrbFace(root, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    solioCommunity: fakeApi().api, getReducedMotion: () => true,
  });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  const place = await until(() => [...root.querySelectorAll('[data-orb-act="place"]')].find(b => b.dataset.orbArg === 'more' && !b.closest('[hidden]')), 'the 사무실 tab');
  place.click();
  const tools = await until(() => root.querySelector('.of-tools'), 'the 다른 메뉴 button');
  const row = await until(() => [...root.querySelectorAll('[data-orb-act="more"]')].find(b => b.dataset.orbArg === 'community'), 'the 커뮤니티 row');
  // 이 화면에는 크기가 없어 모두 안 보이는 것으로 읽힌다. 접히지 않은 단추에만 크기를 준다
  tools.getClientRects = () => [{}];
  const host = root.querySelector('[data-room="solio-community"]');
  for (const by of ['Escape', 'button']) {
    tools.click(); row.click();
    await until(() => !host.hidden && document.activeElement !== tools, 'the community room');
    if (by === 'Escape') document.activeElement.dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    else host.querySelector('[data-fx-act="cm-close"]').click();
    await until(() => host.hidden, 'the community room closing');
    assert.ok(document.activeElement === tools, `${by}: 초점이 「다른 메뉴」에 있다`);
  }
});

test('얼굴: 규칙 글을 내 부서에 넣고 「부서 규칙에서 확인하기」를 누르면 커뮤니티가 닫히고 그 부서의 직원 규칙 방이 넣은 탭과 파일로 열린다. 계정이 바뀌면 열린 창과 방을 닫는다', async t => {
  const { window, document } = createMiniWindow();
  globalThis.document = document; globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const { officeState } = await import('../renderer/office-model.mjs');
  const root = document.createElement('div'); root.id = 'portal-entry'; document.body.append(root);
  const f = fakeApi({ readPost: RULES_POST({ title: '기획부 AGENTS.md 지침 파일', meta: { department: '기획부', fileName: 'AGENTS.md' } }) });
  const board = { ok: true, available: true, state: officeState(), departments: [{ id: 'ddev', name: '개발부', folder: 'C:\\qa\\dev' }, { id: 'dplan', name: '기획부', folder: 'C:\\qa\\plan' }], assignments: {},
    settings: { view: 'tilted', manualCap: null }, roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(), tasking: { tasks: [] } };
  const office = { snapshot: async () => board, watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {} };
  const saved = [];
  const officeRules = { snapshot: async id => impSnap({ id, name: id === 'dplan' ? '기획부' : '개발부' }), saveDepartmentRules: async i => { saved.push(['rules', i]); return { ok: true }; }, saveMarkdown: async i => { saved.push(['md', i]); return { ok: true }; } };
  const face = mountOrbFace(root, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    solioCommunity: f.api, office, officeRules, getReducedMotion: () => true,
  });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  const btn = await until(() => { const b = root.querySelector('[data-community-btn]'); return b && !b.hidden ? b : null; }, 'the 커뮤니티 button');
  const host = root.querySelector('[data-room="solio-community"]');
  const openImport = async () => {
    btn.click();
    (await until(() => !host.hidden && host.querySelector('[data-fx-act="cm-open"]'), 'the community list')).click();
    (await until(() => host.querySelector('[data-cm-import]'), 'the 내 부서에 넣기 button')).click();
    return until(() => { const a = host.querySelector('[data-cm-import-apply]'); return a && !a.disabled ? a : null; }, 'the enabled apply button');
  };
  const apply = await openImport();
  assert.equal(host.querySelector('[data-fx-f="cm-import-dept"]').value, 'dplan', '글의 「쓰는 부서」인 기획부가 먼저 골라진다');
  assert.equal(host.querySelector('[data-fx-act="cm-import-target"][aria-pressed="true"]').dataset.fxArg, 'AGENTS.md');
  apply.click();
  const go = await until(() => host.querySelector('[data-fx-act="cm-import-open-rules"]'), 'the done screen');
  assert.deepEqual(saved.map(s => [s[0], s[1].departmentId, s[1].fileName]), [['md', 'dplan', 'AGENTS.md']]);
  go.click();
  await until(() => host.hidden, 'the community room closing');
  const rules = root.querySelector('[data-off-rules]');
  await until(() => rules && !rules.hidden && rules.querySelector('[data-fx-act="er-file"][data-fx-arg="AGENTS.md"][aria-pressed="true"]'), 'the employee rules room on AGENTS.md');
  assert.equal(rules.querySelector('[data-fx-act="er-tab"][data-fx-arg="md"]').getAttribute('aria-pressed'), 'true');
  // 계정 전환: 열려 있던 가져오기 창과 커뮤니티 방이 새 계정에 남지 않는다
  await openImport();
  assert.ok(host.querySelector('[data-cm-modal="import"]'));
  face.setState({ status: 'signed-in', accountKey: '30000000-0000-4000-8000-000000000003', generation: 2 });
  await until(() => host.hidden && !host.querySelector('[data-cm-modal]'), 'the community room closing on account change');
  assert.deepEqual(window.__errors || [], []);
});

test('r2 검수 회귀(GA1): 부서 역할 · 금지 사항 덧붙이기 중 밖에서 규칙이 바뀌면 본체가 CONFLICT로 막아 다른 금지 사항을 지우지 않고, 다시 불러오면 합쳐 저장한다', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const { createOfficeStore } = req('../src/office-store.cjs');
  const { createOfficeEmployeeRules } = req('../src/office-employee-rules.cjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cm-ga1-'));
  const deptDir = path.join(tmp, 'dept-cs');
  fs.mkdirSync(deptDir, { recursive: true });
  try {
    const acct = { synk_user_id: ACCOUNT, sessionGeneration: 1 };
    const store = createOfficeStore({ userData: tmp });
    const created = await store.saveDepartment(ACCOUNT, { name: '손님 응대', folder: deptDir, prohibitions: ['A 금지'] });
    assert.equal(created.ok, true);
    const deptId = created.data.departments[0].id;
    const svc = createOfficeEmployeeRules({ getAuthState: () => ({ signedIn: true, account: { synk_user_id: ACCOUNT }, sessionGeneration: 1 }), officeStore: store });
    const rulesApi = {
      snapshot: id => svc.snapshot(acct, id),
      saveDepartmentRules: input => svc.saveDepartmentRules(acct, input),
      saveMarkdown: input => svc.saveMarkdown(acct, input),
    };
    const f = fakeApi({ readPost: RULES_POST({ body: '```\n# 금지 사항\n- B 금지\n```', meta: { department: '손님 응대' } }) });
    const r = createSolioCommunityRoom({ api: f.api, rulesApi, getDepartments: () => [{ id: deptId, name: '손님 응대' }] });
    r.open({ postId: POST_ID }); await flush();
    await r.handle({ act: 'cm-import', arg: '0' }); await flush();
    // 미리 보기를 띄운 뒤 다른 곳에서 C 금지를 추가한다
    const outside = await svc.saveDepartmentRules(acct, { departmentId: deptId, prohibitions: ['A 금지', 'C 금지'] });
    assert.equal(outside.ok, true);
    await r.handle({ act: 'cm-import-apply' });
    const m = r.scene().modal;
    assert.deepEqual([m.conflict, m.done], [true, null], '옛 판으로 저장하면 CONFLICT로 막힌다');
    assert.match(m.error, /부서 규칙이나 파일이 바뀌어/);
    // C 금지가 지워지지 않았다
    const check = await svc.snapshot(acct, deptId);
    assert.deepEqual(check.department.prohibitions, ['A 금지', 'C 금지']);
    // 최신 내용 다시 불러오기 뒤 저장하면 [A, C, B] 모두 보존된다
    await r.handle({ act: 'cm-import-reload' }); await flush();
    await r.handle({ act: 'cm-import-apply' });
    assert.equal(r.scene().modal.done?.deptId, deptId);
    const after = await svc.snapshot(acct, deptId);
    assert.deepEqual(after.department.prohibitions, ['A 금지', 'C 금지', 'B 금지']);
    // 잘못된 expectedRulesSha256 형식은 본체가 VALUE로 거절한다
    assert.deepEqual(await svc.saveDepartmentRules(acct, { departmentId: deptId, role: 'x', expectedRulesSha256: 'bad' }), { ok: false, code: 'VALUE' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('r2 검수 회귀(GA2 · CA2 · GA4 · GA6 · GA7 · CA3 · CA7): 바이트 보존 덧붙이기, 숨은 글자 제거, 펜스 안 제목 무시, 본문 쓰는 법 · 도구 기본 자리, 다문단 경계, emptyNote 모순 제거', async () => {
  // GA2 + CA2: 혼합 CRLF/LF + 끝 공백 두 칸이 있는 AGENTS.md에 덧붙일 때 기존 바이트 그대로 보존하고, 새 원문의 방향 뒤집기 · 제로폭 글자를 제거한다
  const mixedRaw = '첫 줄\r\n둘째 줄  \n';
  const mixedSnap = impSnap({ md: { 'AGENTS.md': { exists: true, readable: true, content: mixedRaw, sha256: IMP_SHA, bytes: Buffer.byteLength(mixedRaw) } } });
  const ga2 = I.buildMarkdownImport({ snap: mixedSnap, fileName: 'AGENTS.md', rawText: '새 \u202e규칙\u200b 한 줄', mode: 'append' });
  assert.equal(ga2.ok, true);
  assert.equal(ga2.contentToSave, '첫 줄\r\n둘째 줄  \n\r\n새 규칙 한 줄\r\n', '기존 LF와 끝 공백 두 칸을 그대로 두고 새 원문 숨은 글자만 지운다');
  assert.ok(!/[\u202e\u200b]/.test(ga2.text) && !/[\u202e\u200b]/.test(ga2.contentToSave));

  // GA4: 역할 안의 코드 펜스 예시는 금지 사항으로 찢어지지 않는다
  const fencedRole = '# 부서 역할\n예시 형식은 아래와 같다.\n```md\n# 금지 사항\n- 재고를 확인한다\n```\n예시 끝';
  const parsed = I.parseRuleBlock(fencedRole);
  assert.deepEqual(parsed.bans, [], '코드 펜스 안의 # 금지 사항은 금지 사항으로 나누지 않는다');
  assert.match(parsed.role, /```md\n# 금지 사항\n- 재고를 확인한다\n```\n예시 끝/);

  // GA6: 제목을 바꿔도 meta.fileName이나 본문의 「쓰는 법:」 안내에서 AGENTS.md를 찾아 기본 자리로 고른다
  assert.equal(I.pickDefaultTarget({ rawText: '짧은 지침 한 줄', title: '우리 부서의 기록 규칙', meta: { ruleSource: 'md', fileName: 'AGENTS.md' } }), 'AGENTS.md');
  const legacyBody = '쓰는 부서: 기획부\n\n```\n짧은 지침 한 줄\n```\n\n쓰는 법: 부서 폴더의 AGENTS.md에 붙여 넣어 쓰세요.';
  assert.equal(I.pickDefaultTarget({ rawText: '짧은 지침 한 줄', title: '우리 부서의 기록 규칙', body: legacyBody, meta: { department: '기획부' } }), 'AGENTS.md');

  // GA7: 두 문단 이상 역할의 부분 문장 겹침은 중복으로 오인하지 않고, 온전한 연속 문단일 때만 NO_CHANGE다
  const multiSnap = impSnap({ role: '교육에서는 재고를 확인한다.\n\n오전 회의 때만 결과를 보고한다는 예시를 읽는다.' });
  const partial = I.buildRoleImport({ snap: multiSnap, rawText: '재고를 확인한다.\n\n오전 회의 때만 결과를 보고한다', mode: 'append' });
  assert.equal(partial.ok, true, '문장 중간 일부 겹침은 덧붙일 수 있다');
  const exactMulti = I.buildRoleImport({ snap: multiSnap, rawText: '교육에서는 재고를 확인한다.\n\n오전 회의 때만 결과를 보고한다는 예시를 읽는다.', mode: 'append' });
  assert.equal(exactMulti.code, 'NO_CHANGE');

  // CA3: 폴더가 없거나 비밀값으로 막힌 빈 자리는 emptyNote를 띄우지 않는다
  const miss = importRoom({ snaps: { dcs: impSnap({ id: 'dcs', folderState: 'missing' }) } });
  miss.r.open({ postId: POST_ID }); await flush();
  await miss.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  await miss.r.handle({ act: 'cm-import-target', arg: 'CLAUDE.md' });
  assert.deepEqual([miss.r.scene().modal.plan.code, miss.r.scene().modal.emptyNote], ['FOLDER_MISSING', false]);

  // CA7: 사무실 목록에 tool이 없어도 스냅샷의 department.tool(codex)이 오면 긴 지침 기본 자리를 AGENTS.md로 맞춘다(수동 선택 뒤에는 유지)
  const longGuide = '# 개요\n설명\n\n## 절차\n자세한 내용';
  const codexRoom = importRoom({
    post: RULES_POST({ title: '긴 작업 지침', body: '```\n' + longGuide + '\n```', meta: {} }),
    depts: [{ id: 'd1', name: '개발부' }, { id: 'd2', name: '자동화부' }],
    snaps: { d1: impSnap({ id: 'd1', name: '개발부', tool: 'claude' }), d2: impSnap({ id: 'd2', name: '자동화부', tool: 'codex' }) },
  });
  codexRoom.r.open({ postId: POST_ID }); await flush();
  await codexRoom.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  assert.equal(codexRoom.r.scene().modal.into, 'CLAUDE.md');
  await codexRoom.r.handle({ act: 'cm-import-dept', arg: 'd2' }); await flush();
  assert.equal(codexRoom.r.scene().modal.into, 'AGENTS.md', '손님이 직접 고르기 전이면 codex 부서로 바꿀 때 AGENTS.md를 고른다');
  await codexRoom.r.handle({ act: 'cm-import-target', arg: 'role' });
  await codexRoom.r.handle({ act: 'cm-import-dept', arg: 'd1' }); await flush();
  assert.equal(codexRoom.r.scene().modal.into, 'role', 'GB3: 수동으로 고른 자리(role)는 기본값이 CLAUDE.md인 부서로 옮겨도 유지한다');
});

test('r2 검수 회귀(GA3 · CA8): 같은 부서 규칙 방에서 역할을 편집하던 중 커뮤니티에서 AGENTS.md를 넣고 확인하기로 돌아와도 쓰던 역할 초안이 남는다', async () => {
  let mdText = '';
  const api = {
    snapshot: async () => impSnap({ id: 'dev001', role: '원래 역할', md: mdText ? { 'AGENTS.md': { exists: true, readable: true, content: mdText, sha256: IMP_SHA, bytes: mdText.length } } : {} }),
    saveDepartmentRules: async () => ({ ok: true }),
    saveMarkdown: async i => { mdText = i.content; return { ok: true }; },
  };
  const { createOfficeRoom } = await import('../renderer/office-room.mjs');
  const snap = { ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null, departments: [{ id: 'dev001', name: '개발부', folder: 'C:\\shop' }], tasking: null };
  const office = createOfficeRoom({ api: null, rulesApi: api, snapshot: () => snap });
  office.openFeature('employee-rules', 'dev001'); await flush();
  await office.handle({ act: 'er-input', fields: { 'er-role': '저장 전 작성 중인 역할 초안' } });
  // 커뮤니티에서 AGENTS.md를 저장한 뒤 preserveDraft로 확인하기 실행
  await api.saveMarkdown({ content: '커뮤니티에서 넣은 지침\n' });
  assert.equal(office.openFeature('employee-rules', 'dev001', { tab: 'md', file: 'AGENTS.md', strictDept: true, preserveDraft: true }), true);
  await flush();
  let f = office.scene(snap, Date.now()).feature;
  assert.deepEqual([f.tab, f.md.name, f.md.text], ['md', 'AGENTS.md', '커뮤니티에서 넣은 지침\n']);
  // 역할 탭으로 돌아오면 쓰던 초안이 그대로 남아 있다
  await office.handle({ act: 'er-tab', arg: 'role', fields: {} });
  f = office.scene(snap, Date.now()).feature;
  assert.equal(f.role.value, '저장 전 작성 중인 역할 초안');
  // 다른 부서(dev002)로 엄격 이동을 시도하면 dev001의 저장 전 초안을 조용히 버리지 않고 false를 돌려준다(Fable 설계 검토 P1-4)
  const snap2 = { ...snap, departments: [...snap.departments, { id: 'dev002', name: '기획부', folder: 'C:\\plan' }] };
  const office2 = createOfficeRoom({ api: null, rulesApi: api, snapshot: () => snap2 });
  office2.openFeature('employee-rules', 'dev001'); await flush();
  await office2.handle({ act: 'er-input', fields: { 'er-role': 'dev001 미저장 초안' } });
  assert.equal(office2.openFeature('employee-rules', 'dev002', { tab: 'role', strictDept: true, preserveDraft: true }), false);
  assert.equal(office2.scene(snap2, Date.now()).feature.departmentId, 'dev001', '다른 부서 초안이 유지된다');
});

test('r2 검수 회귀(GA5 · CA1 · GA8 · CA5): 첫 사무실 조회 실패 뒤 확인하기는 사무실 판을 갱신해 저장한 부서를 열고, 부서가 없으면 닫지 않고 오류를 보이며, 저장 중 상단 단추는 닫지 않고 계정 전환은 즉시 닫는다', async t => {
  const { window, document } = createMiniWindow();
  globalThis.document = document; globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const { createOrbFaceView } = await import('../renderer/orb-face-view.mjs');
  const { officeState } = await import('../renderer/office-model.mjs');
  const root = document.createElement('div'); root.id = 'portal-entry'; document.body.append(root);
  const f = fakeApi({ readPost: RULES_POST({ title: '기획부 AGENTS.md 지침 파일', meta: { department: '기획부', ruleSource: 'md', fileName: 'AGENTS.md' } }) });
  const board = { ok: true, available: true, state: officeState(), departments: [{ id: 'dplan', name: '기획부', folder: 'C:\\qa\\plan' }], assignments: {},
    settings: { view: 'tilted', manualCap: null }, roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(), tasking: { tasks: [] } };
  let officeTries = 0, boardMode = 'ok', releaseSave = null;
  const office = {
    snapshot: async () => {
      officeTries += 1;
      if (officeTries === 1) return { ok: false, code: 'STORAGE' };
      return boardMode === 'empty' ? { ...board, departments: [] } : board;
    },
    watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {},
  };
  const officeRules = {
    snapshot: async id => impSnap({ id, name: '기획부' }),
    saveDepartmentRules: async () => ({ ok: true }),
    saveMarkdown: () => new Promise(res => { releaseSave = res; }),
  };
  const face = mountOrbFace(root, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    solioCommunity: f.api, office, officeRules, getReducedMotion: () => true,
  });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  const btn = await until(() => { const b = root.querySelector('[data-community-btn]'); return b && !b.hidden ? b : null; }, 'the 커뮤니티 button');
  const host = root.querySelector('[data-room="solio-community"]');
  btn.click();
  (await until(() => !host.hidden && host.querySelector('[data-fx-act="cm-open"]'), 'list')).click();
  (await until(() => host.querySelector('[data-cm-import]'), 'import btn')).click();
  const apply = await until(() => { const a = host.querySelector('[data-cm-import-apply]'); return a && !a.disabled ? a : null; }, 'apply btn');
  // GA8: 저장 응답 대기 중 상단 커뮤니티 단추를 눌러도 방이 닫히지 않는다
  apply.click();
  await until(() => typeof releaseSave === 'function', 'save in flight');
  btn.click();
  await flush();
  assert.equal(host.hidden, false, '저장 중 상단 커뮤니티 단추로는 닫히지 않는다');
  releaseSave({ ok: true }); releaseSave = null;
  const go = await until(() => host.querySelector('[data-fx-act="cm-import-open-rules"]'), 'done screen');
  // GA5: 첫 사무실 조회는 STORAGE였지만, 확인하기를 누르면 사무실 판을 갱신해 일감 확인이 아닌 기획부 AGENTS.md를 연다
  go.click();
  await until(() => host.hidden, 'community closes after office refresh');
  const rules = root.querySelector('[data-off-rules]');
  await until(() => rules && !rules.hidden && rules.querySelector('[data-fx-act="er-file"][data-fx-arg="AGENTS.md"][aria-pressed="true"]'), 'opened exact dept AGENTS.md');

  // CA1: 컨트롤러에서 없는 부서로 community-open-office를 부르면 첫 부서나 부서 더하기로 우회하지 않고 false를 돌려준다(stillValid 누락도 거절)
  assert.equal(await face.handle('community-open-office', { kind: 'rules', deptId: 'no-such-dept', stillValid: () => true }), false);
  assert.equal(await face.handle('community-open-office', { kind: 'rules', deptId: 'dplan' }), false);
  // CA1(뷰) · CA5(뷰 단위 renderOneclick 계정 변경 및 로그아웃 · 첫 로딩 null → 계정): 실제 컨트롤러 장면(face.scene())을 createOrbFaceView에 주입해 동작으로 검증한다
  const vRoot = document.createElement('div'); document.body.append(vRoot);
  const v = createOrbFaceView(vRoot, { getReducedMotion: () => true, options: { solioCommunity: f.api, officeRules: { snapshot: async () => impSnap({ id: 'dplan' }), saveDepartmentRules: async () => ({ ok: true }), saveMarkdown: async () => ({ ok: true }) }, office: { snapshot: async () => board } }, onAction: () => false });
  t.after(() => v.dispose());
  face.handle('room-go', 'oneclick');
  const baseScene = face.scene();
  assert.equal(baseScene?.room?.account, ACCOUNT);
  // 첫 로딩(account: null)에서 계정이 채워질 때는 커뮤니티를 강제로 닫지 않는다(Fable 설계 검토 P1-3)
  v.render({ ...baseScene, room: { ...baseScene.room, account: null, bizplan: null } });
  assert.equal(v.openCommunity(POST_ID), true);
  v.render(baseScene);
  assert.equal(v.communityOpen(), true, '첫 로딩 null → 계정 전환은 커뮤니티를 닫지 않는다');
  await until(() => vRoot.querySelector('[data-cm-import]'), 'view import btn');
  vRoot.querySelector('[data-cm-import]').click();
  const vApply = await until(() => { const a = vRoot.querySelector('[data-cm-import-apply]'); return a && !a.disabled ? a : null; }, 'view apply');
  vApply.click();
  const vGo = await until(() => vRoot.querySelector('[data-fx-act="cm-import-open-rules"]'), 'view done');
  vGo.click();
  await until(() => vRoot.querySelector('[data-cm-modal] .cm-err'), 'CA1 error shown inside done modal');
  assert.equal(v.communityOpen(), true, 'CA1: 열기 실패 시 커뮤니티가 닫히지 않는다');
  // CA5: 컨트롤러의 closeCommunity를 부르지 않고 render()의 room.account만 바꿔도 열린 커뮤니티와 가져오기 창이 닫힌다
  v.render({ ...baseScene, room: { ...baseScene.room, account: 'acct-other', bizplan: { ...baseScene.room.bizplan, account: 'acct-other' } } });
  assert.equal(v.communityOpen(), false, 'CA5: 계정 전환 시 renderOneclick이 커뮤니티를 닫는다');
  // CA5: 로그아웃(room null) 때도 커뮤니티가 닫힌다
  assert.equal(v.openCommunity(POST_ID), true);
  assert.equal(v.communityOpen(), true);
  v.render({ ...baseScene, space: 'entry', layer: 'ask', room: null });
  assert.equal(v.communityOpen(), false, 'CA5: 로그아웃(room null) 시 커뮤니티가 닫힌다');
  assert.deepEqual(window.__errors || [], []);
});

test('가져오기 경계: MD 중복은 줄 경계로만 보고, 대소문자 무관 파일명 추천 · 부서/스냅샷 오류 시 다시 불러오기를 보인다', async () => {
  const IMP = await import('../renderer/solio-community-import.mjs');
  assert.equal(IMP.pickDefaultTarget({ rawText: '짧은 글', title: '카페 claude.md 모음' }), 'CLAUDE.md');
  assert.equal(IMP.pickDefaultTarget({ rawText: '짧은 글', title: '팀 agents.md 규칙' }), 'AGENTS.md');
  const existingMd = impSnap({ md: { 'CLAUDE.md': { exists: true, readable: true, content: '매일 주문을 확인한다.\n', sha256: 'a'.repeat(64), bytes: 30 } } });
  const shortOk = IMP.buildMarkdownImport({ snap: existingMd, fileName: 'CLAUDE.md', rawText: '확인', mode: 'append' });
  assert.equal(shortOk.ok, true, '문장 중간의 부분 일치는 중복으로 막지 않는다');
  const exactDup = IMP.buildMarkdownImport({ snap: existingMd, fileName: 'CLAUDE.md', rawText: '매일 주문을 확인한다.', mode: 'append' });
  assert.equal(exactDup.code, 'NO_CHANGE', '온전한 줄이 이미 있으면 중복으로 막는다');

  // 부서 목록 불러오기 실패: 「부서 없음」으로 오인하지 않고 오류와 다시 불러오기를 보인다
  const f = fakeApi({ readPost: RULES_POST() });
  let deptTry = 0, snapTry = 0;
  const { window, document } = createMiniWindow();
  const host = document.createElement('div'); document.body.append(host);
  let room;
  const view = createSolioCommunityView(host, p => { void room.handle(p); }, document);
  room = createSolioCommunityRoom({
    api: f.api, changed: () => view.render(room.scene()),
    getDepartments: () => [],
    fetchDepartments: async () => (++deptTry === 1 ? { ok: false, code: 'STORAGE' } : { ok: true, departments: [{ id: 'ddev', name: '개발부' }] }),
    rulesApi: {
      snapshot: async () => (++snapTry === 1 ? { ok: false, code: 'STORAGE' } : impSnap({ id: 'ddev', name: '개발부' })),
      saveDepartmentRules: async () => ({ ok: true }),
      saveMarkdown: async () => ({ ok: true }),
    },
  });
  room.open({ postId: P1 }); await flush();
  await room.handle({ act: 'cm-import', arg: '0' });
  assert.equal(room.scene().modal.noDepts, false, '읽기 실패를 부서 없음으로 오인하지 않는다');
  assert.ok(room.scene().modal.deptsError, '부서 목록 오류를 보인다');
  assert.ok(host.querySelector('[data-fx-act="cm-import-reload"]'), '다시 불러오기 단추가 선다');
  await room.handle({ act: 'cm-import-reload' });
  assert.equal(room.scene().modal.deptsError, '', '부서 목록 재시도 성공');
  assert.ok(room.scene().modal.snapError, '스냅샷 첫 실패 시 오류를 보인다');
  assert.ok(host.querySelector('[data-fx-act="cm-import-reload"]'), '스냅샷 오류에도 다시 불러오기 단추가 선다');
  await room.handle({ act: 'cm-import-reload' });
  assert.equal(room.scene().modal.snapError, '', '스냅샷 재시도 성공');
  assert.equal(room.scene().modal.canApply, true);
  view.dispose();
  assert.deepEqual(window.__errors || [], []);
});

test('v2 검수 회귀(GA1): 실제 main.cjs 어댑터 경로(office.cjs → office-store.cjs)에서도 expect가 쓰기 차례까지 전달돼 겹치는 저장을 CONFLICT로 막는다', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const { createOffice, loadOfficeModel } = req('../src/office.cjs');
  const { createOfficeEmployeeRules } = req('../src/office-employee-rules.cjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cm-v2-ga1-'));
  const deptDir = path.join(tmp, 'dept-plan');
  fs.mkdirSync(deptDir, { recursive: true });
  try {
    const acct = { synk_user_id: ACCOUNT, sessionGeneration: 1 };
    const viewersPath = path.join(tmp, 'viewers.json');
    fs.writeFileSync(viewersPath, JSON.stringify({ synk_user_ids: [ACCOUNT] }));
    const off = createOffice({ userData: tmp, model: await loadOfficeModel(), viewersFile: viewersPath });
    // main.cjs 674-678줄과 동일한 어댑터 계약
    let pauseFirstWrite = null, markEntered = null, gotExpect = false;
    const enteredSaveAdapter = new Promise(r => { markEntered = r; });
    const rawSave = off.saveDepartment;
    const mainAdapter = {
      read: async (_m, { account }) => {
        const view = await off.snapshot(account);
        if (view?.ok === false) return view;
        return view?.available ? { ok: true, data: { departments: view.departments } } : { ok: false, code: 'NOT_ALLOWED' };
      },
      saveDepartment: async (_m, input, { account, expect } = {}) => {
        if (pauseFirstWrite) {
          gotExpect = typeof expect === 'function';
          markEntered();
          const p = pauseFirstWrite; pauseFirstWrite = null; await p;
        }
        return rawSave(input, account, typeof expect === 'function' ? { expect } : null);
      },
    };
    const created = await off.saveDepartment({ name: '기획부', folder: deptDir, prohibitions: ['A 금지'] }, acct);
    assert.equal(created.ok, true);
    const deptId = created.data.departments[0].id;
    const svc = createOfficeEmployeeRules({ getAuthState: () => ({ signedIn: true, account: { synk_user_id: ACCOUNT }, sessionGeneration: 1 }), officeStore: mainAdapter });
    const snap1 = await svc.snapshot(acct, deptId);
    assert.equal(snap1.ok, true);
    // GB1: 사전 비교를 통과해 실제 저장 어댑터가 expect를 받고 대기 상태에 들어간 신호를 받은 뒤 C 금지를 저장한다
    let release;
    pauseFirstWrite = new Promise(r => { release = r; });
    const staleImport = svc.saveDepartmentRules(acct, { departmentId: deptId, prohibitions: ['A 금지', 'B 금지'], expectedRulesSha256: snap1.rulesSha256 });
    await enteredSaveAdapter;
    assert.equal(gotExpect, true, '어댑터가 expect 함수를 받았다');
    const concurrent = await off.saveDepartment({ id: deptId, prohibitions: ['A 금지', 'C 금지'] }, acct);
    assert.equal(concurrent.ok, true);
    release();
    const res = await staleImport;
    assert.deepEqual(res, { ok: false, code: 'CONFLICT' }, '실제 office.cjs 경로에서도 CONFLICT로 막힌다');
    const after = await svc.snapshot(acct, deptId);
    assert.deepEqual(after.department.prohibitions, ['A 금지', 'C 금지'], 'C 금지가 덮이지 않는다');
    // main.cjs 실제 소스도 expect를 전달하는지 확인한다
    assert.match(source('src/main.cjs'), /saveDepartment:async\(_memberId,input,\{account,expect\}=\{\}\)=>\{const r=await \(await office\(\)\)\.saveDepartment\(input,account,typeof expect==='function'\?\{expect\}:null\)/);
    off.close();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('v2 검수 회귀(GA2): 같은 부서 역할을 편집하던 중 밖에서 역할이 바뀌면 기준을 덮지 않고 충돌을 알리며, 저장으로 밖의 변경을 덮지 못하게 막고 다시 불러오기로 푼다', async () => {
  let storedRole = '원래 역할';
  const saves = [];
  const api = {
    snapshot: async () => impSnap({ id: 'dev001', role: storedRole }),
    saveDepartmentRules: async i => { saves.push(i); if (i.role !== undefined) storedRole = i.role; return { ok: true }; },
    saveMarkdown: async () => ({ ok: true }),
  };
  const room = createEmployeeRulesRoom({ api });
  room.open('dev001'); await flush();
  await room.handle({ act: 'er-input', fields: { 'er-role': '내가 쓰던 초안' } });
  // 커뮤니티에서 같은 부서 역할에 규칙을 덧붙인 상황
  storedRole = '원래 역할\n\n커뮤니티에서 넣은 역할';
  room.open('dev001', { tab: 'role', preserveDraft: true }); await flush();
  let sc = room.scene();
  assert.equal(sc.role.value, '내가 쓰던 초안', '초안은 지킨다');
  assert.equal(sc.role.base, '원래 역할', '기준을 새 값으로 몰래 덮지 않는다');
  assert.equal(sc.error?.conflict, true, '충돌 안내가 선다');
  // 충돌 상태에서는 부서 규칙 저장이 밖의 역할을 덮지 못한다
  await room.handle({ act: 'er-save-rules', fields: { 'er-role': '내가 쓰던 초안' } });
  assert.equal(saves.length, 0, '충돌을 풀기 전에는 덮어쓰기 저장을 보내지 않는다');
  // 최신 내용 다시 불러오기: 새로 넣은 역할을 받아 오고 충돌을 해제한다
  await room.handle({ act: 'er-reload-rules', fields: {} });
  sc = room.scene();
  assert.deepEqual([sc.role.value, sc.role.base, sc.error], ['원래 역할\n\n커뮤니티에서 넣은 역할', '원래 역할\n\n커뮤니티에서 넣은 역할', null]);
});

test('v2 검수 회귀(GA3 · GA4 · CA1 · GA5 · GA9 · CA4): 정리 뒤 JWT 재검사, 역할 소제목 구분 표식, 금지 뒤 다른 제목 분리, 본문 쓰는 법 우선, BOM 보존, 숨은 글자 경계', async () => {
  // GA3: 숨은 글자로 쪼개 원문 검사를 피한 JWT가 cleanRoleText 뒤 합쳐져도 역할 · MD 모두 SECRET_DETECTED로 막힌다
  const splitJwt = KEY.jwt.slice(0, 6) + '\u200b' + KEY.jwt.slice(6);
  assert.equal(I.buildRoleImport({ snap: impSnap(), rawText: `토큰 ${splitJwt}` }).code, 'SECRET_DETECTED');
  assert.equal(I.buildMarkdownImport({ snap: impSnap(), fileName: 'CLAUDE.md', rawText: `토큰 ${splitJwt}` }).code, 'SECRET_DETECTED');

  // GA4: 역할 본문에 ## 금지 사항 소제목과 # 금지 사항이 들어 있어도 앱 공유 표식과 같은 급 제목 규칙으로 금지 사항과 정확히 분리한다
  const draft = rulesShareDraft({ source: 'role', deptName: '개발부', role: '소개\n## 금지 사항\n다른 부서 사례', bans: ['진짜 금지 한 건'] });
  const sharedCode = splitBody(draft.body, 'rules').find(b => b.type === 'code').text;
  const parsedDraft = I.parseRuleBlock(sharedCode);
  assert.deepEqual(parsedDraft.bans, ['진짜 금지 한 건']);
  assert.match(parsedDraft.role, /## 금지 사항\n다른 부서 사례/);
  // h1 # 금지 사항이 역할 안에 있어도 표식으로 분리된다
  const draftH1 = rulesShareDraft({ source: 'role', deptName: '개발부', role: '예시\n# 금지 사항\n본문 안 예시', bans: ['진짜 금지'] });
  const sharedH1 = splitBody(draftH1.body, 'rules').find(b => b.type === 'code').text;
  assert.deepEqual(I.parseRuleBlock(sharedH1).bans, ['진짜 금지']);
  assert.match(I.parseRuleBlock(sharedH1).role, /본문 안 예시/);

  // CA1: # 금지 사항 뒤에 # 보고 형식 같은 다른 절이 나오면 금지 사항에 섞이지 않고, 기본 자리도 지침 파일로 간다
  const multiSec = '# 부서 역할\n답장 담당\n# 금지 사항\n- 환불 약속\n\n# 보고 형식\n- 요약을 먼저 쓴다';
  const pm = I.parseRuleBlock(multiSec);
  assert.deepEqual([pm.bans, pm.hasOtherHeadings], [['환불 약속'], true]);
  assert.equal(I.pickDefaultTarget({ rawText: multiSec }), 'CLAUDE.md');

  // GA5: meta.fileName이 없는 기존 공유 글에서 제목에 AGENTS.md와 CLAUDE.md가 함께 있어도 본문 「쓰는 법:」의 CLAUDE.md가 우선한다
  const claudeBody = '쓰는 부서: 개발부\n\n```\n짧은 규칙\n```\n\n쓰는 법: 부서 폴더의 CLAUDE.md에 붙여 넣어 쓰세요.';
  assert.equal(I.pickDefaultTarget({ rawText: '짧은 규칙', title: 'CLAUDE.md와 AGENTS.md를 함께 관리하는 규칙', body: claudeBody }), 'CLAUDE.md');

  // GA9: BOM과 개행만 있는 기존 AGENTS.md에 덧붙이면 기존 BOM과 빈 줄을 그대로 보존한다
  const bomSnap = impSnap({ md: { 'AGENTS.md': { exists: true, readable: true, content: '\ufeff\r\n', sha256: IMP_SHA, bytes: 5 } } });
  const bomPlan = I.buildMarkdownImport({ snap: bomSnap, fileName: 'AGENTS.md', rawText: '새 규칙', mode: 'append' });
  assert.equal(bomPlan.ok, true);
  assert.equal(bomPlan.contentToSave, '\ufeff\r\n새 규칙\r\n', 'BOM과 기존 빈 줄을 보존한다');

  // CA4: 숨은 글자 정규식 양 끝 경계 글자(\u200f · \u202a · \u2060 · \u2069 · \ufeff)를 모두 제거한다
  const boundary = '가\u200b\u200f\u202a\u202e\u2060\u2069\ufeff나';
  assert.equal(I.cleanRoleText(boundary), '가나');
  assert.equal(I.cleanBanText(boundary), '가나');
});

test('v2 검수 회귀(GA6 · CA2 · GA7 · GA8 · CA3): 사무실 불가(available:false) 구분, 저장 중 뒤쪽 탭 차단 · inert · 시간 초과 해제, 늦은 사무실 조회 취소', async t => {
  // GA6: fetchDepartments가 available:false면 「부서 없음」이 아니라 이용 불가 오류를 보인다
  const unavail = importRoom({ depts: [], fetched: { ok: true, available: false, departments: [] } });
  unavail.r.open({ postId: POST_ID }); await flush();
  await unavail.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  assert.equal(unavail.r.scene().modal.noDepts, false);
  assert.match(unavail.r.scene().modal.deptsError, /AI 직원 부서 기능을 사용할 수 없습니다/);

  // GA8: 저장 중 뒤쪽 탭(cm-tab mine)을 눌러도 모달이 사라지지 않고, 뷰는 뒤쪽 요소에 inert를 건다
  const { document, host } = mini();
  let releaseSave = null;
  const h8 = importRoom({ save: { saveDepartmentRules: () => new Promise(res => { releaseSave = res; }) } });
  const view8 = createSolioCommunityView(host, p => { void h8.r.handle(p).then(() => view8.render(h8.r.scene())); }, document);
  h8.r.open({ postId: POST_ID }); await flush();
  await h8.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  view8.render(h8.r.scene());
  const nonModal = [...host.children].filter(c => !c.hasAttribute('data-cm-modal'));
  // GA1 + CA6: host 직계 자식(.fx.cm) 자체가 아니라 모달의 형제 요소만 inert이고, 모달 본체는 절대 inert가 되지 않는다
  const modalNode = host.querySelector('[data-cm-modal]');
  assert.ok(modalNode && modalNode.inert !== true && !modalNode.parentNode.inert, 'GA1: 모달과 그 부모 컨테이너는 inert로 잠기지 않는다');
  const modalSiblings = [...modalNode.parentNode.children].filter(c => c !== modalNode);
  assert.ok(modalSiblings.length > 0 && modalSiblings.every(c => c.inert === true && c.getAttribute('aria-hidden') === 'true'), 'GA8: 모달 뒤쪽 형제(탭 · 본문)만 inert로 잠긴다');
  assert.ok(nonModal.length > 0);
  const saving = h8.r.handle({ act: 'cm-import-apply' }); await flush();
  await h8.r.handle({ act: 'cm-tab', arg: 'mine' });
  assert.equal(h8.r.scene().modal?.kind, 'import', '저장 중 cm-tab으로 모달이 사라지지 않는다');
  releaseSave({ ok: true }); await saving;
  assert.equal(h8.r.scene().modal?.done?.deptId, 'dcs');
  view8.dispose();

  // CA3: 저장 응답이 시간 제한을 넘기면 busy를 풀고 충돌 · 재확인 안내를 보인다
  const fT = fakeApi({ readPost: RULES_POST() });
  const rT = createSolioCommunityRoom({
    api: fT.api, getDepartments: () => [{ id: 'dcs', name: '손님 응대' }], importTimeoutMs: 20,
    rulesApi: { snapshot: async () => impSnap({ id: 'dcs' }), saveDepartmentRules: () => new Promise(() => {}), saveMarkdown: async () => ({ ok: true }) },
  });
  rT.open({ postId: POST_ID }); await flush();
  await rT.handle({ act: 'cm-import', arg: '0' }); await flush();
  await rT.handle({ act: 'cm-import-apply' });
  assert.deepEqual([rT.scene().busy, rT.scene().modal.conflict], [null, true]);
  assert.match(rT.scene().modal.error, /저장 응답이 늦어/);

  // GA7 + CA2: 확인하기의 사무실 조회가 보류된 사이 다른 화면으로 이동하면 늦은 응답이 화면을 덮지 않고, 부서 만들러 가기 실패 시 커뮤니티를 닫지 않는다
  const { window, document: doc2 } = createMiniWindow();
  globalThis.document = doc2; globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const { officeState } = await import('../renderer/office-model.mjs');
  const root2 = doc2.createElement('div'); root2.id = 'portal-entry'; doc2.body.append(root2);
  const f2 = fakeApi({ readPost: RULES_POST({ title: '기획부 AGENTS.md 지침 파일', meta: { department: '기획부', ruleSource: 'md', fileName: 'AGENTS.md' } }) });
  const board2 = { ok: true, available: true, state: officeState(), departments: [{ id: 'dplan', name: '기획부', folder: 'C:\\qa\\plan' }], assignments: {},
    settings: { view: 'tilted', manualCap: null }, roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(), tasking: { tasks: [] } };
  let offCall = 0, releaseSlowOffice = null;
  const office2 = {
    snapshot: () => {
      offCall += 1;
      if (offCall === 1) return Promise.resolve({ ok: false, code: 'STORAGE' });
      if (offCall === 2) return Promise.resolve(board2);
      return new Promise(res => { releaseSlowOffice = res; });
    },
    watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {},
  };
  const rules2 = { snapshot: async () => impSnap({ id: 'dplan', name: '기획부' }), saveDepartmentRules: async () => ({ ok: true }), saveMarkdown: async () => ({ ok: true }) };
  const face2 = mountOrbFace(root2, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    solioCommunity: f2.api, office: office2, officeRules: rules2, getReducedMotion: () => true,
  });
  t.after(() => { face2.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face2.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  const cBtn = await until(() => { const b = root2.querySelector('[data-community-btn]'); return b && !b.hidden ? b : null; }, 'community btn');
  const cHost = root2.querySelector('[data-room="solio-community"]');
  cBtn.click();
  (await until(() => !cHost.hidden && cHost.querySelector('[data-fx-act="cm-open"]'), 'list')).click();
  (await until(() => cHost.querySelector('[data-cm-import]'), 'import')).click();
  (await until(() => { const a = cHost.querySelector('[data-cm-import-apply]'); return a && !a.disabled ? a : null; }, 'apply')).click();
  const goBtn = await until(() => cHost.querySelector('[data-fx-act="cm-import-open-rules"]'), 'done');
  goBtn.click();
  await until(() => typeof releaseSlowOffice === 'function', 'slow office refresh');
  // 조회가 늦어지는 사이 다른 방(원클릭)으로 이동한다
  face2.handle('room-go', 'oneclick');
  releaseSlowOffice(board2);
  await settle();
  assert.equal(face2.scene().room?.prog, 'oneclick', 'GA7: 뒤늦게 도착한 사무실 조회가 원클릭 화면을 덮지 않는다');
  // GB2 · CB1: 유효한 요청(stillValid:true)이 사무실 이용 불가(available:false)를 받으면 false를 돌려주고 커뮤니티를 닫거나 일감 화면으로 우회하지 않는다
  const unavailRoot = doc2.createElement('div'); unavailRoot.id = 'portal-entry-unavail'; doc2.body.append(unavailRoot);
  const faceUnavail = mountOrbFace(unavailRoot, {
    initialState: { status: 'restoring' },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
    solioCommunity: f2.api,
    office: { snapshot: async () => ({ ok: true, available: false, departments: [] }), watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {} },
    officeRules: rules2, getReducedMotion: () => true,
  });
  t.after(() => faceUnavail.dispose());
  await settle();
  faceUnavail.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  const uBtn = await until(() => { const b = unavailRoot.querySelector('[data-community-btn]'); return b && !b.hidden ? b : null; }, 'unavail community btn');
  const uHost = unavailRoot.querySelector('[data-room="solio-community"]');
  uBtn.click();
  await until(() => !uHost.hidden, 'unavail community open');
  const progBefore = faceUnavail.scene().room?.prog;
  const noOff = await faceUnavail.handle('community-open-office', { kind: 'add', stillValid: () => true });
  assert.equal(noOff, false, '사무실 이용 불가 시 false를 돌려준다');
  assert.equal(uHost.hidden, false, '커뮤니티가 닫히지 않는다');
  assert.equal(faceUnavail.scene().room?.prog, progBefore, '일감 확인 등으로 우회하지 않는다');
  assert.deepEqual(window.__errors || [], []);
});

test('v3 검수 회귀(GA2 · GA3 · GA4 · GA5 · GA6 · CA2 · CA3): 일반 편집기 expectedRulesSha256 충돌, 역할만 공유 표식, 다시 불러오기 중 입력 보존, newBan 미저장 보호, 모달 고유 ID, 원복 충돌 해제, 유니코드 태그 제거', async () => {
  // GA2 + CA2: 일반 편집기 저장도 expectedRulesSha256을 보내 재조회 전 충돌을 막고, 밖의 역할이 원래 기준으로 돌아오면 충돌이 풀린다
  let remoteRole = '원래 역할', sha = '1'.repeat(64);
  const sent = [];
  const api2 = {
    snapshot: async () => impSnap({ id: 'dev001', role: remoteRole, rulesSha256: sha }),
    saveDepartmentRules: async i => {
      sent.push(i);
      if (i.expectedRulesSha256 !== sha) return { ok: false, code: 'CONFLICT' };
      if (i.role !== undefined) remoteRole = i.role;
      sha = '2'.repeat(64);
      return { ok: true, rulesSha256: sha };
    },
    saveMarkdown: async () => ({ ok: true }),
  };
  const er = createEmployeeRulesRoom({ api: api2 });
  er.open('dev001'); await flush();
  await er.handle({ act: 'er-input', fields: { 'er-role': '내가 쓰던 초안' } });
  // 밖에서 역할이 바뀌었지만 changedOutside가 아직 오지 않은 상태에서 저장을 누른다
  remoteRole = '커뮤니티에서 넣은 역할'; sha = '9'.repeat(64);
  await er.handle({ act: 'er-save-rules', fields: { 'er-role': '내가 쓰던 초안' } });
  assert.equal(sent[0].expectedRulesSha256, '1'.repeat(64), 'GA2: 초안이 출발한 지문을 함께 보낸다');
  assert.equal(er.scene().error?.conflict, true, 'GA2: 본체 CONFLICT로 덮어쓰기가 막힌다');
  assert.equal(er.scene().role.value, '내가 쓰던 초안', '초안은 보존된다');
  // CA2: 밖의 역할이 원래 기준으로 되돌아오면 충돌이 자동으로 풀린다
  remoteRole = '원래 역할'; sha = '1'.repeat(64);
  er.changedOutside(); await flush();
  assert.equal(er.scene().error, null, 'CA2: 원래 기준으로 돌아오면 충돌 표시가 풀린다');

  // GA4: 충돌 뒤 er-reload-rules 응답을 기다리는 동안 새로 입력한 역할은 덮지 않는다
  let releaseReload = null, snapCount = 0;
  const er4 = createEmployeeRulesRoom({
    api: {
      snapshot: () => (++snapCount <= 2 ? Promise.resolve(impSnap({ id: 'dev001', role: snapCount === 1 ? '원래 역할' : '밖에서 바뀐 역할', rulesSha256: snapCount === 1 ? '1'.repeat(64) : '9'.repeat(64) })) : new Promise(r => { releaseReload = r; })),
      saveDepartmentRules: async () => ({ ok: true }),
      saveMarkdown: async () => ({ ok: true }),
    },
  });
  er4.open('dev001'); await flush();
  await er4.handle({ act: 'er-input', fields: { 'er-role': '쓰던 초안' } });
  er4.changedOutside(); await flush();
  assert.equal(er4.scene().error?.conflict, true);
  const reloading = er4.handle({ act: 'er-reload-rules', fields: {} });
  await flush();
  await er4.handle({ act: 'er-input', fields: { 'er-role': '다시 불러오기 도중 새로 쓴 역할' } });
  releaseReload(impSnap({ id: 'dev001', role: '밖에서 바뀐 역할', rulesSha256: '9'.repeat(64) }));
  await reloading;
  assert.equal(er4.scene().role.value, '다시 불러오기 도중 새로 쓴 역할', 'GA4: 조회 도중 새로 입력한 역할이 덮이지 않는다');

  // GA5: 새 금지 규칙 입력칸(newBan)만 채워도 미저장 초안으로 판정해 다른 부서 이동 시 닫지 않는다
  const { createOfficeRoom } = await import('../renderer/office-room.mjs');
  const snap2 = { ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null, departments: [{ id: 'dev001', name: '개발부', folder: 'C:\\a' }, { id: 'dev002', name: '기획부', folder: 'C:\\b' }], tasking: null };
  const off5 = createOfficeRoom({ api: null, rulesApi: { snapshot: async id => impSnap({ id }), saveDepartmentRules: async () => ({ ok: true }), saveMarkdown: async () => ({ ok: true }) }, snapshot: () => snap2 });
  off5.openFeature('employee-rules', 'dev001'); await flush();
  await off5.handle({ act: 'er-input', fields: { 'er-ban-new': '아직 더하기 전 금지 규칙' } });
  assert.equal(off5.openFeature('employee-rules', 'dev002', { tab: 'role', strictDept: true, preserveDraft: true }), false, 'GA5: newBan 입력 중이면 다른 부서로 이동해 닫지 않는다');

  // GA3: 금지 사항이 없는 부서에서 역할 안에 # 금지 사항 소제목이 있어도 표식으로 분리해 금지 사항으로 새지 않는다
  const roleOnlyDraft = rulesShareDraft({ source: 'role', deptName: '개발부', role: '역할 설명\n# 금지 사항\n- 할인 약속을 하지 않습니다.', bans: [] });
  const roleOnlyCode = splitBody(roleOnlyDraft.body, 'rules').find(b => b.type === 'code').text;
  const parsedOnly = I.parseRuleBlock(roleOnlyCode);
  assert.deepEqual(parsedOnly.bans, [], 'GA3: 금지 사항 없이 역할만 공유할 때 본문 안 소제목이 금지 사항으로 새지 않는다');
  assert.match(parsedOnly.role, /# 금지 사항\n- 할인 약속을 하지 않습니다\./);

  // GA6: 같은 글에서 모달을 닫고 새 가져오기 모달을 열면 modalId가 달라져 앞 요청의 stillValid가 무효화된다
  const h6 = importRoom();
  h6.r.open({ postId: POST_ID }); await flush();
  await h6.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  const id1 = h6.r.scene().modal.modalId;
  await h6.r.handle({ act: 'cm-modal-close' });
  await h6.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  const id2 = h6.r.scene().modal.modalId;
  assert.ok(Number.isInteger(id1) && Number.isInteger(id2) && id2 > id1, 'GA6: 같은 글이라도 모달마다 고유 modalId를 부여한다');

  // CA3: 유니코드 태그 글자(U+E0041) · 변형 선택자(U+FE0F) · 채움 글자(U+3164) · C1 제어(U+0085)를 모두 제거한다
  const tagText = '규칙\u{e0041}\ufe0f\u3164\u0085\u00ad끝';
  assert.equal(I.cleanRoleText(tagText), '규칙끝');
  const mdTag = I.buildMarkdownImport({ snap: impSnap(), fileName: 'CLAUDE.md', rawText: tagText });
  assert.equal(mdTag.ok, true);
  assert.equal(mdTag.contentToSave, '규칙끝\n');

  // Fable 설계 검토 P1: 금지 사항만 밖에서 바뀌어 CONFLICT가 난 경우, er-reload-rules가 금지 사항을 반영하면서 작성 중이던 역할 초안은 지우지 않는다
  let rBans = ['기존 금지'], rSha = '3'.repeat(64);
  const erBanOnly = createEmployeeRulesRoom({
    api: {
      snapshot: async () => impSnap({ id: 'dev001', role: '원래 역할', bans: rBans, rulesSha256: rSha }),
      saveDepartmentRules: async i => (i.expectedRulesSha256 === rSha ? { ok: true, rulesSha256: '5'.repeat(64) } : { ok: false, code: 'CONFLICT' }),
      saveMarkdown: async () => ({ ok: true }),
    },
  });
  erBanOnly.open('dev001'); await flush();
  await erBanOnly.handle({ act: 'er-input', fields: { 'er-role': '내가 정성껏 쓴 역할 초안' } });
  rBans = ['기존 금지', '커뮤니티에서 추가된 금지']; rSha = '4'.repeat(64);
  await erBanOnly.handle({ act: 'er-save-rules', fields: { 'er-role': '내가 정성껏 쓴 역할 초안' } });
  assert.equal(erBanOnly.scene().error?.conflict, true);
  await erBanOnly.handle({ act: 'er-reload-rules', fields: {} });
  assert.equal(erBanOnly.scene().error, null, '충돌이 한 번에 풀린다');
  assert.equal(erBanOnly.scene().role.value, '내가 정성껏 쓴 역할 초안', '금지 사항만 바뀐 충돌 뒤에도 역할 초안이 지워지지 않는다');
  assert.deepEqual(erBanOnly.scene().bans, ['기존 금지', '커뮤니티에서 추가된 금지']);

  // v3-r2 GA1: 분해형 한글(NFD) 역할 · 금지 규칙 저장 뒤 본체가 NFC로 정규화해도 기준 · 출처 · 화면이 NFC로 맞춰져 불필요한 dirty나 병합 누락이 생기지 않는다
  const nfd = '가'.normalize('NFD'), nfc = '가'.normalize('NFC');
  let storedRole = '', storedBans = [], banSha = '6'.repeat(64);
  const erNfd = createEmployeeRulesRoom({
    api: {
      snapshot: async () => impSnap({ id: 'dev001', role: storedRole, bans: storedBans, rulesSha256: banSha }),
      saveDepartmentRules: async i => {
        if (i.role !== undefined) storedRole = i.role.normalize('NFC');
        if (i.prohibitions !== undefined) storedBans = i.prohibitions.map(b => b.normalize('NFC'));
        banSha = '7'.repeat(64);
        return { ok: true, department: { id: 'dev001', role: storedRole, prohibitions: [...storedBans] }, rulesSha256: banSha };
      },
      saveMarkdown: async () => ({ ok: true }),
    },
  });
  erNfd.open('dev001'); await flush();
  await erNfd.handle({ act: 'er-input', fields: { 'er-role': nfd } });
  await erNfd.handle({ act: 'er-ban-add', fields: { 'er-ban-new': nfd } });
  await erNfd.handle({ act: 'er-save-rules', fields: { 'er-role': nfd, 'er-ban-0': nfd } });
  assert.equal(erNfd.scene().role.value, nfc, '저장 후 화면 역할이 NFC로 맞춰진다');
  assert.equal(erNfd.hasUnsavedDraft(), false, 'NFD 저장 뒤 불필요한 미저장 상태가 남지 않는다');
  assert.deepEqual(erNfd.scene().bans, [nfc], '저장 후 화면 금지 규칙이 NFC로 맞춰진다');
  // 다른 곳에서 금지 규칙 하나를 더 추가해 재조회해도 먼저 저장한 행이 병합에서 빠지지 않는다
  storedBans = [nfc, '다른 금지']; banSha = '8'.repeat(64);
  erNfd.changedOutside(); await flush();
  assert.deepEqual(erNfd.scene().bans, [nfc, '다른 금지']);

  // v3-r2 GA4: er-reload-rules 조회 중 사용자가 역할을 원래 저장값으로 되돌려도 adopt가 밖의 역할로 덮지 않는다
  let releaseRevert = null, revSnapCount = 0;
  const erRev = createEmployeeRulesRoom({
    api: {
      snapshot: () => (++revSnapCount <= 2
        ? Promise.resolve(impSnap({ id: 'dev001', role: revSnapCount === 1 ? '원래 역할' : '밖에서 바뀐 역할', rulesSha256: revSnapCount === 1 ? '1'.repeat(64) : '9'.repeat(64) }))
        : new Promise(r => { releaseRevert = r; })),
      saveDepartmentRules: async () => ({ ok: true }),
      saveMarkdown: async () => ({ ok: true }),
    },
  });
  erRev.open('dev001'); await flush();
  await erRev.handle({ act: 'er-input', fields: { 'er-role': '임시 수정' } });
  erRev.changedOutside(); await flush();
  assert.equal(erRev.scene().error?.conflict, true);
  const revPending = erRev.handle({ act: 'er-reload-rules', fields: {} });
  await flush();
  // 조회 응답 전에 사용자가 원래 저장값으로 되돌려 입력한다
  await erRev.handle({ act: 'er-input', fields: { 'er-role': '원래 역할' } });
  releaseRevert(impSnap({ id: 'dev001', role: '밖에서 바뀐 역할', rulesSha256: '9'.repeat(64) }));
  await revPending;
  assert.equal(erRev.scene().role.value, '원래 역할', 'GA4: 조회 중 원래 값으로 되돌린 입력도 밖의 역할로 덮이지 않는다');

  // v3-r2 GA2: 적용 완료 화면으로 전환되면 초점이 완료 모달 제목(#cm-modal-h)으로 옮겨진다
  const { document: docDone, host: hostDone } = mini();
  const hDone = importRoom();
  const viewDone = createSolioCommunityView(hostDone, p => { void hDone.r.handle(p).then(() => viewDone.render(hDone.r.scene())); }, docDone);
  hDone.r.open({ postId: POST_ID }); await flush();
  await hDone.r.handle({ act: 'cm-import', arg: '0' }); await flush();
  viewDone.render(hDone.r.scene());
  const applyEl = hostDone.querySelector('[data-cm-import-apply]');
  applyEl.focus();
  await hDone.r.handle({ act: 'cm-import-apply' });
  viewDone.render(hDone.r.scene());
  assert.equal(docDone.activeElement?.id, 'cm-modal-h', 'GA2: 완료 화면으로 바뀌면 초점이 제목으로 옮겨진다');
  viewDone.dispose();

  // v3-r3 GA1: 저장 응답을 기다리는 동안 금지 사항 끝에 공백을 이어 쓰면 원문이 달라졌으므로 응답 뒤에도 공백을 지우지 않는다
  let releaseSpaceSave = null, spaceBans = ['do not share'];
  const erSpace = createEmployeeRulesRoom({
    api: {
      snapshot: async () => impSnap({ id: 'dev001', role: '', bans: spaceBans, rulesSha256: 'a'.repeat(64) }),
      saveDepartmentRules: () => new Promise(r => { releaseSpaceSave = r; }),
      saveMarkdown: async () => ({ ok: true }),
    },
  });
  erSpace.open('dev001'); await flush();
  await erSpace.handle({ act: 'er-ban-add', fields: { 'er-ban-new': 'second ban' } });
  const spaceSavePending = erSpace.handle({ act: 'er-save-rules', fields: { 'er-ban-0': 'do not share', 'er-ban-1': 'second ban' } });
  await flush();
  await erSpace.handle({ act: 'er-input', fields: { 'er-ban-0': 'do not share ', 'er-ban-1': 'second ban' } });
  spaceBans = ['do not share', 'second ban', 'external ban'];
  releaseSpaceSave({ ok: true, department: { id: 'dev001', role: '', prohibitions: ['do not share', 'second ban'] }, rulesSha256: 'b'.repeat(64) });
  await spaceSavePending;
  assert.equal(erSpace.scene().bans[0], 'do not share ', 'v3-r3 GA1: 저장 중 끝에 이어 쓴 공백이 응답과 후속 재조회 뒤에도 유지된다');

  // v3-r3 GA2: 규칙 충돌 뒤 다시 불러오기에서 부서가 삭제(NOT_FOUND)됐으면 편집기를 거두고 오류 화면으로 바꾼다
  let delStep = 0;
  const erDel = createEmployeeRulesRoom({
    api: {
      snapshot: async () => {
        delStep += 1;
        if (delStep === 1) return impSnap({ id: 'dev001', role: '원래 역할', rulesSha256: 'c'.repeat(64) });
        if (delStep === 2) return impSnap({ id: 'dev001', role: '밖에서 바뀐 역할', rulesSha256: 'd'.repeat(64) });
        return { ok: false, code: 'NOT_FOUND' };
      },
      saveDepartmentRules: async () => ({ ok: true }),
      saveMarkdown: async () => ({ ok: true }),
    },
  });
  erDel.open('dev001'); await flush();
  await erDel.handle({ act: 'er-input', fields: { 'er-role': '내 초안' } });
  erDel.changedOutside(); await flush();
  assert.equal(erDel.scene().error?.conflict, true);
  await erDel.handle({ act: 'er-reload-rules', fields: {} });
  assert.equal(erDel.scene().stage, 'error', 'v3-r3 GA2: 삭제된 부서(NOT_FOUND)면 편집기를 거두고 오류 화면으로 바꾼다');
  assert.equal(erDel.hasUnsavedDraft(), false, '삭제된 부서는 미저장 초안으로 남지 않는다');
});
/* ── 8. 3단계(12-09): 솔리오 크레딧 지갑 · 크레딧 의뢰 · 1차 진단 · 비공개 진단 요청. 자료는 모두 지어낸 것이다 ── */
const D1 = '30000000-0000-4000-8000-000000000001', R1 = '40000000-0000-4000-8000-000000000001', R2 = '40000000-0000-4000-8000-000000000002';
function room3(over = {}, { ids = null } = {}) {
  const f = fakeApi(over); let n = 0;
  const r = createSolioCommunityRoom({ api: f.api, changed: () => {}, copy: async () => true, makeId: () => (ids ? ids[n++] : `5000000${n++}-0000-4000-8000-000000000000`) });
  return { r, ...f, last: name => f.calls.filter(c => c[0] === name).at(-1)?.[1], count: name => f.calls.filter(c => c[0] === name).length };
}
const WALLET = { ok: true, wallet: { available: 200, escrowed: 50, buckets: {}, lifetimeEarned: 30, lifetimeSpent: 10, welcomeGrantedAt: new Date().toISOString(), frozen: false }, welcomeJustGranted: true,
  ledger: [{ kind: 'welcome', delta_available: 200, delta_escrowed: 0, created_at: new Date().toISOString() }, { kind: 'bounty_lock', delta_available: -50, delta_escrowed: 50, created_at: new Date().toISOString() }] };
const FALLBACK = { ok: true, diagnosticSource: 'local_fallback', fallbackReason: 'no_tool', byokAvailable: true, preMasked: true,
  draftDiagnostic: { feature: '자동 답장', symptom: '권한 오류가 계속 뜹니다 ●●●', environment: { appVersion: '1.2.0', platform: 'win32', arch: 'x64', aiTool: 'none', recentErrorCodes: ['AUTH_EXPIRED'] },
    triedSteps: ['다시 연결', '재시작'], suspectedCauses: ['연결 만료'], humanAsk: '먼저 확인할 설정을 알려 주세요.', selfChecks: ['하나', '둘', '셋'], diagnosticSource: 'local_fallback' } };
const consentOf = input => ({ ok: true, masked: false, consentHash: 'f'.repeat(64), title: input.title, body: input.body, meta: null, bountyCredits: input.bountyCredits, diagnostic: input.diagnostic,
  ...(input.kind === 'publish_diagnostic_to_qna' ? { diagnosticId: input.diagnosticId, includeReply: !!input.includeReply, replyId: input.includeReply ? input.replyId : null, replyBody: input.includeReply ? '핵심 원인: 토큰 만료' : null } : {}) });

test('3단계 문구: 오류 19종과 확정 문구를 그대로 등록하고, 가운뎃점과 줄표를 쓰지 않는다', () => {
  const want = { INSUFFICIENT_CREDITS: '사용할 수 있는 솔리오 크레딧이 부족합니다.', BOUNTY_QNA_ONLY: '해결 감사 크레딧은 질문과 답변 게시판에서만 걸 수 있습니다.',
    BOUNTY_LIMIT: '가입 후 7일 동안은 한 번에 100 크레딧, 하루 두 번까지 크레딧 의뢰를 올릴 수 있습니다.', SELF_ACCEPT_NOT_ALLOWED: '내가 쓴 댓글이나 요청에는 크레딧을 전달할 수 없습니다.',
    SELF_ASSIGN_NOT_ALLOWED: '본인이 올린 진단 요청은 직접 수락하거나 답변할 수 없습니다.', BOUNTY_ALREADY_AWARDED: '이미 크레딧이 전달된 질문은 채택을 바꿀 수 없습니다.', BOUNTY_EXPIRED: '의뢰 기간 14일이 지나 채택할 수 없습니다.',
    HAS_ANSWERS: '이미 다른 회원의 답변이 달려 있어 크레딧 의뢰를 취소하거나 글을 지울 수 없습니다.', EDIT_LOCKED_AFTER_ANSWERS: '다른 회원의 답변이 달린 크레딧 질문은 본문을 고칠 수 없습니다. 추가 내용은 댓글로 남겨 주세요.',
    HAS_UNSETTLED_BOUNTY: '답변이 도착한 크레딧 요청입니다. 해결 확인으로 크레딧을 전달하거나 환불 검토 요청을 선택한 뒤 지워 주세요.', TOO_EARLY_TO_ACCEPT: '글을 올린 직후 1분 동안은 채택할 수 없습니다. 잠시 뒤 다시 눌러 주세요.',
    INVALID_WINNER: '탈퇴했거나 활동이 제한된 회원의 답변에는 크레딧을 전달할 수 없습니다.', ALREADY_SETTLED: '이미 정산이 끝난 의뢰입니다.', ALREADY_PROCESSED: '이미 처리되거나 삭제된 요청입니다. 새 요청으로 다시 시도해 주세요.',
    WALLET_FROZEN: '크레딧 지갑이 일시 제한된 상태입니다. 운영팀에 문의해 주세요.', HASH_MISMATCH: '미리보기에서 확인한 내용과 달라 보내지 않았습니다. 미리보기를 다시 확인해 주세요.',
    REPLY_NOT_SHAREABLE: '답변 작성자가 비공개 전용으로 보낸 답변이라 질문과 진단서만 공유할 수 있습니다.', PURGED: '보관 기간이 지났거나 지워진 진단 요청이라 열 수 없습니다.',
    CONFLICT: '같은 요청 번호로 다른 내용이 들어왔습니다. 화면을 새로고침한 뒤 다시 시도해 주세요.' };
  assert.equal(Object.keys(want).length, 19);
  for (const [k, v] of Object.entries(want)) assert.equal(COMMUNITY_MESSAGES[k], v, k);
  assert.deepEqual(COMMUNITY_SORTS.find(s => s.id === 'bounty'), { id: 'bounty', name: '크레딧 의뢰순' });
  assert.deepEqual(Object.values(DIAG_STATE_LABELS), ['접수됨', '담당자 확인 중', '답변 도착', '해결 완료', '종료 및 환불됨', '삭제됨', '파기됨']);
  assert.equal(CREDIT_COPY.welcome, '처음 오신 기념으로 200 솔리오 크레딧을 드렸습니다. 막힌 문제가 있을 때 해결 감사 크레딧으로 걸어 보세요.');
  assert.equal(CREDIT_COPY.maskNotice, 'API 키나 비밀번호는 올라가지 않으며, 이메일과 전화번호, 내 컴퓨터 경로의 사용자 이름은 자동으로 가려집니다.');
  for (const v of [...Object.values(CREDIT_COPY), ...Object.values(COMMUNITY_MESSAGES)]) assert.ok(!/[·—]/.test(v), v);
  assert.deepEqual([bountyBadge({ amount: 100, status: 'open' })?.text, bountyBadge({ amount: 100, status: 'awarded' })?.text, bountyBadge({ amount: 100, status: 'review_expired' })?.text,
    bountyBadge({ amount: 100, status: 'cancelled_refunded' })?.text, bountyBadge(null), bountyBadge({ amount: 0, status: 'open' })], ['100 크레딧 예치됨', '해결 완료 (100 크레딧 지급)', '크레딧 정산 검토 중', '크레딧 의뢰 종료됨', null, null]);
  assert.deepEqual([privateBountyBadge(300, 'escrowed')?.text, privateBountyBadge(300, 'refunded')?.text, privateBountyBadge(0, 'none')], ['300 크레딧 예치됨', '크레딧 의뢰 종료됨', null]);
  assert.deepEqual([bountyAmount('0'), bountyAmount('500'), bountyAmount('custom', '10'), bountyAmount('custom', '2000'), bountyAmount('custom', '9'), bountyAmount('custom', '2001'), bountyAmount('custom', '1.5'), bountyAmount('custom', '')], [0, 500, 10, 2000, null, null, null, null]);
  const id = newRequestId({ getRandomValues: b => b.fill(255) });
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(newRequestId(), /^[0-9a-f-]{36}$/);
});
test('3단계 방: 로그인하면 지갑을 읽어 배지와 웰컴 안내를 보이고, 크레딧 의뢰순과 진단서 필터가 readFeed 칸으로 나가며, 지갑 창은 원장을 사람 말로 보인다', async () => {
  const feed = [{ ...FEED[0], bounty: { id: 'b1', amount: 100, status: 'open', expiresAt: null }, diagnosticSummary: { id: D1, feature: '자동 답장' } }, { ...FEED[1], bounty: { id: 'b2', amount: 50, status: 'awarded' }, diagnosticSummary: null }];
  const h = room3({ readFeed: () => ({ ok: true, signedIn: true, posts: feed, page: 1, hasMore: false, viewer: { signedIn: true, creditBalance: { available: 180, escrowed: 0 } } }), wallet: WALLET });
  h.r.open(); await flush();
  let sc = h.r.scene();
  assert.deepEqual(sc.wallet, { available: 200, escrowed: 50, welcome: true, frozen: false });
  assert.equal(sc.feed.welcome, CREDIT_COPY.welcome);
  assert.deepEqual(sc.feed.items.map(i => [i.bounty?.text, i.hasDiagnostic]), [['100 크레딧 예치됨', true], ['해결 완료 (50 크레딧 지급)', false]]);
  assert.equal(h.count('wallet'), 1);
  assert.deepEqual(h.last('readFeed'), { board: 'all', sort: 'latest', q: undefined, page: undefined }, '필터를 쓰지 않으면 칸을 보내지 않는다');
  await h.r.handle({ act: 'cm-sort', arg: 'bounty' }); await flush();
  assert.deepEqual(h.last('readFeed'), { board: 'all', sort: 'bounty', q: undefined, page: undefined, onlyBounty: true });
  await h.r.handle({ act: 'cm-filter-diag' }); await flush();
  assert.deepEqual(h.last('readFeed'), { board: 'all', sort: 'bounty', q: undefined, page: undefined, onlyBounty: true, hasDiagnostic: true });
  assert.equal(h.r.scene().hasDiagnostic, true);
  await h.r.handle({ act: 'cm-filter-diag' }); await h.r.handle({ act: 'cm-sort', arg: 'latest' }); await flush();
  assert.deepEqual(h.last('readFeed'), { board: 'all', sort: 'latest', q: undefined, page: undefined });
  await h.r.handle({ act: 'cm-wallet' });
  const m = h.r.scene().modal;
  assert.deepEqual([m.kind, m.available, m.escrowed, m.earned, m.spent, m.about], ['wallet', 200, 50, 30, 10, CREDIT_COPY.about]);
  assert.deepEqual(m.ledger.map(e => [e.label, e.delta]), [['처음 오신 기념', '+200'], ['크레딧 의뢰 예치', '-50']]);
  // 로그아웃 상태에서는 지갑을 묻지 않고 배지도 없다
  const out = room3({ readFeed: { ok: true, signedIn: false, posts: [], page: 1, hasMore: false } });
  out.r.open(); await flush();
  assert.deepEqual([out.count('wallet'), out.r.scene().wallet], [0, null]);
  await out.r.handle({ act: 'cm-diagnose' });
  assert.deepEqual([out.r.scene().view, out.r.scene().live], ['list', COMMUNITY_MESSAGES.SIGN_IN_REQUIRED]);
});
test('3단계 방: 1차 진단은 빈칸과 비밀값을 화면에서 막고, 도구가 없으면 정직한 폴백 안내와 내 API 키 재실행을 내며, 미리보기 동의 뒤 같은 요청 번호로 다시 보낸다', async () => {
  let sendN = 0;
  const h = room3({ wallet: WALLET, diagnoseLocal: input => (input.useByok ? { ...FALLBACK, diagnosticSource: 'byok', fallbackReason: null, byokAvailable: true, draftDiagnostic: { ...FALLBACK.draftDiagnostic, diagnosticSource: 'byok' } } : FALLBACK),
    prepareConsent: consentOf, createPost: () => (++sendN === 1 ? { ok: false, code: 'NETWORK' } : { ok: true, id: POST_ID }) }, { ids: [R1, R2] });
  h.r.open(); await flush();
  await h.r.handle({ act: 'cm-diagnose' });
  let sc = h.r.scene();
  assert.deepEqual([sc.view, sc.diagnose.step, sc.diagnose.features.includes('자동 답장')], ['diagnose', 'input', true]);
  await h.r.handle({ act: 'cm-diag-start', fields: { 'dg-in-feature': '', 'dg-in-symptom': '' } });
  assert.equal(h.r.scene().diagnose.error, COMMUNITY_MESSAGES.DIAG_EMPTY);
  await h.r.handle({ act: 'cm-diag-start', fields: { 'dg-in-feature': '자동 답장', 'dg-in-symptom': `키 ${KEY.ghp}` } });
  assert.deepEqual([h.count('diagnoseLocal'), h.r.scene().diagnose.error], [0, COMMUNITY_MESSAGES.SECRET_DETECTED], '비밀값이면 본체에도 보내지 않는다');
  await h.r.handle({ act: 'cm-diag-start', fields: { 'dg-in-feature': '자동 답장', 'dg-in-symptom': '짧은 증상' } });
  assert.deepEqual([h.count('diagnoseLocal'), h.r.scene().diagnose.error], [0, COMMUNITY_MESSAGES.DIAG_SHORT], '10자 미만 증상은 화면에서 먼저 안내한다');
  await h.r.handle({ act: 'cm-diag-start', fields: { 'dg-in-feature': '자동 답장', 'dg-in-symptom': '권한 오류 a@b.co', 'dg-in-tried': '다시 연결\n재시작' } });
  assert.deepEqual(h.last('diagnoseLocal'), { feature: '자동 답장', symptom: '권한 오류 a@b.co', triedNote: '다시 연결\n재시작' });
  sc = h.r.scene();
  const res = sc.diagnose.result;
  assert.deepEqual([sc.diagnose.step, res.notice, res.byok, res.preMasked, res.selfChecks, res.route], ['result', CREDIT_COPY.noTool, true, true, ['하나', '둘', '셋'], 'public']);
  assert.equal(res.environment, '앱 1.2.0, win32 x64, 연결된 AI 도구 없음, 최근 오류 AUTH_EXPIRED');
  await h.r.handle({ act: 'cm-diag-byok' });
  assert.deepEqual(h.last('diagnoseLocal').useByok, true);
  sc = h.r.scene();
  assert.deepEqual([sc.diagnose.byokRun, sc.diagnose.result.notice, sc.diagnose.result.byok], [true, '', false]);
  // 직접 입력 크레딧은 10~2000만
  await h.r.handle({ act: 'cm-bounty', arg: 'custom' });
  await h.r.handle({ act: 'cm-diag-preview', fields: { 'cm-bounty-custom': '5', 'dg-ask': '권한 설정 순서를 알려 주세요' } });
  assert.deepEqual([h.count('prepareConsent'), h.r.scene().diagnose.error], [0, COMMUNITY_MESSAGES.BOUNTY_RANGE]);
  await h.r.handle({ act: 'cm-diag-preview', fields: { 'cm-bounty-custom': '150' } });
  const pc = h.last('prepareConsent');
  assert.deepEqual([pc.kind, pc.bountyCredits, pc.body, pc.diagnostic.humanAsk, pc.diagnostic.diagnosticSource], ['public_post_diagnostic', 150, '권한 설정 순서를 알려 주세요', '권한 설정 순서를 알려 주세요', 'byok']);
  assert.deepEqual(Object.keys(pc.diagnostic).sort(), ['diagnosticSource', 'environment', 'feature', 'humanAsk', 'selfChecks', 'suspectedCauses', 'symptom', 'triedSteps']);
  sc = h.r.scene();
  assert.deepEqual([sc.diagnose.result.consent.rows.map(r => r[0]), sc.diagnose.result.canSend, sc.diagnose.result.agreeText],
    [['관련 기능', '증상 요약', '확인된 환경', '시도해 본 조치', '의심되는 원인', '사람에게 확인할 질문'], false, CREDIT_COPY.agree]);
  await h.r.handle({ act: 'cm-diag-send' });
  assert.equal(h.count('createPost'), 0, '동의 전에는 보내지 않는다');
  // 미리보기 뒤 진단서를 고치면 미리보기와 동의를 거둔다
  await h.r.handle({ act: 'cm-diag-agree' });
  await h.r.handle({ act: 'cm-input', fields: { 'dg-symptom': '고친 증상' } });
  assert.deepEqual([h.r.scene().diagnose.result.consent, h.r.scene().diagnose.result.agree], [null, false]);
  await h.r.handle({ act: 'cm-diag-preview', fields: {} });
  await h.r.handle({ act: 'cm-diag-agree' });
  assert.equal(h.r.scene().diagnose.result.canSend, true);
  await h.r.handle({ act: 'cm-diag-send' });
  assert.equal(h.r.scene().diagnose.error, COMMUNITY_MESSAGES.NETWORK);
  await h.r.handle({ act: 'cm-diag-send' }); await flush();
  const sends = h.calls.filter(c => c[0] === 'createPost').map(c => c[1]);
  assert.equal(sends.length, 2);
  assert.deepEqual([sends[0].requestId, sends[1].requestId], [R1, R1], '같은 전송을 다시 보낼 때는 같은 요청 번호다');
  assert.deepEqual([sends[1].board, sends[1].bountyCredits, sends[1].consentHash, sends[1].diagnostic.symptom], ['qna', 150, 'f'.repeat(64), '고친 증상']);
  sc = h.r.scene();
  assert.deepEqual([sc.view, sc.live], ['post', '진단서를 커뮤니티에 올렸습니다.']);
});
test('3단계 방: 비공개 전송은 30일 파기 동의를 덧붙여 createDiagnostic으로 보내고, 해시가 어긋나면 미리보기와 요청 번호를 새로 받는다. 셀프 해결은 목록으로 돌아간다', async () => {
  let n = 0;
  const h = room3({ diagnoseLocal: FALLBACK, prepareConsent: consentOf, createDiagnostic: () => (++n === 1 ? { ok: false, code: 'HASH_MISMATCH' } : { ok: true, diagnostic: { id: D1 }, masked: false }),
    readDiagnostic: id => ({ ok: true, diagnostic: { id, state: 'open', feature: '자동 답장', symptom: 's', bountyAmount: 0, bountyStatus: 'none', purgeAt: new Date(Date.now() + 30 * 864e5).toISOString() }, replies: [] }) }, { ids: [R1, R2] });
  h.r.open(); await flush();
  await h.r.handle({ act: 'cm-diagnose' });
  await h.r.handle({ act: 'cm-diag-start', fields: { 'dg-in-feature': '사무실', 'dg-in-symptom': '부서가 계속 멈춥니다.' } });
  await h.r.handle({ act: 'cm-diag-route', arg: 'private' });
  await h.r.handle({ act: 'cm-bounty', arg: '300' });
  await h.r.handle({ act: 'cm-diag-preview' });
  assert.deepEqual([h.last('prepareConsent').kind, h.last('prepareConsent').bountyCredits], ['private_diagnostic', 300]);
  assert.equal(h.r.scene().diagnose.result.agreeText, `${CREDIT_COPY.agree} ${CREDIT_COPY.agreePrivate}`);
  await h.r.handle({ act: 'cm-diag-agree' }); await h.r.handle({ act: 'cm-diag-send' });
  assert.deepEqual([h.r.scene().diagnose.error, h.r.scene().diagnose.result.consent], [COMMUNITY_MESSAGES.HASH_MISMATCH, null]);
  await h.r.handle({ act: 'cm-diag-preview' }); await h.r.handle({ act: 'cm-diag-agree' }); await h.r.handle({ act: 'cm-diag-send' }); await flush();
  const sends = h.calls.filter(c => c[0] === 'createDiagnostic').map(c => c[1]);
  assert.deepEqual(sends.map(s => s.requestId), [R1, R2], '어긋난 뒤에는 새 요청 번호다');
  assert.deepEqual([sends[1].bountyCredits, sends[1].consentHash], [300, 'f'.repeat(64)]);
  const sc = h.r.scene();
  assert.deepEqual([sc.view, sc.tab, sc.diagnostic.id, sc.live], ['diagnostic', 'diagnostics', D1, '진단서를 멘토와 운영팀에게 비공개로 보냈습니다.']);
  const g = room3({ diagnoseLocal: FALLBACK });
  g.r.open(); await flush();
  await g.r.handle({ act: 'cm-diagnose' });
  await g.r.handle({ act: 'cm-diag-start', fields: { 'dg-in-feature': '사무실', 'dg-in-symptom': '부서가 계속 멈춥니다.' } });
  await g.r.handle({ act: 'cm-diag-solved' });
  assert.deepEqual([g.r.scene().view, g.r.scene().live, g.count('createPost') + g.count('createDiagnostic')], ['list', '해결되셨다니 다행입니다. 다음에 막히면 언제든 다시 진단받아 보세요.', 0]);
});
const BOUNTY_POST = (over = {}, comments = null) => id => ({ ok: true, signedIn: true, post: { id, boardSlug: 'qna', boardName: '질문과 답변', state: 'visible', deletedPlaceholder: false, title: '권한 오류', body: '도와주세요', authorName: '나', isAuthor: true,
  reactionCount: 0, commentCount: 2, acceptedCommentId: null, myReacted: false, createdAt: new Date().toISOString(), editedAt: null, meta: null,
  bounty: { id: 'b1', amount: 100, status: 'open', expiresAt: null, winnerCommentId: null, winnerUserId: null, reviewRequestedAt: null },
  diagnostic: { id: D1, feature: '자동 답장', symptom: '권한 오류', environment: { platform: 'win32', arch: 'x64', aiTool: 'cli_claude', recentErrorCodes: [] }, triedSteps: [], suspectedCauses: ['연결 만료'], humanAsk: '확인할 설정은?', selfChecks: [], diagnosticSource: 'cli_claude' }, ...over },
  comments: comments ?? [{ id: 'c1', postId: id, body: '다시 연결해 보세요', authorName: '멘토', isAuthor: false, accepted: false, authorBadge: 'mentor', reactionCount: 0, myReacted: false, createdAt: new Date().toISOString() },
    { id: 'c2', postId: id, body: '운영팀입니다', authorName: '운영', isAuthor: false, accepted: false, authorBadge: 'admin', reactionCount: 0, myReacted: false, createdAt: new Date().toISOString() }] });
test('3단계 방: 크레딧 질문은 진단 카드와 배지를 보이고, 채택은 확인 창을 거쳐 보내며 자동 한도 검토 전환을 알린다. 답이 없으면 의뢰를 취소한다', async () => {
  const h = room3({ readPost: BOUNTY_POST(), acceptComment: { ok: true, accepted: true, bountyStatus: 'review_requested' }, wallet: WALLET });
  h.r.open({ postId: POST_ID }); await flush();
  let sc = h.r.scene();
  assert.equal(sc.post.bounty.text, '100 크레딧 예치됨');
  assert.deepEqual(sc.post.diagnostic.map(r => r[0]), ['관련 기능', '증상 요약', '확인된 환경', '시도해 본 조치', '의심되는 원인', '사람에게 확인할 질문']);
  assert.equal(sc.post.diagnostic[2][1], 'win32 x64, Claude 구독 도구');
  assert.deepEqual(sc.comments.map(c => [c.badge, c.acceptLabel, c.canAccept]), [['공식 멘토', '해결로 채택하고 100 크레딧 전달', true], ['SYNK 팀', '해결로 채택하고 100 크레딧 전달', true]]);
  assert.equal(sc.post.canCancelBounty, false, '다른 회원의 답이 있으면 취소할 수 없다');
  await h.r.handle({ act: 'cm-accept', arg: 'c1' });
  assert.equal(h.count('acceptComment'), 0, '확인 전에는 채택하지 않는다');
  const m = h.r.scene().modal;
  assert.deepEqual([m.kind, m.title, m.confirm], ['accept', '이 답변을 해결로 채택하고 100 솔리오 크레딧을 전달할까요? 한 번 전달된 크레딧은 되돌릴 수 없습니다.', '해결로 채택하고 100 크레딧 전달']);
  await h.r.handle({ act: 'cm-accept-yes' }); await flush();
  assert.equal(h.last('acceptComment'), 'c1');
  assert.deepEqual([h.r.scene().modal, h.r.scene().live], [null, CREDIT_COPY.autoReview]);
  // 무료 질문은 확인 없이 바로 고른다
  const free = room3({ readPost: BOUNTY_POST({ bounty: null, diagnostic: null }), acceptComment: { ok: true, accepted: true } });
  free.r.open({ postId: POST_ID }); await flush();
  assert.equal(free.r.scene().comments[0].acceptLabel, CREDIT_COPY.freeAccept);
  await free.r.handle({ act: 'cm-accept', arg: 'c1' });
  assert.deepEqual([free.count('acceptComment'), free.r.scene().modal], [1, null]);
  // 지급된 질문은 채택을 바꿀 수 없다
  const done = room3({ readPost: BOUNTY_POST({ bounty: { id: 'b1', amount: 100, status: 'awarded', winnerCommentId: 'c1' } }) });
  done.r.open({ postId: POST_ID }); await flush();
  assert.deepEqual([done.r.scene().post.bounty.text, done.r.scene().comments.some(c => c.canAccept)], ['해결 완료 (100 크레딧 지급)', false]);
  // 다른 회원 답이 없으면 의뢰를 취소하고 돌려받는다
  const c = room3({ readPost: BOUNTY_POST({}, []), cancelBounty: { ok: true, refunded: 100, available: 300, escrowed: 0 } });
  c.r.open({ postId: POST_ID }); await flush();
  assert.equal(c.r.scene().post.canCancelBounty, true);
  await c.r.handle({ act: 'cm-bounty-cancel' }); await flush();
  assert.deepEqual([c.last('cancelBounty'), c.r.scene().live], [{ postId: POST_ID }, '크레딧 의뢰를 취소하고 100 크레딧을 돌려받았습니다.']);
});
test('3단계 방: 다른 회원의 답변자는 72시간이 지나야 지급 검토를 요청하고, 질문 글쓰기는 감사 크레딧을 질문 게시판에서만 건다', async () => {
  const old = new Date(Date.now() - 73 * 3600e3).toISOString(), fresh = new Date().toISOString();
  const mk = when => BOUNTY_POST({ isAuthor: false, authorName: '질문한 분' }, [{ id: 'c9', postId: POST_ID, body: '제 답입니다', authorName: '나', isAuthor: true, accepted: false, authorBadge: null, reactionCount: 0, myReacted: false, createdAt: when }]);
  const h = room3({ readPost: mk(old), requestBountyReview: { ok: true, bountyStatus: 'review_requested' } });
  h.r.open({ postId: POST_ID }); await flush();
  assert.equal(h.r.scene().comments[0].canRequestReview, true);
  await h.r.handle({ act: 'cm-bounty-review' });
  assert.equal(h.r.scene().modal.kind, 'review');
  await h.r.handle({ act: 'cm-bounty-review-send', fields: { 'cm-modal-text': '' } }); await flush();
  assert.deepEqual(h.last('requestBountyReview'), { postId: POST_ID, reason: '답변을 달고 72시간이 지나도록 채택 응답이 없습니다.' });
  const early = room3({ readPost: mk(fresh) });
  early.r.open({ postId: POST_ID }); await flush();
  assert.equal(early.r.scene().comments[0].canRequestReview, false);
  const w = room3({ createPost: { ok: true, id: POST_ID } });
  w.r.open(); await flush();
  await w.r.handle({ act: 'cm-new' });
  await w.r.handle({ act: 'cm-draft-board', arg: 'rules', fields: {} });
  assert.equal(w.r.scene().compose.bounty, null);
  await w.r.handle({ act: 'cm-draft-board', arg: 'qna', fields: {} });
  const b = w.r.scene().compose.bounty;
  assert.deepEqual([b.label, b.note, b.presets.map(p => p[0])], [CREDIT_COPY.bountyLabel, CREDIT_COPY.bountyNote, ['무료', '50', '100', '300', '500', '직접 입력']]);
  await w.r.handle({ act: 'cm-bounty', arg: '100' });
  await w.r.handle({ act: 'cm-submit', fields: { 'cm-title': '질문', 'cm-body': '막혔어요' } }); await flush();
  assert.deepEqual(w.last('createPost'), { board: 'qna', title: '질문', body: '막혔어요', meta: {}, bountyCredits: 100, requestId: '50000000-0000-4000-8000-000000000000' });
});
test('3단계 방: 내 비공개 진단 요청은 상태 일곱 가지와 파기 예정일을 보이고, 보충 설명과 해결 확인, 미정산 3분기 지우기를 잇는다', async () => {
  const purge = new Date(Date.now() + 20 * 864e5).toISOString();
  const items = ['open', 'assigned', 'answered', 'resolved', 'closed', 'deleted', 'purged'].map((state, i) => ({ id: `6000000${i}-0000-4000-8000-000000000000`, state, feature: '자동 답장', symptomSummary: '권한 오류', bountyAmount: i === 2 ? 300 : 0, bountyStatus: i === 2 ? 'escrowed' : 'none', purgeAt: purge, publishedOnce: false, createdAt: new Date().toISOString() }));
  const detail = { id: D1, state: 'answered', feature: '자동 답장', symptom: '권한 오류', environment: null, triedSteps: [], suspectedCauses: [], humanAsk: '', selfChecks: [], diagnosticSource: 'manual', bountyAmount: 300, bountyStatus: 'escrowed', assignedMentorAlias: '멘토 A', publishedOnce: false, purgeAt: purge, createdAt: new Date().toISOString() };
  const replies = [{ id: R1, authorRole: 'mentor', authorAlias: '멘토 A', summary: '토큰 만료', steps: ['다시 로그인', '권한 허용'], prevention: '월 1회 확인', suggestedRule: '- 만료 알림', allowPublicShare: false, waiveBounty: false, createdAt: new Date().toISOString() },
    { id: R2, authorRole: 'requester', authorAlias: null, summary: '해 봤어요', steps: [], createdAt: new Date().toISOString() }];
  let del = 0;
  const h = room3({ listDiagnostics: { ok: true, items }, readDiagnostic: () => ({ ok: true, diagnostic: detail, replies }), followupDiagnostic: { ok: true, reply: {}, masked: true },
    resolveDiagnostic: { ok: true, bountyOutcome: 'awarded', awardedAmount: 300 }, deleteDiagnostic: () => (++del === 1 ? { ok: false, code: 'HAS_UNSETTLED_BOUNTY' } : { ok: true, deleted: true, refunded: 0, reviewQueued: true }) });
  h.r.open(); await flush();
  await h.r.handle({ act: 'cm-tab', arg: 'diagnostics' }); await flush();
  let sc = h.r.scene();
  assert.equal(sc.view, 'diagnostics');
  assert.deepEqual(sc.diagnostics.items.map(i => i.stateLabel), ['접수됨', '담당자 확인 중', '답변 도착', '해결 완료', '종료 및 환불됨', '삭제됨', '파기됨']);
  assert.equal(sc.diagnostics.items[2].bounty.text, '300 크레딧 예치됨');
  assert.match(sc.diagnostics.items[0].purge, /^\d{4}\.\d{2}\.\d{2} 자동 파기 예정$/);
  assert.deepEqual([sc.diagnostics.items[6].purge, sc.diagnostics.items[6].canOpen], ['', false]);
  await h.r.handle({ act: 'cm-diag-open', arg: D1 }); await flush();
  sc = h.r.scene();
  assert.deepEqual([sc.view, sc.diagnostic.canResolve, sc.diagnostic.resolveLabel, sc.diagnostic.followupLeft, sc.diagnostic.mentor], ['diagnostic', true, '해결됐어요 (300 크레딧 전달)', 2, '멘토 A']);
  assert.deepEqual([sc.diagnostic.replies[0].role, sc.diagnostic.replies[0].steps, sc.diagnostic.replies[1].role], ['공식 멘토', ['다시 로그인', '권한 허용'], '내 보충 설명']);
  await h.r.handle({ act: 'cm-diag-followup', fields: { 'cm-diag-followup': `키 ${KEY.ghp}` } });
  assert.equal(h.count('followupDiagnostic'), 0);
  await h.r.handle({ act: 'cm-diag-followup', fields: { 'cm-diag-followup': '메일 a@b.co 로 왔어요' } });
  assert.deepEqual(h.last('followupDiagnostic'), { diagnosticId: D1, message: '메일 ●●● 로 왔어요' });
  // 미정산 답변 건: 지우기는 3분기 안내를 띄우고, 그냥 지우기는 보내지 않는다
  await h.r.handle({ act: 'cm-diag-delete' });
  const m = h.r.scene().modal;
  assert.deepEqual([m.kind, m.unsettled, m.note, m.resolveLabel], ['diag-delete', true, CREDIT_COPY.unsettledDelete, '해결됐어요 (300 크레딧 전달)']);
  await h.r.handle({ act: 'cm-diag-delete-yes', arg: '' });
  assert.equal(h.count('deleteDiagnostic'), 0);
  await h.r.handle({ act: 'cm-diag-delete-yes', arg: 'review' });
  assert.deepEqual(h.last('deleteDiagnostic'), { diagnosticId: D1, deleteWithReview: true });
  assert.equal(h.r.scene().modal.error, COMMUNITY_MESSAGES.HAS_UNSETTLED_BOUNTY);
  await h.r.handle({ act: 'cm-diag-delete-yes', arg: 'review' }); await flush();
  sc = h.r.scene();
  assert.deepEqual([sc.view, sc.modal, sc.live], ['diagnostics', null, '진단 요청을 지웠습니다. 크레딧 정산은 운영팀이 검토합니다.']);
  await h.r.handle({ act: 'cm-diag-open', arg: D1 }); await flush();
  await h.r.handle({ act: 'cm-diag-resolve' }); await flush();
  assert.deepEqual(h.last('resolveDiagnostic'), { diagnosticId: D1, replyId: R1 });
  assert.equal(h.r.scene().live, '해결 확인과 함께 300 크레딧을 전달했습니다.');
  // 정산할 것이 없는 건은 바로 지우기 확인만 띄운다. 파기된 건은 PURGED 문구로 알린다
  const plain = room3({ readDiagnostic: () => ({ ok: true, diagnostic: { ...detail, state: 'open', bountyAmount: 0, bountyStatus: 'none' }, replies: [] }) });
  plain.r.open(); await flush();
  await plain.r.handle({ act: 'cm-diag-open', arg: D1 }); await flush();
  assert.equal(plain.r.scene().diagnostic.canResolve, false);
  await plain.r.handle({ act: 'cm-diag-delete' });
  assert.equal(plain.r.scene().modal.unsettled, false);
  const gone = room3({ readDiagnostic: { ok: false, code: 'PURGED' } });
  gone.r.open(); await flush();
  await gone.r.handle({ act: 'cm-diag-open', arg: D1 }); await flush();
  assert.equal(gone.r.scene().diagnostic.error, COMMUNITY_MESSAGES.PURGED);
});
test('3단계 방: 해결한 비공개 진단은 공유 허용 답변일 때만 답변 포함을 묻고, 미리보기 동의 뒤 질문과 답변 게시판으로 올린다', async () => {
  const detail = { id: D1, state: 'resolved', feature: '자동 답장', symptom: '권한 오류가 납니다\n둘째 줄', environment: { platform: 'win32', extra: 'x' }, triedSteps: ['재시작'], suspectedCauses: [], humanAsk: '무엇을 볼까요?', selfChecks: ['하나'], diagnosticSource: 'cli_claude',
    bountyAmount: 0, bountyStatus: 'none', publishedOnce: false, purgeAt: new Date(Date.now() + 864e5).toISOString(), createdAt: new Date().toISOString() };
  const reply = share => ({ id: R1, authorRole: 'mentor', authorAlias: '멘토 A', summary: '토큰 만료', steps: ['다시 로그인'], prevention: '', suggestedRule: '', allowPublicShare: share, waiveBounty: false, createdAt: new Date().toISOString() });
  const h = room3({ readDiagnostic: () => ({ ok: true, diagnostic: detail, replies: [reply(true)] }), prepareConsent: consentOf, publishDiagnosticToQna: { ok: true, postId: POST_ID } });
  h.r.open(); await flush();
  await h.r.handle({ act: 'cm-diag-open', arg: D1 }); await flush();
  assert.equal(h.r.scene().diagnostic.canPublish, true);
  await h.r.handle({ act: 'cm-diag-publish' });
  let m = h.r.scene().modal;
  assert.deepEqual([m.kind, m.title, m.postTitle, m.body, m.canInclude, m.includeReply], ['publish', CREDIT_COPY.share, '권한 오류가 납니다', '무엇을 볼까요?', true, false]);
  await h.r.handle({ act: 'cm-pub-include' });
  await h.r.handle({ act: 'cm-pub-preview', fields: { 'cm-pub-title': '권한 오류 해결', 'cm-pub-body': '무엇을 볼까요?' } });
  const pc = h.last('prepareConsent');
  assert.deepEqual([pc.kind, pc.diagnosticId, pc.title, pc.includeReply, pc.replyId, pc.reply.summary], ['publish_diagnostic_to_qna', D1, '권한 오류 해결', true, R1, '토큰 만료']);
  assert.deepEqual(pc.diagnostic.environment, { platform: 'win32', recentErrorCodes: [] }, '본체가 받지 않는 환경 칸은 빼고 보낸다');
  m = h.r.scene().modal;
  assert.deepEqual([m.preview.replyBody, m.agreeText, m.canSend], ['핵심 원인: 토큰 만료', CREDIT_COPY.shareAgree, false]);
  await h.r.handle({ act: 'cm-pub-send' });
  assert.equal(h.count('publishDiagnosticToQna'), 0);
  await h.r.handle({ act: 'cm-pub-agree' }); await h.r.handle({ act: 'cm-pub-send' }); await flush();
  assert.deepEqual(h.last('publishDiagnosticToQna'), { diagnosticId: D1, title: '권한 오류 해결', body: '무엇을 볼까요?', includeReply: true, replyId: R1, consentHash: 'f'.repeat(64) });
  assert.deepEqual([h.r.scene().view, h.r.scene().live], ['post', '커뮤니티 질문과 답변 게시판에 공유했습니다.']);
  const closed = room3({ readDiagnostic: () => ({ ok: true, diagnostic: detail, replies: [reply(false)] }) });
  closed.r.open(); await flush();
  await closed.r.handle({ act: 'cm-diag-open', arg: D1 }); await flush();
  await closed.r.handle({ act: 'cm-diag-publish' });
  assert.deepEqual([closed.r.scene().modal.canInclude, closed.r.scene().modal.notShareable], [false, true]);
  await closed.r.handle({ act: 'cm-pub-include' });
  assert.equal(closed.r.scene().modal.includeReply, false, '공유를 허용하지 않은 답변은 담을 수 없다');
});
test('3단계 그리기: 목록 위 지갑 배지와 진단서 필터, 진단 화면의 단계별 문구와 동의 체크, 크레딧 채택 확인 창을 그리고, 글은 모두 textContent로 넣는다', async () => {
  const { document, host } = mini();
  const h = room3({ readFeed: () => ({ ok: true, signedIn: true, posts: [{ ...FEED[0], bounty: { amount: 100, status: 'open' }, diagnosticSummary: { id: D1, feature: '자동 답장' } }], page: 1, hasMore: false }),
    wallet: WALLET, diagnoseLocal: FALLBACK, prepareConsent: consentOf, readPost: BOUNTY_POST(), acceptComment: { ok: true, accepted: true, bountyStatus: 'awarded', awardedAmount: 100 } });
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open(); await flush(); view.render(h.r.scene());
  assert.deepEqual([...host.querySelectorAll('.cm-wallet span')].map(s => s.textContent), ['내 크레딧 200', '예치 중 50']);
  assert.equal(words(host.querySelector('.cm-welcome')), CREDIT_COPY.welcome);
  assert.equal(host.querySelectorAll('.oss-pill').length, 1);
  assert.match(words(host.querySelector('.cm-row')), /100 크레딧 예치됨/);
  assert.match(words(host.querySelector('.cm-row')), /솔리오 진단서 포함/);
  assert.deepEqual([...host.querySelectorAll('[data-fx-act="cm-sort"]')].map(b => b.textContent), ['최신순', '크레딧 의뢰순', '공감순', '답변 기다림']);
  const filter = host.querySelector('[data-fx-act="cm-filter-diag"]');
  assert.equal(words(filter.parentNode), '솔리오 진단서 포함만 보기');
  filter.click(); await flush(); view.render(h.r.scene());
  assert.equal(host.querySelector('[data-fx-act="cm-filter-diag"]').checked, true);
  assert.equal(h.last('readFeed').hasDiagnostic, true);
  host.querySelector('[data-fx-act="cm-wallet"]').click(); await flush(); view.render(h.r.scene());
  assert.ok(words(host.querySelector('[data-cm-modal="wallet"]')).includes(CREDIT_COPY.about));
  host.querySelector('[data-fx-act="cm-modal-close"]').click(); await flush();
  // 진단 화면: 입력 → 결과 → 미리보기와 동의
  host.querySelector('[data-fx-act="cm-diagnose"]').click(); await flush(); view.render(h.r.scene());
  const text = () => words(host);
  for (const s of [CREDIT_COPY.diagnoseCta, CREDIT_COPY.diagnoseSub, CREDIT_COPY.aiNotice, CREDIT_COPY.featureLabel, CREDIT_COPY.symptomLabel, CREDIT_COPY.triedLabel, CREDIT_COPY.start]) assert.ok(text().includes(s), s);
  assert.equal(host.querySelector('[data-fx-f="dg-in-symptom"]').placeholder, CREDIT_COPY.symptomHint);
  assert.equal(host.querySelectorAll('.oss-pill').length, 1, '진단 입력에서는 진단 시작만 꽉 찬 알약이다');
  host.querySelector('[data-fx-f="dg-in-feature"]').value = '자동 답장'; host.querySelector('[data-fx-f="dg-in-symptom"]').value = '메일 발송 권한 오류가 납니다';
  host.querySelector('[data-fx-act="cm-diag-start"]').click(); await flush(); view.render(h.r.scene());
  for (const s of [CREDIT_COPY.noTool, CREDIT_COPY.byokBtn, CREDIT_COPY.selfTitle, CREDIT_COPY.selfDone, CREDIT_COPY.humanTitle, CREDIT_COPY.routePublic, CREDIT_COPY.routePublicNote, CREDIT_COPY.routePrivate, CREDIT_COPY.routePrivateNote,
    CREDIT_COPY.bountyLabel, CREDIT_COPY.bountyNote, '관련 기능', '증상 요약', '확인된 환경', '시도해 본 조치', '의심되는 원인', '사람에게 확인할 질문']) assert.ok(text().includes(s), s);
  assert.deepEqual([...host.querySelectorAll('.cm-steps li')].map(li => li.textContent), ['하나', '둘', '셋']);
  assert.equal(host.querySelectorAll('.oss-pill').length, 1);
  host.querySelector('[data-fx-act="cm-diag-route"][data-fx-arg="private"]').click(); await flush(); view.render(h.r.scene());
  assert.equal(host.querySelector('[data-fx-act="cm-diag-route"][data-fx-arg="private"]').getAttribute('aria-pressed'), 'true');
  host.querySelector('[data-fx-act="cm-diag-preview"]').click(); await flush(); view.render(h.r.scene());
  const consent = host.querySelector('[data-cm-consent]');
  assert.ok(words(consent).includes(CREDIT_COPY.maskNotice));
  assert.ok(words(consent).includes(`${CREDIT_COPY.agree} ${CREDIT_COPY.agreePrivate}`));
  assert.equal(host.querySelector('[data-cm-diag-send]').disabled, true, '동의 전에는 보내기가 잠긴다');
  host.querySelector('[data-fx-act="cm-diag-agree"]').click(); await flush(); view.render(h.r.scene());
  assert.equal(host.querySelector('[data-cm-diag-send]').disabled, false);
  assert.equal(host.querySelectorAll('.oss-pill').length, 1, '미리보기 뒤에는 보내기만 꽉 찬 알약이다');
  // 글 상세: 크레딧 배지, 작성자 배지, 채택 확인 창
  host.querySelector('[data-fx-act="cm-back"]').click(); await flush();
  await h.r.handle({ act: 'cm-open', arg: POST_ID }); await flush(); view.render(h.r.scene());
  assert.match(words(host.querySelector('.cm-post')), /100 크레딧 예치됨/);
  assert.deepEqual([...host.querySelectorAll('.cm-comment .cm-badge')].map(b => b.textContent), ['공식 멘토', 'SYNK 팀']);
  assert.equal(host.querySelectorAll('.cm-dcard .cm-dt').length, 6);
  host.querySelector('[data-fx-act="cm-accept"]').click(); await flush(); view.render(h.r.scene());
  const modal = host.querySelector('[data-cm-modal="accept"]');
  assert.equal(host.querySelector('#cm-modal-h').textContent, '이 답변을 해결로 채택하고 100 솔리오 크레딧을 전달할까요? 한 번 전달된 크레딧은 되돌릴 수 없습니다.');
  assert.equal(modal.querySelectorAll('.oss-pill').length, 1);
  assert.equal(h.count('acceptComment'), 0);
  modal.querySelector('[data-fx-act="cm-accept-yes"]').click(); await flush();
  assert.equal(h.last('acceptComment'), 'c1');
  assert.ok(!/[·—]/.test(host.textContent));
  // 사용자 글과 진단 카드, 답변은 textContent로만 넣는다
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(source('renderer/solio-community-view.mjs')));
});
test('3단계 그리기: 내 비공개 진단 요청 상세는 답변 네 칸 이름과 해결 확인 알약을 보이고, 미정산 지우기 창은 세 갈래를 낸다', async () => {
  const { document, host } = mini();
  const detail = { id: D1, state: 'answered', feature: '자동 답장', symptom: '<b>권한</b> 오류', environment: null, triedSteps: [], suspectedCauses: [], humanAsk: '', selfChecks: [], diagnosticSource: 'manual', bountyAmount: 300, bountyStatus: 'escrowed', publishedOnce: false, purgeAt: new Date(Date.now() + 864e5).toISOString(), createdAt: new Date().toISOString() };
  const h = room3({ listDiagnostics: { ok: true, items: [{ id: D1, state: 'answered', feature: '자동 답장', symptomSummary: '권한 오류', bountyAmount: 300, bountyStatus: 'escrowed', purgeAt: detail.purgeAt, createdAt: detail.createdAt }] },
    readDiagnostic: () => ({ ok: true, diagnostic: detail, replies: [{ id: R1, authorRole: 'admin', authorAlias: '운영', summary: '토큰 만료', steps: ['다시 로그인'], prevention: '자주 확인', suggestedRule: '규칙', allowPublicShare: false, waiveBounty: false, createdAt: new Date().toISOString() }] }) });
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open(); await flush(); view.render(h.r.scene());
  host.querySelector('[data-fx-act="cm-tab"][data-fx-arg="diagnostics"]').click(); await flush(); view.render(h.r.scene());
  assert.ok(words(host).includes(CREDIT_COPY.diagsTitle));
  assert.match(words(host.querySelector('.cm-diags')), /답변 도착.*300 크레딧 예치됨.*자동 파기 예정/);
  host.querySelector('[data-fx-act="cm-diag-open"]').click(); await flush(); view.render(h.r.scene());
  for (const s of ['핵심 원인 한 줄', '따라 할 해결 순서', '다시 막히지 않는 팁', '부서 규칙 보완안', 'SYNK 팀', CREDIT_COPY.deleteNow]) assert.ok(words(host).includes(s), s);
  assert.equal(host.querySelector('.cm-post .oss-pill').textContent, '해결됐어요 (300 크레딧 전달)');
  assert.equal(host.querySelectorAll('.oss-pill').length, 1, '상세에서는 해결 확인만 꽉 찬 알약이다');
  assert.ok([...host.querySelectorAll('.cm-dd')].some(d => d.textContent === '<b>권한</b> 오류'), '사용자 글은 글자 그대로 넣는다');
  host.querySelector('[data-fx-act="cm-diag-delete"]').click(); await flush(); view.render(h.r.scene());
  const modal = host.querySelector('[data-cm-modal="diag-delete"]');
  assert.ok(words(modal).includes(CREDIT_COPY.unsettledDelete));
  assert.deepEqual([...modal.querySelectorAll('button')].map(b => b.textContent), ['해결됐어요 (300 크레딧 전달)', '환불 검토 요청 후 본문 먼저 지우기', '닫기']);
  assert.ok(!/[·—]/.test(host.textContent));
});

/* ── 대화 칸의 실패 글 자리(12-17). 칸이 가운데 맞춤이라 실패 글 상자가 그때 새로 서거나 다시 누른 동안 지워지면 칸 높이가 바뀌어 단추가 오르내렸다
   (직원 규칙 공유 칸 18px, 커뮤니티 지우기와 채택 확인 칸 25px, desktop/tools/busy-focus-native-qa.cjs). 글이 없어도 자리가 한 줄 높이를 지킨다 ── */
test('직원 규칙 공유 칸(12-17): 실패 글 자리는 막 연 칸에도 단추 줄 바로 위에 비어 서고, 실패하면 그 자리에 알리는 글 상자가 서며, 다시 올리는 동안 글은 지워져도 자리는 남는다', async () => {
  const { document, host } = mini();
  const gives = [];
  const h = rulesHarness({ post: () => new Promise(resolve => { gives.push(resolve); }) });
  const view = createEmployeeRulesView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open('dev001'); await flush(); view.render(h.r.scene());
  host.querySelector('[data-er-share]').click(); await flush(); view.render(h.r.scene());
  const slot = () => host.querySelector('[data-er-share-panel] [data-er-share-fault]');
  assert.ok(slot() && slot().nextElementSibling.classList.contains('oss-row'), '자리는 단추 줄 바로 위다');
  assert.equal(slot().textContent, '');
  for (let i = 0; i < 2; i++) {
    host.querySelector('[data-er-share-send]').click(); await flush(); view.render(h.r.scene());
    assert.equal(h.r.scene().share.busy, true);
    assert.ok(slot(), '올리는 동안에도 자리는 남는다');
    assert.equal(slot().textContent, '');
    gives.shift()({ ok: false, code: 'NETWORK' }); await flush(); view.render(h.r.scene());
    const box = slot().querySelector('.er-err');
    assert.equal(box.getAttribute('role'), 'alert');
    assert.equal(box.textContent, COMMUNITY_MESSAGES.NETWORK);
  }
  assert.equal(h.posts.length, 2);
  view.dispose?.();
});
test('커뮤니티 확인 칸(12-17): 지우기, 신고, 채택, 내 부서에 넣기 칸은 실패 글 자리가 막 연 칸에도 단추 줄 바로 위에 비어 서고, 실패하면 그 자리에 알리는 글 상자가 선다', async () => {
  const slotIn = (host, kind) => host.querySelector(`[data-cm-modal="${kind}"] [data-cm-fault]`);
  const besideRow = s => !!s && s.nextElementSibling?.classList.contains('oss-row');
  const mount = h => { const { document, host } = mini(); const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document); return { host, view }; };
  {
    const h = room({ deleteOwn: { ok: false, code: 'NETWORK' } });
    const { host, view } = mount(h);
    h.r.open({ postId: POST_ID }); await flush();
    await h.r.handle({ act: 'cm-delete', arg: 'post:' + POST_ID }); view.render(h.r.scene());
    assert.ok(besideRow(slotIn(host, 'delete')), '막 연 지우기 칸에도 자리가 단추 줄 바로 위에 선다');
    assert.equal(slotIn(host, 'delete').textContent, '');
    host.querySelector('[data-fx-act="cm-delete-yes"]').click(); await flush(); view.render(h.r.scene());
    const box = slotIn(host, 'delete').querySelector('.cm-err');
    assert.equal(box.getAttribute('role'), 'alert');
    assert.equal(words(box), COMMUNITY_MESSAGES.NETWORK);
    await h.r.handle({ act: 'cm-modal-close' });
    await h.r.handle({ act: 'cm-report', arg: 'comment:c1' }); view.render(h.r.scene());
    assert.ok(besideRow(slotIn(host, 'report')));
    assert.equal(slotIn(host, 'report').textContent, '');
    host.querySelector('[data-fx-act="cm-report-send"]').click(); await flush(); view.render(h.r.scene());
    assert.equal(words(slotIn(host, 'report').querySelector('.cm-err[role="alert"]')), '신고 사유를 하나 골라 주세요.');
    view.dispose();
  }
  {
    const h = room3({ readPost: BOUNTY_POST(), acceptComment: { ok: false, code: 'TOO_EARLY_TO_ACCEPT' }, wallet: WALLET });
    const { host, view } = mount(h);
    h.r.open({ postId: POST_ID }); await flush();
    await h.r.handle({ act: 'cm-accept', arg: 'c1' }); view.render(h.r.scene());
    assert.ok(besideRow(slotIn(host, 'accept')));
    assert.equal(slotIn(host, 'accept').textContent, '');
    host.querySelector('[data-fx-act="cm-accept-yes"]').click(); await flush(); view.render(h.r.scene());
    assert.equal(words(slotIn(host, 'accept').querySelector('.cm-err[role="alert"]')), COMMUNITY_MESSAGES.TOO_EARLY_TO_ACCEPT);
    view.dispose();
  }
  {
    const h = importRoom();
    const { host, view } = mount(h);
    h.r.open({ postId: POST_ID }); await flush();
    await h.r.handle({ act: 'cm-import', arg: '0' }); await flush(); view.render(h.r.scene());
    assert.ok(besideRow(slotIn(host, 'import')), '내 부서에 넣기 칸도 단추 줄 바로 위에 자리를 둔다');
    view.dispose();
  }
  // 닫기만 있는 지갑 칸만 글 상자를 그때 끼운다. 단추로 일을 시키는 칸은 모두 자리를 쓴다
  assert.equal((source('renderer/solio-community-view.mjs').match(/card\.append\(errBox\(m\.error\)\)/g) || []).length, 1);
});
test('대화 칸의 실패 글 자리 CSS(12-17): 비어 있어도 글 상자 한 줄(13.5px, 줄 높이 1.5, 위아래 2px) 높이를 지키고, 커뮤니티 칸 안의 글 상자는 위 여백 없이 칸 간격만 쓴다', () => {
  const er = source('renderer/office-employee-rules.css'), cm = source('renderer/solio-community.css');
  assert.match(er, /#portal-entry \.er \.er-err-slot\{display:grid;min-height:calc\(1\.5em \+ 4px\);font-size:13\.5px;line-height:1\.5\}/);
  assert.match(er, /#portal-entry \.er \.er-err\{[^}]*padding:2px 0 2px 12px;[^}]*font:400 13\.5px\/1\.5 /, '자리 높이는 글 상자 한 줄 높이와 같다');
  assert.match(cm, /#portal-entry \.cm \.cm-err-slot\{display:grid;min-height:calc\(1\.5em \+ 4px\);font-size:13\.5px;line-height:1\.5\}/);
  assert.match(cm, /#portal-entry \.cm \.cm-err-slot > \.cm-err\{margin:0\}/);
  assert.match(cm, /#portal-entry \.cm \.cm-err\{[^}]*padding:2px 0 2px 12px;[^}]*font:400 13\.5px\/1\.5 /);
});
