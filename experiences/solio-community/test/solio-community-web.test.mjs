import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as scanner from '../src/scanner.mjs';
import { ENDPOINTS, ERROR_MESSAGES, CommunityError, mapError, createCommunityApi, PAGE_SIZE } from '../src/api.mjs';
import * as rendererScanner from '../../../desktop/renderer/solio-community-scanner.mjs';
import { createMockFetch, parseMockOptions } from '../src/mock.mjs';
import { createMockAuth } from '../src/auth.mjs';
import { createH, safeUrl } from '../src/dom.mjs';
import { postRow, appealable, splitBody, maskSummary, secretMessages, excerptText, metaChips, REPORT_REASONS, STATE_LABELS, SORTS, bountyBadgeInfo, authorBadgeLabel, diagnosticCard } from '../src/views.mjs';
import { deepLinkHash, mergeEditedMeta, PENDING_MESSAGE } from '../src/app.mjs';
import { communityAccountConfig } from '../src/config.mjs';
import { buildSolioCommunity, cspPolicy, SUIT_FONT, SUPABASE_UMD } from '../build.mjs';
import { startDevServer } from '../dev-server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, '..');
const root = path.resolve(app, '../..');
const ORIGIN = 'https://qiwxeddwwnzkwalpsuty.supabase.co';
const { scanText, scanPost, maskPrivate, hasCommunitySecret, MASK } = scanner;

// ── 검사기 30개 사례 ──
const JWT_SAMPLE = 'eyJhbGci' + 'OiJIUzI1NiJ9.' + 'eyJzdWIiOiIxMjM0NTY3ODkwIn0.' + 'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
const CASES = [
  ['OpenAI 키', 'my key ' + 'sk-' + 'proj-abcdefghijklmnop1234 here', { blocked: true, kind: 'api-key' }],
  ['Anthropic 키', 'sk-' + 'ant-api03abcdefghijklmnopqrstu', { blocked: true, kind: 'api-key' }],
  ['Google 키', 'AIza' + 'SyA1234567890abcdefghijklmnopqrstu', { blocked: true, kind: 'api-key' }],
  ['GitHub 토큰', 'token=' + 'ghp_' + 'abcdefghijklmnopqrstuvwxyz0123', { blocked: true, kind: 'api-key' }],
  ['GitHub 세밀 토큰', 'github_pat_' + '11ABCDEFG0123456789_abcdefghij', { blocked: true, kind: 'api-key' }],
  ['AWS 키', 'AKIA' + 'IOSFODNN7EXAMPLE', { blocked: true, kind: 'api-key' }],
  ['Slack 토큰', 'xox' + 'b-1234567890-abcdefghij', { blocked: true, kind: 'api-key' }],
  ['개인 키', '-----BEGIN ' + 'RSA PRIVATE KEY-----\nMIIE', { blocked: true, kind: 'private-key' }],
  ['OpenSSH 개인 키', '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----', { blocked: true, kind: 'private-key' }],
  ['JWT', `토큰은 ${JWT_SAMPLE} 입니다`, { blocked: true, kind: 'jwt' }],
  ['Supabase 접속 토큰 모양', 'Bearer eyJabcdefghijk.lmnopqrstuvw.xyz0123456789', { blocked: true, kind: 'jwt' }],
  ['짧은 sk- 는 통과', 'sk-short 라는 낱말', { blocked: false }],
  ['낱말 속 sk- 는 통과', 'task-abcdefghijklmnopqrstuv', { blocked: false }],
  ['짧은 eyJ 는 통과', 'eyJabc.def.ghi', { blocked: false }],
  ['이메일', '문의 hong.gil-dong+shop@example.co.kr 로', { masked: `문의 ${MASK} 로`, count: { email: 1 } }],
  ['휴대전화', '010-1234-5678로 연락', { masked: `${MASK}로 연락`, count: { phone: 1 } }],
  ['붙여 쓴 휴대전화', '01012345678', { masked: MASK, count: { phone: 1 } }],
  ['지역 번호', '가게 02-123-4567 / 031 456 7890', { masked: `가게 ${MASK} / ${MASK}`, count: { phone: 2 } }],
  ['국제 번호', '+82 10-9876-5432', { masked: MASK, count: { phone: 1 } }],
  ['사업자 번호', '사업자 123-45-67890 입니다', { masked: `사업자 ${MASK} 입니다`, count: { bizno: 1 } }],
  ['주민번호', '900101-1234567', { masked: MASK, count: { rrn: 1 } }],
  ['날짜는 통과', '2026-12-05 영업', { masked: '2026-12-05 영업', count: {} }],
  ['Windows 경로', String.raw`C:\Users\yuho\Documents\규칙.md`, { masked: 'C:\\Users\\' + MASK + '\\Documents\\규칙.md', count: { path: 1 } }],
  ['Windows 빗금 경로', 'c:/Users/kim/Desktop', { masked: `c:/Users/${MASK}/Desktop`, count: { path: 1 } }],
  ['Mac 경로', '/Users/lee/Library/x', { masked: `/Users/${MASK}/Library/x`, count: { path: 1 } }],
  ['Linux 경로', 'cd /home/park/app', { masked: `cd /home/${MASK}/app`, count: { path: 1 } }],
  ['주소 속 /home 은 통과', 'https://a.com/home/page', { masked: 'https://a.com/home/page', links: 1 }],
  ['바깥 링크', '여기 https://example.com/x?y=1 와 www.synk.im 참고', { links: 2 }],
  ['실명과 연락처', '김민수 대표님 010-2222-3333 으로 연락 주세요', { nameContact: true, count: { phone: 1 } }],
  ['이름 표기와 메일', '담당자: 박지은, mail a@b.kr', { nameContact: true, count: { email: 1 } }],
  ['이름만 있으면 경고 없음', '김민수 대표님 감사합니다', { nameContact: false }],
  ['연락처만 있으면 경고 없음', '가게 번호 02-555-1234', { nameContact: false, count: { phone: 1 } }],
];

test('검사기: 비밀값, JWT, 개인정보, 경로, 링크, 실명과 연락처 사례 30개 이상', () => {
  assert.ok(CASES.length >= 30);
  for (const [name, input, want] of CASES) {
    const r = scanText(input);
    if ('blocked' in want) assert.equal(r.blocked, want.blocked, name);
    if (want.kind) assert.ok(r.secrets.some(s => s.kind === want.kind), name + ' 종류');
    if ('masked' in want) assert.equal(r.masked, want.masked, name);
    if (want.count) assert.deepEqual(r.maskCounts, want.count, name + ' 개수');
    if ('links' in want) assert.equal(r.links.length, want.links, name + ' 링크');
    if ('nameContact' in want) assert.equal(r.nameContact, want.nameContact, name + ' 실명');
    if (r.blocked) assert.equal(hasCommunitySecret(input), true, name + ' 공용 판정');
  }
});

test('검사기: 솔리오 기존 SECRET 원문을 그대로 쓰고 설계서의 JWT 규칙을 더한다', async () => {
  const desktop = await readFile(path.join(root, 'desktop/src/solio-member-file.cjs'), 'utf8');
  const line = desktop.match(/^const SECRET = \/(.+)\/;$/m);
  assert.ok(line, 'solio-member-file.cjs의 SECRET 줄');
  assert.equal(scanner.SOLIO_SECRET_SOURCE, line[1]);
  const design = await readFile(path.join(root, 'docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md'), 'utf8');
  assert.ok(design.includes('`' + scanner.JWT.source + '`'));
  // 기존 hasSecret이 찾던 것은 모두 찾고, 그 위에 JWT를 더 찾는다.
  const { hasSecret } = createRequire(import.meta.url)(path.join(root, 'desktop/src/solio-member-file.cjs'));
  for (const [, input] of CASES) if (hasSecret(input)) assert.ok(hasCommunitySecret(input), input);
  assert.equal(hasSecret(JWT_SAMPLE), false);
  assert.equal(hasCommunitySecret(JWT_SAMPLE), true);
});

test('검사기: 줄 번호를 알리고 찾은 비밀값 글자는 돌려주지 않는다', () => {
  const r = scanText('첫 줄\n둘째 줄\nkey=' + 'AKIA' + 'IOSFODNN7EXAMPLE');
  assert.deepEqual(r.secrets, [{ kind: 'api-key', line: 3 }]);
  assert.ok(!JSON.stringify(r.secrets).includes('AKIA'));
  assert.deepEqual(secretMessages([{ kind: 'jwt', line: 2, field: 'body' }]), ['본문 2번째 줄에 접속 토큰으로 보이는 글자가 있습니다.']);
});

test('검사기: 글 전체 검사는 제목, 본문, 태그를 모두 가린다', () => {
  const r = scanPost({ title: '문의 a@b.com', body: '전화 010-1111-2222', meta: { department: '/home/kim 부서', industry: '카페' } });
  assert.equal(r.blocked, false);
  assert.equal(r.masked.title, `문의 ${MASK}`);
  assert.equal(r.masked.body, `전화 ${MASK}`);
  assert.equal(r.masked.meta.department, `/home/${MASK} 부서`);
  assert.deepEqual(r.maskCounts, { email: 1, phone: 1, path: 1 });
  assert.equal(maskSummary(r.maskCounts), '메일 주소 1곳, 전화번호 1곳, 내 컴퓨터 사용자 이름 1곳을 ●●●로 바꿉니다.');
  assert.equal(scanPost({ title: 'ok', body: 'x', meta: { feature: JWT_SAMPLE } }).blocked, true);
  assert.equal(maskPrivate(null).text, '');
});

// ── 네 판 일치: 서버(SYNK-talk) · 웹 · 데스크톱 본체 · 데스크톱 화면 ──
const desktopScanner = createRequire(import.meta.url)(path.join(root, 'desktop/src/solio-community-scanner.cjs'));
const SCANNER_FILES = [
  ['웹', path.join(app, 'src/scanner.mjs')],
  ['데스크톱 본체', path.join(root, 'desktop/src/solio-community-scanner.cjs')],
  ['데스크톱 화면', path.join(root, 'desktop/renderer/solio-community-scanner.mjs')],
  ...(process.env.SYNK_TALK_DIR ? [['서버', path.join(process.env.SYNK_TALK_DIR, 'lib/solio-community-scanner.js')]] : []),
];
const scannerVersions = () => [
  ['웹', scanner], ['데스크톱 본체', desktopScanner], ['데스크톱 화면', rendererScanner],
  ...(process.env.SYNK_TALK_DIR ? [['서버', createRequire(import.meta.url)(path.join(process.env.SYNK_TALK_DIR, 'lib/solio-community-scanner.js'))]] : []),
];
const PARITY_INPUTS = [
  ...CASES.map(c => c[1]),
  '', '   ', '설정은 sbp_' + 'a1'.repeat(12) + ' 입니다', 'sb_' + 'secret_abcdefghijkl', 'Authorization: Bearer ' + 'abcdefghijklmnopqrstu', 'api_key = ' + 'abcd1234efgh', 'password: ' + 'hunter2hunter2',
  'Q7xP2mK9vL4nR8tY1wZ5bC3dF6gH0jS2aE4uI7oM9', '해시 ' + 'ab12'.repeat(16), 'password는 따로 보관하세요', '토큰 사용량이 많아요',
  'AKIA' + 'ABCDEFGHIJKLMNOPQ', '-----BEGIN ' + 'EC2 PRIVATE KEY-----', 'xox' + 'p-1234567890-abcdef',
  '김민수 님 010-1234-5678, a.b@shop.co.kr, +82 10 9876 5432, 02-345-6789, 사업자 123-45-67890, 주민 900101-1234567\nC:\\Users\\yuho\\Desktop\\rules.md C:/Users/bob/a /Users/alice/x /home/carol/y 그리고 https://example.com www.naver.com',
  '문의는 010-1111-2222로', '이름: 박영희 hello@x.io /home/park/a', '전화 031-555-1234 사업자 220-81-12345', 'Contact John Smith at john@example.com',
  'C:/Users/홍길동/문서', 'D:\\Users\\kim\\x 와 /Users/●●●/y', '(https://synk.im/solio) 참고', '0212345678 과 0505-123-4567', '+1 415 555 0100',
  '첫 줄\n둘째 줄 ghp_' + 'A'.repeat(24) + '\n셋째 줄 eyJabcdefghijk.lmnopqrstuvw.xyz0123456789',
];

test('검사기: 네 판의 본문이 바이트 단위로 같다', async () => {
  const cores = [];
  for (const [name, file] of SCANNER_FILES) {
    const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
    const start = text.indexOf('// <공용 검사기 본문>'), end = text.indexOf('// </공용 검사기 본문>');
    assert.ok(start >= 0 && end > start, name + ' 본문 표시 줄');
    cores.push([name, text.slice(start, end)]);
  }
  for (const [name, core] of cores.slice(1)) assert.equal(core, cores[0][1], name + ' 본문이 웹 판과 다르다');
  const sha = text => createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
  const hashes = new Set(cores.map(([, core]) => sha(core)));
  assert.equal(hashes.size, 1, '네 판의 본문 SHA-256이 하나로 같다');
  if (process.env.SYNK_TALK_DIR) assert.equal(cores.length, 4);
});

test('검사기: 네 판이 35개 이상의 입력에서 막기 · 가린 글 · 링크 · 실명 연락처를 똑같이 낸다', () => {
  assert.ok(PARITY_INPUTS.length >= 35, String(PARITY_INPUTS.length));
  const versions = scannerVersions();
  if (process.env.SYNK_TALK_DIR) assert.equal(versions.length, 4);
  const [, base] = versions[0];
  for (const input of PARITY_INPUTS) {
    const want = { text: base.scanText(input), server: base.scanCommunityText(input), mask: base.maskPrivate(input), secret: base.hasCommunitySecret(input), links: base.findLinks(input) };
    for (const [name, v] of versions.slice(1)) {
      const got = { text: v.scanText(input), server: v.scanCommunityText(input), mask: v.maskPrivate(input), secret: v.hasCommunitySecret(input), links: v.findLinks(input) };
      assert.equal(JSON.stringify(got), JSON.stringify(want), `${name}: ${JSON.stringify(input)}`);
    }
    // 앱 꼴과 서버 꼴이 같은 판정을 낸다
    assert.equal(want.server.blocked, want.text.blocked, input);
    assert.equal(want.server.needsReview, want.text.blocked ? false : want.text.nameContact, input);
    assert.equal(want.server.hasLink, want.text.links.length > 0, input);
    if (!want.text.blocked) assert.equal(want.server.text, want.text.masked, input);
    assert.equal(want.secret, want.text.blocked, input);
  }
  const posts = [
    { title: '연락 010-1111-2222', body: '규칙 AKIA' + 'ABCDEFGHIJKLMNOP', meta: { department: '/Users/kim/x', n: 3 } },
    { title: '문의 a@b.com', body: '전화 010-1111-2222', meta: { department: '/home/kim 부서', industry: '카페', tools: ['ok', 'C:\\Users\\lee\\a'] } },
    { title: '김민수 대표님 질문', body: '연락은 010-2222-3333', meta: {} },
    { title: '제목', body: '본문', meta: { tools: ['ok', 'sk-' + 'ant-api03-abcdefghijklmnopqrstuv'] } },
  ];
  for (const post of posts) {
    const want = JSON.stringify([base.scanPost(post), base.scanCommunityContent(post), base.scanWithLabels(post)]);
    for (const [name, v] of versions.slice(1)) assert.equal(JSON.stringify([v.scanPost(post), v.scanCommunityContent(post), v.scanWithLabels(post)]), want, name);
  }
  assert.equal(base.scanPost(posts[2]).nameContact, true, '제목의 이름과 본문의 연락처를 함께 본다');
  assert.equal(base.scanCommunityContent(posts[2]).needsReview, true);
});

// ── API ──
function fakeAuth(token) {
  return { status: token ? 'authenticated' : 'guest', accessToken: async () => token };
}

test('API: 열한 개 사용자 함수 이름과 서버 계약대로의 요청 모양', async () => {
  assert.deepEqual(Object.values(ENDPOINTS).sort(), ['community-accept', 'community-appeal', 'community-comment', 'community-credits', 'community-delete', 'community-edit-post', 'community-my-posts', 'community-post', 'community-react', 'community-read', 'community-report'].sort());
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, init });
    const body = url.includes('community-read') ? { ok: true, boards: [], posts: [], page: 2, pageSize: 20, hasMore: true, viewer: null } : { ok: true, blinded: false };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const api = createCommunityApi({ apiBase: ORIGIN + '/functions/v1/', apikey: 'pub', auth: fakeAuth('tok'), fetcher });
  const feed = await api.read({ board: 'qna', sort: 'reactions', q: ' 말투 ', page: 2 });
  await api.read({ postId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  await api.report({ targetType: 'post', targetId: 'p1', reason: 'pii' });
  const list = new URL(calls[0].url);
  assert.equal(list.origin + list.pathname, ORIGIN + '/functions/v1/community-read');
  assert.deepEqual(Object.fromEntries(list.searchParams), { board: 'qna', sort: 'reactions', q: '말투', page: '2', pageSize: String(PAGE_SIZE) });
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.body, undefined, 'GET에는 본문이 없다');
  assert.equal(calls[0].init.headers['Content-Type'], undefined);
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.headers.apikey, 'pub');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
  assert.deepEqual([feed.page, feed.hasMore, feed.nextPage], [2, true, 3]);
  assert.deepEqual(Object.fromEntries(new URL(calls[1].url).searchParams), { postId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' });
  assert.equal(calls[2].init.method, 'POST');
  assert.equal(calls[2].init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[2].init.body), { targetType: 'post', targetId: 'p1', reason: 'pii' });
  await api.read({ board: 'all' });
  assert.deepEqual(Object.fromEntries(new URL(calls[3].url).searchParams), { board: 'all', sort: 'latest', pageSize: String(PAGE_SIZE) }, '첫 쪽은 page를 빼고 서버 기본 1쪽을 쓴다');
});

test('API: 손님은 읽기만 서버에 보내고 나머지는 로그인 안내로 돌린다', async () => {
  const calls = [];
  const fetcher = async (url, init) => { calls.push(init); return new Response('{"ok":true,"posts":[],"page":1,"pageSize":20,"hasMore":false}', { status: 200 }); };
  const api = createCommunityApi({ apiBase: ORIGIN + '/functions/v1', apikey: 'pub', auth: fakeAuth(null), fetcher });
  await api.read({});
  assert.equal(calls[0].headers.Authorization, undefined);
  for (const fn of ['post', 'editPost', 'comment', 'accept', 'react', 'appeal', 'report', 'myPosts', 'remove']) {
    await assert.rejects(api[fn]({}), e => e.code === 'SIGN_IN_REQUIRED', fn);
  }
  assert.equal(calls.length, 1);
});

test('API: 서버 오류 꼴 { ok:false, error:{ code } }과 HTTP 상태를 화면 문구로 바꾼다', async () => {
  for (const code of ['SIGN_IN_REQUIRED', 'SANCTIONED', 'RATE_LIMIT', 'SECRET_DETECTED', 'DUPLICATE', 'VALUE', 'NOT_OWNER', 'NOT_EDITABLE', 'NOT_FOUND', 'NOT_ELIGIBLE', 'ALREADY_APPEALED', 'ALREADY_REPORTED', 'NOT_DELETABLE']) {
    const e = mapError(409, { ok: false, error: { code } });
    assert.equal(e.code, code);
    assert.equal(e.userMessage, ERROR_MESSAGES[code]);
  }
  const secret = mapError(422, { ok: false, error: { code: 'SECRET_DETECTED', secretKinds: ['jwt'] } });
  assert.deepEqual(secret.detail, { secretKinds: ['jwt'] });
  assert.deepEqual(mapError(403, { ok: false, error: { code: 'SANCTIONED', until: null } }).detail, { until: null });
  assert.deepEqual(mapError(429, { ok: false, error: { code: 'RATE_LIMIT', retryAfterSec: 5 } }).detail, { retryAfterSec: 5 });
  assert.equal(mapError(503, { ok: false, error: { code: 'AUTH_UNAVAILABLE' } }).code, 'SERVER');
  assert.equal(mapError(500, { ok: false, error: { code: 'STORAGE' } }).code, 'SERVER');
  assert.equal(mapError(405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } }).code, 'UNKNOWN');
  assert.equal(mapError(409, { ok: false, error: 'DUPLICATE' }).code, 'UNKNOWN', '문자열 error는 서버 계약이 아니다');
  assert.equal(mapError(401, null).code, 'SIGN_IN_REQUIRED');
  assert.equal(mapError(404, {}).code, 'NOT_FOUND');
  assert.equal(mapError(429, {}).code, 'RATE_LIMIT');
  assert.equal(mapError(503, {}).code, 'SERVER');
  assert.equal(mapError(400, {}).code, 'VALUE');
  assert.equal(mapError(415, {}).code, 'VALUE');
  assert.equal(mapError(418, { error: { code: '<script>' } }).code, 'UNKNOWN');
  assert.equal(new CommunityError('NOPE').code, 'UNKNOWN');
  const offline = createCommunityApi({ apiBase: ORIGIN, apikey: 'k', auth: fakeAuth(null), fetcher: async () => { throw new TypeError('x'); } });
  await assert.rejects(offline.read({}), e => e.code === 'NETWORK');
  const broken = createCommunityApi({ apiBase: ORIGIN, apikey: 'k', auth: fakeAuth(null), fetcher: async () => new Response('not json', { status: 200 }) });
  await assert.rejects(broken.read({}), e => e.code === 'VALUE');
  const refused = createCommunityApi({ apiBase: ORIGIN, apikey: 'k', auth: fakeAuth(null), fetcher: async () => new Response('{"ok":false,"error":{"code":"RATE_LIMIT","retryAfterSec":1}}', { status: 200 }) });
  await assert.rejects(refused.read({}), e => e.code === 'RATE_LIMIT');
});

test('흉내 서버: 서버 계약대로 공개 읽기, 자리표시자, 쓰기 검사, 내 글, 이의 신청이 돈다', async () => {
  const auth = createMockAuth({ signedIn: true });
  const fetcher = createMockFetch({});
  const api = createCommunityApi({ apiBase: 'https://mock.invalid/functions/v1', apikey: 'mock', auth, fetcher });
  const first = await api.read({ board: 'all', sort: 'latest', pageSize: 5 });
  assert.equal(first.items.length, 5);
  assert.deepEqual([first.page, first.hasMore, first.nextPage], [1, true, 2]);
  const item = first.items[0];
  for (const key of ['id', 'boardSlug', 'boardName', 'title', 'bodyExcerpt', 'meta', 'authorName', 'isAuthor', 'reactionCount', 'commentCount', 'acceptedCommentId', 'myReacted', 'createdAt', 'editedAt']) assert.ok(Object.hasOwn(item, key), '목록 칸 ' + key);
  assert.equal(item.board, item.boardSlug);
  const second = await api.read({ board: 'all', sort: 'latest', page: 2, pageSize: 5 });
  assert.equal(second.hasMore, false);
  assert.ok(second.items.every(i => !['p9', 'p10', 'p11'].includes(i.id)), '숨긴 글과 지운 글은 목록에 없다');
  const unanswered = await api.read({ sort: 'unanswered' });
  assert.ok(unanswered.items.length > 0 && unanswered.items.every(i => i.commentCount === 0), '서버처럼 댓글이 없는 글만');
  assert.equal((await fetcher('https://mock.invalid/functions/v1/community-read', { method: 'POST', body: '{}' })).status, 405, 'community-read는 GET만 받는다');
  const badQuery = await (await fetcher('https://mock.invalid/functions/v1/community-read?cursor=5', { method: 'GET' })).json();
  assert.deepEqual(badQuery, { ok: false, error: { code: 'VALUE' } }, '모르는 쿼리 칸은 서버처럼 거절한다');

  const placeholder = await api.read({ postId: 'p9' });
  assert.equal(placeholder.post.deletedPlaceholder, true);
  assert.equal(placeholder.post.boardSlug, 'qna');
  assert.equal(placeholder.post.title, null);
  assert.equal(placeholder.post.body, null);
  assert.equal(placeholder.post.authorName, null);
  assert.equal(placeholder.post.isAuthor, false);
  assert.equal(placeholder.comments.length, 2);
  assert.ok(placeholder.comments.every(c => Object.hasOwn(c, 'postId') && Object.hasOwn(c, 'isAuthor') && Object.hasOwn(c, 'myReacted')));
  await assert.rejects(api.read({ postId: 'p10' }), e => e.code === 'NOT_FOUND');
  await assert.rejects(api.read({ postId: 'p13' }), e => e.code === 'NOT_FOUND', '댓글 없는 작성자 삭제 글은 보이지 않는다');

  await assert.rejects(api.post({ board: 'cases', title: 't', body: JWT_SAMPLE }), e => e.code === 'SECRET_DETECTED' && e.detail.secretKinds.includes('jwt'));
  const made = await api.post({ board: 'cases', title: '새 글', body: '010-1234-5678' });
  assert.deepEqual([made.masked, made.maskedKinds], [true, ['phone']]);
  const read = await api.read({ postId: made.id });
  assert.equal(read.post.body, MASK, '서버도 다시 가린다');
  assert.deepEqual([read.post.isAuthor, read.post.mine], [true, true]);
  await api.editPost({ postId: made.id, title: '고친 글', body: '본문' });
  await assert.rejects(api.editPost({ postId: 'p1', title: 'x', body: 'y' }), e => e.code === 'NOT_OWNER');
  await assert.rejects(api.editPost({ postId: 'p10', title: 'x', body: 'y' }), e => e.code === 'NOT_EDITABLE');

  const reacted = await api.react({ targetType: 'post', targetId: 'p1' });
  assert.equal(reacted.reacted, true);
  assert.equal((await api.react({ targetType: 'post', targetId: 'p1' })).reacted, false);
  await api.report({ targetType: 'post', targetId: 'p1', reason: 'spam' });
  await assert.rejects(api.report({ targetType: 'post', targetId: 'p1', reason: 'spam' }), e => e.code === 'ALREADY_REPORTED');
  await assert.rejects(api.report({ targetType: 'post', targetId: 'p2', reason: 'privacy' }), e => e.code === 'VALUE', '신고 사유는 서버 낱말(pii)만');
  await assert.rejects(api.accept({ commentId: 'c4' }), e => e.code === 'NOT_OWNER');
  assert.equal((await api.accept({ commentId: 'c1' })).accepted, true);
  assert.equal((await api.read({ postId: 'p2' })).post.acceptedCommentId, 'c1');
  await assert.rejects(api.comment({ postId: 'p9', body: '댓글' }), e => e.code === 'NOT_FOUND');

  const mine = await api.myPosts();
  for (const row of mine.items) {
    assert.deepEqual(Object.keys(row).sort(), ['appealed', 'blind_reason', 'created_at', 'deleted_at', 'id', 'state', 'targetType'], '내 글 목록에는 본문이 없다');
  }
  const eligible = mine.items.filter(i => appealable(i));
  assert.deepEqual(eligible.map(i => i.id), ['p11']);
  await assert.rejects(api.appeal({ targetType: 'post', targetId: 'p12', reason: '다시 봐 주세요' }), e => e.code === 'NOT_ELIGIBLE');
  await api.appeal({ targetType: 'post', targetId: 'p11', reason: '다시 봐 주세요' });
  await assert.rejects(api.appeal({ targetType: 'post', targetId: 'p11', reason: '또' }), e => e.code === 'ALREADY_APPEALED');
  assert.equal((await api.myPosts()).items.find(i => i.id === 'p11').appealed, true);

  await api.remove({ targetType: 'post', targetId: made.id });
  await assert.rejects(api.remove({ targetType: 'post', targetId: made.id }), e => e.code === 'NOT_DELETABLE');
  await assert.rejects(api.remove({ targetType: 'post', targetId: 'p11' }), e => e.code === 'NOT_DELETABLE');
  assert.ok((await api.myPosts()).items.find(i => i.id === made.id).deleted_at, '지운 시각은 deleted_at으로 온다');
});

test('흉내 서버: 주소 옵션으로 실패, 빈 목록, 로그인 상태를 재현한다', async () => {
  const opts = parseMockOptions('?mockUser=me&mockFail=read&mockFail=post:SANCTIONED:always&mockEmpty=1&mockDelay=50000');
  assert.equal(opts.user, 'mock-me');
  assert.equal(opts.empty, true);
  assert.equal(opts.delayMs, 10000);
  assert.deepEqual(opts.fail, { read: { code: 'SERVER', always: false }, post: { code: 'SANCTIONED', always: true } });
  const auth = createMockAuth({ signedIn: true });
  const api = createCommunityApi({ apiBase: 'https://mock.invalid/functions/v1', apikey: 'mock', auth, fetcher: createMockFetch({ ...opts, delayMs: 0 }) });
  await assert.rejects(api.read({}), e => e.code === 'SERVER');
  assert.deepEqual((await api.read({})).items, [], '두 번째는 성공하고 비어 있다');
  assert.equal((await api.read({})).hasMore, false);
  await assert.rejects(api.post({ board: 'cases', title: 'a', body: 'b' }), e => e.code === 'SANCTIONED');
  await assert.rejects(api.post({ board: 'cases', title: 'a', body: 'b' }), e => e.code === 'SANCTIONED');
  const guest = createMockAuth();
  assert.equal(await guest.accessToken(), null);
  guest.signIn();
  assert.equal(guest.status, 'authenticated');
});

test('계정 설정: /id/config.json의 주소가 빌드 때 정한 출처와 같아야 한다', () => {
  const raw = { version: 1, supabaseUrl: ORIGIN, supabasePublishableKey: 'sb_publishable_abcdefgh1234', portalUrl: 'https://synk.im/id/' };
  const config = communityAccountConfig(raw, ORIGIN, 'https://synk.im/solio/community/');
  assert.deepEqual(config, { apiBase: ORIGIN + '/functions/v1', authUrl: ORIGIN, apikey: raw.supabasePublishableKey, portalUrl: 'https://synk.im/id/' });
  assert.throws(() => communityAccountConfig({ ...raw, supabaseUrl: 'https://evil.supabase.co' }, ORIGIN, 'https://synk.im/solio/community/'));
  assert.throws(() => communityAccountConfig({ ...raw, supabasePublishableKey: 'sb_secret_x' }, ORIGIN, 'https://synk.im/solio/community/'));
  assert.throws(() => communityAccountConfig({ ...raw, portalUrl: 'https://other.example/id/' }, ORIGIN, 'https://synk.im/solio/community/'));
});

// ── XSS 방어 ──
function fakeDocument() {
  const make = tag => {
    const node = {
      tagName: tag.toUpperCase(), children: [], attributes: {}, listeners: {}, dataset: {}, className: '',
      append(child) { this.children.push(child); },
      setAttribute(k, v) { this.attributes[k] = v; },
      addEventListener(k, fn) { this.listeners[k] = fn; },
      set textContent(v) { this.children = [{ text: String(v) }]; },
    };
    return node;
  };
  return { createElement: make, createTextNode: text => ({ text }) };
}
const walk = (node, fn) => { fn(node); for (const c of node.children || []) walk(c, fn); };

test('XSS: 사용자 글은 텍스트 노드로만 들어가고 HTML 속성은 거절한다', () => {
  const h = createH(fakeDocument());
  const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const row = postRow(h, { id: '"><svg onload=1>', board: 'cases', title: evil, excerpt: evil, authorName: evil, createdAt: '2026-12-05T00:00:00Z', reactionCount: 1, commentCount: 2 });
  const texts = [];
  walk(row, n => { if ('text' in n) texts.push(n.text); assert.ok(!('innerHTML' in n)); });
  assert.ok(texts.filter(t => t === evil).length >= 3, '제목, 요약, 작성자가 그대로 글자로 들어간다');
  walk(row, n => { if (n.tagName) assert.ok(!['SCRIPT', 'IMG', 'SVG'].includes(n.tagName)); });
  let link;
  walk(row, n => { if (n.tagName === 'A') link = n; });
  assert.equal(link.attributes.href, '#/p/' + encodeURIComponent('"><svg onload=1>'));
  assert.throws(() => h('div', { innerHTML: evil }), /UNSAFE_PROP/);
  assert.throws(() => h('div', { outerHTML: evil }), /UNSAFE_PROP/);
  assert.throws(() => h('div', { onclick: 'alert(1)' }), /UNSAFE_PROP/);
  assert.throws(() => h('div', { style: 'x' }), /UNSAFE_PROP/);
  assert.equal(safeUrl('javascript:alert(1)'), '#');
  assert.equal(safeUrl('//evil.example'), '#');
  assert.equal(safeUrl('#/p/1'), '#/p/1');
});

test('XSS: 화면 원천에 HTML 문자열을 넣는 길이 없다', async () => {
  const files = (await readdir(path.join(app, 'src'))).filter(f => f.endsWith('.mjs'));
  for (const file of files) {
    const text = await readFile(path.join(app, 'src', file), 'utf8');
    const code = text.replace(/^\s*\/\/.*$/gm, '');
    const dom = file === 'dom.mjs' ? code.replace(/const FORBIDDEN = .*$/m, '') : code;
    for (const bad of ['.innerHTML', '.outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'srcdoc', 'DOMParser']) {
      assert.ok(!dom.includes(bad), `${file}에 ${bad}`);
    }
  }
});

test('본문 나누기와 이의 신청 자격', () => {
  assert.deepEqual(splitBody('첫 문단\n\n```\n규칙 원문\n```\n\n쓰는 법', 'cases'), [{ type: 'p', text: '첫 문단' }, { type: 'code', text: '규칙 원문' }, { type: 'p', text: '쓰는 법' }]);
  assert.deepEqual(splitBody('- 규칙 하나\n- 규칙 둘', 'rules'), [{ type: 'code', text: '- 규칙 하나\n- 규칙 둘' }]);
  const now = Date.parse('2026-12-05T00:00:00Z');
  const day = 86400000;
  assert.equal(appealable({ state: 'deleted_by_admin', deleted_at: new Date(now - 29 * day).toISOString() }, now), true);
  assert.equal(appealable({ state: 'deleted_by_admin', deleted_at: new Date(now - 31 * day).toISOString() }, now), false);
  assert.equal(appealable({ state: 'deleted_by_admin', deleted_at: new Date(now).toISOString(), appealed: true }, now), false);
  assert.equal(appealable({ state: 'deleted_by_admin', deleted_at: null, created_at: new Date(now).toISOString() }, now), false, '서버처럼 삭제 시각이 없으면 받지 않는다');
  assert.equal(appealable({ state: 'blinded', deleted_at: new Date(now).toISOString() }, now), false);
  assert.equal(appealable({ state: 'deleted_by_admin', appealable: false, deleted_at: new Date(now).toISOString() }, now), false);
  assert.deepEqual(REPORT_REASONS.map(r => r.id), ['spam', 'pii', 'abuse', 'copyright', 'illegal', 'other'], '설계서 다섯 사유와 저작권 침해, 기타');
  assert.equal(REPORT_REASONS.at(-1).name, '기타');
  assert.deepEqual(Object.values(STATE_LABELS), ['공개 중', '검토 중', '작성자 삭제', '운영자 삭제']);
});

test('본문 나누기: 펜스 길이와 글자(```, ````, ~~~)를 기억해 안쪽 코드 블록에서 원문이 잘리지 않는다', () => {
  const inner = '규칙 머리\n```js\nconsole.log(1)\n```\n규칙 꼬리';
  assert.deepEqual(splitBody('쓰는 법\n\n````md\n' + inner + '\n````\n\n끝', 'cases'), [{ type: 'p', text: '쓰는 법' }, { type: 'code', text: inner }, { type: 'p', text: '끝' }]);
  assert.deepEqual(splitBody('~~~\n```\n안쪽\n```\n~~~', 'qna'), [{ type: 'code', text: '```\n안쪽\n```' }]);
  assert.deepEqual(splitBody('`````\n원문\n````\n아직 원문\n`````\n뒤', 'cases'), [{ type: 'code', text: '원문\n````\n아직 원문' }, { type: 'p', text: '뒤' }], '여는 펜스보다 짧은 줄은 닫지 않는다');
  assert.deepEqual(splitBody('앞\n\n```\n닫지 않은 원문', 'cases'), [{ type: 'p', text: '앞' }, { type: 'code', text: '닫지 않은 원문' }], '닫히지 않은 펜스는 끝까지 원문');
  assert.deepEqual(splitBody('~~~\n물결 원문\n```', 'cases'), [{ type: 'code', text: '물결 원문\n```' }], '다른 글자 펜스로는 닫지 않는다');
});

test('목록 요약: 자를 때 끝 마침표를 지우고 말줄임표를 하나만 붙인다', () => {
  assert.equal(excerptText('짧은 요약입니다.'), '짧은 요약입니다.');
  assert.equal(excerptText('첫 줄\n\n둘째 줄'), '첫 줄 둘째 줄');
  const long = '가'.repeat(79) + '. 다음 문장';
  assert.equal(excerptText(long), '가'.repeat(79) + '…');
  assert.equal(excerptText('바로 답합니다.', 80, { truncated: true }), '바로 답합니다…', '서버가 200자에서 자른 요약도 「답합니다.…」가 되지 않는다');
  assert.doesNotMatch(excerptText('a'.repeat(200) + '.', 80), /\.…$/);
  const h = createH(fakeDocument());
  const row = postRow(h, { id: 'x', board: 'qna', title: 't', excerpt: '답합니다. '.repeat(30).slice(0, 200), createdAt: '2026-12-05T00:00:00Z' });
  const texts = [];
  walk(row, n => { if ('text' in n) texts.push(n.text); });
  const ex = texts.find(t => t.includes('답합니다'));
  assert.ok(ex.endsWith('…') && !ex.endsWith('.…'), ex);
});

test('글 정보 띠: 업종, 관련 기능, 쓰는 부서는 단추가 아닌 키와 값 목록(dl)으로 그린다', () => {
  const h = createH(fakeDocument());
  const band = metaChips(h, { industry: '음식점', feature: '부서 규칙', department: '손님 응대', ruleSource: 'x' });
  assert.equal(band.tagName, 'DL');
  assert.equal(band.className, 'meta-band');
  const tags = [];
  walk(band, n => { if (n.tagName) tags.push(n.tagName); });
  assert.ok(!tags.includes('BUTTON') && tags.filter(t => t === 'DT').length === 3 && tags.filter(t => t === 'DD').length === 3);
  assert.equal(metaChips(h, {}), null);
});

test('흉내 자료: 규칙 원문 첫 줄에 글 정보와 겹치는 「쓰는 부서:」를 두지 않는다', async () => {
  const api = createCommunityApi({ apiBase: 'https://mock.invalid/functions/v1', apikey: 'mock', auth: createMockAuth(), fetcher: createMockFetch({}) });
  const { items } = await api.read({ board: 'rules' });
  for (const item of items) {
    const { post } = await api.read({ postId: item.id });
    assert.doesNotMatch(post.body, /^쓰는 부서\s*:/m, post.id);
  }
});

test('딥링크: ?post=<id>를 #/p/<id>와 같게 열고 다른 쿼리는 남긴다', () => {
  const uuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  assert.deepEqual(deepLinkHash('?post=' + uuid, ''), { hash: '#/p/' + uuid, search: '' });
  assert.deepEqual(deepLinkHash('?mock=1&post=p3', '#/'), { hash: '#/p/p3', search: '?mock=1' });
  assert.deepEqual(deepLinkHash('?post=p3', '#/mine'), { hash: null, search: '' }, '이미 다른 길이 있으면 그 길을 따른다');
  assert.deepEqual(deepLinkHash('?post=%3Cscript%3E', ''), { hash: null, search: '' }, '글 번호 꼴이 아니면 열지 않는다');
  assert.equal(deepLinkHash('?mock=1', ''), null);
});

test('글 고치기: 편집기에 없는 기존 meta 칸은 남기고 편집기 칸만 덮거나 비운다', () => {
  const original = { industry: '카페', feature: '자동 답장', before: '하루 한 시간', after: '10분', ruleSource: 'desktop', fileName: '규칙.md' };
  assert.deepEqual(mergeEditedMeta(original, { industry: '미용', feature: '' }), { industry: '미용', before: '하루 한 시간', after: '10분', ruleSource: 'desktop', fileName: '규칙.md' });
  assert.deepEqual(mergeEditedMeta(null, { industry: '', feature: '예약 작업', department: ' 손님 응대 ' }), { feature: '예약 작업', department: '손님 응대' });
  assert.deepEqual(mergeEditedMeta(['x'], { industry: '카페' }), { industry: '카페' });
  assert.ok(!Object.isFrozen(original) && original.feature === '자동 답장', '원래 meta는 건드리지 않는다');
});

test('흉내 서버: 새 계정 링크 글(pendingReview)과 신고 즉시 숨김(blinded), 기타 신고 사유', async () => {
  assert.equal(PENDING_MESSAGE, '새 계정의 링크가 들어간 글은 운영 확인 뒤에 공개됩니다.');
  const opts = parseMockOptions('?mockUser=me&mockPending=1&mockBlind=1');
  assert.deepEqual([opts.pending, opts.blind], [true, true]);
  const api = createCommunityApi({ apiBase: 'https://mock.invalid/functions/v1', apikey: 'mock', auth: createMockAuth({ signedIn: true }), fetcher: createMockFetch(opts) });
  const made = await api.post({ board: 'cases', title: '링크 글', body: 'https://example.com 참고' });
  assert.equal(made.pendingReview, true);
  await assert.rejects(api.read({ postId: made.id }), e => e.code === 'NOT_FOUND', '운영 확인 전에는 공개 상세가 없다');
  assert.equal((await api.myPosts()).items.find(i => i.id === made.id).state, 'blinded');
  assert.deepEqual(await api.report({ targetType: 'comment', targetId: 'c3', reason: 'other' }), { ok: true, blinded: true });
  assert.ok(!(await api.read({ postId: 'p3' })).comments.some(c => c.id === 'c3'), '숨긴 댓글은 다시 읽을 때 빠진다');
});

test('화면 원천: 계정 전환, 신고 메모 비밀값, pendingReview, 신고 숨김을 화면이 처리한다', async () => {
  const src = (await readFile(path.join(app, 'src/app.mjs'), 'utf8')).replace(/\r\n/g, '\n');
  // 계정이 바뀌면 열린 창(글쓰기, 수정, 신고, 이의 신청)을 닫고, 보내기 직전에도 연 계정과 같은지 본다
  assert.match(src, /if \(owner !== lastOwner\) \{\n\s+closeDialogs\(\);/);
  assert.ok((src.match(/if \(ownerKey\(\) !== owner\) \{ close\(\); return; \}/g) || []).length >= 3, '글쓰기, 신고, 이의 신청');
  // 신고 메모는 scanText로 먼저 보고 막히면 보내지 않는다
  const report = src.slice(src.indexOf('function openReport'), src.indexOf('// ── 글 쓰기와 고치기'));
  assert.ok(report.indexOf('if (memo.blocked)') > 0 && report.indexOf('if (memo.blocked)') < report.indexOf('api.report('));
  assert.match(report, /after\?\.\(reply\.blinded === true\)/);
  // pendingReview면 상세로 가지 않는다
  const composer = src.slice(src.indexOf('function openComposer'), src.indexOf('// ── 내가 쓴 글'));
  assert.equal((composer.match(/pendingReview === true\) \{ say\(PENDING_MESSAGE, 'ok', 6000\); location\.hash = '#\/mine'; return; \}/g) || []).length, 2);
  assert.ok(composer.indexOf("pendingReview === true) { say(PENDING_MESSAGE") < composer.indexOf("location.hash = '#/p/'"));
  assert.match(src, /mergeEditedMeta\(editing \? post\.meta : null, edited\)/);
});

test('화면 구조: 머리 워드마크, 오른쪽 보조 칸, 중복 문구 제거', async () => {
  const html = await readFile(path.join(app, 'public/index.html'), 'utf8');
  assert.match(html, /<span class="brand-mark">SOLIO<\/span><span class="brand-sep" aria-hidden="true"><\/span><span class="brand-sub">커뮤니티<\/span>/);
  assert.match(html, /<aside class="aside" id="aside"/);
  const src = await readFile(path.join(app, 'src/app.mjs'), 'utf8');
  assert.ok(src.includes("'AI 직원 활용 노트'"));
  assert.ok(!src.includes("'솔리오 커뮤니티'"), '본문 첫머리에 브랜드 이름을 되풀이하지 않는다');
  assert.ok(!src.includes('어떤 일을 AI 직원에게 맡겨 보셨나요'), '모호한 빠른 글쓰기 상자를 없앤다');
  const account = src.slice(src.indexOf('function renderAccount'), src.indexOf('function renderNav'));
  assert.ok(!account.includes('내가 쓴 글'), '내가 쓴 글은 왼쪽 길잡이에만');
  const css = await readFile(path.join(app, 'public/community.css'), 'utf8');
  assert.doesNotMatch(css, /\.row\[data-board="\w+"\]::before|\.nav-item\[data-board="\w+"\]::before/, '목록과 길잡이의 색 세로줄이 없다');
  assert.match(css, /\.nav-item\[aria-current="page"\] \{[^}]*background: var\(--pill-bg\)/);
  assert.match(css, /--pill-bg: #F3F3F0/);
  assert.match(css, /\.meta-band \{[^}]*background: var\(--code\); border: none; border-radius: 6px;/);
  assert.match(css, /\.modal-body \{ flex: 1 1 auto; min-height: 0; overflow-y: auto;/);
  assert.match(css, /\.modal-foot \{\r?\n\s+flex: none;/);
  assert.match(css, /textarea\.field \{[^}]*resize: none;/);
  assert.match(css, /@media \(min-width: 1200px\)/);
  assert.match(css, /\.scan\.amber \{ background: var\(--amber-bg\); border-left-color: var\(--amber\); \}/);
});

test('화면 문구: 가운뎃점, 줄표, 내부 조어를 쓰지 않는다', async () => {
  const sources = await Promise.all(['src/app.mjs', 'src/views.mjs', 'src/entry.mjs', 'public/index.html'].map(f => readFile(path.join(app, f), 'utf8')));
  const all = sources.join('\n') + Object.values(ERROR_MESSAGES).join('\n');
  for (const bad of ['·', '—', 'Edge Function', '트랙', '결정', 'SECURITY DEFINER']) assert.ok(!all.includes(bad), bad);
  assert.doesNotMatch(all, /\bRLS\b/);
  for (const message of Object.values(ERROR_MESSAGES)) assert.match(message, /(니다|세요)\.$/);
});

// ── 정적 빌드 ──
// 빌드는 git 밖의 계정 모듈(experiences/synk-account/node_modules)에서 supabase.js를 읽는다. 뿌리 node_modules만 잇는 예약 회차 사본에는
// 이 폴더가 없어 ENOENT로 깨지고 그 회차의 push를 막았다(12-17). 모듈을 설치하는 CI와 작업 사본에서는 그대로 돈다.
test('정적 빌드: CSP, 내용 해시, 글꼴, supabase.js를 담은 다섯 파일을 만든다', { skip: existsSync(SUPABASE_UMD) ? false : 'experiences/synk-account에 npm ci를 하지 않은 사본' }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'solio-community-'));
  try {
    const out = path.join(dir, 'solio', 'community');
    const result = await buildSolioCommunity({ out, accountOrigin: ORIGIN });
    assert.deepEqual(result.files.sort(), ['app.js', 'assets/fonts/SUIT-Variable.woff2', 'assets/supabase.js', 'community.css', 'index.html']);
    const html = await readFile(path.join(out, 'index.html'), 'utf8');
    const policy = `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' ${ORIGIN}; object-src 'none'; base-uri 'none'; form-action 'none'`;
    assert.equal(cspPolicy(ORIGIN), policy);
    assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${policy}">`));
    assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'), '정책이 자원보다 먼저 온다');
    assert.ok(html.includes('<meta name="referrer" content="no-referrer">'));
    assert.ok(html.includes('<meta name="synk-visit-scope" content="excluded">'));
    assert.ok(html.includes(`<meta name="community-account-origin" content="${ORIGIN}">`));
    assert.ok(!html.includes('COMMUNITY_HOST_CONFIG'));
    const hash = buf => createHash('sha256').update(buf).digest('hex').slice(0, 12);
    for (const [file, attr] of [['app.js', 'src="./app.js?v='], ['community.css', 'href="./community.css?v='], ['assets/supabase.js', 'src="./assets/supabase.js?v=']]) {
      assert.ok(html.includes(attr + hash(await readFile(path.join(out, file))) + '"'), file + ' 해시');
    }
    assert.ok((await readFile(path.join(out, 'assets/fonts/SUIT-Variable.woff2'))).equals(await readFile(SUIT_FONT)));
    assert.ok((await readFile(path.join(out, 'assets/supabase.js'))).equals(await readFile(SUPABASE_UMD)));
    const css = await readFile(path.join(out, 'community.css'), 'utf8');
    assert.ok(css.includes("url('./assets/fonts/SUIT-Variable.woff2')"));
    assert.ok(css.includes('prefers-reduced-motion: reduce'));
    const js = await readFile(path.join(out, 'app.js'), 'utf8');
    assert.ok(!/\.innerHTML\s*=|\.outerHTML\s*=|\.insertAdjacentHTML\(/.test(js), '번들에 HTML 문자열 넣기가 없다');
    assert.ok(js.includes('community-read') && js.includes('community-my-posts'));
    await assert.rejects(buildSolioCommunity({ out, accountOrigin: ORIGIN }), /이미 있는 폴더/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('정적 빌드: 출력 이름과 출처를 엄격히 검사한다', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'solio-community-'));
  try {
    await assert.rejects(buildSolioCommunity({ out: path.join(dir, 'solio', 'forum'), accountOrigin: ORIGIN }), /community/);
    await assert.rejects(buildSolioCommunity({ out: path.join(dir, 'a', 'community'), accountOrigin: 'http://evil.example' }), /INVALID_PUBLIC_ACCOUNT_ORIGIN/);
    await assert.rejects(buildSolioCommunity({ out: path.join(dir, 'b', 'community'), accountOrigin: ORIGIN + "; script-src *" }));
    await mkdir(path.join(dir, 'c'));
    await writeFile(path.join(dir, 'c', 'solio'), 'file');
    await assert.rejects(buildSolioCommunity({ out: path.join(dir, 'c', 'solio', 'community'), accountOrigin: ORIGIN }), /파일이나 연결 폴더/);
    assert.equal(existsSync(path.join(dir, 'a', 'community')), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('개발 서버: 흉내 모드 화면과 번들을 내준다', async () => {
  const server = await startDevServer({ port: 0 });
  try {
    const base = `http://127.0.0.1:${server.address().port}/solio/community/`;
    const html = await (await fetch(base)).text();
    assert.ok(html.includes('<meta name="community-mode" content="mock">'));
    const js = await fetch(base + 'app.js');
    assert.equal(js.status, 200);
    assert.ok((await js.text()).includes('community-read'));
    assert.equal((await fetch(base + 'assets/fonts/SUIT-Variable.woff2')).status, 200);
    assert.equal((await fetch(base + '../../etc/passwd')).status, 404);
  } finally { server.close(); }
});

// ── 실연동: SYNK-talk의 실제 서버 함수(createCommunityService) + PGlite 저장소에 웹 · 데스크톱 클라이언트를 바로 잇는다 ──
const LIVE = process.env.SYNK_TALK_DIR ? false : 'SYNK_TALK_DIR가 없어 건너뜀';
const LIVE_BASE = 'https://synthetic.invalid/functions/v1';
async function liveServer() {
  const talk = createRequire(path.join(process.env.SYNK_TALK_DIR, 'package.json'));
  const { createCommunityFixture } = talk('./tests/lib/solio-community-fixture.js');
  const fx = await createCommunityFixture();
  // 실제 Auth 검증기 자리: 픽스처가 발급한 토큰만 신원으로 받는다(모르는 토큰은 401과 같다).
  const verify = async request => {
    const m = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') || '');
    const who = m && fx.tokens.get(m[1]);
    if (!who) throw Object.assign(new Error('AUTH_REQUIRED'), { status: 401, code: 'AUTH_REQUIRED' });
    return who;
  };
  let adminIds = '';
  const services = new Map();
  const seen = [];
  const fetcher = async (url, init = {}) => {
    const name = new URL(url).pathname.split('/').pop();
    if (!fx.lib.COMMUNITY_FUNCTIONS.includes(name)) return new Response('{}', { status: 404 });
    if (!services.has(name)) services.set(name, fx.lib.createCommunityService({ name, store: fx.store, verify, adminIds: () => adminIds }));
    seen.push([init.method, name]);
    const { signal, ...rest } = init;
    return services.get(name)(new Request(url, rest));
  };
  return { fx, fetcher, seen, setAdmins: ids => { adminIds = ids; } };
}

test('실연동(웹): 글 쓰기부터 내가 쓴 글까지 실제 서버 함수와 저장소로 돈다', { skip: LIVE }, async () => {
  const { fx, fetcher, seen, setAdmins } = await liveServer();
  try {
    const author = await fx.member({ name: '단발머리 원장' }), helper = await fx.member({ name: '국밥집 사장' }), admin = await fx.member({ name: '운영자' });
    await fx.grantAdmin(admin.id);
    // 운영 쓰기는 회사 관리자 서버를 거친 messenger 토큰과 15분 안 재확인이 있어야 한다(서버 정본 12-05).
    await fx.reauth(admin);
    setAdmins(admin.id);
    const as = token => createCommunityApi({ apiBase: LIVE_BASE, apikey: 'sb_publishable_test', auth: fakeAuth(token), fetcher });
    const guest = as(null), A = as(author.token), B = as(helper.token);

    // 1. 글 쓰기: 비밀값은 서버가 막고, 개인정보는 가려 저장한다
    await assert.rejects(A.post({ board: 'qna', title: '토큰 질문', body: '이 값 ' + JWT_SAMPLE }), e => e.code === 'SECRET_DETECTED' && e.status === 422 && e.detail.secretKinds.includes('jwt'));
    const draft = { board: 'qna', title: '자동 답장 말투가 섞입니다', body: '가게 번호 010-1234-5678 로 손님 문의가 옵니다.\n존댓말이 섞여요.', meta: { industry: '카페', feature: '자동 답장' } };
    const local = scanPost(draft);
    const made = await A.post({ board: draft.board, ...local.masked });
    assert.match(made.id, /^[0-9a-f-]{36}$/);
    assert.equal(made.pendingReview, false);
    // 2. 공개 목록 · 상세: 손님도 읽고, 서버 칸이 그대로 온다
    const feed = await guest.read({ board: 'qna', sort: 'latest' });
    assert.deepEqual([feed.page, feed.pageSize, feed.hasMore, feed.nextPage], [1, PAGE_SIZE, false, null]);
    assert.deepEqual(feed.boards.map(b => b.slug), ['cases', 'qna', 'rules']);
    assert.equal(feed.viewer.signedIn, false);
    const row = feed.items.find(i => i.id === made.id);
    assert.deepEqual([row.boardSlug, row.board, row.isAuthor, row.mine, row.myReacted, row.acceptedCommentId, row.answered], ['qna', 'qna', false, false, false, null, false]);
    assert.equal(row.bodyExcerpt, row.excerpt);
    assert.ok(row.bodyExcerpt.includes(MASK) && !row.bodyExcerpt.includes('010-1234'), '서버가 저장한 글은 가린 글이다');
    assert.deepEqual(row.meta, { industry: '카페', feature: '자동 답장' });
    const unanswered = await guest.read({ sort: 'unanswered' });
    assert.ok(unanswered.items.some(i => i.id === made.id));
    const mineView = await A.read({ postId: made.id });
    assert.deepEqual([mineView.post.isAuthor, mineView.post.mine, mineView.post.state, mineView.post.deletedPlaceholder], [true, true, 'visible', false]);
    assert.equal(mineView.post.body, local.masked.body);
    assert.equal(mineView.viewer.signedIn, true);
    // 3. 댓글(가려서)과 4. 도움된 답 채택
    const comment = await B.comment({ postId: made.id, body: '규칙 맨 위에 「항상 존댓말」을 두세요. 문의는 a@b.co' });
    assert.deepEqual([comment.masked, comment.maskedKinds], [true, ['email']]);
    const second = await B.comment({ postId: made.id, body: '예시 답장을 두세 개 넣어 보세요.' });
    await assert.rejects(B.accept({ commentId: comment.id }), e => e.code === 'NOT_OWNER');
    assert.equal((await A.accept({ commentId: comment.id })).accepted, true);
    const detail = await B.read({ postId: made.id });
    assert.equal(detail.post.acceptedCommentId, comment.id);
    assert.equal(detail.post.answered, true);
    const c1 = detail.comments.find(c => c.id === comment.id);
    assert.deepEqual([c1.postId, c1.accepted, c1.isAuthor, c1.mine, c1.myReacted], [made.id, true, true, true, false]);
    assert.ok(c1.body.endsWith(MASK));
    assert.equal((await guest.read({ sort: 'unanswered' })).items.some(i => i.id === made.id), false, '댓글이 달리면 답변 기다림에서 빠진다');
    // 5. 공감
    const reacted = await B.react({ targetType: 'post', targetId: made.id });
    assert.deepEqual([reacted.reacted, reacted.count], [true, 1]);
    const afterReact = (await B.read({ board: 'all', sort: 'reactions' })).items.find(i => i.id === made.id);
    assert.deepEqual([afterReact.myReacted, afterReact.reacted, afterReact.reactionCount], [true, true, 1]);
    assert.equal((await B.react({ targetType: 'comment', targetId: second.id })).reacted, true);
    // 6. 수정
    const edited = await A.editPost({ postId: made.id, title: '자동 답장 말투가 섞입니다(고침)', body: '존댓말이 섞여요. 담당 메일 owner@example.com', meta: { industry: '카페' } });
    assert.deepEqual([edited.masked, edited.maskedKinds], [true, ['email']]);
    assert.ok(Date.parse(edited.editedAt) > 0);
    await assert.rejects(B.editPost({ postId: made.id, title: 'x', body: 'y' }), e => e.code === 'NOT_OWNER');
    const reread = await guest.read({ postId: made.id });
    assert.deepEqual([reread.post.title, reread.post.body.endsWith(MASK), reread.post.meta, Boolean(reread.post.editedAt)], ['자동 답장 말투가 섞입니다(고침)', true, { industry: '카페' }, true]);
    // 7. 신고(서버 낱말 pii), 같은 사람 두 번은 거절
    assert.deepEqual(await B.report({ targetType: 'comment', targetId: second.id, reason: 'spam', note: '광고 같아요 010-9999-8888' }), { ok: true, blinded: false });
    await assert.rejects(B.report({ targetType: 'comment', targetId: second.id, reason: 'spam' }), e => e.code === 'ALREADY_REPORTED');
    await assert.rejects(B.report({ targetType: 'post', targetId: made.id, reason: 'privacy' }), e => e.code === 'VALUE');
    // 8. 작성자 삭제 → 댓글이 남아 자리표시자
    await A.remove({ targetType: 'post', targetId: made.id });
    await assert.rejects(A.remove({ targetType: 'post', targetId: made.id }), e => e.code === 'NOT_DELETABLE');
    const ghost = await guest.read({ postId: made.id });
    assert.deepEqual([ghost.post.deletedPlaceholder, ghost.post.state, ghost.post.boardSlug, ghost.post.title, ghost.post.body, ghost.post.authorName, ghost.post.isAuthor],
      [true, 'deleted', 'qna', null, null, null, false]);
    assert.equal(ghost.comments.length, 2);
    assert.equal((await guest.read({})).items.some(i => i.id === made.id), false, '목록에는 없다');
    // 운영자 삭제 → 이의 신청
    const mod = await fx.call('community-moderate', { token: admin.token, body: { action: 'delete', targetType: 'comment', targetId: second.id, reason: 'spam' } });
    assert.equal(mod.status, 200, JSON.stringify(mod.body ?? mod));
    // 9. 내가 쓴 글: 본문 없이 상태와 deleted_at만
    const minePosts = await A.myPosts();
    const minePost = minePosts.items.find(i => i.id === made.id);
    assert.deepEqual(Object.keys(minePost).sort(), ['appealed', 'blind_reason', 'created_at', 'deleted_at', 'id', 'state', 'targetType']);
    assert.deepEqual([minePost.targetType, minePost.state, minePost.appealed, appealable(minePost)], ['post', 'deleted', false, false]);
    assert.ok(Date.parse(minePost.deleted_at) > 0);
    const helperRows = (await B.myPosts()).items;
    const removed = helperRows.find(i => i.id === second.id);
    assert.deepEqual([removed.targetType, removed.state, removed.blind_reason, appealable(removed)], ['comment', 'deleted_by_admin', 'spam', true]);
    for (const r of helperRows) assert.ok(!['title', 'body', 'meta'].some(k => Object.hasOwn(r, k)));
    assert.ok((await B.appeal({ targetType: 'comment', targetId: second.id, reason: '광고가 아니었습니다' })).appealId);
    await assert.rejects(B.appeal({ targetType: 'comment', targetId: second.id, reason: '또' }), e => e.code === 'ALREADY_APPEALED');
    assert.equal((await B.myPosts()).items.find(i => i.id === second.id).appealed, true);
    // 로그인 없이 쓰기는 서버에 닿기 전에 막고, 서버도 모르는 토큰은 SIGN_IN_REQUIRED로 돌려준다
    await assert.rejects(guest.comment({ postId: made.id, body: 'x' }), e => e.code === 'SIGN_IN_REQUIRED');
    await assert.rejects(as('tok-unknown').myPosts(), e => e.code === 'SIGN_IN_REQUIRED' && e.status === 401);
    assert.ok(seen.every(([method, name]) => (name === 'community-read' ? method === 'GET' : method === 'POST')), '읽기는 GET, 나머지는 POST');
  } finally { await fx.close(); }
});

test('실연동(데스크톱): createSolioCommunity도 같은 서버 함수와 저장소로 같은 과정을 돈다', { skip: LIVE }, async () => {
  const { fx, fetcher, setAdmins } = await liveServer();
  const { createSolioCommunity } = createRequire(import.meta.url)(path.join(root, 'desktop/src/solio-community.cjs'));
  try {
    const author = await fx.member({ name: '수학 학원 원장' }), helper = await fx.member({ name: '분식집 사장' }), admin = await fx.member({ name: '운영자' });
    await fx.grantAdmin(admin.id);
    // 운영 쓰기는 회사 관리자 서버를 거친 messenger 토큰과 15분 안 재확인이 있어야 한다(서버 정본 12-05).
    await fx.reauth(admin);
    setAdmins(admin.id);
    const desk = m => createSolioCommunity({ current: () => (m ? { id: m.id, generation: 1 } : null), getAccessToken: async () => m?.token ?? null, fetcher, apikey: 'sb_publishable_test', apiBase: LIVE_BASE });
    const guest = desk(null), A = desk(author), B = desk(helper);

    assert.deepEqual(await A.call('createPost', { board: 'qna', title: '키', body: 'sk-ant-' + 'a1B2c3D4e5F6g7H8i9J0k' }), { ok: false, code: 'SECRET_DETECTED' });
    const made = await A.call('createPost', { board: 'qna', title: '상담 기록 정리 질문', body: '학부모 연락 010-2222-3333 정리를 맡기고 싶습니다.', meta: { industry: '학원과 교육' } });
    assert.equal(made.ok, true);
    assert.equal(made.masked, true);
    const feed = await guest.call('readFeed', { board: 'qna', sort: 'latest', page: 1, pageSize: 10 });
    assert.deepEqual([feed.ok, feed.signedIn, feed.page, feed.pageSize, feed.hasMore], [true, false, 1, 10, false]);
    const row = feed.posts.find(p => p.id === made.id);
    assert.deepEqual([row.boardSlug, row.isAuthor, row.myReacted, row.acceptedCommentId], ['qna', false, false, null]);
    assert.ok(row.bodyExcerpt.includes(MASK));
    assert.deepEqual(await guest.call('readFeed', { page: 0 }), { ok: false, code: 'VALUE' }, '서버처럼 page는 1부터');
    const own = await A.call('readPost', made.id);
    assert.deepEqual([own.signedIn, own.post.isAuthor, own.post.deletedPlaceholder], [true, true, false]);

    const comment = await B.call('createComment', { postId: made.id, body: '예약 작업으로 매일 아침 정리하게 하세요.' });
    assert.equal(comment.ok, true);
    const other = await B.call('createComment', { postId: made.id, body: '저도 같은 방법을 씁니다.' });
    assert.deepEqual(await B.call('acceptComment', comment.id), { ok: false, code: 'NOT_OWNER' });
    const acc = await A.call('acceptComment', comment.id);
    assert.deepEqual([acc.ok, acc.accepted, acc.commentId], [true, true, comment.id]);
    const react = await B.call('toggleReact', { targetType: 'post', targetId: made.id });
    assert.deepEqual([react.ok, react.reacted, react.count], [true, true, 1]);
    const seenByB = await B.call('readPost', made.id);
    assert.deepEqual([seenByB.post.myReacted, seenByB.post.acceptedCommentId, seenByB.comments.find(c => c.id === comment.id).isAuthor], [true, comment.id, true]);

    const edited = await A.call('editPost', { postId: made.id, title: '상담 기록 정리 질문(고침)', body: '메일 owner@example.com 으로도 받습니다.' });
    assert.deepEqual([edited.ok, edited.masked], [true, true], '본체가 먼저 가렸어도 가렸다고 알린다');
    const rep = await B.call('report', { targetType: 'comment', targetId: other.id, reason: 'pii', note: '' });
    assert.deepEqual([rep.ok, typeof rep.blinded], [true, 'boolean']);
    assert.deepEqual(await B.call('report', { targetType: 'comment', targetId: other.id, reason: 'pii' }), { ok: false, code: 'ALREADY_REPORTED' });

    assert.equal((await A.call('deleteOwn', { targetType: 'post', targetId: made.id })).ok, true);
    const ghost = await guest.call('readPost', made.id);
    assert.deepEqual([ghost.post.deletedPlaceholder, ghost.post.title, ghost.post.body, ghost.post.boardSlug], [true, null, null, 'qna']);
    const mine = await A.call('myPosts');
    const item = mine.items.find(i => i.id === made.id);
    assert.deepEqual(Object.keys(item).sort(), ['appealed', 'blind_reason', 'created_at', 'deleted_at', 'id', 'state', 'targetType']);
    assert.equal(item.state, 'deleted');
    assert.deepEqual(await A.call('appeal', { targetType: 'post', targetId: made.id, reason: '다시 봐 주세요' }), { ok: false, code: 'NOT_ELIGIBLE' });
    const mod = await fx.call('community-moderate', { token: admin.token, body: { action: 'delete', targetType: 'comment', targetId: comment.id, reason: 'spam' } });
    assert.equal(mod.status, 200, JSON.stringify(mod.body ?? mod));
    const appealed = await B.call('appeal', { targetType: 'comment', targetId: comment.id, reason: '광고가 아니었습니다' });
    assert.equal(appealed.ok, true);
    assert.equal((await B.call('myPosts')).items.find(i => i.id === comment.id).appealed, true);
  } finally { await fx.close(); }
});

/* ── 2차 GPT 검수 마감(12-05): 계정 전환 토큰 차단 · 세션 철회 재로그인 · 깨진 주소 · 미리보기 · 3차 미학 ── */
test('계정 전환: accessToken(expectedOwner)가 다른 계정이면 ACCOUNT_CHANGED를 던지고, 쓰기 요청은 서버에 나가지 않는다', async () => {
  const { createCommunityAuth } = await import('../src/auth.mjs');
  let session = { access_token: 'token-A', user: { id: 'user-A' } };
  const sdk = { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session } }), stopAutoRefresh() {} } };
  const mem = new Map();
  const storage = { setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k), getItem: k => mem.get(k) ?? null };
  const auth = await createCommunityAuth({ authUrl: 'https://id.example/', apikey: 'pk' }, { createClient: () => sdk, storage }).open();
  assert.equal(auth.userId, 'user-A');
  assert.equal(await auth.accessToken('user-A'), 'token-A');
  assert.equal(await auth.accessToken(), 'token-A', '기대 계정이 없으면 예전처럼 토큰을 준다');
  session = { access_token: 'token-B', user: { id: 'user-B' } };
  await assert.rejects(auth.accessToken('user-A'), /ACCOUNT_CHANGED/);
  // API: 다른 탭에서 B로 바뀐 뒤 A의 초안을 보내려 하면 B 토큰으로 나가지 않는다
  session = { access_token: 'token-A', user: { id: 'user-A' } };
  await auth.refresh();
  const calls = [];
  const fetcher = async (url, init) => { calls.push([url, init.headers.Authorization]); return new Response(JSON.stringify({ ok: true, id: 'x' }), { status: 200 }); };
  const api = createCommunityApi({ apiBase: 'https://api.example/functions/v1', apikey: 'pk', auth, fetcher });
  session = { access_token: 'token-B', user: { id: 'user-B' } };
  for (const [name, run] of [
    ['post', () => api.post({ board: 'qna', title: 't', body: 'b' }, { owner: 'user-A' })],
    ['editPost', () => api.editPost({ postId: 'p', title: 't', body: 'b' }, { owner: 'user-A' })],
    ['comment', () => api.comment({ postId: 'p', body: 'b' }, { owner: 'user-A' })],
    ['accept', () => api.accept({ commentId: 'c' }, { owner: 'user-A' })],
    ['react', () => api.react({ targetType: 'post', targetId: 'p' }, { owner: 'user-A' })],
    ['appeal', () => api.appeal({ targetType: 'post', targetId: 'p', reason: 'r' }, { owner: 'user-A' })],
    ['report', () => api.report({ targetType: 'post', targetId: 'p', reason: 'spam' }, { owner: 'user-A' })],
    ['remove', () => api.remove({ targetType: 'post', targetId: 'p' }, { owner: 'user-A' })],
    ['myPosts', () => api.myPosts({ owner: 'user-A' })],
  ]) await assert.rejects(run(), e => e instanceof CommunityError && e.code === 'ACCOUNT_CHANGED', name);
  assert.equal(calls.length, 0, '하나도 서버에 나가지 않는다');
  assert.ok(ERROR_MESSAGES.ACCOUNT_CHANGED);
  // owner를 넘기지 않아도 호출하는 순간의 계정을 붙잡는다
  await auth.refresh();
  assert.equal(auth.userId, 'user-B');
  await api.post({ board: 'qna', title: 't', body: 'b' });
  assert.deepEqual(calls.at(-1)[1], 'Bearer token-B');
  // 흉내 세션도 같은 계약을 따른다
  const mock = createMockAuth({ signedIn: true, userId: 'm1' });
  await assert.rejects(mock.accessToken('m2'), /ACCOUNT_CHANGED/);
  assert.equal(await mock.accessToken('m1'), 'mock-token:m1');
  auth.dispose();
});

test('화면 원천: 세션 철회 재로그인 · 초안 보존 · 깨진 주소 · 쓰는 부서 미리보기 · 쓰기 요청 계정 고정', async () => {
  const src = (await readFile(path.join(app, 'src/app.mjs'), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(src, /function requireSignIn\(\{ force = false \} = \{\}\) \{\n\s+if \(signedIn\(\) && !force\) return true;/);
  assert.match(src, /if \(e\.code === 'SIGN_IN_REQUIRED'\) \{ requireSignIn\(\{ force: true \}\); return e; \}/);
  const composer = src.slice(src.indexOf('function openComposer'), src.indexOf('// ── 내가 쓴 글'));
  const signIn = composer.slice(composer.indexOf("e.code === 'SIGN_IN_REQUIRED'"), composer.indexOf('else panels.prepend'));
  assert.ok(signIn.includes('relogin') && !signIn.includes('close()'), '서버가 로그인을 풀면 창을 닫지 않고 창 안에서 안내한다');
  assert.match(composer, /api\.post\(\{ board, \.\.\.send/);
  assert.match(composer, /api\.editPost\(\{ postId: post\.id, \.\.\.send \}, \{ owner: ownerAtOpen \}\)/);
  assert.match(composer, /rows: '4'/);
  assert.match(composer, /'쓰는 부서 '/);
  for (const name of ['comment', 'accept', 'react', 'appeal', 'report', 'remove', 'myPosts']) assert.match(src, new RegExp(`api\\.${name}\\([^;]*\\{ owner`), name);
  assert.match(src, /try \{ id = decodeURIComponent\(m\[1\]\); \} catch \{ id = null; \}/);
  assert.ok(src.includes("'글을 찾을 수 없습니다.'"));
  assert.ok(src.includes("'개인정보가 자동으로 가려집니다'") && !src.includes('가린 뒤 올라갑니다'));
  for (const file of ['src/app.mjs', 'src/api.mjs', 'src/views.mjs', 'public/index.html']) assert.ok(!(await readFile(path.join(app, file), 'utf8')).includes('API 키'), file + ': 쉬운 말(비밀번호나 로그인 키)로 쓴다');
});

test('3차 미학: 토스트 가운데 맞춤 애니메이션, 글쓰기 높이, 고른 게시판, 모바일 탭과 메타 줄', async () => {
  const css = (await readFile(path.join(app, 'public/community.css'), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(css, /\.notice \{[^}]*animation: toast-rise/);
  assert.match(css, /@keyframes toast-rise \{ from \{[^}]*translateX\(-50%\) translateY\(8px\); \} to \{[^}]*transform: translateX\(-50%\); \} \}/);
  assert.match(css, /textarea\.compose-body \{ min-height: 92px; \}/);
  assert.match(css, /\.board-choice:has\(input:checked\) \{[^}]*box-shadow: none;[^}]*color: #111111; font-weight: 700; background: #F3F3F0;/);
  const mobile = css.slice(css.indexOf('@media (max-width: 640px)'), css.indexOf('@media (max-width: 560px)'));
  assert.match(mobile, /\.nav-list \{ gap: 6px;/);
  assert.match(mobile, /\.nav-item \{[^}]*font-size: 13px;/);
  assert.match(mobile, /\.row-author \{ color: #111111; font-weight: 600; \}/);
  assert.match(mobile, /\.row-meta-nums \{ display: inline-flex; margin-left: auto; color: #262626; \}/);
  const h = createH(fakeDocument());
  const row = postRow(h, { id: 'p1', board: 'qna', title: 't', authorName: '나', createdAt: new Date().toISOString(), reactionCount: 3, commentCount: 2 });
  let nums = null;
  walk(row, n => { if (n.className === 'row-meta-nums') nums = n; });
  const texts = [];
  if (nums) walk(nums, n => { if ('text' in n) texts.push(n.text); });
  assert.deepEqual(texts, ['공감 3', '댓글 2'], '공감과 댓글은 메타 줄 오른쪽 한 묶음');
  // 규칙 흉내 글: 원문 줄만 펜스 안에 있고, 쓰는 법은 바깥 본문으로 나뉜다
  const api = createCommunityApi({ apiBase: 'https://mock.invalid/functions/v1', apikey: 'mock', auth: createMockAuth(), fetcher: createMockFetch({}) });
  const { post } = await api.read({ postId: 'p3' });
  const blocks = splitBody(post.body, 'rules');
  assert.equal(blocks[0].type, 'code');
  assert.ok(!blocks[0].text.includes('쓰는 법'));
  assert.ok(blocks.some(b => b.type === 'p' && b.text.startsWith('쓰는 법')));
});

test('3단계 공개 웹: 크레딧 지갑 · 바운티 정렬/필터 · 6항목 진단 카드 · 작성자 배지 · 의뢰 취소/채택', async () => {
  assert.deepEqual(SORTS.map(s => s.name), ['최신순', '크레딧 의뢰순', '공감순', '답변 기다림']);
  assert.equal(bountyBadgeInfo({ amount: 100, status: 'open' }).text, '100 크레딧 예치됨');
  assert.equal(bountyBadgeInfo({ amount: 300, status: 'awarded' }).text, '해결 완료 (300 크레딧 지급)');
  assert.equal(bountyBadgeInfo({ amount: 100, status: 'review_requested' }).text, '크레딧 정산 검토 중');
  assert.equal(bountyBadgeInfo({ amount: 100, status: 'expired_refunded' }).text, '크레딧 의뢰 종료됨');
  assert.equal(authorBadgeLabel('mentor'), '공식 멘토');
  assert.equal(authorBadgeLabel('admin'), 'SYNK 팀');

  const api = createCommunityApi({ apiBase: 'https://mock.invalid/functions/v1', apikey: 'mock', auth: createMockAuth({ signedIn: true, userId: 'mock-me' }), fetcher: createMockFetch({}) });
  const w1 = await api.wallet();
  assert.equal(w1.welcomeJustGranted, true);
  assert.equal(w1.wallet.available, 100);
  assert.equal(w1.wallet.escrowed, 100);
  assert.equal((await api.wallet()).welcomeJustGranted, false);

  const feedBounty = await api.read({ board: 'qna', sort: 'bounty', hasDiagnostic: true });
  assert.equal(feedBounty.items.length, 1);
  assert.equal(feedBounty.items[0].id, 'p2');
  assert.equal(feedBounty.items[0].bounty.amount, 100);
  assert.equal(feedBounty.items[0].diagnosticSummary.feature, '자동 답장');

  const detail = await api.read({ postId: 'p2' });
  assert.ok(detail.post.diagnostic);
  assert.equal(detail.comments[0].authorBadge, 'mentor');
  assert.equal(detail.comments[1].authorBadge, 'admin');

  const h = createH(fakeDocument());
  const card = diagnosticCard(h, detail.post.diagnostic);
  const cardTexts = [];
  walk(card, n => { if ('text' in n) cardTexts.push(n.text); });
  const joined = cardTexts.join(' ');
  for (const label of ['관련 기능', '증상 요약', '확인된 환경', '시도해 본 조치', '의심되는 원인', '사람에게 확인할 질문']) {
    assert.ok(joined.includes(label), '진단 카드 항목명: ' + label);
  }

  // 새 바운티 질문 생성(답변 0건) → 취소 전액 환불
  const created = await api.post({ board: 'qna', title: '새 바운티 질문', body: '도움이 필요합니다', bountyCredits: 50, requestId: '11111111-1111-4111-8111-111111111111' });
  assert.equal(created.bounty.amount, 50);
  const cancelled = await api.cancelBounty({ postId: created.id });
  assert.equal(cancelled.refunded, 50);

  // p2 답변 채택 → 크레딧 지급 완료
  const acc = await api.accept({ commentId: 'c1' });
  assert.equal(acc.bountyStatus, 'awarded');
  assert.equal(acc.awardedAmount, 100);
  await assert.rejects(api.accept({ commentId: 'c2' }), e => e.code === 'BOUNTY_ALREADY_AWARDED');
});
