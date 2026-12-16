// 영업 원장 첫 연락 승인 묶음(12-14, tools/영업자동화/lib/첫연락.mjs) 시험. 설계 docs/마케팅/마케팅봇_첫연락_구현설계_20261214.md 12절.
//   실제 작업실 · Gmail · 메일 중계 · 카본은 부르지 않는다(가짜 작업실, 주입한 조회와 고쳐 쓰기). 보관함과 승인 버스 state는 OS 임시 폴더에 둔다.
//   주소는 RFC 2606 예시 도메인(example.org · example.net)만 쓴다. 보관함 권한 검사가 System32의 whoami를 불러 Git Bash에서도 돈다(12-16).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as 첫 from '../tools/영업자동화/lib/첫연락.mjs';
import { normalizeOpsApprovalSnapshot } from '../docs/마케팅/온라인마케팅지도/engagement/company/ops-approvals.mjs';
import { 초기화, 연락처저장, 연락처읽기, 원장읽기, 원장갱신, 경로들, JSON쓰기, 빈프로필 } from '../tools/영업자동화/lib/원장.mjs';
import { 반송제목인가, 반송조회, 주고받음조회 } from '../tools/영업자동화/lib/지메일.mjs';
import { 첫연락요약 } from '../tools/영업자동화/cli.mjs';

const require = createRequire(import.meta.url);
const 액션 = require('../tools/lib/텔레그램액션.js');
const 동기 = require('../tools/lib/워크스페이스승인동기.js');
const { OS잠금 } = require('../tools/lib/OS잠금.js');

const 분 = 60_000, 시간 = 60 * 분, 일 = 24 * 시간;
const 지금 = Date.parse('2026-12-15T00:30:00Z'); // 한국 12월 15일 09:30
const 시험바탕env = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('SYNK_')));
const 부르면안됨 = (이름) => async () => assert.fail(`${이름}을 부르면 안 된다`);

const 대상 = (id, brand, group, extra = {}) => ({
  id, brand, ...(group ? { group } : {}), org: `가상기관 ${id}`, type: '시험 교육기관', contactRole: '국제처 유학생 담당',
  shiftLecture: 'automation', domains: [`${id.toLowerCase()}.example.org`], ...extra,
});
const 기본대상들 = () => [
  ...[1, 2, 3, 4, 5, 6].map((n) => 대상(`SHIFT-A${n}`, 'SHIFT', '교육회사·HRD')),
  ...[1, 2, 3, 4, 5, 6].map((n) => 대상(`SHIFT-B${n}`, 'SHIFT', '창업·소상공인 지원기관', { shiftLecture: 'maker' })),
  ...[1, 2, 3, 4, 5, 6].map((n) => 대상(`LIST-a${n}aaaaaa`, 'LAB')),
  ...[1, 2, 3, 4, 5, 6].map((n) => 대상(`LIST-b${n}bbbbbb`, 'PATH')),
];
const 주소 = (id) => `edu@${id.toLowerCase()}.example.org`;

function 가짜작업실(답 = (몸) => ({ ok: true, outcome: 'sent', code: 'sent', sentAt: null })) {
  const 호출 = [];
  const 판 = { 호출, 답 };
  판.ws = async () => ({ post: async (p, body) => { 호출.push({ p, body: structuredClone(body) }); const r = await 판.답(body, 호출.length); if (r instanceof Error) throw r; return r; } });
  return 판;
}

function 판(t, { 대상들 = 기본대상들(), 연락처 = {} } = {}) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-outreach-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5 }));
  const dir = path.join(폴더, 'vault');
  const 액션상태파일 = path.join(폴더, 'actions', 'state.json');
  const 액션환경 = { ...시험바탕env(), SYNK_OPS_APPROVAL_CHANNEL: 'workspace', SYNK_TELEGRAM_ACTIONS_STATE: 액션상태파일, LOCALAPPDATA: path.join(폴더, 'local') };
  초기화({ dir });
  JSON쓰기(경로들(dir).프로필, { ...빈프로필(), 강사이름: '시험강사', 직함: 'SYNK 대표' });
  const 주소들 = [];
  for (const x of 대상들) {
    const 덧 = 연락처[x.id] || {};
    if (덧.channel === 'form') { 연락처저장({ dir, id: x.id, channel: 'form', formUrl: `https://${x.id.toLowerCase()}.example.org/form`, sourceUrl: `https://${x.id.toLowerCase()}.example.org/`, checkedOn: '2026-12-14', org: x.org }); continue; }
    const to = 덧.to || 주소(x.id);
    주소들.push(to);
    연락처저장({ dir, id: x.id, to, domains: x.domains, confirmed: true, sourceUrl: `https://${x.id.toLowerCase()}.example.org/contact`, org: x.org,
      channel: 'mail', checkedOn: 덧.checkedOn || '2026-12-14', window: '교육 담당', lang: 덧.lang || 'ko' });
  }
  return { 폴더, dir, 액션상태파일, 액션환경, 대상들, 주소들, 작업실: 가짜작업실() };
}

const 돌리기 = (p, { 명령 = '첫연락', now = 지금, ...deps } = {}) => 첫.첫연락회차({
  dir: p.dir, 명령, 실행: true, env: p.액션환경, now, 대상들: p.대상들, 액션상태파일: p.액션상태파일, 액션환경: p.액션환경, ws: p.작업실.ws,
  고쳐쓰기: 부르면안됨('고쳐 쓰기'), 회신조회: 부르면안됨('회신 조회'), 반송찾기: 부르면안됨('반송 찾기'), 읽기계정: async () => [{ email: 'reader@example.net' }],
  주고받음조회: async () => ({ ok: true, exchanged: false, errors: [], accountStatus: { 'reader@example.net': { ok: true, truncated: false } } }), ...deps,
});
const 항목들 = (p) => Object.values(액션.상태읽기(p.액션상태파일).items).filter((x) => x.kind === 'sales-outreach').sort((a, b) => a.seq - b.seq);
const 항목 = (p, token) => 액션.상태읽기(p.액션상태파일).items[token];
const 결정 = (p, it, decision, { feedback, at = 지금 } = {}) => 액션.외부결정적용({ token: it.token, decision, fingerprint: it.fingerprint, decisionId: `d-${it.token}-${decision}`,
  decidedAt: new Date(at).toISOString(), ...(feedback ? { feedback } : {}) }, { env: p.액션환경, 상태파일: p.액션상태파일 });
const 카드 = (p, it) => 첫.기록읽기(p.dir).cards[it.refId];
const 아이디 = (it) => it.refId.split('/')[1];
const 버스고침 = (p, fn) => { const s = 액션.상태읽기(p.액션상태파일); fn(s); 액션.상태쓰기(p.액션상태파일, s); };
const 조용한조회 = { 회신조회: async ({ targets }) => ({ results: { [targets[0].id]: { sent: [], replies: [] } }, errors: [], accountStatus: { 'reader@example.net': { ok: true, truncated: false } } }), 반송찾기: async () => ({ ok: true, bounced: false }) };

test('글틀 열두 통은 자리표시를 다 채우고 검사를 지나며, 링크 길 표시는 승인함 가림에도 남는다', () => {
  const 글틀 = 첫.글틀읽기();
  const profile = { 강사이름: '시험강사', 직함: 'SYNK 대표' };
  const contact = { to: 'edu@x.example.org', window: '교육 담당', sourceUrl: 'https://x.example.org/', checkedOn: '2026-12-14' };
  const 표본 = [대상('SHIFT-A3', 'SHIFT', '교육회사·HRD'), 대상('SHIFT-B6', 'SHIFT', '창업·소상공인 지원기관', { shiftLecture: 'maker' }), 대상('LIST-fb049b3c', 'LAB'), 대상('LIST-d6902490', 'PATH')];
  for (const t of 표본) {
    for (const stage of ['initial', 'followup1', 'followup2']) {
      const 글 = 첫.글짓기({ target: t, contact, profile, stage, 글틀 });
      assert.deepEqual(첫.글검사(글), [], `${t.id} ${stage}`);
      assert.ok(글.body.includes(첫.링크(t, stage)));
      assert.ok(!/@/.test(글.subject + 글.body), '본문에 메일 주소가 없다');
      assert.ok(글.body.endsWith('시험강사 드림\nSYNK 대표'));
      // 첫머리의 보내는 사람도 서명과 같은 비공개 프로필에서 온다(글틀에 이름을 박지 않는다)
      assert.match(글.body, /^[^\n]+께\n안녕하세요, (지난번에 메일 드렸던 )?SYNK 대표 시험강사입니다\.\n/);
      const card = { ...글, to: contact.to, stage, category: 첫.갈래(t), batch: '2026-12-15' };
      const 보임 = 동기.상세보임(첫.카드글({ target: t, contact, card }));
      assert.ok(보임.includes(글.subject) && 보임.includes(글.body), '가린 상세에 제목과 본문이 그대로 있다');
      assert.deepEqual(첫.상세편지(보임), { subject: 글.subject, body: 글.body }, '상세의 제목 칸과 본문 칸이 곧 보낼 글이다');
      assert.ok(!보임.includes(contact.to), '상세에 받는 주소가 없다');
    }
  }
  assert.equal(첫.링크(표본[0], 'initial'), 'https://synk.im/ai/?from=out-shift-a3');
  assert.equal(첫.링크(표본[2], 'followup2'), 'https://synk.im/korean/?from=out-list-fb049b3c-f2');
  assert.equal(첫.링크(표본[3], 'followup1'), 'https://synk.im/study-abroad/?from=out-list-d6902490-f1');
  assert.equal(첫.받는분({ org: '한국생산성본부(KPC)' }, { window: '대표 문의' }), '한국생산성본부 담당자님');
  assert.equal(첫.받는분({ org: '가상대학교' }, { window: '국제처 대표 문의' }), '가상대학교 국제처 담당자님');
  assert.equal(첫.받는분({ org: '주한 가상 대사관' }, { window: '대사관 대표 문의' }), '주한 가상 대사관 담당자님');
  assert.ok(!JSON.stringify(글틀).includes('양유호'), '글틀에는 보내는 사람 이름이 없다');
  assert.equal(첫.보내는분({ 강사이름: '시험강사' }), '시험강사');
  const 글 = 첫.글짓기({ target: 표본[0], contact, profile, stage: 'initial', 글틀 });
  assert.ok(첫.글검사({ ...글, body: 글.body.replace('감사합니다.', '강사 다수 보유. 감사합니다.') }).includes('NOT_YET_TRUE'));
  assert.ok(첫.글검사({ ...글, body: `문의는 someone@example.org로\n${글.body}` }).includes('CONTACT_INFO'));
  assert.ok(첫.글검사({ ...글, body: `${글.body}\nhttps://synk.im/other/` }).includes('LINK'));
  assert.ok(첫.글검사({ ...글, subject: 글.subject.replace('[SYNK] ', '') }).includes('SUBJECT_HEAD'));
  assert.ok(첫.글검사({ ...글, body: 글.body.replace('시험강사', '{서명}') }).includes('PLACEHOLDER_LEFT'));
});

test('연락처: 몽골어 창구, 개인 주소, 공용 도메인, 양식, 확인 안 한 곳, 60일 지난 확인은 자동 첫 연락에 쓰지 않는다', () => {
  const 좋은 = { channel: 'mail', to: 'edu@a.example.org', confirmed: true, checkedOn: '2026-12-14', lang: 'ko', orgEpoch: 1 };
  const e = {};
  assert.equal(첫.연락처문제(좋은, e, { now: 지금, 확인일보기: true }), '');
  assert.equal(첫.연락처문제({ ...좋은, lang: 'mn' }, e), 'CONTACT_LANG');
  assert.equal(첫.연락처문제({ ...좋은, personal: true }, e), 'CONTACT_PERSONAL');
  assert.equal(첫.연락처문제({ ...좋은, to: 'someone@gmail.com' }, e), 'CONTACT_PUBLIC_DOMAIN'); // 공개허용: 공용 메일 도메인을 거르는 시험의 예시 주소라 실제 사람 주소가 아니다
  assert.equal(첫.연락처문제({ channel: 'form', formUrl: 'https://a.example.org/f', checkedOn: '2026-12-14' }, e), 'CONTACT_NOT_MAIL');
  assert.equal(첫.연락처문제({ channel: 'none', noneReason: '없음' }, e), 'CONTACT_NOT_MAIL');
  assert.equal(첫.연락처문제({ ...좋은, confirmed: false }, e), 'CONTACT_UNCONFIRMED');
  assert.equal(첫.연락처문제({ ...좋은, checkedOn: undefined }, e), 'CONTACT_UNCHECKED');
  assert.equal(첫.연락처문제({ ...좋은, checkedOn: '2026-10-01' }, e, { now: 지금, 확인일보기: true }), 'CONTACT_STALE');
  assert.equal(첫.연락처문제({ ...좋은, orgEpoch: 1 }, { orgEpoch: 2 }), 'CONTACT_ORG_CHANGED');
});

test('미리 보기는 아무것도 쓰지 않고 고를 곳만 보인다', async (t) => {
  const p = 판(t);
  const r = await 첫.첫연락회차({ dir: p.dir, 실행: false, env: p.액션환경, now: 지금, 대상들: p.대상들, 액션상태파일: p.액션상태파일, 액션환경: p.액션환경 });
  assert.equal(r.미리보기, true);
  assert.equal(r.첫연락.length, 10);
  assert.ok(!fs.existsSync(path.join(p.dir, 첫.기록파일이름)));
  assert.ok(!fs.existsSync(p.액션상태파일));
  assert.match(첫연락요약(r), /미리보기/);
});

test('묶음: 갈래 넷을 차례로 돌며 10장을 세우고, 받는 주소는 버스와 승인함 글 어디에도 없다', async (t) => {
  const p = 판(t, { 연락처: {
    'SHIFT-A2': { lang: 'mn' }, 'SHIFT-B2': { checkedOn: '2026-09-01' }, 'LIST-a2aaaaaa': { channel: 'form' }, 'LIST-b2bbbbbb': { to: 주소('LIST-b1bbbbbb') },
  } });
  const r = await 돌리기(p);
  assert.equal(r.ok, true);
  assert.equal(r.묶음.첫연락.length, 10);
  assert.deepEqual(r.묶음.첫연락.map((x) => x.category), ['hrd', 'startup', 'korean', 'study', 'hrd', 'startup', 'korean', 'study', 'hrd', 'startup']);
  assert.deepEqual(r.묶음.첫연락.map((x) => x.id), ['SHIFT-A1', 'SHIFT-B1', 'LIST-a1aaaaaa', 'LIST-b1bbbbbb', 'SHIFT-A3', 'SHIFT-B3', 'LIST-a3aaaaaa', 'LIST-b3bbbbbb', 'SHIFT-A4', 'SHIFT-B4']);
  assert.ok(r.묶음.못세움.some((x) => x.id === 'LIST-b2bbbbbb' && x.code === 'SAME_ADDRESS'), '같은 받는 주소는 먼저 고른 곳에만');
  const its = 항목들(p);
  assert.equal(its.length, 10);
  for (const it of its) {
    assert.equal(it.status, 'pending');
    assert.equal(it.channel, 'workspace');
    assert.equal(it.okLabel, '이대로 보내기');
    assert.equal(it.meta.batch, '2026-12-15');
    assert.equal(it.meta.nextOn, '2026-12-20');
    assert.match(it.meta.toHash, /^[0-9a-f]{16}$/);
    assert.match(it.meta.mailHash, /^[0-9a-f]{64}$/);
    assert.match(it.meta.cardTitle, /^첫 연락: 가상기관 /);
    assert.equal(첫.카드지문(카드(p, it)), it.fingerprint);
    const v = 동기.액션항목(it);
    assert.equal(v.kind, 'sales-outreach');
    assert.equal(v.meta.outreachStage, 'initial');
    assert.ok(v.detail.includes(카드(p, it).body), '승인함 상세에 본문 전체');
  }
  const 버스글 = fs.readFileSync(p.액션상태파일, 'utf8');
  for (const a of p.주소들) assert.ok(!버스글.includes(a), '버스에 받는 주소가 없다');
  assert.equal(첫.기록읽기(p.dir).builtOn, '2026-12-15');
  // 같은 날 다음 회차는 묶음을 다시 만들지 않는다
  const r2 = await 돌리기(p, { now: 지금 + 30 * 분 });
  assert.equal(r2.묶음, null);
  assert.equal(항목들(p).length, 10);
  // 08:30 전 회차는 묶음을 만들지 않는다
  const q = 판(t);
  const r3 = await 돌리기(q, { now: Date.parse('2026-12-14T23:00:00Z') });
  assert.equal(r3.묶음, null);
});

test('승인한 카드만 회사 메일로 나가고, 보낸 뒤 원장에 한 번만 적힌다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a, b, c] = 항목들(p);
  p.작업실.답 = () => ({ ok: true, outcome: 'sent', code: 'sent', sentAt: new Date(지금 + 분).toISOString() });
  assert.equal(결정(p, a, 'approve').ok, true);
  assert.equal(결정(p, b, 'approve').ok, true);
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.equal(r.결정.보냄.length, 2);
  assert.equal(p.작업실.호출.length, 2);
  const 몸 = p.작업실.호출[0].body;
  assert.equal(p.작업실.호출[0].p, '/api/ops-approvals/outreach/send');
  assert.deepEqual(Object.keys(몸).sort(), ['approvalId', 'body', 'confirmSend', 'fingerprint', 'key', 'subject', 'to'].sort());
  assert.equal(몸.approvalId, `act:${a.token}`);
  assert.equal(몸.fingerprint, a.fingerprint);
  assert.equal(몸.to, 주소('SHIFT-A1'));
  assert.equal(몸.confirmSend, true);
  assert.match(몸.key, /^sales-outreach:shift-a1:initial:e1:[0-9a-f]{12}$/);
  assert.equal(몸.key.slice(-12), 첫.글해시(몸.subject, 몸.body).slice(0, 12));
  const e = 원장읽기({ dir: p.dir }).entries['SHIFT-A1'];
  assert.equal(e.status, '연락함');
  assert.deepEqual({ ...e.sentStages.initial }, { at: new Date(지금 + 분).toISOString(), channel: 'relay', key: 몸.key, subject: 몸.subject });
  assert.equal(e.manualSent.length, 1);
  assert.equal(e.manualSent[0].messageId, null);
  assert.equal(e.firstSentAt, new Date(지금 + 분).toISOString());
  assert.equal(카드(p, a).state, 'sent');
  assert.equal(항목(p, a.token).status, 'done');
  assert.match(항목(p, a.token).resultSummary, /12월 15일 보냄/);
  assert.equal(항목(p, c.token).status, 'pending', '승인하지 않은 카드는 그대로');
  // 다시 돌려도 두 번 보내지 않고, 원장에 같은 열쇠를 두 번 적어도 한 줄이다
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 2 * 분 });
  assert.equal(p.작업실.호출.length, 2);
  원장갱신({ dir: p.dir }, (원장) => 첫.원장에보냄적기(원장, 카드(p, a), e.sentStages.initial.at, 몸.key));
  const e2 = 원장읽기({ dir: p.dir }).entries['SHIFT-A1'];
  assert.equal(e2.manualSent.length, 1);
  assert.equal(e2.sentStages.initial.at, e.sentStages.initial.at);
});

test('건너뛰기는 그곳을 멈추고, 고칠 점은 다음 묶음에 같은 refId의 새 지문 카드로 다시 선다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a, b] = 항목들(p);
  결정(p, a, 'reject');
  결정(p, b, 'reject', { feedback: '첫 문장을 더 짧게 해 주세요' });
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.deepEqual(r.결정.건너뜀, ['SHIFT-A1']);
  assert.deepEqual(r.결정.고칠점, ['SHIFT-B1']);
  assert.equal(카드(p, a).state, 'skipped');
  assert.equal(첫.기록읽기(p.dir).stops['SHIFT-A1'].reason, 'skip');
  assert.equal(카드(p, b).state, 'revise');
  assert.equal(항목(p, a.token).status, 'done_rejected');
  let 받은 = null;
  const 고쳐쓰기 = async (o) => { 받은 = o; return { subject: '[SYNK] 짧게 고친 제목', body: o.앞본문.replace('\n\n', '\n\n짧게 다시 썼습니다.\n\n') }; };
  const r2 = await 돌리기(p, { now: 지금 + 일, 고쳐쓰기 });
  assert.equal(받은.고칠점, '첫 문장을 더 짧게 해 주세요');
  assert.equal(받은.링크, 'https://synk.im/ai/?from=out-shift-b1');
  assert.deepEqual(r2.묶음.고쳐씀, [{ id: 'SHIFT-B1', stage: 'initial' }]);
  const 새 = 항목들(p).find((x) => x.refId === b.refId && x.token !== b.token);
  assert.ok(새, '같은 refId의 새 카드');
  assert.notEqual(새.fingerprint, b.fingerprint);
  assert.equal(새.status, 'pending');
  assert.equal(카드(p, 새).gen, 2);
  assert.equal(카드(p, 새).subject, '[SYNK] 짧게 고친 제목');
  assert.match(새.displayText, /고친 까닭: 첫 문장을 더 짧게 해 주세요/);
  // 끝나지 않은 첫 연락 카드가 9장이니 새 곳은 한 곳만 서고, 건너뛴 곳은 다시 고르지 않는다
  assert.equal(r2.묶음.첫연락.length, 1);
  assert.ok(!r2.묶음.첫연락.some((x) => x.id === 'SHIFT-A1'));
});

test('보내기 직전 재확인: 승인함 승인이 아님, 답 옴, 받는 주소 바뀜, 개인 주소면 보내지 않고 그곳을 다시 고르지 않는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a, b, c, d] = 항목들(p);
  for (const it of [a, b, c, d]) 결정(p, it, 'approve');
  버스고침(p, (s) => { s.items[a.token].decidedSource = 'telegram'; });
  원장갱신({ dir: p.dir }, (원장) => { 원장.entries['SHIFT-B1'] = { ...(원장.entries['SHIFT-B1'] || {}), status: '답 옴' }; });
  연락처저장({ dir: p.dir, id: 'LIST-a1aaaaaa', to: 'other@list-a1aaaaaa.example.org', confirmed: true, checkedOn: '2026-12-14' });
  연락처저장({ dir: p.dir, id: 'LIST-b1bbbbbb', personal: true });
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.equal(p.작업실.호출.length, 0, '중계를 부르지 않는다');
  assert.deepEqual(Object.fromEntries(r.결정.막힘.map((x) => [x.id, x.code])), {
    'SHIFT-A1': 'NOT_WORKSPACE', 'SHIFT-B1': 'REPLIED_OR_CLOSED', 'LIST-a1aaaaaa': 'CONTACT_CHANGED', 'LIST-b1bbbbbb': 'CONTACT_PERSONAL',
  });
  const 기록 = 첫.기록읽기(p.dir);
  assert.equal(기록.stops['SHIFT-B1'].reason, 'replied');
  assert.equal(기록.stops['SHIFT-A1'].reason, 'blocked');
  for (const it of [a, b, c, d]) {
    assert.equal(카드(p, it).state, 'blocked');
    assert.equal(항목(p, it.token).status, 'failed');
    assert.match(항목(p, it.token).resultSummary, /^보내지 않았어요/);
  }
  // 승인함에 보인 상세와 보낼 글이 다르면 보내지 않는다
  const [e] = 항목들(p).filter((x) => x.status === 'pending');
  결정(p, e, 'approve');
  버스고침(p, (s) => { s.items[e.token].displayText = s.items[e.token].displayText.replace(/본문\n[\s\S]*$/, '본문\n일부만'); });
  const r2 = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 2 * 분 });
  assert.equal(r2.결정.막힘[0].code, 'DETAIL_MISMATCH');
  assert.equal(p.작업실.호출.length, 0);
});

test('하루 상한: 오늘 첫 연락 10건을 보냈으면 클레임하지 않고 다음 날 보낸다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a] = 항목들(p);
  기록고침(p, (기록) => {
    for (let i = 0; i < 10; i++) 기록.cards[`가짜/${i}`] = { refId: `가짜/${i}`, id: `SHIFT-A${i}`, stage: 'initial', state: 'sent', sentAt: new Date(지금 - 분).toISOString() };
  });
  결정(p, a, 'approve');
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.deepEqual(r.결정.상한대기, ['SHIFT-A1']);
  assert.equal(p.작업실.호출.length, 0);
  assert.equal(항목(p, a.token).status, 'approved', '클레임하지 않았다');
  const r2 = await 돌리기(p, { 명령: '첫연락결정', now: Date.parse('2026-12-15T15:10:00Z') }); // 한국 12월 16일 00:10
  assert.equal(r2.결정.보냄.length, 1);
  assert.equal(p.작업실.호출.length, 1);
});
function 기록고침(p, fn) { 첫.기록갱신(p.dir, fn); }

test('판정 표: 확실히 안 나감은 open으로 돌아가 상한을 다시 보고, 모름 뒤에는 같은 열쇠로만 이어 간다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a, b] = 항목들(p);
  결정(p, a, 'approve');
  // 중계 꺼짐 → open, 30분 뒤 다시
  p.작업실.답 = () => ({ ok: false, outcome: 'not_sent', code: 'off' });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.equal(카드(p, a).state, 'open');
  assert.equal(항목(p, a.token).status, 'approved');
  assert.equal(항목(p, a.token).nextRetryAt, new Date(지금 + 31 * 분).toISOString());
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 10 * 분 });
  assert.equal(p.작업실.호출.length, 1, '재시도 시각 전에는 부르지 않는다');
  p.작업실.답 = () => ({ ok: true, outcome: 'sent', code: 'sent', sentAt: new Date(지금 + 32 * 분).toISOString() });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 32 * 분 });
  assert.equal(p.작업실.호출.length, 2);
  assert.equal(p.작업실.호출[0].body.key, p.작업실.호출[1].body.key, '같은 글이면 같은 열쇠');
  assert.equal(카드(p, a).state, 'sent');

  // 응답이 오지 않음(모름) → maybeSent, 그 뒤 바쁨(안 나감)을 받아도 open으로 돌아가지 않고 같은 열쇠로만, 보낸 때는 처음 나간 호출의 때
  결정(p, b, 'approve', { at: 지금 + 33 * 분 });
  p.작업실.답 = () => Object.assign(new Error('fetch failed'), {});
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 34 * 분 });
  assert.equal(카드(p, b).state, 'sending');
  assert.equal(카드(p, b).maybeSent, true);
  assert.equal(항목(p, b.token).nextRetryAt, new Date(지금 + 94 * 분).toISOString());
  p.작업실.답 = () => ({ ok: false, outcome: 'not_sent', code: 'busy' });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 95 * 분 });
  assert.equal(카드(p, b).state, 'sending', '모름 뒤에는 open으로 돌아가지 않는다');
  const 처음때 = new Date(지금 + 34 * 분).toISOString();
  p.작업실.답 = () => ({ ok: true, outcome: 'sent', code: 'duplicate', sentAt: 처음때 });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 126 * 분 });
  assert.equal(카드(p, b).state, 'sent');
  assert.equal(원장읽기({ dir: p.dir }).entries['SHIFT-B1'].sentStages.initial.at, 처음때);
  const 열쇠들 = new Set(p.작업실.호출.slice(2).map((x) => x.body.key));
  assert.equal(열쇠들.size, 1);
});

test('판정 표: 모름이 7일 넘으면 사람에게 넘기고, 중계 거절과 서버 거절은 닫는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a, b, c] = 항목들(p);
  결정(p, a, 'approve');
  p.작업실.답 = () => Object.assign(new Error('응답 없음'), { status: 502 });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.equal(카드(p, a).maybeSent, true);
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 7 * 일 + 2 * 시간 });
  assert.equal(p.작업실.호출.length, 1, '7일이 지나면 더 부르지 않는다');
  assert.deepEqual(r.결정.확인필요, ['SHIFT-A1']);
  assert.equal(카드(p, a).state, 'needs_reconciliation');
  assert.equal(첫.기록읽기(p.dir).stops['SHIFT-A1'].reason, 'reconcile');
  assert.equal(항목(p, a.token).status, 'needs_reconciliation');
  const 점검 = 첫.아침점검줄({ dir: p.dir, env: p.액션환경, 상태파일: p.액션상태파일, 지금: 지금 + 7 * 일 + 3 * 시간 });
  assert.ok(점검.이벤트들.some((x) => x.id === 'sales-outreach-reconcile' && /1건/.test(x.title)));
  const 풀림 = 첫.멈춤풀기({ dir: p.dir, id: 'SHIFT-A1', 실행: true, now: 지금 + 8 * 일 });
  assert.equal(풀림.풀었음, true);
  assert.equal(카드(p, a).state, 'released');
  assert.equal(첫.기록읽기(p.dir).stops['SHIFT-A1'], undefined);

  결정(p, b, 'approve', { at: 지금 + 8 * 일 });
  p.작업실.답 = () => ({ ok: false, outcome: 'rejected', code: 'failed' });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 8 * 일 + 분 });
  assert.equal(카드(p, b).state, 'failed');
  assert.equal(첫.기록읽기(p.dir).stops['SHIFT-B1'].reason, 'failed');
  assert.equal(항목(p, b.token).status, 'failed');

  결정(p, c, 'approve', { at: 지금 + 8 * 일 });
  p.작업실.답 = () => Object.assign(new Error('409'), { status: 409, data: { code: 'SYNK_OPS_OUTREACH_MISMATCH' } });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 8 * 일 + 2 * 분 });
  assert.equal(카드(p, c).state, 'blocked');
  assert.equal(첫.기록읽기(p.dir).stops['LIST-a1aaaaaa'].code, 'SYNK_OPS_OUTREACH_MISMATCH');
});

test('끊긴 회차 이어받기: 같은 열쇠로 재확인부터 다시 하고, 원장에 같은 열쇠가 있으면 부르지 않고 닫는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a, b] = 항목들(p);
  for (const it of [a, b]) {
    결정(p, it, 'approve');
    const c = 액션.실행클레임(it.token, { kind: 'sales-outreach', refId: it.refId, fingerprint: it.fingerprint, env: p.액션환경, 상태파일: p.액션상태파일, 지금: 지금 + 분 });
    assert.equal(c.ok, true);
    기록고침(p, (기록) => { const k = 기록.cards[it.refId]; k.state = 'sending'; k.sendKey = 첫.열쇠(k); k.sendingAt = new Date(지금 + 분).toISOString(); k.attempts = 1; });
  }
  // b는 원장까지 적고 끊겼다
  원장갱신({ dir: p.dir }, (원장) => 첫.원장에보냄적기(원장, 카드(p, b), new Date(지금 + 분).toISOString(), 카드(p, b).sendKey));
  // a의 재확인이 다시 돈다: 그사이 답이 왔으면 보내지 않고 확인 필요로 넘긴다(나갔을 수도 있으니)
  원장갱신({ dir: p.dir }, (원장) => { 원장.entries['SHIFT-A1'] = { ...(원장.entries['SHIFT-A1'] || {}), status: '답 옴' }; });
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 5 * 분 });
  assert.equal(p.작업실.호출.length, 0);
  assert.equal(카드(p, b).state, 'sent');
  assert.equal(항목(p, b.token).status, 'done');
  assert.equal(카드(p, a).state, 'needs_reconciliation');
  assert.deepEqual(r.결정.확인필요, ['SHIFT-A1']);

  // 답이 없으면 같은 열쇠로 다시 부른다
  const q = 판(t);
  await 돌리기(q);
  const [x] = 항목들(q);
  결정(q, x, 'approve');
  액션.실행클레임(x.token, { kind: 'sales-outreach', refId: x.refId, fingerprint: x.fingerprint, env: q.액션환경, 상태파일: q.액션상태파일, 지금: 지금 + 분 });
  기록고침(q, (기록) => { const k = 기록.cards[x.refId]; k.state = 'sending'; k.sendKey = 첫.열쇠(k); k.sendingAt = new Date(지금 + 분).toISOString(); });
  await 돌리기(q, { 명령: '첫연락결정', now: 지금 + 50 * 분 }); // 45분이 지나 버스는 needs_reconciliation이 됐다
  assert.equal(q.작업실.호출.length, 1);
  assert.equal(q.작업실.호출[0].body.key, 카드(q, x).sendKey);
  assert.equal(카드(q, x).state, 'sent');
  assert.equal(항목(q, x.token).status, 'done');
});

test('이틀 멈춤: 묶음 날이 이틀 앞선 대기 카드가 있으면 새 카드 0장, 하루 앞선 것만 있으면 서고, 먼저 받은 결정은 대기로 세지 않는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const 첫날 = 항목들(p);
  p.작업실.답 = () => ({ ok: true, outcome: 'sent', code: 'sent' });
  for (const it of 첫날.slice(0, 8)) 결정(p, it, 'approve');
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  // 이튿날: 하루 앞선 대기 2장 → 멈추지 않고 10 - 2 = 8장
  const r2 = await 돌리기(p, { now: 지금 + 일 });
  assert.equal(r2.묶음.멈춤, false);
  assert.equal(r2.묶음.첫연락.length, 8);
  // 사흘째: 이틀 앞선 대기 2장 → 새 카드 0장, 멈춤 기록
  const r3 = await 돌리기(p, { now: 지금 + 2 * 일 });
  assert.equal(r3.묶음.멈춤, true);
  assert.equal(r3.묶음.첫연락.length + r3.묶음.팔로업.length, 0);
  assert.ok(첫.기록읽기(p.dir).stall?.since);
  const 점검 = 첫.아침점검줄({ dir: p.dir, env: p.액션환경, 상태파일: p.액션상태파일, 지금: 지금 + 2 * 일 + 10 * 분 });
  assert.ok(점검.이벤트들.some((x) => x.id === 'sales-outreach-stall'));
  assert.ok(점검.이벤트들.some((x) => x.id === 'sales-outreach-today' && x.title === '오늘 보낼 것 10건' && x.detail.includes(첫.승인함주소)));
  const 다음날점검 = 첫.아침점검줄({ dir: p.dir, env: p.액션환경, 상태파일: p.액션상태파일, 지금: 지금 + 3 * 일 + 분 });
  assert.ok(!다음날점검.이벤트들.some((x) => x.id === 'sales-outreach-stall'), '같은 멈춤은 한 번만 싣는다');
  // 나흘째: 동기화가 먼저 결정을 받아 오면(승인) 대기가 아니니 멈추지 않는다
  const 동기화 = async () => { for (const it of 항목들(p).filter((x) => x.status === 'pending')) 결정(p, it, 'approve', { at: 지금 + 3 * 일 }); return { ok: true }; };
  const r4 = await 돌리기(p, { now: 지금 + 3 * 일, 동기화 });
  assert.equal(r4.묶음.멈춤, false);
  assert.equal(첫.기록읽기(p.dir).stall, null);
});

test('카본 끝판 C 앞 동기화가 실패한 회차는 낡은 대기로 셈하지 않고 오늘 묶음으로 적지 않아 다음 회차가 다시 하며, 밀린 카드를 다 정했으면 이틀 멈춤 알림을 싣지 않는다(12-15)', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  assert.equal(첫.기록읽기(p.dir).builtOn, '2026-12-15');
  const 첫날 = 항목들(p);
  p.작업실.답 = () => ({ ok: true, outcome: 'sent', code: 'sent' });
  for (const it of 첫날.slice(0, 8)) 결정(p, it, 'approve');
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  // 이튿날 첫 회차: 앞 동기화가 실패하면 카드를 세우지 않고 오늘 묶음으로 적지 않는다
  const r2 = await 돌리기(p, { now: 지금 + 일, 동기화: async () => ({ ok: false, timeout: true }) });
  assert.equal(r2.묶음.동기화앞.ok, false);
  assert.deepEqual(r2.묶음.못세움.map((x) => x.code), ['SYNC_BEFORE_FAILED']);
  assert.equal(r2.묶음.첫연락.length + r2.묶음.팔로업.length, 0);
  assert.equal(첫.기록읽기(p.dir).builtOn, '2026-12-15');
  // 30분 뒤 회차: 동기화가 되면 그날 묶음을 만든다(하루 앞선 대기 2장 → 10 - 2 = 8장)
  const r2b = await 돌리기(p, { now: 지금 + 일 + 30 * 분, 동기화: async () => ({ ok: true }) });
  assert.equal(r2b.묶음.첫연락.length, 8);
  assert.equal(첫.기록읽기(p.dir).builtOn, '2026-12-16');
  // 사흘째: 이틀 앞선 대기 2장으로 멈춘 뒤, 낮에 밀린 카드를 모두 정하면 멈춘 지 하루 안의 점검이어도 멈춤 알림은 싣지 않는다
  const r3 = await 돌리기(p, { now: 지금 + 2 * 일 });
  assert.equal(r3.묶음.멈춤, true);
  const 멈춤점검 = 첫.아침점검줄({ dir: p.dir, env: p.액션환경, 상태파일: p.액션상태파일, 지금: 지금 + 2 * 일 + 10 * 분 });
  assert.ok(멈춤점검.이벤트들.some((x) => x.id === 'sales-outreach-stall'));
  for (const it of 항목들(p).filter((x) => x.status === 'pending')) 결정(p, it, 'approve', { at: 지금 + 2 * 일 + 시간 });
  const 정한뒤점검 = 첫.아침점검줄({ dir: p.dir, env: p.액션환경, 상태파일: p.액션상태파일, 지금: 지금 + 2 * 일 + 2 * 시간 });
  assert.ok(!정한뒤점검.이벤트들.some((x) => x.id === 'sales-outreach-stall'));
});

test('팔로업: 중계로 보낸 지 5일 뒤 1차, 다시 5일 뒤 2차, 3차는 없고, 답이나 반송이 있으면 서지 않는다', async (t) => {
  // 갈래마다 한 곳씩 네 곳만 둔다(뒷날 새 첫 연락 카드가 대기로 쌓여 멈춤이 걸리지 않게)
  const p = 판(t, { 대상들: 기본대상들().filter((x) => /^(SHIFT-A1|SHIFT-B1|LIST-a1aaaaaa|LIST-b1bbbbbb)$/.test(x.id)) });
  await 돌리기(p);
  const 첫날 = 항목들(p);
  assert.equal(첫날.length, 4);
  p.작업실.답 = () => ({ ok: true, outcome: 'sent', code: 'sent' });
  for (const it of 첫날) 결정(p, it, 'approve');
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  const 빈판 = (o) => 돌리기(p, { ...조용한조회, ...o });
  // 4일 뒤에는 서지 않는다
  const r4 = await 빈판({ now: 지금 + 4 * 일 });
  assert.equal(r4.묶음.팔로업.length, 0);
  // 5일 뒤: SHIFT-A1은 답 옴(회신 조회), SHIFT-B1은 반송, LIST-a1은 조회 실패, LIST-b1은 1차 팔로업
  const 회신조회 = async ({ targets }) => {
    const id = targets[0].id;
    if (id === 'LIST-a1aaaaaa') return { results: {}, errors: [{ account: 'reader@example.net', code: 'READ_FAILED' }], accountStatus: { 'reader@example.net': { ok: false } } };
    return { results: { [id]: { sent: [], replies: id === 'SHIFT-A1' ? [{ messageId: 'r1' }] : [] } }, errors: [], accountStatus: { 'reader@example.net': { ok: true, truncated: false } } };
  };
  const 반송찾기 = async ({ to }) => ({ ok: true, bounced: to === 주소('SHIFT-B1') });
  const r5 = await 돌리기(p, { now: 지금 + 5 * 일, 회신조회, 반송찾기 });
  assert.deepEqual(r5.묶음.팔로업, [{ id: 'LIST-b1bbbbbb', stage: 'followup1' }]);
  const 기록 = 첫.기록읽기(p.dir);
  assert.equal(기록.stops['SHIFT-A1'].reason, 'replied');
  assert.equal(기록.stops['SHIFT-B1'].reason, 'bounced');
  assert.equal(기록.stops['LIST-a1aaaaaa'], undefined, '조회 실패는 멈춤이 아니다');
  assert.ok(r5.묶음.못세움.some((x) => x.id === 'LIST-a1aaaaaa' && x.code === 'MAIL_READ_FAILED'));
  const 일차 = 항목들(p).find((x) => x.refId.includes('/LIST-b1bbbbbb/followup1/'));
  assert.match(일차.displayText, /앞서 보낸 날: 12월 15일 첫 연락/);
  assert.equal(일차.meta.cardTitle, '첫 팔로업: 가상기관 LIST-b1bbbbbb');
  assert.ok(일차.displayText.includes('https://synk.im/study-abroad/?from=out-list-b1bbbbbb-f1'));
  // 보내기 직전 조회가 실패하면 부르지 않고 30분 뒤 다시
  결정(p, 일차, 'approve', { at: 지금 + 5 * 일 });
  const 실패조회 = async () => ({ results: {}, errors: [], accountStatus: { 'reader@example.net': { ok: true, truncated: true } } });
  const 호출전 = p.작업실.호출.length;
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 5 * 일 + 분, 회신조회: 실패조회, 반송찾기 });
  assert.equal(p.작업실.호출.length, 호출전);
  assert.equal(항목(p, 일차.token).status, 'approved');
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 5 * 일 + 32 * 분, ...조용한조회 });
  assert.equal(p.작업실.호출.length, 호출전 + 1);
  assert.equal(원장읽기({ dir: p.dir }).entries['LIST-b1bbbbbb'].sentStages.followup1.channel, 'relay');
  // 1차 5일 뒤 2차. 조회가 실패했던 곳은 다음 묶음에서 다시 보고 1차를 세운다
  const r10 = await 빈판({ now: 지금 + 10 * 일 + 분 });
  assert.deepEqual(r10.묶음.팔로업, [{ id: 'LIST-a1aaaaaa', stage: 'followup1' }, { id: 'LIST-b1bbbbbb', stage: 'followup2' }]);
  const 이차 = 항목들(p).find((x) => x.refId.includes('/LIST-b1bbbbbb/followup2/'));
  assert.match(이차.displayText, /이 메일이 마지막이에요/);
  assert.equal(이차.meta.nextOn, '');
  // 승인함으로 올리는 꼴에서는 빈 다음 날을 빼고, 회사 서버의 판 검사도 지난다(12-14 GPT GA8)
  const 서버꼴 = 동기.액션항목(이차);
  assert.equal(Object.hasOwn(서버꼴.meta, 'nextOn'), false);
  assert.equal(서버꼴.meta.outreachStage, 'followup2');
  const 서버판 = normalizeOpsApprovalSnapshot({ version: 1, generatedAt: new Date(지금 + 10 * 일 + 분).toISOString(), channel: 'workspace', items: [서버꼴] }, { now: 지금 + 10 * 일 + 분 });
  assert.equal(서버판.items[0].meta.outreachStage, 'followup2');
  assert.deepEqual(첫.상세편지(서버판.items[0].detail), { subject: 이차.displayText.split('\n\n제목\n')[1].split('\n')[0], body: 이차.displayText.split('\n\n본문\n').slice(1).join('\n\n본문\n') });
  const 늦은일차 = 항목들(p).find((x) => x.refId.includes('/LIST-a1aaaaaa/followup1/'));
  결정(p, 이차, 'approve', { at: 지금 + 10 * 일 + 분 });
  결정(p, 늦은일차, 'approve', { at: 지금 + 10 * 일 + 분 });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 10 * 일 + 2 * 분, ...조용한조회 });
  assert.equal(원장읽기({ dir: p.dir }).entries['LIST-b1bbbbbb'].sentStages.followup2.channel, 'relay');
  // 2차 뒤에는 더 없고, 늦게 1차를 보낸 곳만 5일 뒤 2차가 선다. 답이 온 곳과 반송된 곳은 끝까지 서지 않는다
  const r16 = await 빈판({ now: 지금 + 16 * 일 });
  assert.deepEqual(r16.묶음.팔로업, [{ id: 'LIST-a1aaaaaa', stage: 'followup2' }]);
});

test('두 회차가 겹치면 하나만 일한다', async (t) => {
  const p = 판(t);
  const 잠금 = OS잠금(path.join(p.dir, 첫.실행잠금이름), { 기다림ms: 0 });
  assert.ok(!잠금.busy);
  try {
    const r = await 돌리기(p);
    assert.equal(r.busy, true);
    assert.ok(!fs.existsSync(p.액션상태파일));
  } finally { 잠금.풀기(); }
  const r2 = await 돌리기(p);
  assert.equal(r2.묶음.첫연락.length, 10);
});

test('시험 자리에서는 작업실 연결과 승인 버스 state를 주입해야 하고, 운영 보관함과 따로 둔 버스를 섞지 않는다', async (t) => {
  const p = 판(t);
  await assert.rejects(첫.첫연락회차({ dir: p.dir, 실행: true, env: p.액션환경, now: 지금, 대상들: p.대상들, 액션상태파일: p.액션상태파일, 액션환경: p.액션환경 }), /TEST_ISOLATION/);
  const 운영env = { ...p.액션환경, SYNK_SALES_DIR: p.dir };
  delete 운영env.NODE_TEST_CONTEXT;
  await assert.rejects(첫.첫연락회차({ dir: p.dir, 실행: true, env: 운영env, now: 지금, 대상들: p.대상들, 액션상태파일: p.액션상태파일, 액션환경: 운영env, ws: p.작업실.ws }), /ISOLATION_MISMATCH/);
});

test('아침 점검: 대기 카드가 없으면 아무 줄도 싣지 않는다', (t) => {
  const p = 판(t);
  const r = 첫.아침점검줄({ dir: p.dir, env: p.액션환경, 상태파일: p.액션상태파일, 지금 });
  assert.deepEqual(r.이벤트들, []);
});

// ── 12-14 코드 검수(outreach-code-1214) 두 번째 묶음 회귀 시험 ─────────────────
const 네곳 = () => 기본대상들().filter((x) => /^(SHIFT-A1|SHIFT-B1|LIST-a1aaaaaa|LIST-b1bbbbbb)$/.test(x.id));
async function 첫연락보낸판(t) {
  const p = 판(t, { 대상들: 네곳() });
  await 돌리기(p);
  p.작업실.답 = () => ({ ok: true, outcome: 'sent', code: 'sent' });
  for (const it of 항목들(p)) 결정(p, it, 'approve');
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  return p;
}
const 조회판 = (보낸것 = {}) => async ({ targets }) => ({ results: { [targets[0].id]: { sent: 보낸것[targets[0].id] || [], replies: [] } }, errors: [], accountStatus: { 'reader@example.net': { ok: true, truncated: false } } });
const 옛길로보냄 = (p, id, 메시지) => 원장갱신({ dir: p.dir }, (원장) => { 원장.entries[id] = { ...(원장.entries[id] || {}), status: '연락함', firstSentAt: '2026-12-01T00:00:00.000Z', sentMessageIds: [메시지] }; });

test('GB1 같은 주소로 다른 곳에 옛 길로 보낸 적이 있으면 그 주소로 첫 연락을 세우지도 보내지도 않는다', async (t) => {
  const q = 판(t, { 연락처: { 'SHIFT-B1': { to: 주소('SHIFT-A6') } } });
  옛길로보냄(q, 'SHIFT-A6', 'gmail-1');
  const r = await 돌리기(q);
  assert.ok(!r.묶음.첫연락.some((x) => x.id === 'SHIFT-B1'));
  assert.ok(r.묶음.못세움.some((x) => x.id === 'SHIFT-B1' && x.code === 'SAME_ADDRESS'));
  // 카드를 세운 뒤 다른 곳이 같은 주소로 옛 길에서 보냈으면 보내지 않는다
  const p = 판(t);
  await 돌리기(p);
  const b = 항목들(p).find((x) => 아이디(x) === 'SHIFT-B1');
  결정(p, b, 'approve');
  연락처저장({ dir: p.dir, id: 'SHIFT-A6', to: 주소('SHIFT-B1'), confirmed: true, checkedOn: '2026-12-14' });
  옛길로보냄(p, 'SHIFT-A6', 'gmail-2');
  const r2 = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.deepEqual(r2.결정.막힘, [{ id: 'SHIFT-B1', code: 'SAME_ADDRESS' }]);
  assert.equal(p.작업실.호출.length, 0);
});

test('GB2 팔로업을 세우거나 보내기 직전 조회에서 Gmail로 보낸 영업 메일이 보이면 보내지 않는다', async (t) => {
  const p = await 첫연락보낸판(t);
  const 뒤 = new Date(지금 + 2 * 일).toISOString();
  const r5 = await 돌리기(p, { now: 지금 + 5 * 일, 회신조회: 조회판({ 'LIST-b1bbbbbb': [{ stage: null, date: 뒤 }] }), 반송찾기: 조용한조회.반송찾기 });
  assert.ok(r5.묶음.못세움.some((x) => x.id === 'LIST-b1bbbbbb' && x.code === 'OTHER_CHANNEL_SENT'));
  assert.ok(!r5.묶음.팔로업.some((x) => x.id === 'LIST-b1bbbbbb'));
  const a = 항목들(p).find((x) => x.refId.includes('/SHIFT-A1/followup1/'));
  결정(p, a, 'approve', { at: 지금 + 5 * 일 });
  const 호출전 = p.작업실.호출.length;
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 5 * 일 + 분, 회신조회: 조회판({ 'SHIFT-A1': [{ stage: 'followup1', date: 뒤 }] }), 반송찾기: 조용한조회.반송찾기 });
  assert.deepEqual(r.결정.막힘, [{ id: 'SHIFT-A1', code: 'OTHER_CHANNEL_SENT' }]);
  assert.equal(p.작업실.호출.length, 호출전);
});

test('GB3 대상 목록에서 같은 번호의 기관이 바뀌면 옛 기관 연락처로 세우지도 보내지도 않는다', async (t) => {
  const p = 판(t);
  p.대상들.find((x) => x.id === 'SHIFT-A2').org = '새로 바뀐 기관';
  await 돌리기(p);
  assert.ok(!항목들(p).some((x) => 아이디(x) === 'SHIFT-A2'));
  const a = 항목들(p).find((x) => 아이디(x) === 'SHIFT-A1');
  결정(p, a, 'approve');
  p.대상들.find((x) => x.id === 'SHIFT-A1').org = '다른 기관';
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.deepEqual(r.결정.막힘, [{ id: 'SHIFT-A1', code: 'TARGET_ORG_CHANGED' }]);
  assert.equal(p.작업실.호출.length, 0);
});

test('GB4 회사 서버에 이은 뒤 한 번 더 보아, 기다리는 사이 바뀐 연락처로는 보내지 않는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const a = 항목들(p).find((x) => 아이디(x) === 'SHIFT-A1');
  결정(p, a, 'approve');
  const 잇기 = p.작업실.ws;
  const ws = async () => { 연락처저장({ dir: p.dir, id: 'SHIFT-A1', personal: true }); return 잇기(); };
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분, ws });
  assert.deepEqual(r.결정.막힘, [{ id: 'SHIFT-A1', code: 'CONTACT_PERSONAL' }]);
  assert.equal(p.작업실.호출.length, 0);
  assert.equal(카드(p, a).state, 'blocked');
});

test('GB5 보내는 사이 기관을 바꾸면 보낸 메일은 카드에만 남기고 새 기관 원장에는 적지 않는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const a = 항목들(p).find((x) => 아이디(x) === 'SHIFT-A1');
  결정(p, a, 'approve');
  p.작업실.답 = () => {
    연락처저장({ dir: p.dir, id: 'SHIFT-A1', org: '새 기관', allowOrgChange: true, to: 'edu@new-org.example.org', confirmed: true, checkedOn: '2026-12-14' });
    return { ok: true, outcome: 'sent', code: 'sent', sentAt: new Date(지금 + 분).toISOString() };
  };
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.deepEqual(r.결정.보냄, [{ id: 'SHIFT-A1', stage: 'initial', code: 'ORG_EPOCH_AFTER_SEND' }]);
  const e = 원장읽기({ dir: p.dir }).entries['SHIFT-A1'];
  assert.equal(e.org, '새 기관');
  assert.equal(e.sentStages?.initial, undefined);
  assert.equal(카드(p, a).state, 'sent');
  assert.equal(카드(p, a).reason, 'ORG_EPOCH_AFTER_SEND');
  assert.equal(항목(p, a.token).status, 'done');
});

test('GB6 카드 상세의 출처에는 쿼리와 메일 주소를 싣지 않는다', () => {
  const t = 대상('SHIFT-A1', 'SHIFT', '교육회사·HRD');
  const profile = { 강사이름: '시험강사', 직함: 'SYNK 대표' };
  for (const contact of [
    { to: 'edu@shift-a1.example.org', window: '교육 담당', sourceUrl: 'https://shift-a1.example.org/contact?email=team@shift-a1.example.org#top', checkedOn: '2026-12-14' },
    { to: 'edu@shift-a1.example.org', window: '교육 담당', sourceNote: '안내 쪽에 적힌 team@shift-a1.example.org', checkedOn: '2026-12-14' },
  ]) {
    const 글 = 첫.글짓기({ target: t, contact, profile, stage: 'initial', 글틀: 첫.글틀읽기() });
    const 상세 = 첫.카드글({ target: t, contact, card: { ...글, to: contact.to, stage: 'initial', category: 첫.갈래(t), batch: '2026-12-15' } });
    assert.ok(!상세.includes('team@'), '출처의 메일 주소를 가린다');
    assert.ok(!상세.includes('?email='), '출처 주소의 쿼리를 뗀다');
    assert.deepEqual(첫.상세편지(상세), { subject: 글.subject, body: 글.body });
  }
});

test('GB7 · GB15 · GB16 연락처 저장: 양식으로 바꿔도 메모와 표시 이름을 잇고, 맞지 않는 칸, 앞날이나 없는 날의 확인일, 출처 없는 못 찾음은 거절한다', (t) => {
  const p = 판(t);
  연락처저장({ dir: p.dir, id: 'SHIFT-A1', customNote: '대표 문의로만 연락', orgDisplay: '가상기관' });
  const 양식 = 연락처저장({ dir: p.dir, id: 'SHIFT-A1', channel: 'form', formUrl: 'https://shift-a1.example.org/form', checkedOn: '2026-12-14', sourceNote: '누리집 문의 메뉴' });
  assert.equal(양식.customNote, '대표 문의로만 연락');
  assert.equal(양식.orgDisplay, '가상기관');
  assert.equal(연락처저장({ dir: p.dir, id: 'SHIFT-A1', customNote: '새 메모' }).customNote, '새 메모');
  assert.equal(연락처읽기({ dir: p.dir }).contacts['SHIFT-A1'].channel, 'form');
  assert.throws(() => 연락처저장({ dir: p.dir, id: 'SHIFT-A1', personal: true }), { code: 'INVALID_OPTION_FOR_CHANNEL' });
  assert.throws(() => 연락처저장({ dir: p.dir, id: 'SHIFT-A2', checkedOn: '2026-02-31' }), { code: 'INVALID_CHECKED_ON' });
  assert.throws(() => 연락처저장({ dir: p.dir, id: 'SHIFT-A2', checkedOn: '2026-12-16', now: 지금 }), { code: 'INVALID_CHECKED_ON' });
  assert.equal(연락처저장({ dir: p.dir, id: 'SHIFT-A2', checkedOn: '2026-12-15', now: 지금 }).checkedOn, '2026-12-15');
  assert.throws(() => 연락처저장({ dir: p.dir, id: 'SHIFT-A3', channel: 'none', noneReason: '공개 창구 없음' }), { code: 'INVALID_CHECKED_ON' });
  assert.throws(() => 연락처저장({ dir: p.dir, id: 'SHIFT-A3', channel: 'none', noneReason: '공개 창구 없음', checkedOn: '2026-12-14' }), { code: 'INVALID_SOURCE' });
  assert.equal(연락처저장({ dir: p.dir, id: 'SHIFT-A3', channel: 'none', noneReason: '공개 창구 없음', checkedOn: '2026-12-14', sourceNote: '누리집 전체를 봄' }).channel, 'none');
  // 확인일이 앞날인 연락처는 자동 첫 연락에 쓰지 않는다
  assert.equal(첫.연락처문제({ channel: 'mail', to: 'edu@a.example.org', confirmed: true, checkedOn: '2026-12-20', lang: 'ko', orgEpoch: 1 }, { orgEpoch: 1 }, { now: 지금, 확인일보기: true }), 'CONTACT_CHECKED_FUTURE');
});

test('GB9 지연 안내는 제목에 실패라는 말이 섞여도 반송이 아니다', () => {
  assert.equal(반송제목인가('Delivery delayed: temporary failure'), false);
  assert.equal(반송제목인가('Warning: message delayed'), false);
  assert.equal(반송제목인가('Delivery Status Notification (Failure)'), true);
  assert.equal(반송제목인가('Undelivered Mail Returned to Sender'), true);
  assert.equal(반송제목인가('메일 전송 실패 안내'), true);
});

test('GB10 고쳐 쓴 글이 앞 글과 같아도 새 차례로 다시 올린다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a] = 항목들(p);
  결정(p, a, 'reject', { feedback: '그대로 두되 한 번 더 보여 주세요' });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  const r = await 돌리기(p, { now: 지금 + 일, 고쳐쓰기: async (o) => ({ subject: o.앞제목, body: o.앞본문 }) });
  assert.deepEqual(r.묶음.고쳐씀, [{ id: 아이디(a), stage: 'initial' }]);
  const 새 = 항목들(p).find((x) => x.refId === a.refId && x.token !== a.token);
  assert.equal(카드(p, 새).gen, 2);
  assert.notEqual(새.fingerprint, a.fingerprint);
});

test('GB11 고쳐 쓰는 팔로업도 앞 메일이 반송됐으면 다시 쓰지 않고 멈춘다', async (t) => {
  const p = await 첫연락보낸판(t);
  await 돌리기(p, { now: 지금 + 5 * 일, ...조용한조회 });
  const a = 항목들(p).find((x) => x.refId.includes('/SHIFT-A1/followup1/'));
  결정(p, a, 'reject', { feedback: '더 짧게', at: 지금 + 5 * 일 });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 5 * 일 + 분 });
  assert.equal(카드(p, a).state, 'revise');
  const r = await 돌리기(p, { now: 지금 + 6 * 일, 회신조회: 조용한조회.회신조회, 반송찾기: async ({ to }) => ({ ok: true, bounced: to === 주소('SHIFT-A1') }) });
  assert.ok(r.묶음.못세움.some((x) => x.id === 'SHIFT-A1' && x.code === 'BOUNCED'));
  assert.equal(카드(p, a).state, 'blocked');
  assert.equal(첫.기록읽기(p.dir).stops['SHIFT-A1'].reason, 'bounced');
});

test('GB12 보내는 중으로 남은 카드는 이어받은 회차가 아니어도 나갔을 수 있는 것으로 보고, 막히면 확인 필요로 둔다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const a = 항목들(p).find((x) => 아이디(x) === 'SHIFT-A1');
  결정(p, a, 'approve');
  기록고침(p, (기록) => { const c = 기록.cards[a.refId]; c.state = 'sending'; c.sendingAt = new Date(지금).toISOString(); });
  연락처저장({ dir: p.dir, id: 'SHIFT-A1', personal: true });
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.deepEqual(r.결정.확인필요, ['SHIFT-A1']);
  assert.equal(카드(p, a).state, 'needs_reconciliation');
  assert.equal(p.작업실.호출.length, 0);
});

test('GB13 비공개 카드 기록이 버스와 맞지 않으면 보내지 않고 그 카드를 닫아 자리를 푼다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const a = 항목들(p).find((x) => 아이디(x) === 'SHIFT-A1');
  결정(p, a, 'approve');
  기록고침(p, (기록) => { 기록.cards[a.refId].body += '\n덧붙임'; });
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.deepEqual(r.결정.막힘, [{ id: 'SHIFT-A1', code: 'CARD_MISMATCH' }]);
  assert.equal(p.작업실.호출.length, 0);
  assert.equal(카드(p, a).state, 'blocked');
  assert.equal(항목(p, a.token).status, 'failed');
});

test('GB14 끊겼다가 다시 만드는 묶음도 오늘 이미 세운 팔로업 카드를 세어 하루 10장을 넘기지 않는다', async (t) => {
  const p = await 첫연락보낸판(t);
  기록고침(p, (기록) => {
    for (let i = 0; i < 10; i++) 기록.cards[`가짜/${i}`] = { refId: `가짜/${i}`, id: `가짜-${i}`, stage: 'followup1', state: 'skipped', batch: '2026-12-20' };
  });
  const r = await 돌리기(p, { now: 지금 + 5 * 일, ...조용한조회 });
  assert.deepEqual(r.묶음.팔로업, []);
});

test('GB18 · GA6 아침 점검: 하루 넘게 보내는 중인 카드와 승인했지만 하루 넘게 못 나간 카드를 확인 필요와 따로 알린다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a, b] = 항목들(p);
  기록고침(p, (기록) => { const c = 기록.cards[a.refId]; c.state = 'sending'; c.sendingAt = new Date(지금 - 2 * 일).toISOString(); });
  결정(p, b, 'approve');
  버스고침(p, (s) => { s.items[b.token].decidedAt = new Date(지금 - 2 * 일).toISOString(); s.items[b.token].lastError = 'signature'; });
  const r = 첫.아침점검줄({ dir: p.dir, env: p.액션환경, 상태파일: p.액션상태파일, 지금 });
  const ids = r.이벤트들.map((x) => x.id);
  assert.ok(ids.includes('sales-outreach-sending'));
  assert.ok(!ids.includes('sales-outreach-reconcile'));
  const 못 = r.이벤트들.find((x) => x.id === 'sales-outreach-unsent');
  assert.match(못.title, /1건/);
  assert.match(못.detail, /signature/);
});

// ── 카본 두 번째 묶음 회귀 시험 ──────────────────────────────────────────────
test('CB1 연락처 저장: 양식으로 적어 둔 언어와 창구는 메일로 바꿔도 잇고, 기관을 바꾸면 옛 기관의 칸을 새 기관에 섞지 않는다', (t) => {
  const p = 판(t);
  연락처저장({ dir: p.dir, id: 'SHIFT-A1', channel: 'form', formUrl: 'https://shift-a1.example.org/form', checkedOn: '2026-12-14', sourceNote: '문의 메뉴', lang: 'mn', window: '몽골 지사' });
  const 메일 = 연락처저장({ dir: p.dir, id: 'SHIFT-A1', to: 'edu@shift-a1.example.org', confirmed: true, sourceUrl: 'https://shift-a1.example.org/contact', checkedOn: '2026-12-14' });
  assert.equal(메일.channel, 'mail');
  assert.equal(메일.lang, 'mn');
  assert.equal(메일.window, '몽골 지사');
  assert.equal(첫.연락처문제(메일, 원장읽기({ dir: p.dir }).entries['SHIFT-A1']), 'CONTACT_LANG');
  연락처저장({ dir: p.dir, id: 'SHIFT-A2', channel: 'form', formUrl: 'https://shift-a2.example.org/form', checkedOn: '2026-12-14', sourceNote: '문의 메뉴', lang: 'mn', window: '옛 창구', orgDisplay: '옛 이름' });
  const 새 = 연락처저장({ dir: p.dir, id: 'SHIFT-A2', org: '새 기관', allowOrgChange: true, channel: 'none', noneReason: '공개 창구 없음', checkedOn: '2026-12-14', sourceNote: '새 기관 누리집' });
  assert.equal(새.org, '새 기관');
  assert.equal(새.lang, undefined);
  assert.equal(새.window, '');
  assert.equal(새.orgDisplay, '');
  assert.equal(새.sourceNote, '새 기관 누리집');
});

test('카본 끝판 B 연락처 저장: 양식에서 메일로 바꾸거나 받는 주소를 바꾸면 옛 확인일과 출처를 새 주소에 잇지 않고, 메일 연락처도 출처 메모를 둔다(12-15)', (t) => {
  const p = 판(t);
  const 항목 = () => 원장읽기({ dir: p.dir }).entries['SHIFT-A1'];
  // 양식(확인일 · 출처 있음) → 메일: 확인함만 주고 확인일 · 출처를 주지 않으면 확인 기록이 비어 보내기 자격에 걸린다
  연락처저장({ dir: p.dir, id: 'SHIFT-A1', channel: 'form', formUrl: 'https://shift-a1.example.org/form', checkedOn: '2026-12-14', sourceUrl: 'https://shift-a1.example.org/notice' });
  const 메일 = 연락처저장({ dir: p.dir, id: 'SHIFT-A1', to: 'edu@shift-a1.example.org', confirmed: true });
  assert.equal(메일.checkedOn, undefined);
  assert.equal(메일.sourceUrl, '');
  assert.equal(첫.연락처문제(메일, 항목()), 'CONTACT_UNCHECKED');
  // 같은 주소에 확인일과 출처 메모를 적으면 쓸 수 있고, 다른 칸만 고쳐도 확인 기록은 남는다
  const 확인 = 연락처저장({ dir: p.dir, id: 'SHIFT-A1', checkedOn: '2026-12-15', sourceNote: '기관 요람 확인', now: 지금 });
  assert.equal(확인.sourceNote, '기관 요람 확인');
  assert.equal(첫.연락처문제(확인, 항목(), { now: 지금, 확인일보기: true }), '');
  const 이름 = 연락처저장({ dir: p.dir, id: 'SHIFT-A1', contactName: '교육 담당' });
  assert.equal(이름.checkedOn, '2026-12-15');
  assert.equal(이름.sourceNote, '기관 요람 확인');
  // 메일 → 다른 주소: 확인함을 다시 줘도 옛 주소의 확인일 · 출처 메모는 새 주소의 것이 아니다
  const 새주소 = 연락처저장({ dir: p.dir, id: 'SHIFT-A1', to: 'hrd@shift-a1.example.org', confirmed: true });
  assert.equal(새주소.checkedOn, undefined);
  assert.equal(새주소.sourceNote, undefined);
  assert.equal(첫.연락처문제(새주소, 항목()), 'CONTACT_UNCHECKED');
  // 주소를 바꾸며 이번에 확인일과 출처를 함께 주면 그 값으로 선다
  const 함께 = 연락처저장({ dir: p.dir, id: 'SHIFT-A1', to: 'edu2@shift-a1.example.org', confirmed: true, checkedOn: '2026-12-15', sourceUrl: 'https://shift-a1.example.org/contact', now: 지금 });
  assert.equal(함께.checkedOn, '2026-12-15');
  assert.equal(함께.sourceUrl, 'https://shift-a1.example.org/contact');
  assert.equal(첫.연락처문제(함께, 항목(), { now: 지금, 확인일보기: true }), '');
});

test('CB3 미리보기의 팔로업 후보도 답이 온 곳과 카드가 열린 곳을 빼고 고른다', async (t) => {
  const p = await 첫연락보낸판(t);
  원장갱신({ dir: p.dir }, (원장) => { 원장.entries['LIST-b1bbbbbb'] = { ...원장.entries['LIST-b1bbbbbb'], status: '답 옴', repliedAt: new Date(지금 + 2 * 일).toISOString() }; });
  const 미리 = (now) => 첫.첫연락회차({ dir: p.dir, 실행: false, env: p.액션환경, now, 대상들: p.대상들, 액션상태파일: p.액션상태파일, 액션환경: p.액션환경 });
  assert.deepEqual((await 미리(지금 + 5 * 일)).팔로업후보.map((x) => x.id).sort(), ['LIST-a1aaaaaa', 'SHIFT-A1', 'SHIFT-B1']);
  await 돌리기(p, { now: 지금 + 5 * 일, ...조용한조회 });
  assert.deepEqual((await 미리(지금 + 5 * 일 + 분)).팔로업후보, []);
});

test('CB4 반송 조회는 보낸 때보다 조금 앞서 온 즉시 반송도 본다', async () => {
  const since = Date.parse('2026-12-15T01:00:00Z');
  const 머리 = { id: 'm1', threadId: 't1', internalDate: String(since - 60_000), payload: { headers: [{ name: 'Subject', value: 'Delivery Status Notification (Failure)' }] } };
  const 가짜읽기 = async (url, init) => {
    if (init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) };
    const u = new URL(url);
    if (u.pathname.endsWith('/messages')) return { ok: true, json: async () => ({ messages: [{ id: 'm1' }] }) };
    return { ok: true, json: async () => 머리 };
  };
  const r = await 반송조회({ accounts: [{ email: 'reader@example.net', refreshToken: 'rt', clientId: 'cid' }], to: 'edu@shift-a1.example.org', since, fetchImpl: 가짜읽기, now: since + 분 });
  assert.equal(r.ok, true);
  assert.equal(r.bounced, true);
});

// ── 12-14 코드 검수 두 번째 묶음(outreach-code-1214-r2) GPT 회귀 시험 ─────────────────
test('GPT 다시 2 카드를 세운 뒤 옛 Gmail 흐름이 같은 곳의 첫 연락 초안을 만들었으면 보내지 않는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const a = 항목들(p).find((x) => 아이디(x) === 'SHIFT-A1');
  결정(p, a, 'approve');
  원장갱신({ dir: p.dir }, (원장) => {
    const e = 원장.entries['SHIFT-A1'] || {};
    원장.entries['SHIFT-A1'] = { ...e, drafts: { ...(e.drafts || {}), initial: { status: 'uploading', uploadToken: 'u-1', at: new Date(지금).toISOString() } } };
  });
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.deepEqual(r.결정.막힘, [{ id: 'SHIFT-A1', code: 'OLD_DRAFT' }]);
  assert.equal(p.작업실.호출.length, 0);
  assert.equal(카드(p, a).state, 'blocked');
});

test('GPT 다시 3 팔로업을 세울 때 답장과 다른 길로 보낸 메일이 함께 보이면 남은 팔로업을 멈춘다', async (t) => {
  const p = await 첫연락보낸판(t);
  const 뒤 = new Date(지금 + 2 * 일).toISOString();
  const 회신조회 = async ({ targets }) => ({
    results: { [targets[0].id]: targets[0].id === 'SHIFT-A1' ? { sent: [{ stage: null, date: 뒤 }], replies: [{ date: 뒤 }] } : { sent: [], replies: [] } },
    errors: [], accountStatus: { 'reader@example.net': { ok: true, truncated: false } },
  });
  const r = await 돌리기(p, { now: 지금 + 5 * 일, 회신조회, 반송찾기: 조용한조회.반송찾기 });
  assert.ok(r.묶음.못세움.some((x) => x.id === 'SHIFT-A1' && x.code === 'REPLIED'));
  assert.ok(!r.묶음.못세움.some((x) => x.id === 'SHIFT-A1' && x.code === 'OTHER_CHANNEL_SENT'));
  assert.equal(첫.기록읽기(p.dir).stops['SHIFT-A1'].reason, 'replied');
});

test('GPT 다시 4 · Q16 반송 제목: 영구 실패는 경고 머리가 붙어도 반송이고, 다시 보내는 중인 임시 실패는 반송이 아니다', () => {
  assert.equal(반송제목인가('Warning: Permanent delivery failure'), true);
  assert.equal(반송제목인가('Temporary delivery failure - will retry'), false);
  assert.equal(반송제목인가('Delivery Status Notification (Delay)'), false);
  assert.equal(반송제목인가('Mail delivery failed: returning message to sender'), true);
  assert.equal(반송제목인가('Undeliverable: [SYNK] 교육 제안'), true);
  assert.equal(반송제목인가('Address not found'), true);
  assert.equal(반송제목인가('메일 전송 지연 안내'), false);
  assert.equal(반송제목인가('메일 반송 안내'), true);
});

test('GPT 다시 5 아침 점검: 보내는 중이거나 나갔는지 모르는 카드는 「나가지 않은 카드」로 두 번 세지 않고, 그 줄은 마지막 까닭만 담담히 알린다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a, b] = 항목들(p);
  for (const it of [a, b]) 결정(p, it, 'approve');
  버스고침(p, (s) => { for (const it of [a, b]) { s.items[it.token].decidedAt = new Date(지금 - 2 * 일).toISOString(); s.items[it.token].lastError = 'busy'; } });
  기록고침(p, (기록) => { const c = 기록.cards[a.refId]; c.state = 'sending'; c.maybeSent = true; c.sendingAt = new Date(지금 - 2 * 일).toISOString(); });
  const r = 첫.아침점검줄({ dir: p.dir, env: p.액션환경, 상태파일: p.액션상태파일, 지금 });
  const 못 = r.이벤트들.find((x) => x.id === 'sales-outreach-unsent');
  assert.match(못.title, /나가지 않은 첫 연락 1건/);
  assert.match(못.detail, /마지막 까닭: busy/);
  assert.doesNotMatch(못.detail, /받지 않고/);
  assert.ok(r.이벤트들.some((x) => x.id === 'sales-outreach-sending'));
});

test('GPT 다시 Q10 어느 기관의 연락처인지 적혀 있지 않으면 쓰지 않고, 고쳐 쓰는 카드도 대상 목록의 기관이 바뀌었으면 닫는다', async (t) => {
  const 좋은 = { channel: 'mail', to: 'edu@a.example.org', confirmed: true, checkedOn: '2026-12-14', lang: 'ko', orgEpoch: 1 };
  const 대상하나 = { id: 'SHIFT-A1', org: '가상기관' };
  assert.equal(첫.연락처문제(좋은, {}, { target: 대상하나 }), 'CONTACT_ORG_UNKNOWN');
  assert.equal(첫.연락처문제({ ...좋은, org: '가상기관' }, {}, { target: 대상하나 }), '');
  assert.equal(첫.연락처문제(좋은, { org: '가상기관' }, { target: 대상하나 }), '');
  assert.equal(첫.연락처문제({ ...좋은, org: '다른기관' }, {}, { target: 대상하나 }), 'TARGET_ORG_CHANGED');
  const p = 판(t);
  await 돌리기(p);
  const a = 항목들(p).find((x) => 아이디(x) === 'SHIFT-A1');
  결정(p, a, 'reject', { feedback: '더 짧게' });
  await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.equal(카드(p, a).state, 'revise');
  기록고침(p, (기록) => { 기록.cards[a.refId].org = '예전 이름'; });
  const r = await 돌리기(p, { now: 지금 + 일 });
  assert.ok(r.묶음.못세움.some((x) => x.id === 'SHIFT-A1' && x.code === 'TARGET_ORG_CHANGED'));
  assert.equal(카드(p, a).state, 'blocked');
});

test('GPT 다시 Q11 보내기 직전 마지막 확인은 원장 잠금을 쥔 채 하고, 같은 잠금 안에서 보내는 중을 적는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const a = 항목들(p).find((x) => 아이디(x) === 'SHIFT-A1');
  결정(p, a, 'approve');
  const 대상하나 = p.대상들.find((x) => x.id === 'SHIFT-A1');
  const 기관 = 대상하나.org;
  const 본때 = [];
  Object.defineProperty(대상하나, 'org', { configurable: true, enumerable: true, get() {
    const 잠금 = OS잠금(경로들(p.dir).잠금, { 기다림ms: 0 });
    본때.push(Boolean(잠금.busy));
    if (!잠금.busy) 잠금.풀기();
    return 기관;
  } });
  let 보낼때 = null;
  p.작업실.답 = () => { 보낼때 = { 본때: 본때.slice(), 상태: 카드(p, a).state }; return { ok: true, outcome: 'sent', code: 'sent' }; };
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.deepEqual(r.결정.보냄, [{ id: 'SHIFT-A1', stage: 'initial' }]);
  assert.equal(보낼때.본때.at(-1), true, '마지막 확인은 원장 잠금 안에서 했다');
  assert.ok(보낼때.본때.includes(false), '앞선 확인은 잠금 밖에서 했다');
  assert.equal(보낼때.상태, 'sending');
});

test('GPT 다시 Q13 출처 주소의 길에 %40으로 적힌 메일 주소도 가린다', () => {
  const 곳 = 대상('SHIFT-A1', 'SHIFT', '교육회사·HRD');
  const contact = { to: 'edu@shift-a1.example.org', window: '교육 담당', sourceUrl: 'https://shift-a1.example.org/staff/team%40shift-a1.example.org', checkedOn: '2026-12-14' };
  const 글 = 첫.글짓기({ target: 곳, contact, profile: { 강사이름: '시험강사', 직함: 'SYNK 대표' }, stage: 'initial', 글틀: 첫.글틀읽기() });
  const 상세 = 첫.카드글({ target: 곳, contact, card: { ...글, to: contact.to, stage: 'initial', category: 첫.갈래(곳), batch: '2026-12-15' } });
  assert.ok(!/team(%40|@)/i.test(상세), '출처 길의 메일 주소를 가린다');
  assert.match(상세, /메일 주소 가림/);
  assert.deepEqual(첫.상세편지(상세), { subject: 글.subject, body: 글.body });
});

// ── 12-14 코드 검수 세 번째 묶음(outreach-code-1214-r3) GPT 회귀 시험 ─────────────────
test('GPT 다시 r3 GA1 · GA2 첫 연락도 보내기 직전에 등록 주소와 최근 30일 안에 주고받은 메일을 보고, 있으면 보내지 않는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a, b] = 항목들(p);
  결정(p, a, 'approve'); 결정(p, b, 'approve');
  const 본 = [];
  const 주고받음조회 = async ({ target, contact, sinceDays }) => {
    본.push({ id: target.id, to: contact.to, sinceDays });
    return { ok: true, exchanged: target.id === 아이디(a), errors: [], accountStatus: { 'reader@example.net': { ok: true, truncated: false } } };
  };
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분, 주고받음조회 });
  assert.deepEqual(r.결정.막힘, [{ id: 아이디(a), code: 'MAIL_EXCHANGED' }]);
  assert.equal(카드(p, a).state, 'blocked');
  assert.equal(첫.기록읽기(p.dir).stops[아이디(a)].code, 'MAIL_EXCHANGED');
  assert.equal(카드(p, b).state, 'sent');
  assert.equal(p.작업실.호출.length, 1);
  assert.equal(p.작업실.호출[0].body.to, 주소(아이디(b)));
  assert.deepEqual(본.map((x) => [x.id, x.to, x.sinceDays]).sort(), [[아이디(a), 주소(아이디(a)), 30], [아이디(b), 주소(아이디(b)), 30]].sort());
});

test('GPT 다시 r3 GA1 · GA2 첫 연락 직전 조회를 다 읽지 못하면 미루고, 나갔을 수도 있는 카드를 다시 부를 때는 조회하지 않는다', async (t) => {
  const p = 판(t);
  await 돌리기(p);
  const [a] = 항목들(p);
  결정(p, a, 'approve');
  const 실패 = async () => ({ ok: false, exchanged: false, errors: [{ account: 'reader@example.net', code: 'HTTP_500' }], accountStatus: { 'reader@example.net': { ok: false, truncated: false, error: 'HTTP_500' } } });
  const r = await 돌리기(p, { 명령: '첫연락결정', now: 지금 + 분, 주고받음조회: 실패 });
  assert.deepEqual(r.결정.미룸, [{ id: 아이디(a), code: 'MAIL_READ_FAILED' }]);
  assert.equal(p.작업실.호출.length, 0);
  assert.equal(카드(p, a).state, 'open');
  // 응답이 오지 않은 카드는 다시 부를 때 주고받음 조회 없이 같은 열쇠로만 부른다(우리 중계 메일이 보낸 편지함에 있어도 막지 않게)
  const q = 판(t);
  await 돌리기(q);
  const [c] = 항목들(q);
  결정(q, c, 'approve');
  q.작업실.답 = () => Object.assign(new Error('fetch failed'), {});
  await 돌리기(q, { 명령: '첫연락결정', now: 지금 + 분 });
  assert.equal(카드(q, c).maybeSent, true);
  q.작업실.답 = () => ({ ok: true, outcome: 'sent', code: 'duplicate', sentAt: new Date(지금 + 분).toISOString() });
  await 돌리기(q, { 명령: '첫연락결정', now: 지금 + 62 * 분, 주고받음조회: 부르면안됨('주고받음 조회') });
  assert.equal(카드(q, c).state, 'sent');
  assert.equal(q.작업실.호출.length, 2);
  assert.equal(q.작업실.호출[0].body.key, q.작업실.호출[1].body.key);
});

test('GPT 다시 r3 GA1 · GA2 주고받음 조회는 등록 주소만 보고 보낸 편지와 받은 편지를 첫 쪽씩 읽으며, 계정 하나라도 못 읽으면 ok가 아니다', async () => {
  const now = Date.parse('2026-12-15T01:00:00Z');
  const after = Math.floor((now - 30 * 일) / 1000);
  const 물음 = [];
  const 가짜 = (있음) => async (url, init) => {
    if (init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) };
    const u = new URL(url);
    물음.push(u.searchParams.get('q'));
    return { ok: true, json: async () => (있음(u.searchParams.get('q')) ? { messages: [{ id: 'm1' }], nextPageToken: 'next' } : {}) };
  };
  const target = { id: 'SHIFT-A1', domains: ['shift-a1.example.org'] };
  const contact = { to: 'edu@shift-a1.example.org', domains: ['shift-a1.example.org'] };
  const 계정 = [{ email: 'reader@example.net', refreshToken: 'rt', clientId: 'cid' }];
  const 없음 = await 주고받음조회({ accounts: 계정, target, contact, now, fetchImpl: 가짜(() => false) });
  assert.deepEqual([없음.ok, 없음.exchanged], [true, false]);
  assert.deepEqual(물음, [`in:sent after:${after} {to:(edu@shift-a1.example.org) cc:(edu@shift-a1.example.org) bcc:(edu@shift-a1.example.org)}`, `from:(edu@shift-a1.example.org) after:${after} -in:sent -in:drafts -in:spam -in:trash`]);
  물음.length = 0;
  const 받음 = await 주고받음조회({ accounts: 계정, target, contact, now, fetchImpl: 가짜((q) => q.startsWith('from:')) });
  assert.deepEqual([받음.ok, 받음.exchanged], [true, true]);
  assert.equal(물음.length, 2, '다음 쪽이 있어도 첫 쪽만 읽는다');
  const 보냄 = await 주고받음조회({ accounts: 계정, target, contact, now, fetchImpl: 가짜((q) => q.startsWith('in:sent')) });
  assert.equal(보냄.exchanged, true);
  // 계정 하나의 토큰이 실패하면 ok가 아니고, 연락처 주소가 없으면 읽지 않고 ok가 아니다
  const 반쯤 = async (url, init) => {
    if (init?.method === 'POST') return String(init.body || '').includes('rt2') ? { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) } : { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) };
    return { ok: true, json: async () => ({}) };
  };
  const 실패 = await 주고받음조회({ accounts: [...계정, { email: 'reader2@example.net', refreshToken: 'rt2', clientId: 'cid' }], target, contact, now, fetchImpl: 반쯤 });
  assert.equal(실패.ok, false);
  assert.equal(실패.accountStatus['reader2@example.net'].ok, false);
  assert.equal(실패.accountStatus['reader@example.net'].ok, true);
  const 주소없음 = await 주고받음조회({ accounts: 계정, target, contact: { domains: ['shift-a1.example.org'] }, now, fetchImpl: 부르면안됨('메일 읽기') });
  assert.deepEqual([주소없음.ok, 주소없음.errors[0].code], [false, 'NO_ADDRESS']);
});

// 12-16 유호님 「이것도 전부 옮겨」: 다시 쓰기의 카본은 웹 카본이 먼저 받는다(웹이 던지면 제미나이구독호출.js가 agy로 한 번 넘긴다). 진짜 웹 · agy는 부르지 않는다.
test('기본고쳐쓰기는 카본을 웹 카본이 먼저 받게(웹먼저, 같은 스키마) 부르고, 답은 예전처럼 subject · body로 읽는다(12-16)', async (t) => {
  const 구독 = require('../tools/lib/제미나이구독호출.js');
  const 받은 = [];
  t.mock.method(구독, '부르기', async (o) => { 받은.push(o); return { text: JSON.stringify({ subject: '고친 제목', body: '고친 본문' }), route: 'gemini-web', 통로: '웹' }; });
  const v = await 첫.기본고쳐쓰기({ 앞제목: '앞 제목', 앞본문: '앞 본문', 고칠점: '더 짧게', 갈래말: '교육', 단계말: '첫 연락', 링크: 'https://synk.example.org/x', 서명: '시험 서명' });
  assert.deepEqual(v, { subject: '고친 제목', body: '고친 본문' });
  assert.equal(받은.length, 1);
  const [o] = 받은;
  assert.deepEqual([o.model, o.thinking, o.역할, o.timeoutMs, o.웹먼저], ['gemini-4-carbon', 'high', '기본', 6 * 60_000, true]);
  assert.deepEqual(o.schema.required, ['subject', 'body'], '웹에도 같은 스키마를 넘긴다');
  assert.match(o.prompt, /고칠 점: 더 짧게/);
});
