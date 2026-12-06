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
import { createEmployeeRulesRoom, rulesShareDraft } from '../renderer/office-employee-rules-room.mjs';
import { createEmployeeRulesView } from '../renderer/office-employee-rules-view.mjs';
import { createMiniWindow, MiniKeyboardEvent } from './fixtures/mini-dom.mjs';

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
  assert.deepEqual(COMMUNITY_ACTIONS.filter(a => a !== 'openWeb'), steps.map(s => s[0]));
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
test('본체 배선: main은 한 길(synk:solio-community)로 낱말과 값을 넘기고, preload는 정해진 열두 동작과 칸만 건넨다', async () => {
  const main = source('src/main.cjs');
  assert.match(main, /'synk:solio-community':\(action,input\)=>solioCommunityCall\(action,input\)/);
  assert.match(main, /createSolioCommunity\(\{getAccessToken:\(\)=>auth\.getAccessToken\(\),apikey:authConfig\?\.publishableKey\|\|'',apiBase:process\.env\.SYNK_COMMUNITY_API_BASE/);
  assert.match(main, /runtime\.clientId!=='platform'\|\|smoke\?\{ok:false,code:'LAUNCHER_ONLY'\}:solioCommunity\(\)\.call\(action,input\)/);
  const preload = source('src/preload.cjs').replace(/\r/g, ''), at = preload.indexOf('  solioCommunity:(()=>{'), end = preload.indexOf('\n  })(),', at) + 7;
  const sent = [];
  const bridge = vm.runInNewContext('({' + preload.slice(at, end) + '})', { Object, Promise, Array, ipcRenderer: { invoke: (...args) => { sent.push(JSON.parse(JSON.stringify(args))); return Promise.resolve({ ok: true }); } } }).solioCommunity;
  assert.deepEqual(Object.keys(bridge).sort(), [...COMMUNITY_ACTIONS].sort());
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
  const api = Object.fromEntries(COMMUNITY_ACTIONS.map(n => [n, input => answer(n, input)]));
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
  assert.deepEqual(sc.sorts.map(s => s[0]), ['최신순', '공감순', '답변 기다림']);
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
  assert.equal(h.r.scene().modal.error, '신고 까닭을 하나 골라 주세요.');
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
test('그리기: 목록에는 탭 · 게시판 · 정렬 · 찾기 · 웹에서 열기와 꽉 찬 흰 알약 하나(새 글 쓰기)가 서고, 글쓰기 미리 보기는 쓰는 대로 바뀐다', async () => {
  const { document, host } = mini();
  const h = room({ createPost: { ok: true, id: POST_ID } });
  const view = createSolioCommunityView(host, p => { void h.r.handle(p).then(() => view.render(h.r.scene())); }, document);
  h.r.open(); await flush(); view.render(h.r.scene());
  assert.equal(host.querySelectorAll('.oss-pill').length, 1);
  assert.equal(host.querySelector('.oss-pill').textContent, '새 글 쓰기');
  assert.ok(host.querySelector('[data-fx-act="cm-web"]'));
  assert.deepEqual([...host.querySelectorAll('[data-fx-act="cm-tab"]')].map(b => b.textContent), ['글 둘러보기', '내가 쓴 글']);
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
  assert.deepEqual([h.posts[0].board, h.posts[0].title, h.posts[0].meta], ['rules', '쇼핑몰 개발부 규칙', { feature: '부서 규칙', department: '개발부' }]);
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
