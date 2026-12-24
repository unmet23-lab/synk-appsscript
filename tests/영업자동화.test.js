'use strict';
// 영업 자동화(트랙 3, tools/영업자동화/) — 설계 docs/설계_자동화_3대파이프라인_20261206.md 5절(CA2 · CA4 · CA6 · CA7 · CA9 · CA12)
//   + 교차 검수(GPT GA1~GA9 · GB1~GB10, Claude CA1~CA8 · CB1~CB6) 회귀 시험.
//   실제 Gmail · 텔레그램에는 보내지 않는다(가짜 fetchImpl · 가짜 자격 보관소). 보관 폴더 · 액션 state는 OS 임시 폴더에 둔다.
//   주소는 모두 RFC 2606 예시 도메인(example.org · example.net · example.com과 그 하위)만 쓴다(CA8).
//   살아 있는 docs/영업_명단.md는 불변 구조만 보고, 상태 전이 · 명단 갱신은 아래 픽스처 명단으로 본다(CA6).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const PKG = path.join(ROOT, 'tools', '영업자동화');
const 불러오기 = (이름) => import(pathToFileURL(path.join(PKG, 'lib', 이름)).href).then((m) => m);
const 액션 = require('../tools/lib/텔레그램액션.js');

const 나 = 9990001; // 가짜 chat_id — 운영 대상은 시험에 적지 않는다
const 봇토큰 = `123456789:${'A'.repeat(32)}`;
const 운영토큰 = `444444444:${'P'.repeat(32)}`;
const 앱 = { id: '111111111111-abcdefg.apps.googleusercontent.com', secret: '' };
const 일 = 86_400_000;
// 무료 메일 도메인은 이름만 둔다(주소는 시험 안에서 조립 — 실제 개인 주소가 아니다)
const 무료 = 'gmail.com', 포털 = 'naver.com';

function 임시폴더(t, 머리 = 'synk-sales-') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 머리));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }));
  return d;
}

function 가짜보관소(처음 = {}) {
  const m = new Map(Object.entries(처음));
  return { 칸: m, 읽기: (n) => (m.has(n) ? JSON.parse(JSON.stringify(m.get(n))) : null), 쓰기: (n, v) => m.set(n, JSON.parse(JSON.stringify(v))), 지우기: (n) => m.delete(n) };
}
const COMPOSE = 'https://www.googleapis.com/auth/gmail.compose';
// GA4: 시험 성공 자격도 실제처럼 gmail.compose 스코프를 갖는다(가짜 Gmail은 compose 없는 자격의 초안 요청을 403으로 거절한다)
//   GA1: 초안 자격의 refresh token은 rt-draft-<주소>(가짜 Gmail이 gmail.compose 접근 토큰으로 바꾼다), 읽기 계정은 rt-<주소>(gmail.readonly)
const 초안자격 = (email, scope = `openid email ${COMPOSE}`) => ({ 'SYNK/SALES/gmail-draft-account': { schema: 'synk-sales-draft-account/v1', email, refreshToken: `rt-draft-${email}`, client: 앱, scope } });
const READONLY = 'https://www.googleapis.com/auth/gmail.readonly';

const 응답 = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data });

/**
 * 가짜 Gmail + 텔레그램.
 *   메일함: { [email]: { sent: [{ id, to, subject, t, threadId }], inbox: [{ id, from, subject, t, threadId, auto }] } }
 *   상태.토큰실패가 참이면 토큰 교환이 401로 실패한다. 상태.끝없는쪽이 참이면 검색마다 nextPageToken을 준다(GB12).
 *   자격: 자격 보관소(가짜보관소)를 주면 그 임시보관함 자격의 주인 · gmail.compose 스코프가 맞는 토큰만 초안을 만들 수 있다(아니면 403, GA4).
 */
function 가짜망({ 메일함 = {}, 초안 = () => 응답(200, { id: `r-${Math.random().toString(36).slice(2, 8)}`, message: { id: 'm-draft' } }), 자격 = null } = {}) {
  const 호출 = [];
  const 상태 = { 토큰실패: false, 끝없는쪽: false, 쪽크기: null, 스코프거절: [] };
  const 토큰주인 = new Map(); // access token → { 주인, scope }
  let 다음메시지 = 50000;
  const 낱말맞음 = (주소, 낱말들) => 낱말들.some((w) => { const a = 주소.toLowerCase(); return w.includes('@') ? a === w : a.split('@')[1] === w || a.endsWith(`.${w}`); });
  const 묶음풀기 = (q, 키) => (new RegExp(`${키}:\\(([^)]*)\\)`).exec(q)?.[1] || '').split(' OR ').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const 꺾쇠 = (v) => /<([^>]+)>/.exec(v)?.[1] || v;
  // GA3 · CA7: 받은 메일 라벨 — draft면 DRAFT, archived면 INBOX 없음(보관), 아니면 INBOX
  const 받은라벨 = (m) => (m.draft ? ['DRAFT'] : m.archived ? [] : ['INBOX']);
  const 머리만들기 = (m, 보낸, 주인) => (보낸
    ? [{ name: 'From', value: 주인 }, { name: 'To', value: m.to }, ...(m.cc ? [{ name: 'Cc', value: m.cc }] : []), { name: 'Subject', value: m.subject || '' }]
    : [{ name: 'From', value: m.from }, { name: 'To', value: 주인 }, { name: 'Subject', value: m.subject || '' }, ...(m.auto ? [{ name: 'Auto-Submitted', value: m.auto }] : [])]);
  // GA3: 요청의 metadataHeaders에 적은 머리만 돌려준다(대소문자 무시)
  const 머리거르기 = (headers, u) => { const 원함 = new Set(new URL(u).searchParams.getAll('metadataHeaders').map((h) => h.toLowerCase())); return headers.filter((h) => 원함.has(h.name.toLowerCase())); };
  // GA7: 실제 Gmail처럼 fields를 지정하면 거기 적은 칸만 준다 — labelIds를 적지 않았으면 labelIds를 돌려주지 않는다
  const 라벨줌 = (u) => { const f = new URL(u).searchParams.get('fields'); return f == null || /\blabelIds\b/.test(f); };
  const 스코프거절 = (u, 필요) => { 상태.스코프거절.push({ url: u, 필요 }); return 응답(403, { error: { code: 403, message: 'Request had insufficient authentication scopes.' } }); };
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    assert.equal(init.redirect, 'error', `redirect: error가 아니다 — ${u}`);
    호출.push({ url: u, method: init.method || 'GET', body: init.body });
    if (u.startsWith('https://api.telegram.org/')) {
      const method = u.split('/').pop();
      if (method.startsWith('send')) return 응답(200, { ok: true, result: { message_id: 다음메시지++ } });
      return 응답(200, { ok: true, result: true });
    }
    if (u === 'https://oauth2.googleapis.com/token') {
      if (상태.토큰실패) return 응답(401, { error: 'invalid_grant' });
      const p = new URLSearchParams(String(init.body));
      const rt = String(p.get('refresh_token'));
      // GA1: rt-draft-<주소>는 임시보관함 자격(gmail.compose, 자격 보관소가 있으면 그 scope), rt-<주소>는 읽기 계정(gmail.readonly)
      const 초안토큰 = rt.startsWith('rt-draft-');
      const 주인 = rt.replace(/^rt-(?:draft-)?/, '');
      const 저장 = 초안토큰 && 자격 ? 자격.읽기('SYNK/SALES/gmail-draft-account') : null;
      const scope = 초안토큰 ? String(저장?.refreshToken === rt ? 저장.scope : COMPOSE) : READONLY;
      const at = `at-${토큰주인.size + 1}`;
      토큰주인.set(at, { 주인, scope: scope.split(/\s+/) });
      return 응답(200, { access_token: at, token_type: 'Bearer', scope });
    }
    const 토큰 = 토큰주인.get(String(init.headers?.authorization || '').replace(/^Bearer /, '')) || { 주인: undefined, scope: [] };
    const 주인 = 토큰.주인;
    if (u === 'https://gmail.googleapis.com/gmail/v1/users/me/drafts') {
      assert.equal(init.method, 'POST');
      // GA1: 실제 요청에 쓰인 접근 토큰의 스코프가 gmail.compose여야 초안을 만든다
      if (!토큰.scope.includes(COMPOSE)) return 스코프거절(u, COMPOSE);
      if (자격) {
        const c = 자격.읽기('SYNK/SALES/gmail-draft-account');
        if (!c || c.email !== 주인 || !String(c.scope || '').split(/\s+/).includes(COMPOSE)) return 응답(403, { error: { code: 403, message: 'Request had insufficient authentication scopes.' } });
      }
      return 초안(JSON.parse(init.body), 주인);
    }
    // GA1: 읽기(목록 · 머리 · 스레드)는 gmail.readonly 토큰만
    if (/^https:\/\/gmail\.googleapis\.com\/gmail\/v1\/users\/me\/(?:messages|threads)/.test(u) && !토큰.scope.includes(READONLY)) return 스코프거절(u, READONLY);
    const 함 = 메일함[주인] || { sent: [], inbox: [] };
    if (/^https:\/\/gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\?/.test(u)) {
      const sp = new URL(u).searchParams;
      const q = sp.get('q');
      const after = Number(/after:(\d+)/.exec(q)?.[1] || 0);
      let 결과;
      // GA5: 받는 사람이 여럿이면(To: a, b) 두 번째 수신자까지 모두 대조한다
      if (/^in:sent /.test(q)) 결과 = 함.sent.filter((m) => m.t / 1000 >= after && String(m.to).split(',').some((x) => 낱말맞음(꺾쇠(x.trim()), 묶음풀기(q, 'to'))));
      else {
        // CA2: from: 검색은 실제 Gmail처럼 -in:sent가 없으면 보낸 편지도, -in:drafts가 없으면 초안도 섞여 나온다
        const 낱말 = 묶음풀기(q, 'from');
        결과 = [
          ...함.inbox.filter((m) => m.t / 1000 >= after && 낱말맞음(꺾쇠(m.from), 낱말) && !(m.draft && /-in:drafts/.test(q))),
          ...(/-in:sent/.test(q) ? [] : 함.sent.filter((m) => m.t / 1000 >= after && 낱말맞음(주인 || '', 낱말))),
        ];
      }
      // GA2: pageToken을 실제로 풀어 쪽을 나눈다(쪽크기는 maxResults 또는 상태.쪽크기)
      const 크기 = Number(상태.쪽크기) || Number(sp.get('maxResults')) || 100;
      const 시작 = Number(/^o-(\d+)$/.exec(sp.get('pageToken') || '')?.[1] || 0);
      const 쪽 = 결과.slice(시작, 시작 + 크기);
      const 다음 = 시작 + 크기 < 결과.length ? `o-${시작 + 크기}` : (상태.끝없는쪽 ? `o-${시작 + 크기}` : null);
      return 응답(200, { messages: 쪽.map((m) => ({ id: m.id })), ...(다음 ? { nextPageToken: 다음 } : {}) });
    }
    const 스레드 = /^https:\/\/gmail\.googleapis\.com\/gmail\/v1\/users\/me\/threads\/([^?]+)\?/.exec(u);
    if (스레드) {
      assert.equal(new URL(u).searchParams.get('format'), 'metadata');
      const 안 = [...함.sent.map((m) => ({ m, 보낸: true })), ...함.inbox.map((m) => ({ m, 보낸: false }))]
        .filter(({ m }) => (m.threadId || `th-${m.id}`) === 스레드[1]).sort((a, b) => a.m.t - b.m.t);
      if (!안.length) return 응답(404, {});
      return 응답(200, { id: 스레드[1], messages: 안.map(({ m, 보낸 }) => ({ id: m.id, threadId: 스레드[1], ...(라벨줌(u) ? { labelIds: 보낸 ? ['SENT'] : 받은라벨(m) } : {}), internalDate: String(m.t), payload: { headers: 머리거르기(머리만들기(m, 보낸, 주인), u) } })) });
    }
    const 하나 = /^https:\/\/gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\/([^?]+)\?/.exec(u);
    if (하나) {
      const 머리들 = new URL(u).searchParams.getAll('metadataHeaders');
      for (const h of ['From', 'To', 'Subject', 'In-Reply-To', 'References', 'Auto-Submitted']) assert.ok(머리들.includes(h), `${h} 머리를 읽지 않는다`);
      assert.match(new URL(u).searchParams.get('fields'), /threadId/);
      const 보낸 = 함.sent.find((x) => x.id === 하나[1]);
      const 받은 = 함.inbox.find((x) => x.id === 하나[1]);
      const m = 보낸 || 받은;
      if (!m) return 응답(404, {});
      return 응답(200, { id: m.id, threadId: m.threadId || `th-${m.id}`, ...(라벨줌(u) ? { labelIds: 보낸 ? ['SENT'] : 받은라벨(m) } : {}), internalDate: String(m.t), payload: { headers: 머리거르기(머리만들기(m, Boolean(보낸), 주인), u) } });
    }
    throw new Error(`예상하지 않은 요청: ${u}`);
  };
  return { fetchImpl, 호출, 상태, 텔레그램: () => 호출.filter((c) => c.url.startsWith('https://api.telegram.org/')) };
}

// ── 픽스처 명단(CA6) ──────────────────────────────────────────────────────────

const 픽스처명단 = [
  '# 영업 명단(시험 픽스처)',
  '',
  '앞 글은 그대로 남아야 한다.',
  '',
  '## 명단',
  '',
  '| 브랜드 | 상대 | 창구(부서·직함) | 처음 연락 | 보낸 것 | 마지막 연락 | 상태 | 다음 할 일 · 날짜 | 메일 찾는 말 |',
  '|---|---|---|---|---|---|---|---|---|',
  '| LAB | 가나대학교 | 국제처 국제교류팀 |  |  |  | 찾음 | 첫 연락 준비 | `to:@ga.example.org` |',
  '| LAB | 다라대학교 | 국제교류처 |  |  |  | 찾음 | 첫 연락 준비 | `to:@da.example.net` |',
  '| PATH | 마바대학교 | 국제협력처 국제협력과 |  |  |  | 찾음 | 첫 연락 준비 | `to:@ma.example.com` |',
  '| LAB | 사아 학생회 | 운영진 |  |  |  | 찾음 | 첫 연락 준비 | 사아 학생회 |',
  '',
  '## 다음 절',
  '',
  '뒤 글도 그대로.',
  '',
].join('\n');

async function 대상만들기(md = 픽스처명단) {
  const p = await 불러오기('파서.mjs');
  const shift = p.전체대상읽기({ repo: ROOT }).filter((t) => t.brand === 'SHIFT');
  const list = p.영업명단파싱(md);
  const id = (org) => list.find((t) => t.org === org).id;
  return { 모두: [...shift, ...list], shift, list, 가나: id('가나대학교'), 다라: id('다라대학교'), 마바: id('마바대학교') };
}
// CA3: 살아 있는 출강 정본의 가변 값(확인 필요 여부 · 기관 자리표시자)에 기대지 않도록 시험 안 픽스처로 둔다
const 출강픽스처 = [
  '## 1. 교육회사', '',
  '| 번호 | 기관 | 유형 | 확인 | 누리집 | 먼저 내밀 강의 |', '|---|---|---|---|---|---|',
  '| A4 | 가상 상공회의소 | 상공회의소 교육 | 확인 필요(외부 강사 창구) | [공식 누리집에서 확인] | 2번, 3번 |',
  '| B20 | [가나 관내 전통시장 상인회] | 상인회 | 이름은 시청 시장 담당 부서에서 확인 | [시청 담당 부서에서 확인] | 6번 |', '',
  '### A4. 가상 상공회의소', '', '> **제목**: [강사 등록 문의] 재직자 대상 AI 보고서 실습', '>', '> 안녕하세요, 가상 상공회의소 담당자님.', '>',
  '> 보고서를 회사 양식대로 AI로 쓰는 2시간 과정을 소개드립니다.', '>', '> (공통 서명)', '',
  '### B20. 상인회', '', '> **제목**: [상인회 교육 제안] 휴대폰으로 가게 홍보물 만들기 2시간', '>', '> 안녕하세요, [상인회 이름] 회장님과 상인 여러분.', '>',
  '> 2시간 동안 가게 소개글과 SNS 글을 만들어 갑니다.', '>', '> (공통 서명)', '',
].join('\n');
// GA5 · CA5: 살아 있는 출강 정본의 기관 이름 · 과정 이름은 바뀔 수 있다 — 단언은 파싱한 대상 값으로 만든다
const 정규식글 = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const 맞춤첫글 = Object.freeze({ customSubject: '협력 문의', customBody: '안녕하세요.\n\n학생 한국어 학습 협력을 여쭙고자 연락드립니다.\n\n(공통 서명)' });
const 프로필 = Object.freeze({ 강사이름: '시험 강사', 강사연락처: '연락처 비공개 칸', 보내는이메일: 'sales@example.com', 파일럿결과한줄: '' });

/** MIME 해부 → { 머리, 칸들: [{ 머리, 몸 }] } */
function mime(eml) {
  const s = Buffer.isBuffer(eml) ? eml.toString('utf8') : eml;
  const i = s.indexOf('\r\n\r\n');
  const 머리 = s.slice(0, i);
  const 경계 = /Content-Type: multipart\/mixed; boundary="([^"]+)"/.exec(머리)[1];
  const 칸들 = s.slice(i + 4).split(`--${경계}`).slice(1, -1).map((c) => { const j = c.indexOf('\r\n\r\n'); return { 머리: c.slice(0, j), 몸: c.slice(j + 4) }; });
  const 첨부 = 칸들.filter((c) => /Content-Disposition: attachment/.test(c.머리));
  const 글 = Buffer.from(칸들[0].몸.replace(/\r\n/g, ''), 'base64').toString('utf8');
  return { 머리, 칸들, 첨부, 글, 첨부이름: 첨부.map((c) => decodeURIComponent(/filename\*=UTF-8''([^\r\n;]+)/.exec(c.머리)?.[1] || /filename="([^"]+)"/.exec(c.머리)[1])) };
}

// ── P0: 발송 금지 ─────────────────────────────────────────────────────────────

test('P0 CA2: tools/영업자동화 전체 소스에 발송 엔드포인트 · 함수 문자열이 0건이다', () => {
  const 파일들 = [];
  const 걷기 = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) 걷기(p); else 파일들.push(p); } };
  걷기(PKG);
  const 코드 = 파일들.filter((f) => /\.(?:mjs|js|cjs)$/.test(f));
  assert.ok(코드.length >= 6, `소스 파일이 너무 적다: ${코드.length}`);
  for (const f of 파일들) {
    const s = fs.readFileSync(f, 'utf8');
    for (const 금지 of ['messages/send', 'drafts/send', 'sendMail']) assert.equal(s.includes(금지), false, `${path.relative(ROOT, f)}에 ${금지}`);
  }
});

test('P0 CA2: draftPostOnly는 초안 만들기 주소 · POST만 통과시키고 나머지는 MAIL_SEND_FORBIDDEN으로 던진다', async () => {
  const g = await 불러오기('지메일.mjs');
  assert.equal(g.DRAFT_CREATE_URL, 'https://gmail.googleapis.com/gmail/v1/users/me/drafts');
  assert.equal(g.DRAFT_CRED_NAME, 'SYNK/SALES/gmail-draft-account');
  assert.equal(g.GMAIL_COMPOSE_SCOPE, 'https://www.googleapis.com/auth/gmail.compose');
  let 불림 = 0;
  const f = async () => { 불림 += 1; return 응답(200, {}); };
  for (const url of [
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', 'https://gmail.googleapis.com/gmail/v1/users/me/drafts/send',
    'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send', `${g.DRAFT_CREATE_URL}/`, `${g.DRAFT_CREATE_URL}?uploadType=media`,
    'https://graph.microsoft.com/v1.0/me/sendMail', 'https://gmail.googleapis.com/gmail/v1/users/me/messages',
  ]) assert.throws(() => g.draftPostOnly(f, url, { method: 'POST' }), /MAIL_SEND_FORBIDDEN/, url);
  assert.throws(() => g.draftPostOnly(f, g.DRAFT_CREATE_URL, { method: 'GET' }), /MAIL_SEND_FORBIDDEN/);
  assert.equal(불림, 0);
  await g.draftPostOnly(f, g.DRAFT_CREATE_URL, { method: 'POST', body: '{}' });
  assert.equal(불림, 1);
});

// ── 파서 ──────────────────────────────────────────────────────────────────────

test('파서 CA6: 실제 정본은 불변 구조만 본다(출강 30곳 · 명단 30곳 이상 · 안정 id 꼴 · 연락처 없음)', async () => {
  const p = await 불러오기('파서.mjs');
  const 모두 = p.전체대상읽기({ repo: ROOT });
  assert.equal(new Set(모두.map((t) => t.id)).size, 모두.length);
  const shift = 모두.filter((t) => t.brand === 'SHIFT');
  assert.deepEqual(shift.map((t) => t.code), [...Array.from({ length: 10 }, (_, i) => `A${i + 1}`), ...Array.from({ length: 20 }, (_, i) => `B${i + 1}`)]);
  for (const t of shift) {
    assert.equal(t.id, `SHIFT-${t.code}`);
    assert.equal(t.group, t.code[0] === 'A' ? '교육회사·HRD' : '창업·소상공인 지원기관');
    assert.ok(['확인', '확인 필요'].includes(t.verifyStatus));
    assert.ok(['automation', 'report', 'maker', 'talk', 'video', 'promo'].includes(t.shiftLecture), t.id);
    assert.ok(['company', 'public', 'shop'].includes(t.audience));
    assert.ok(['day', '4h', '2h'].includes(t.duration));
    assert.equal(t.followupDays, 7);
    assert.ok(t.subject.length > 5 && t.bodyTemplate.includes('(공통 서명)'), t.id);
    assert.doesNotMatch(t.bodyTemplate, /^>/m);
  }
  const list = 모두.filter((t) => t.id.startsWith('LIST-'));
  assert.ok(list.length >= 30, `명단이 30곳보다 적다: ${list.length}`);
  for (const t of list) {
    assert.match(t.id, /^LIST-[0-9a-f]{8}$/);
    assert.equal(t.id, p.명단id(t.brand, t.org));
    assert.ok(['LAB', 'PATH'].includes(t.brand));
    assert.ok(Array.isArray(t.domains));
  }
  // 이름 · 이메일은 파서 결과에 없다(정본에도 없다)
  assert.doesNotMatch(JSON.stringify(list), /[A-Za-z0-9._-]+@[A-Za-z0-9-]+\./);
});

test('파서 GB2: 명단 id는 (브랜드, 기관) 해시라 행 순서 · 삽입이 바뀌어도 같고, 같은 기관 두 줄은 거절한다', async () => {
  const p = await 불러오기('파서.mjs');
  const 앞 = p.영업명단파싱(픽스처명단);
  assert.equal(앞.length, 4);
  assert.deepEqual(앞[0], { ...앞[0], brand: 'LAB', org: '가나대학교', status: '찾음', searchHint: 'to:@ga.example.org', domains: ['ga.example.org'] });
  assert.deepEqual(앞[3].domains, []);
  const 줄 = 픽스처명단.split('\n');
  const 머리 = 줄.findIndex((l) => l.startsWith('|---'));
  // 순서 뒤집고 맨 앞에 새 기관을 끼운다
  const 행들 = 줄.slice(머리 + 1, 머리 + 5);
  const 새 = [...줄.slice(0, 머리 + 1), '| PATH | 새로운대학교 | 국제처 |  |  |  | 찾음 | 첫 연락 준비 | `to:@new.example.org` |', ...행들.reverse(), ...줄.slice(머리 + 5)].join('\n');
  const 뒤 = p.영업명단파싱(새);
  const 표 = (xs) => Object.fromEntries(xs.map((t) => [t.org, t.id]));
  for (const [org, id] of Object.entries(표(앞))) assert.equal(표(뒤)[org], id, org);
  // 공백 · 대소문자만 다른 이름은 같은 id
  assert.equal(p.명단id('LAB', '가나대학교'), p.명단id('lab', '  가나대학교 '));
  assert.notEqual(p.명단id('LAB', '가나대학교'), p.명단id('PATH', '가나대학교'));
  const 둘 = [...줄.slice(0, 머리 + 2), 줄[머리 + 1], ...줄.slice(머리 + 2)].join('\n');
  assert.throws(() => p.영업명단파싱(둘), /같은 \(브랜드, 상대\)/);
});

test('파서: SHIFT 30곳 모두 shift-ops 제안서 데이터로 바로 이어진다(강의 · 대상 · 길이 조합이 맞다)', async () => {
  const p = await 불러오기('파서.mjs');
  const { buildProposalData } = await import(pathToFileURL(path.join(ROOT, 'tools', 'shift-ops', 'lib', 'proposal.mjs')).href);
  const shift = p.전체대상읽기({ repo: ROOT }).filter((x) => x.brand === 'SHIFT');
  assert.equal(shift.length, 30);
  for (const t of shift) {
    assert.doesNotThrow(() => buildProposalData({ lecture: t.shiftLecture, org: t.org, audience: t.audience, duration: t.duration, issuedAt: '2026-12-07' }), t.id);
  }
  assert.deepEqual(p.추천강의매핑('하루 7시간 ②, 4번'), { shiftLecture: 'maker', duration: 'day' });
  assert.deepEqual(p.추천강의매핑('6번'), { shiftLecture: 'promo', duration: '2h' });
  assert.deepEqual(p.추천강의매핑('1번, 3번'), { shiftLecture: 'talk', duration: '2h' });
});

// ── 원장 ──────────────────────────────────────────────────────────────────────

test('원장: 보관 폴더는 저장소 안을 거절하고, 초기화는 없을 때만 0600으로 만들며 기존 파일을 덮지 않는다', async (t) => {
  const w = await 불러오기('원장.mjs');
  assert.throws(() => w.보관폴더확인(path.join(ROOT, '.tmp', 'sales')), (e) => e.code === 'SALES_DIR_IN_REPO');
  assert.throws(() => w.초기화({ dir: path.join(ROOT, 'docs', 'sales') }), (e) => e.code === 'SALES_DIR_IN_REPO');
  assert.equal(fs.existsSync(path.join(ROOT, 'docs', 'sales')), false);
  assert.match(w.기본보관폴더({}), /Documents[\\/]SYNK-보관함[\\/]영업$/);
  assert.equal(w.기본보관폴더({ SYNK_SALES_DIR: '/x/y' }), path.resolve('/x/y'));
  const d = path.join(임시폴더(t), '영업');
  const r1 = w.초기화({ dir: d });
  assert.deepEqual(r1.created.sort(), ['연락처.json', '원장.json', '프로필.json'].sort());
  if (process.platform !== 'win32') {
    for (const f of r1.created) assert.equal(fs.statSync(path.join(d, f)).mode & 0o777, 0o600, f);
    assert.equal(fs.statSync(d).mode & 0o777, 0o700);
  }
  const 프로필파일 = path.join(d, '프로필.json');
  fs.writeFileSync(프로필파일, JSON.stringify({ 강사이름: '시험 강사' }));
  const r2 = w.초기화({ dir: d });
  assert.deepEqual(r2.created, []);
  assert.equal(r2.existing.length, 3);
  assert.equal(JSON.parse(fs.readFileSync(프로필파일, 'utf8')).강사이름, '시험 강사');
});

test('원장: 연락처저장은 주소 RFC · https 출처 · id 꼴을 검증하고 잠금 안에서 원자 저장한다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const d = 임시폴더(t);
  w.초기화({ dir: d });
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A1', to: 'bad address@example.org' }), (e) => e.code === 'INVALID_TO');
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A1', to: 'a@example.org\r\nBcc: c@example.net' }), (e) => e.code === 'INVALID_TO');
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A1', to: 'edu@a1.example.com', sourceUrl: 'http://a1.example.com' }), (e) => e.code === 'INVALID_SOURCE_URL');
  assert.throws(() => w.연락처저장({ dir: d, id: '../x', to: 'edu@a1.example.com' }), (e) => e.code === 'INVALID_ID');
  assert.throws(() => w.연락처저장({ dir: d, id: 'LIST-01', to: 'edu@a1.example.com' }), (e) => e.code === 'INVALID_ID'); // 옛 행 번호 id는 받지 않는다
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A1' }), (e) => e.code === 'INVALID_TO'); // 처음엔 주소가 있어야 한다
  const v = w.연락처저장({ dir: d, id: 'SHIFT-A1', to: 'edu@a1.example.com', contactName: '담당', confirmed: true, sourceUrl: 'https://www.a1.example.com/', orgDisplay: '에이원 협회', org: '가상 협회(KMA)' });
  assert.deepEqual(v.domains, ['a1.example.com']);
  assert.equal(w.연락처읽기({ dir: d }).contacts['SHIFT-A1'].to, 'edu@a1.example.com');
  assert.equal(w.연락처읽기({ dir: d }).contacts['SHIFT-A1'].org, '가상 협회(KMA)');
  assert.deepEqual(fs.readdirSync(d).filter((f) => f.endsWith('.tmp')), []);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(d, '연락처.json')).mode & 0o777, 0o600);
});

test('원장 GA2 · CA2: 연락처저장은 준 칸만 바꾸고(맞춤 제목 · 본문 · 메모 보존), 주소가 바뀌면 확인을 풀고 자동 도메인만 정리한다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const { 가나 } = await 대상만들기();
  const d = 임시폴더(t);
  w.초기화({ dir: d });
  w.연락처저장({
    dir: d, id: 가나, org: '가나대학교', to: 'intl@ga.example.org', domains: ['campus.example.org'], contactName: '국제팀', confirmed: true, sourceUrl: 'https://ga.example.org/intl',
    orgDisplay: '가나대 국제처', customNote: '봄 학기 문의', followupDays: 4, ...맞춤첫글,
  });
  const 읽기 = () => w.연락처읽기({ dir: d }).contacts[가나];
  assert.deepEqual(읽기().domains.sort(), ['campus.example.org', 'ga.example.org']);
  // 담당 이름만 바꾼다 → 나머지 그대로
  w.연락처저장({ dir: d, id: 가나, org: '가나대학교', contactName: '국제교류팀' });
  let c = 읽기();
  assert.equal(c.contactName, '국제교류팀');
  for (const [k, v] of Object.entries({ to: 'intl@ga.example.org', confirmed: true, sourceUrl: 'https://ga.example.org/intl', orgDisplay: '가나대 국제처', customNote: '봄 학기 문의', followupDays: 4, org: '가나대학교', ...맞춤첫글 })) assert.deepEqual(c[k], v, k);
  // 주소를 다른 도메인으로 바꾼다(확인 표시 없이) → confirmed false, 옛 주소에서 자동으로 넣은 도메인만 빠지고 직접 넣은 도메인은 남는다
  w.연락처저장({ dir: d, id: 가나, to: 'office@gb.example.org' });
  c = 읽기();
  assert.equal(c.confirmed, false);
  assert.deepEqual(c.domains.sort(), ['campus.example.org', 'gb.example.org']);
  assert.equal(c.customBody, 맞춤첫글.customBody);
  // 같은 주소로 다시(대소문자만 다름) → 확인은 그대로 둔다
  w.연락처저장({ dir: d, id: 가나, confirmed: true });
  w.연락처저장({ dir: d, id: 가나, to: 'Office@GB.example.org' });
  assert.equal(읽기().confirmed, true);
  // 주소를 바꾸며 확인함을 함께 주면 확인됨
  w.연락처저장({ dir: d, id: 가나, to: 'intl@ga.example.org', confirmed: true });
  assert.equal(읽기().confirmed, true);
  assert.deepEqual(읽기().domains.sort(), ['campus.example.org', 'ga.example.org']);
  // CLI 연락처등록도 --제목 · --본문 · --메모를 받고, 안 준 칸은 그대로 둔다
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  const { 모두 } = await 대상만들기();
  const 조용 = { 출력: () => {}, targets: 모두, store: 가짜보관소() };
  assert.equal(await cli.main(['연락처등록', 가나, '--제목', '새 협력 문의', '--본문', '안녕하세요.\\n\\n(공통 서명)', '--메모', '가을 학기', '--보관폴더', d], 조용), 0);
  assert.equal(읽기().customSubject, '협력 문의'); // 미리보기는 쓰지 않는다
  assert.equal(await cli.main(['연락처등록', 가나, '--제목', '새 협력 문의', '--본문', '안녕하세요.\\n\\n(공통 서명)', '--메모', '가을 학기', '--보관폴더', d, '--실행'], 조용), 0);
  c = 읽기();
  assert.equal(c.customSubject, '새 협력 문의');
  assert.equal(c.customBody, '안녕하세요.\n\n(공통 서명)');
  assert.equal(c.customNote, '가을 학기');
  assert.equal(c.orgDisplay, '가나대 국제처');
  assert.equal(c.confirmed, true);
  assert.equal(c.to, 'intl@ga.example.org');
  assert.equal(await cli.main(['연락처등록', 가나, '--담당', '새 담당', '--보관폴더', d, '--실행'], 조용), 0);
  assert.equal(읽기().customSubject, '새 협력 문의');
  assert.equal(읽기().contactName, '새 담당');
});

test('원장 CA1: 공용 메일 도메인은 domains에 자동으로 넣지 않고 직접 넣어도 거절하며, 발송 · 회신 대조는 정확한 주소로만 한다', async (t) => {
  const w = await 불러오기('원장.mjs'); const g = await 불러오기('지메일.mjs');
  const { 가나 } = await 대상만들기();
  const d = 임시폴더(t);
  w.초기화({ dir: d });
  for (const x of ['naver.com', 'gmail.com', 'googlemail.com', 'daum.net', 'hanmail.net', 'kakao.com', 'nate.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'yahoo.com', 'yahoo.co.kr', 'proton.me', 'protonmail.com', 'korea.kr']) {
    assert.ok(w.공용메일도메인.includes(x), x);
    assert.equal(w.공용도메인인가(x), true, x);
  }
  assert.equal(w.공용도메인인가('ga.example.org'), false);
  const 담당 = `ga.intl.office@${무료}`;
  const v = w.연락처저장({ dir: d, id: 가나, to: 담당 });
  assert.deepEqual(v.domains, []);
  assert.throws(() => w.연락처저장({ dir: d, id: 가나, domains: [포털] }), (e) => e.code === 'PUBLIC_DOMAIN_NOT_ALLOWED');
  const 기준 = g.대조기준({ domains: [] }, { to: 담당, domains: [무료, 'ga.example.org'] });
  assert.deepEqual(기준, { 주소들: [담당], 도메인들: ['ga.example.org'] });
  assert.equal(g.주소맞음(담당, 기준), true);
  assert.equal(g.주소맞음(담당.toUpperCase(), 기준), true);
  assert.equal(g.주소맞음(`someone.else@${무료}`, 기준), false);
  assert.equal(g.주소맞음(`x@mail.${포털}`, { 주소들: [], 도메인들: [포털] }), false); // 기준에 섞여 들어와도 공용 도메인 일치는 막는다
  assert.equal(g.주소맞음('staff@mail.ga.example.org', 기준), true);
  // 조회: 공용 도메인 주소로 등록한 곳은 같은 무료 메일을 쓰는 다른 사람 편지와 섞이지 않는다
  const now = Date.parse('2026-12-10T00:00:00Z');
  const 망 = 가짜망({ 메일함: { 'me@example.com': {
    sent: [{ id: 's-ok', to: 담당, subject: '협력 문의', t: now - 3 * 일, threadId: 'th-ok' }, { id: 's-other', to: `friend@${무료}`, subject: '협력 문의', t: now - 3 * 일 }],
    inbox: [{ id: 'r-other', from: `stranger@${무료}`, subject: 'Re: 협력 문의', t: now - 일, threadId: 'th-stranger' }], // 우리 스레드 밖 · 등록 주소 아님
  } } });
  const { 모두 } = await 대상만들기();
  const r = await g.발송회신조회({ accounts: [{ email: 'me@example.com', refreshToken: 'rt-me@example.com', clientId: 앱.id }], targets: 모두, contacts: { [가나]: { to: 담당, ...맞춤첫글 } }, ledger: { [가나]: { localDrafts: { initial: { subject: '협력 문의', preparedAt: new Date(now - 5 * 일).toISOString() } } } }, sinceDays: 30, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(r.results[가나].sent.map((x) => x.messageId), ['s-ok']);
  assert.deepEqual(r.results[가나].replies, []);
  const 검색 = 망.호출.filter((c) => c.url.includes('/messages?')).map((c) => new URL(c.url).searchParams.get('q')).join('\n');
  assert.doesNotMatch(검색, new RegExp(`\\(${무료.replace('.', '\\.')}|OR ${무료.replace('.', '\\.')}`));
});

test('원장 GB2 · CB6: 저장된 기관과 다른 기관으로 연락처를 덮지 않고(ORG_MISMATCH), 기관맞춤검사는 연락처 · 원장 둘 다 본다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const d = 임시폴더(t);
  w.초기화({ dir: d });
  w.연락처저장({ dir: d, id: 'SHIFT-A1', org: '가상 협회(KMA)', to: 'edu@a1.example.com', ...맞춤첫글 });
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A1', org: '다른 협회', to: 'x@other.example.com' }), (e) => e.code === 'ORG_MISMATCH');
  assert.equal(w.연락처읽기({ dir: d }).contacts['SHIFT-A1'].to, 'edu@a1.example.com');
  const 새 = w.연락처저장({ dir: d, id: 'SHIFT-A1', org: '다른 협회', to: 'x@other.example.com', rebindOrg: true });
  assert.equal(새.org, '다른 협회');
  assert.equal(새.customSubject, undefined); // 다른 기관 연락처는 처음부터
  const 대상 = { id: 'SHIFT-A1', org: '가상 협회(KMA)' };
  assert.equal(w.기관맞춤검사(대상, { org: '가상 협회(KMA) ' }, { org: '가상 협회(kma)' }), null);
  assert.equal(w.기관맞춤검사(대상, { org: '다른 협회' }, {}).code, 'ORG_MISMATCH');
  assert.equal(w.기관맞춤검사(대상, {}, { org: '다른 협회' }).code, 'ORG_MISMATCH');
  assert.equal(w.기관맞춤검사(대상, {}, {}), null);
});

test('원장 GB1 · CB3 · GA4: Windows ACL은 나 · SYSTEM · Administrators 화이트리스트만 받고, icacls는 cwd=폴더 · 대상 「.」로 불러 한글 경로가 깨져도 맞게 읽는다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const dir = 'C:\\Users\\me\\Documents\\SYNK-보관함\\영업';
  const 나SID = 'S-1-5-21-1111111111-2222222222-3333333333-1001';
  const 나 = { sid: 나SID, name: 'DESKTOP-X\\me' };
  // icacls . 출력 — 첫 줄 머리는 언제나 「.」이다(CP949로 깨진 한글 경로가 나오지 않는다)
  const 출력 = (...줄들) => `. ${줄들[0]}\r\n${줄들.slice(1).map((x) => `  ${x}`).join('\r\n')}\r\n\r\nSuccessfully processed 1 files; Failed processing 0 files\r\n`;
  const 닫힘 = 출력('DESKTOP-X\\me:(OI)(CI)(F)', 'NT AUTHORITY\\SYSTEM:(OI)(CI)(F)', 'BUILTIN\\Administrators:(OI)(CI)(F)');
  const 열림 = 출력('BUILTIN\\Users:(I)(OI)(CI)(RX)', 'NT AUTHORITY\\Authenticated Users:(I)(M)', 'NT AUTHORITY\\SYSTEM:(I)(OI)(CI)(F)', 'DESKTOP-X\\me:(I)(OI)(CI)(F)', 'Everyone:(DENY)(W)');
  assert.deepEqual(w.ACL해석(닫힘).map((a) => a.principal), ['DESKTOP-X\\me', 'NT AUTHORITY\\SYSTEM', 'BUILTIN\\Administrators']);
  assert.deepEqual(w.비허용ACE찾기(열림, 나), ['BUILTIN\\Users:(I)(OI)(CI)(RX)', 'NT AUTHORITY\\Authenticated Users:(I)(M)']);
  assert.deepEqual(w.비허용ACE찾기(닫힘, 나), []);
  assert.deepEqual(w.비허용ACE찾기(출력(`*${나SID}:(F)`, '*S-1-5-18:(F)', '*S-1-5-32-544:(F)'), 나), []); // SID 꼴도 허용
  // 블랙리스트가 아니라 화이트리스트: 다른 일반 사용자 한 명 · CREATOR OWNER · 모르는 그룹도 비허용
  for (const 남 of ['DESKTOP-X\\other:(R)', 'CREATOR OWNER:(OI)(CI)(IO)(F)', '*S-1-5-21-1111111111-2222222222-3333333333-1002:(RX)', 'DOMAIN\\Sales Team:(R)', '*S-1-1-0:(R)']) {
    assert.deepEqual(w.비허용ACE찾기(출력('DESKTOP-X\\me:(F)', 남), 나), [남], 남);
  }
  // 한글 경로가 CP949로 깨져 첫 줄에 나와도(예전 방식) 「.」 머리가 아니면 경로 조각을 주체로 오인하지 않게 cwd로 부른다
  const 판 = (출력들, 조임후 = 닫힘) => {
    const 불림 = [];
    let 조였나 = false;
    const run = (cmd, args, opt = {}) => {
      불림.push([cmd, ...args, ...(opt.cwd ? [`cwd=${opt.cwd}`] : [])]);
      if (cmd === 'whoami') return { status: 0, stdout: `"desktop-x\\me","${나SID}"\r\n` };
      if (cmd === 'icacls') {
        assert.equal(opt.cwd, dir, 'icacls는 cwd=비공개 폴더로 부른다');
        assert.equal(args[0], '.', 'icacls 대상은 「.」이다');
        if (args.length === 1) return { status: 0, stdout: 조였나 ? 조임후 : 출력들 };
        조였나 = true; return { status: 0, stdout: '' };
      }
      throw new Error(`모르는 명령 ${cmd}`);
    };
    return { run, 불림 };
  };
  const a = 판(열림);
  assert.deepEqual(w.비공개권한검사및조임(dir, { platform: 'win32', run: a.run }).tightened, true);
  const 조임 = a.불림.find((c) => c.includes('/inheritance:r'));
  assert.deepEqual(조임, ['icacls', '.', '/inheritance:r', '/grant:r', `*${나SID}:(OI)(CI)F`, '/grant:r', '*S-1-5-18:(OI)(CI)F', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', `cwd=${dir}`]);
  // 상속을 끊어도 남을 명시 ACE는 주체마다 지운다
  assert.deepEqual(a.불림.filter((c) => c.includes('/remove:g')).map((c) => c[3]), ['BUILTIN\\Users', 'NT AUTHORITY\\Authenticated Users']);
  const b = 판(닫힘);
  assert.deepEqual(w.비공개권한검사및조임(dir, { platform: 'win32', run: b.run }), { ok: true, tightened: false });
  assert.deepEqual(b.불림.map((c) => c[0]), ['whoami', 'icacls']); // 이미 닫혀 있으면 고치지 않는다
  // 다른 일반 사용자 한 명만 남아도 거절(조여도 남으면 쓰지 않는다)
  const 한명 = 출력('DESKTOP-X\\me:(F)', 'DESKTOP-X\\other:(R)');
  assert.throws(() => w.비공개권한검사및조임(dir, { platform: 'win32', run: 판(한명, 한명).run }), (e) => e.code === 'PRIVATE_DIR_INSECURE_ACL' && /DESKTOP-X\\other/.test(e.message));
  assert.equal(w.비공개권한검사및조임(dir, { platform: 'win32', run: 판(한명).run }).tightened, true);
  assert.throws(() => w.비공개권한검사및조임(dir, { platform: 'win32', run: (cmd) => (cmd === 'whoami' ? { status: 0, stdout: `"x\\me","${나SID}"` } : { status: 5, stdout: '' }) }), (e) => e.code === 'PRIVATE_DIR_INSECURE_ACL');
  assert.throws(() => w.비공개권한검사및조임(dir, { platform: 'win32', run: () => ({ status: 1, stdout: '' }) }), (e) => e.code === 'PRIVATE_DIR_INSECURE_ACL'); // SID를 못 읽음
  // 주입 훅: 어느 플랫폼에서나 같은 흐름
  let 조인횟수 = 0;
  assert.throws(() => w.비공개권한검사및조임('/x', { checkAcl: () => ['Everyone:(R)'], tighten: () => { 조인횟수 += 1; } }), (e) => e.code === 'PRIVATE_DIR_INSECURE_ACL');
  assert.equal(조인횟수, 1);
  // POSIX: 그룹 · 다른 사용자 비트가 있으면 0700으로 좁힌다
  if (process.platform !== 'win32') {
    const d = 임시폴더(t);
    fs.chmodSync(d, 0o755);
    assert.equal(w.비공개권한검사및조임(d).tightened, true);
    assert.equal(fs.statSync(d).mode & 0o777, 0o700);
  }
});

// 12-16: Git Bash · git 훅은 PATH 앞에 Git의 GNU whoami가 있어 이름만 부르면 「extra operand '/user'」로 SID를 못 읽고 멈췄다.
//   이름만 주면 cwd(보관 폴더)부터 찾으니 열린 보관 폴더에 놓인 icacls.exe가 대신 돌 수도 있다(docs/현장노트/시험_화면확인.md#win-only-tests-1216)
test('원장 12-16: 기본 실행은 Windows에서 whoami · icacls를 System32 절대 경로로 부르고 다른 OS는 이름 그대로 부른다', async () => {
  const w = await 불러오기('원장.mjs');
  const 불림 = [];
  const spawn = (cmd, args, opt) => { 불림.push({ cmd, args, opt }); return { status: 0, stdout: '' }; };
  w.기본실행('whoami', ['/user', '/fo', 'csv', '/nh'], {}, { spawn, platform: 'win32', env: { SystemRoot: 'D:\\WinRoot' } });
  w.기본실행('icacls', ['.'], { cwd: 'C:\\보관\\영업' }, { spawn, platform: 'win32', env: { windir: 'E:\\Win' } });
  w.기본실행('whoami', [], {}, { spawn, platform: 'win32', env: {} });
  w.기본실행('icacls', ['.'], {}, { spawn, platform: 'linux', env: { SystemRoot: 'C:\\Windows' } });
  assert.deepEqual(불림.map((c) => c.cmd), ['D:\\WinRoot\\System32\\whoami.exe', 'E:\\Win\\System32\\icacls.exe', 'C:\\Windows\\System32\\whoami.exe', 'icacls']);
  assert.deepEqual(불림[0].args, ['/user', '/fo', 'csv', '/nh']);
  // 셸 없이 부르고, cwd · 시간 한도 · 인코딩은 그대로 넘긴다
  assert.deepEqual(불림[1].opt, { encoding: 'utf8', windowsHide: true, timeout: 30_000, cwd: 'C:\\보관\\영업' });
  // 주입하지 않으면 이 프로세스의 OS와 SystemRoot를 쓴다
  const 여기 = process.platform === 'win32' ? path.win32.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'System32', 'whoami.exe') : 'whoami';
  assert.equal(w.시스템명령('whoami'), 여기);
  // SID를 못 읽으면 까닭(종료 코드와 stderr 첫 줄)을 오류에 남긴다
  const 깃whoami = () => ({ status: 1, stdout: '', stderr: "whoami: extra operand '/user'\nTry 'whoami --help' for more information.\n" });
  assert.throws(() => w.비공개권한검사및조임('C:\\x', { platform: 'win32', run: 깃whoami }),
    (e) => e.code === 'PRIVATE_DIR_INSECURE_ACL' && /whoami 종료 1: whoami: extra operand '\/user'\)$/.test(e.message));
});

test('원장 12-16 Windows: PATH 앞에 다른 whoami · icacls가 있고 보관 폴더에 icacls.exe가 놓여 있어도 비공개 권한 검사는 System32 것으로 끝까지 확인한다', { skip: process.platform !== 'win32' && 'Windows 전용' }, (t) => {
  // 실행 파일이 아닌 가짜를 PATH 맨 앞과 보관 폴더에 둔다 — 이름만으로 부르면 이것을 잡아 실패한다
  const 가짜 = 임시폴더(t, 'synk-sales-fakebin-');
  for (const 이름 of ['whoami.exe', 'icacls.exe']) fs.writeFileSync(path.join(가짜, 이름), 'not a program\r\n');
  const 보관 = path.join(임시폴더(t), '영업');
  fs.mkdirSync(보관);
  fs.writeFileSync(path.join(보관, 'icacls.exe'), 'not a program\r\n');
  // 자식은 Windows 기본값(cwd부터 찾기)으로 돌린다. 이 세션 같은 곳은 NoDefaultCurrentDirectoryInExePath로 그 검색을 끈다
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(?:NoDefaultCurrentDirectoryInExePath|NODE_TEST_CONTEXT)$/i.test(k)) env[k] = v;
  const 길 = Object.keys(env).find((k) => /^path$/i.test(k)) || 'PATH';
  env[길] = `${가짜};${env[길] || ''}`;
  const 자식 = [
    "import { spawnSync } from 'node:child_process';",
    "import { pathToFileURL } from 'node:url';",
    'const [모듈, 보관] = process.argv.slice(1);',
    "const 이름만 = { whoami: spawnSync('whoami', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true }).status,",
    "  icacls: spawnSync('icacls', ['.'], { cwd: 보관, encoding: 'utf8', windowsHide: true }).status };",
    'const w = await import(pathToFileURL(모듈).href);',
    'let 결과;',
    'try { 결과 = w.비공개권한검사및조임(보관); } catch (e) { 결과 = { code: e.code, message: e.message }; }',
    'console.log(JSON.stringify({ 이름만, 결과 }));',
  ].join('\n');
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', 자식, path.join(PKG, 'lib', '원장.mjs'), 보관], { cwd: ROOT, env, encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr || r.error?.message);
  const { 이름만, 결과 } = JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1));
  // 전제: 이 환경에서 이름만으로 부르면 가짜를 잡는다(고치기 전 코드는 여기서 PRIVATE_DIR_INSECURE_ACL로 멈췄다)
  assert.notEqual(이름만.whoami, 0, '가짜 whoami가 PATH 맨 앞에 있어야 한다');
  assert.notEqual(이름만.icacls, 0, '가짜 icacls가 PATH 맨 앞에 있어야 한다');
  assert.equal(결과.ok, true, JSON.stringify(결과));
});

test('원장 CA1: 초기화 · 연락처저장 · 꾸러미만들기 모두 비공개 권한 검사를 거친다(Windows 경로 · POSIX 경로 공통 훅)', async (t) => {
  const w = await 불러오기('원장.mjs'); const k = await 불러오기('꾸러미.mjs'); const { shift } = await 대상만들기();
  const a1 = shift.find((x) => x.id === 'SHIFT-A1');
  t.after(() => w.권한검사설정({}));
  for (const platform of ['win32', 'linux']) {
    const 본 = [];
    const icacls = [];
    const run = (cmd, args, opt = {}) => {
      if (cmd === 'whoami') return { status: 0, stdout: '"pc\\me","S-1-5-21-1-2-3-1001"' };
      icacls.push([opt.cwd, ...args]);
      return { status: 0, stdout: '. pc\\me:(OI)(CI)(F)\r\n  NT AUTHORITY\\SYSTEM:(OI)(CI)(F)\r\n' };
    };
    w.권한검사설정({ platform, run, onCheck: (d, p) => 본.push([path.resolve(d), p]), ...(platform === 'linux' ? { checkAcl: () => [] } : {}) });
    const 뿌리 = path.join(임시폴더(t), '영업');
    w.초기화({ dir: 뿌리 });
    assert.deepEqual(본.map((x) => x[0]), [path.resolve(뿌리)], `${platform} 초기화`);
    w.권한검사설정({ platform, run, onCheck: (d, p) => 본.push([path.resolve(d), p]), ...(platform === 'linux' ? { checkAcl: () => [] } : {}) }); // 기억을 비운다
    w.연락처저장({ dir: 뿌리, id: 'SHIFT-A1', to: 'edu@a1.example.com' });
    assert.equal(본.length, 2, `${platform} 연락처저장`);
    assert.equal(본[1][0], path.resolve(뿌리));
    w.권한검사설정({ platform, run, onCheck: (d, p) => 본.push([path.resolve(d), p]), ...(platform === 'linux' ? { checkAcl: () => [] } : {}) });
    k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, outDir: path.join(뿌리, '꾸러미'), privateRoot: 뿌리, now: Date.parse('2026-12-07T00:00:00Z') });
    assert.ok(본.slice(2).some((x) => x[0] === path.resolve(뿌리)), `${platform} 꾸러미만들기`);
    assert.ok(본.every((x) => x[1] === platform));
    if (platform === 'win32') {
      assert.ok(icacls.length >= 3);
      assert.ok(icacls.every((c) => c[1] === '.' && path.isAbsolute(c[0])), 'icacls는 cwd=폴더 · 대상 「.」');
    }
    // 열린 폴더면 쓰지 않는다
    w.권한검사설정({ platform, run, checkAcl: () => ['Users:(R)'], tighten: () => {} });
    const 열린폴더 = path.join(임시폴더(t), '영업');
    assert.throws(() => w.초기화({ dir: 열린폴더 }), (e) => e.code === 'PRIVATE_DIR_INSECURE_ACL', platform);
    // CA4: 거절한 폴더 안에는 프로필 · 연락처 · 원장 어느 파일도 만들지 않는다
    assert.deepEqual(fs.existsSync(열린폴더) ? fs.readdirSync(열린폴더) : [], [], `${platform} 열린 폴더에 파일이 생겼다`);
  }
  w.권한검사설정({});
  // 실제 POSIX: 원장 쓰기 길(초기화)에서 열린 폴더를 0700으로 좁힌다
  if (process.platform !== 'win32') {
    const 열린 = path.join(임시폴더(t), '영업');
    fs.mkdirSync(열린, { mode: 0o777 }); fs.chmodSync(열린, 0o777);
    w.초기화({ dir: 열린 });
    assert.equal(fs.statSync(열린).mode & 0o777, 0o700);
  }
});

test('꾸러미 GA3: 꾸러미 · <id> · <stage> 자리가 심볼릭 링크 · 정션이면 거절하고 링크 너머에 쓰지 않는다', async (t) => {
  const k = await 불러오기('꾸러미.mjs'); const { shift } = await 대상만들기();
  const a1 = shift.find((x) => x.id === 'SHIFT-A1');
  const 링크 = (대상, 자리) => { try { fs.symlinkSync(대상, 자리, process.platform === 'win32' ? 'junction' : 'dir'); return true; } catch { return false; } };
  for (const 어디 of ['꾸러미', 'id', 'stage']) {
    const 뿌리 = 임시폴더(t), 밖 = 임시폴더(t, 'synk-sales-outside-');
    const 꾸러미폴더 = path.join(뿌리, '꾸러미');
    if (어디 === '꾸러미') { if (!링크(밖, 꾸러미폴더)) return t.skip('링크를 만들 수 없다'); }
    else {
      fs.mkdirSync(꾸러미폴더);
      if (어디 === 'id') { if (!링크(밖, path.join(꾸러미폴더, 'SHIFT-A1'))) return t.skip('링크를 만들 수 없다'); }
      else { fs.mkdirSync(path.join(꾸러미폴더, 'SHIFT-A1')); if (!링크(밖, path.join(꾸러미폴더, 'SHIFT-A1', 'initial'))) return t.skip('링크를 만들 수 없다'); }
    }
    assert.throws(() => k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, outDir: 꾸러미폴더, privateRoot: 뿌리, now: Date.parse('2026-12-07T00:00:00Z') }), (e) => e.code === 'PRIVATE_PATH_LINK', 어디);
    assert.deepEqual(fs.readdirSync(밖), [], `${어디} 링크 너머에 썼다`);
  }
  // outDir이 보관 폴더 밖이면 거절
  const 뿌리 = 임시폴더(t);
  assert.throws(() => k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, outDir: 임시폴더(t), privateRoot: 뿌리 }), (e) => e.code === 'PRIVATE_PATH_ESCAPE');
});

test('영업명단표갱신 GA5: 정형 열은 화이트리스트 값만 받고 자유 글 · 이메일 · 전화 · 실명 · 표 깨기는 거절한다', async () => {
  const w = await 불러오기('원장.mjs');
  const 원문 = 픽스처명단;
  const 새 = w.영업명단표갱신(원문, { 'LAB|가나대학교': { firstContact: '2026-12-07', sentItem: '첫 제안', lastContact: '2026-12-07', status: '연락함', nextAction: '2026-12-12 1차 팔로업' } });
  const 앞줄 = 원문.split('\n'), 뒤줄 = 새.split('\n');
  assert.equal(뒤줄.length, 앞줄.length);
  const 다른 = 앞줄.map((l, i) => (l === 뒤줄[i] ? null : i)).filter((x) => x !== null);
  assert.equal(다른.length, 1);
  assert.equal(뒤줄[다른[0]], '| LAB | 가나대학교 | 국제처 국제교류팀 | 2026-12-07 | 첫 제안 | 2026-12-07 | 연락함 | 2026-12-12 1차 팔로업 | `to:@ga.example.org` |');
  // 받는 값
  for (const u of [
    { status: '초안 준비' }, { status: '임시보관함' }, { status: '보류', nextAction: '보류' }, { status: '제외', nextAction: '종료' }, { status: '답 옴', nextAction: '답장 확인' },
    { sentItem: '첫 제안 · 1차 팔로업' }, { sentItem: '첫 제안 · 1~2차 팔로업' }, { sentItem: '제안서' }, { sentItem: '출강 제안' }, { sentItem: '-' }, { sentItem: '' },
    { nextAction: '임시보관함 검토 후 발송' }, { nextAction: '2026-12-20 2차 팔로업' }, { nextAction: '2026-12-20 팔로업 확인' }, { lastContact: '-' }, { lastContact: '' },
    { nextAction: '첫 연락 준비' }, // 지금 칸 값과 같으면(변경 없음) 그대로 둔다
  ]) assert.doesNotThrow(() => w.영업명단표갱신(원문, { 'LAB|다라대학교': u }), JSON.stringify(u));
  const 거절 = (u, code) => assert.throws(() => w.영업명단표갱신(원문, { 'LAB|다라대학교': u }), (e) => e.code === code, JSON.stringify(u));
  거절({ nextAction: '홍길동에게 다시 연락' }, 'PUBLIC_LIST_PII');
  거절({ nextAction: '답 기다림 — 2026-12-12 무응답이면 팔로업' }, 'PUBLIC_LIST_PII');
  거절({ nextAction: '2026-12-12 1차 팔로업 담당 교수' }, 'PUBLIC_LIST_PII');
  거절({ sentItem: '메일 2통(첫 메일과 팔로업)' }, 'PUBLIC_LIST_PII');
  거절({ sentItem: '김 교수에게 첫 제안' }, 'PUBLIC_LIST_PII');
  거절({ lastContact: '12월 7일' }, 'PUBLIC_LIST_PII');
  거절({ firstContact: '어제' }, 'PUBLIC_LIST_PII');
  거절({ nextAction: '담당 kim@example.org 에게 다시' }, 'PUBLIC_LIST_PII');
  거절({ nextAction: '010-1234-5678로 전화' }, 'PUBLIC_LIST_PII');
  거절({ nextAction: '02-123-4567 전화' }, 'PUBLIC_LIST_PII');
  거절({ nextAction: '김철수 팀장님 답 기다림' }, 'PUBLIC_LIST_PII');
  거절({ nextAction: 'https://example.org 확인' }, 'PUBLIC_LIST_PII');
  거절({ sentItem: '첫 제안 | 끼움' }, 'PUBLIC_LIST_INVALID');
  거절({ sentItem: '줄\n바꿈' }, 'PUBLIC_LIST_INVALID');
  거절({ status: '만남' }, 'PUBLIC_LIST_INVALID');
  거절({ status: '아무 상태' }, 'PUBLIC_LIST_INVALID');
  거절({ contactRole: '바꿈' }, 'PUBLIC_LIST_INVALID');
  assert.throws(() => w.영업명단표갱신(원문, { 'LAB|없는학교': { status: '연락함' } }), (e) => e.code === 'UNKNOWN_ROW');
});

test('영업명단표갱신 GA9: 바뀌는 칸이 없으면 원문을 바이트 그대로, 바뀌면 줄마다 원래 줄 구분자(CRLF · LF)를 지킨다', async () => {
  const w = await 불러오기('원장.mjs');
  // 줄 구분자를 섞는다: 앞 절은 CRLF, 표는 LF와 CRLF가 번갈아, 끝은 LF · BOM 포함
  const 줄 = 픽스처명단.split('\n');
  const 섞음 = `\ufeff${줄.map((l, i) => (i === 줄.length - 1 ? l : l + (i % 2 ? '\r\n' : '\n'))).join('')}`;
  assert.equal(w.영업명단표갱신(섞음, {}), 섞음);
  assert.equal(w.영업명단표갱신(섞음, { 'LAB|가나대학교': { status: '찾음', nextAction: '첫 연락 준비' } }), 섞음); // 같은 값 = 변경 없음
  const 새 = w.영업명단표갱신(섞음, { 'PATH|마바대학교': { status: '답 옴', nextAction: '답장 확인' } });
  const 끝들 = (s) => [...s.matchAll(/\r\n|\n|\r/g)].map((m) => m[0]);
  assert.deepEqual(끝들(새), 끝들(섞음));
  assert.ok(새.startsWith('\ufeff# 영업 명단'));
  const 다른줄 = 새.split(/\r\n|\n/).filter((l, i) => l !== 섞음.split(/\r\n|\n/)[i]);
  assert.deepEqual(다른줄, ['| PATH | 마바대학교 | 국제협력처 국제협력과 |  |  |  | 답 옴 | 답장 확인 | `to:@ma.example.com` |']);
  // CRLF 원문도 줄끝을 지킨다
  const crlf = 픽스처명단.replace(/\n/g, '\r\n');
  const 새crlf = w.영업명단표갱신(crlf, { 'PATH|마바대학교': { status: '답 옴' } });
  assert.equal(새crlf.split('\r\n').length, crlf.split('\r\n').length);
  assert.doesNotMatch(새crlf.replace(/\r\n/g, ''), /\n/);
});

// ── 꾸러미 ────────────────────────────────────────────────────────────────────

test('꾸러미: 본문 조립은 서명 · 기관 자리표시자를 채우고, 파일럿 줄은 값이 없으면 줄째 지우며 서명 뺀 본문을 따로 준다', async () => {
  const k = await 불러오기('꾸러미.mjs'); const { shift, list, 가나 } = await 대상만들기();
  const a1 = shift.find((t) => t.id === 'SHIFT-A1');
  const g = k.초안문안조립({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필 });
  assert.equal(k.메일본문조립, k.초안문안조립);
  assert.equal(g.subject, a1.subject);
  assert.deepEqual(k.자리표시자찾기(g.subject, g.body), []);
  assert.match(g.body, /시험 강사 드림\nSYNK SHIFT 강사, SYNK 대표\n연락처 비공개 칸\nAI 강의 대표 과정 6개와 시간표: https:\/\/synk\.im\/ai\//);
  assert.doesNotMatch(g.bodyWithoutSignature, /시험 강사 드림|연락처 비공개 칸/);
  assert.ok(g.body.startsWith(g.bodyWithoutSignature.trim()));
  assert.doesNotMatch(g.body, /\n{3,}/);
  assert.doesNotMatch(g.body, /파일럿/);
  const g2 = k.초안문안조립({ target: a1, contact: {}, profile: { ...프로필, 파일럿결과한줄: '12월 파일럿 1회를 마쳤습니다.' } });
  assert.match(g2.body, /\n\n12월 파일럿 1회를 마쳤습니다\.\n\n/);
  const b10 = shift.find((t) => t.id === 'SHIFT-B10');
  assert.match(k.초안문안조립({ target: b10, contact: {}, profile: 프로필 }).body, /^안녕하세요, 소상공인시장진흥공단 서울 지역 센터 담당자님\./);
  assert.match(k.초안문안조립({ target: b10, contact: { orgDisplay: '소상공인시장진흥공단 서울중부센터' }, profile: 프로필 }).body, /^안녕하세요, 소상공인시장진흥공단 서울중부센터 담당자님\./);
  const b20 = shift.find((t) => t.id === 'SHIFT-B20');
  assert.match(k.초안문안조립({ target: b20, contact: { orgDisplay: '가나시장 상인회' }, profile: 프로필 }).body, /^안녕하세요, 가나시장 상인회 회장님과/);
  // 팔로업: 기관 · 보낸 날 · 과정 이름, 자리표시자 0건, 실적 주장 없음
  for (const stage of ['followup1', 'followup2']) {
    const f = k.초안문안조립({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, stage, firstSentAt: '2026-12-07T01:00:00Z' });
    assert.deepEqual(k.자리표시자찾기(f.subject, f.body), [], stage);
    assert.match(f.body, new RegExp(`^안녕하세요, ${정규식글(a1.org)} 담당자님\\.`));
    // CA2: 과정 이름은 고정 픽스처 값으로 구체 단언한다(빈 문자열이어도 통과하지 않게)
    assert.equal(k.과정이름(a1), '「사무직 AI 문서와 업무 자동화 하루 완성」 과정');
    assert.match(f.body, /12월 7일에 「사무직 AI 문서와 업무 자동화 하루 완성」 과정 관련해/);
    assert.doesNotMatch(f.body, /수강생 \d|\d+명|\d+%|고객사/);
    assert.ok(f.body.split('\n\n').length <= 5);
    assert.doesNotMatch(f.bodyWithoutSignature, /시험 강사 드림|연락처 비공개 칸/);
    assert.equal(k.체크리스트검사({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, ...f, stage, ledgerEntry: { firstSentAt: '2026-12-07T01:00:00Z' } }).ok, true);
  }
  // LAB · PATH 첫 메일은 비공개 틀이 있어야 한다
  const l1 = list.find((t) => t.id === 가나);
  assert.throws(() => k.초안문안조립({ target: l1, contact: {}, profile: 프로필 }), (e) => e.code === 'NO_TEMPLATE');
  const 자체 = k.초안문안조립({ target: l1, contact: 맞춤첫글, profile: 프로필 });
  assert.match(자체.body, /시험 강사 드림\nSYNK 대표/);
  assert.equal(자체.bodyWithoutSignature, '안녕하세요.\n\n학생 한국어 학습 협력을 여쭙고자 연락드립니다.\n');
});

test('꾸러미 GA7 · GB9 · CA4: 첨부를 말하는 문장은 실제 제안서 PDF가 붙을 때만 쓰고, 강사 소개서를 붙였다고 쓰지 않는다', async () => {
  const k = await 불러오기('꾸러미.mjs'); const { shift, list, 가나 } = await 대상만들기();
  const a1 = shift.find((t) => t.id === 'SHIFT-A1');
  const 첫날 = '2026-12-07T01:00:00Z';
  const f있음 = k.초안문안조립({ target: a1, profile: 프로필, stage: 'followup1', firstSentAt: 첫날, hasPdf: true });
  assert.equal(f있음.hasPdf, true);
  assert.match(f있음.body, /맞춤 제안서 PDF를 다시 함께 붙여 드립니다\./);
  const f없음 = k.초안문안조립({ target: a1, profile: 프로필, stage: 'followup1', firstSentAt: 첫날, hasPdf: false });
  assert.match(f없음.body, /검토하시는 데 맞춤 제안서나 추가 안내 자료가 필요하시면 편하게 말씀해 주세요\./);
  assert.doesNotMatch(f없음.body, /붙여 드립니다|붙입니다|첨부/);
  // LAB · PATH는 hasPdf를 줘도 제안서가 없으니 첨부 문장이 없다
  const l = k.초안문안조립({ target: list.find((t) => t.id === 가나), contact: 맞춤첫글, profile: 프로필, stage: 'followup1', firstSentAt: 첫날, hasPdf: true });
  assert.equal(l.hasPdf, false);
  assert.doesNotMatch(l.body, /붙여|붙입니다|첨부/);
  // 어느 대상 · 단계 · 첨부 여부에서도 「강사 소개서를 붙입니다」류가 남지 않고, 남은 첨부 약속은 실제 첨부와 맞는다
  let 검사수 = 0;
  for (const t of [...shift, ...list]) {
    for (const stage of ['initial', 'followup1', 'followup2']) {
      for (const hasPdf of [false, true]) {
        // GA7 · CA4: 지원 조합은 예외 없이 모두 만들어진다(삼키지 않는다)
        const g = k.초안문안조립({ target: t, contact: 맞춤첫글, profile: 프로필, stage, firstSentAt: 첫날, hasPdf });
        검사수 += 1;
        assert.doesNotMatch(g.body, /(?:강사 )?소개서(?:와|를|와 [^.\n]*)?\s*(?:붙입니다|붙여 드립니다|첨부)/, `${t.id} ${stage} ${hasPdf}`);
        assert.deepEqual(k.첨부약속검사(g.body, g.hasPdf), [], `${t.id} ${stage} ${hasPdf}`);
        if (!g.hasPdf) assert.deepEqual(k.첨부약속찾기(g.body), [], `${t.id} ${stage}`);
      }
    }
  }
  assert.equal(검사수, (shift.length + list.length) * 3 * 2);
  assert.equal(shift.length, 30);
  // 의도적으로 거절하는 조합: 비공개 맞춤 틀이 없는 LAB · PATH 첫 메일, 모르는 단계
  for (const t of list) assert.throws(() => k.초안문안조립({ target: t, contact: {}, profile: 프로필, stage: 'initial' }), (e) => e.code === 'NO_TEMPLATE', t.id);
  assert.throws(() => k.초안문안조립({ target: shift[0], contact: {}, profile: 프로필, stage: 'followup3' }), (e) => e.code === 'INVALID_STAGE');
  // 비공개 맞춤 본문이 첨부를 약속하면 체크리스트가 막는다
  const 약속 = { ...맞춤첫글, customBody: '안녕하세요.\n\n강사 소개서를 붙입니다.\n\n(공통 서명)' };
  const lt = list.find((t) => t.id === 가나);
  const g = k.초안문안조립({ target: lt, contact: 약속, profile: 프로필 });
  const r = k.체크리스트검사({ target: lt, contact: { ...약속, to: 'intl@ga.example.org' }, profile: 프로필, ...g });
  assert.deepEqual(r.problems.map((p) => p.code), ['ATTACHMENT_PROMISE_MISMATCH']);
});

test('꾸러미 체크리스트: 자리표시자 · 확인 필요 미확인 · From 없음 · 초안 상태(GA6) · 헤더 CRLF를 막는다', async () => {
  const k = await 불러오기('꾸러미.mjs'); const { shift } = await 대상만들기();
  const a1 = shift.find((t) => t.id === 'SHIFT-A1');
  const p = await 불러오기('파서.mjs');
  const [a4, b20] = p.출강목록파싱(출강픽스처);
  assert.deepEqual([a4.id, a4.verifyStatus, b20.id, b20.verifyStatus], ['SHIFT-A4', '확인 필요', 'SHIFT-B20', '확인 필요']);
  const 지금 = Date.parse('2026-12-10T00:00:00Z');
  const 검사 = (target, contact, profile, 더 = {}) => {
    const g = k.초안문안조립({ target, contact, profile, stage: 더.stage || 'initial', firstSentAt: 더.ledgerEntry?.firstSentAt });
    return k.체크리스트검사({ target, contact, profile, ...g, now: 지금, ...더 });
  };
  const 코드 = (r) => r.problems.map((x) => x.code);
  const A1 = { to: 'edu@a1.example.com' };
  assert.deepEqual(코드(검사(a1, A1, 프로필)), []);
  const r1 = 검사(a1, A1, { ...프로필, 강사이름: '' });
  assert.deepEqual(코드(r1), ['UNRESOLVED_PLACEHOLDER']);
  assert.match(r1.problems[0].message, /\[강사 이름 입력\]/);
  assert.deepEqual(코드(검사(a1, A1, { ...프로필, 강사연락처: '' })), ['UNRESOLVED_PLACEHOLDER']);
  assert.deepEqual(k.자리표시자찾기('[공식 누리집에서 확인] [센터 이름] [상인회 이름] [파일럿 결과 한 줄] (공통 서명)').length, 5);
  assert.deepEqual(k.자리표시자찾기('[강사 소개] [협력 강사 등록 문의] [다시 여쭙니다] [마지막으로 여쭙니다]'), []);
  assert.ok(코드(k.체크리스트검사({ target: a1, contact: A1, profile: 프로필, subject: '제목', body: '안녕하세요 [센터 이름] 담당자님' })).includes('UNRESOLVED_PLACEHOLDER'));
  // GA8: 보내는 주소 — 프로필 → 연결 계정 순, 둘 다 없으면 FROM_EMAIL_MISSING
  assert.deepEqual(코드(검사(a1, A1, { ...프로필, 보내는이메일: '' })), ['FROM_EMAIL_MISSING']);
  assert.deepEqual(코드(검사(a1, A1, { ...프로필, 보내는이메일: '' }, { fromEmail: 'drafts@example.com' })), []);
  assert.deepEqual(코드(검사(a1, A1, { ...프로필, 보내는이메일: 'not an address' }, { fromEmail: 'drafts@example.com' })), ['INVALID_FROM']);
  // 상인회 이름을 모르는 B20은 표시 이름이 있어야 한다
  const B20 = { to: 'm@market.example.com', confirmed: true, sourceUrl: 'https://city.example.org/x' };
  assert.ok(코드(검사(b20, B20, 프로필)).includes('UNRESOLVED_PLACEHOLDER'));
  assert.deepEqual(코드(검사(b20, { ...B20, orgDisplay: '가나시장 상인회' }, 프로필)), []);
  // 「확인 필요」: confirmed + https sourceUrl
  assert.deepEqual(코드(검사(a4, { to: 'hrd@a4.example.net' }, 프로필)), ['UNVERIFIED_TARGET']);
  assert.deepEqual(코드(검사(a4, { to: 'hrd@a4.example.net', confirmed: true, sourceUrl: 'http://a4.example.net' }, 프로필)), ['UNVERIFIED_TARGET']);
  assert.deepEqual(코드(검사(a4, { to: 'hrd@a4.example.net', confirmed: false, sourceUrl: 'https://a4.example.net' }, 프로필)), ['UNVERIFIED_TARGET']);
  assert.deepEqual(코드(검사(a4, { to: 'hrd@a4.example.net', confirmed: true, sourceUrl: 'https://a4.example.net/hrd' }, 프로필)), []);
  // 주소
  assert.deepEqual(코드(검사(a1, {}, 프로필)), ['INVALID_TO']);
  assert.deepEqual(코드(검사(a1, { to: 'edu@a1.example.com,x@example.net' }, 프로필)), ['INVALID_TO']);
  // GA6: 로컬 .eml만 있는 단계는 막지 않고, Gmail 초안 · 적재 중 · 불확실 · 이미 보낸 첫 메일만 막는다
  const 초안 = (rec, 더 = {}) => 코드(검사(a1, A1, 프로필, { ledgerEntry: { drafts: { initial: rec }, sentMessageIds: [], ...더 } }));
  assert.deepEqual(초안({ status: 'local', draftId: null, eml: 'x.eml' }), []);
  assert.deepEqual(초안({ draftId: null, local: true }), []); // 옛 꼴 로컬 기록
  assert.deepEqual(초안({ status: 'ready', draftId: 'r-1' }), ['ALREADY_PREPARED_OR_SENT']);
  assert.deepEqual(초안({ status: 'uploading', startedAt: new Date(지금 - 60_000).toISOString() }), ['DRAFT_UPLOAD_IN_PROGRESS']);
  assert.deepEqual(초안({ status: 'uploading', startedAt: new Date(지금 - 10 * 60_000).toISOString() }), ['DRAFT_NEEDS_RECONCILIATION']); // 끊긴 적재
  assert.deepEqual(초안({ status: 'uncertain' }), ['DRAFT_NEEDS_RECONCILIATION']);
  assert.deepEqual(초안({ uncertain: true, draftId: null }), ['DRAFT_NEEDS_RECONCILIATION']); // 옛 꼴
  assert.deepEqual(초안(undefined, { sentMessageIds: ['s-1'] }), ['ALREADY_PREPARED_OR_SENT']);
  // --강제: Gmail 초안 · 불확실은 넘기지만 적재 중(5분)은 넘기지 않는다
  assert.deepEqual(코드(검사(a1, A1, 프로필, { ledgerEntry: { drafts: { initial: { draftId: 'r' } } }, force: true })), []);
  assert.deepEqual(코드(검사(a1, A1, 프로필, { ledgerEntry: { drafts: { initial: { status: 'uncertain' } } }, force: true })), []);
  assert.deepEqual(코드(검사(a1, A1, 프로필, { ledgerEntry: { drafts: { initial: { status: 'uploading', startedAt: new Date(지금).toISOString() } } }, force: true })), ['DRAFT_UPLOAD_IN_PROGRESS']);
  assert.deepEqual(코드(검사(a1, A1, 프로필, { stage: 'followup1', ledgerEntry: { firstSentAt: '2026-12-07T00:00:00Z', drafts: { followup1: { draftId: 'r' } } } })), ['ALREADY_PREPARED_OR_SENT']);
  assert.deepEqual(코드(검사(a1, A1, 프로필, { stage: 'followup1', ledgerEntry: { drafts: {} } })), ['NOT_SENT_YET']);
  // 헤더 인젝션
  const 몸 = k.초안문안조립({ target: a1, contact: {}, profile: 프로필 }).body;
  for (const subject of ['제목\r\nBcc: evil@example.net', '제목\nX: y', '제목\u0000', '제목‮']) {
    assert.deepEqual(코드(k.체크리스트검사({ target: a1, contact: A1, profile: 프로필, subject, body: 몸 })), ['HEADER_INJECTION'], JSON.stringify(subject));
  }
  assert.deepEqual(코드(k.체크리스트검사({ target: a1, contact: A1, profile: 프로필, subject: '제목', body: `${몸}\u0007` })), ['INVALID_BODY']);
});

test('꾸러미: shift-ops 제안서 HTML · (주입) PDF와 multipart/mixed .eml(본문 · 첨부 base64)을 비공개 폴더에 만든다', async (t) => {
  const k = await 불러오기('꾸러미.mjs'); const { shift } = await 대상만들기();
  const a1 = shift.find((x) => x.id === 'SHIFT-A1');
  const d = 임시폴더(t);
  const 가짜PDF = Buffer.from('%PDF-1.4\n가짜 제안서\n%%EOF\n');
  const 그림 = [];
  const renderPdf = (html, pdf, opt) => { 그림.push({ html, pdf, opt }); fs.writeFileSync(pdf, 가짜PDF); return { ok: true, pdfPath: pdf }; };
  const r = k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, stage: 'initial', outDir: d, withPdf: true, renderPdf, now: Date.parse('2026-12-07T00:00:00Z') });
  assert.equal(r.ok, true);
  assert.equal(r.hasPdf, true);
  assert.equal(그림.length, 1);
  assert.equal(path.basename(r.proposal.htmlPath), '제안서_SHIFT-A1.html');
  assert.equal(path.basename(r.proposal.pdfPath), '제안서_SHIFT-A1.pdf');
  const html = fs.readFileSync(r.proposal.htmlPath, 'utf8');
  assert.match(html, new RegExp(`${정규식글(a1.org)}에 드리는 SYNK SHIFT 맞춤 제안서`));
  assert.match(html, /2026-12-07/);
  const 미리 = JSON.parse(fs.readFileSync(r.previewPath, 'utf8'));
  assert.equal(미리.subject, a1.subject);
  assert.deepEqual(미리.attachments, [{ filename: '제안서_SHIFT-A1.pdf', bytes: 가짜PDF.length }]);
  if (process.platform !== 'win32') for (const f of [r.emlPath, r.previewPath, r.proposal.htmlPath]) assert.equal(fs.statSync(f).mode & 0o777, 0o600, f);
  // MIME 해부
  const eml = fs.readFileSync(r.emlPath, 'utf8');
  assert.ok(r.eml.equals(fs.readFileSync(r.emlPath)));
  const m = mime(eml);
  assert.match(m.머리, /^From: sales@example\.com\r\nTo: edu@a1\.example\.com\r\nSubject: =\?UTF-8\?B\?/);
  assert.match(m.머리, /\r\nDate: Mon, 07 Dec 2026 00:00:00 \+0000\r\n/);
  assert.match(m.머리, /\r\nMIME-Version: 1\.0\r\n/);
  for (const 줄 of m.머리.split('\r\n')) assert.ok(줄.length <= 78, 줄);
  const 제목조각 = [...m.머리.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)].map((x) => Buffer.from(x[1], 'base64'));
  assert.ok(제목조각.length >= 2 && 제목조각.every((b) => b.length <= 39));
  // GA6 · CA2: encoded-word 조각마다 그 자체로 온전한 UTF-8이어야 한다(글자 중간에서 잘리면 fatal 디코더가 던진다)
  const 조각글 = 제목조각.map((b) => new TextDecoder('utf-8', { fatal: true }).decode(b));
  assert.equal(조각글.join(''), a1.subject);
  assert.equal(m.칸들.length, 2);
  assert.match(m.칸들[0].머리, /Content-Type: text\/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64/);
  assert.equal(m.글, r.body.replace(/\n/g, '\r\n'));
  assert.equal(m.첨부.length, 1);
  assert.deepEqual(m.첨부이름, ['제안서_SHIFT-A1.pdf']);
  assert.match(m.첨부[0].머리, /Content-Type: application\/pdf; name="=\?UTF-8\?B\?/);
  assert.ok(Buffer.from(m.첨부[0].몸.replace(/\r\n/g, ''), 'base64').equals(가짜PDF));
  assert.match(m.글, /맞춤 제안서 PDF를 붙입니다\./); // 본문이 말한 첨부 = 실제 첨부
  assert.doesNotMatch(m.글, /소개서[^.\n]*붙입니다/);
  // 다시 만들기: 원장에 같은 단계 Gmail 초안이 있으면 막힌다(로컬 기록만 있으면 다시 만들 수 있다)
  assert.throws(() => k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, outDir: d, ledgerEntry: { drafts: { initial: { draftId: 'r-1', eml: 'x' } } } }), (e) => e.code === 'ALREADY_PREPARED_OR_SENT' && e.problems.length === 1);
  assert.equal(k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, outDir: d, ledgerEntry: { drafts: { initial: { status: 'local', draftId: null } } } }).ok, true);
  // 체크리스트가 막으면 파일을 하나도 쓰지 않는다
  const d2 = 임시폴더(t);
  assert.throws(() => k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: { ...프로필, 강사이름: '' }, outDir: d2 }), (e) => e.code === 'UNRESOLVED_PLACEHOLDER');
  assert.deepEqual(fs.readdirSync(d2), []);
});

test('꾸러미 GA7 · CA4: 실제 .eml MIME의 attachment 수 · 파일 이름이 본문의 첨부 약속과 맞는다(SHIFT 첫 메일 · 팔로업, LAB --pdf 무시)', async (t) => {
  const k = await 불러오기('꾸러미.mjs'); const { shift, list, 가나 } = await 대상만들기();
  const a1 = shift.find((x) => x.id === 'SHIFT-A1'), b2 = shift.find((x) => x.id === 'SHIFT-B2');
  const 가짜PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
  const renderPdf = (html, pdf) => { fs.writeFileSync(pdf, 가짜PDF); return { ok: true, pdfPath: pdf }; };
  const 원장 = { firstSentAt: '2026-12-01T00:00:00Z', lastSentAt: '2026-12-01T00:00:00Z', sentMessageIds: ['s'], drafts: {} };
  const 경우 = [
    { target: a1, stage: 'initial', withPdf: true, 첨부: ['제안서_SHIFT-A1.pdf'], 말: /맞춤 제안서 PDF를 붙입니다\./ },
    { target: a1, stage: 'initial', withPdf: false, 첨부: [], 말: /필요하시면 바로 보내 드리겠습니다/ },
    { target: b2, stage: 'initial', withPdf: false, 첨부: [], 말: /필요하시면 바로 보내 드리겠습니다/ },
    { target: a1, stage: 'followup1', withPdf: true, 첨부: ['제안서_SHIFT-A1.pdf'], 말: /맞춤 제안서 PDF를 다시 함께 붙여 드립니다\./ },
    { target: a1, stage: 'followup1', withPdf: false, 첨부: [], 말: /맞춤 제안서나 추가 안내 자료가 필요하시면 편하게 말씀해 주세요\./ },
    { target: a1, stage: 'followup2', withPdf: true, 첨부: [], 말: /마지막으로 여쭙는/, 무시: true }, // 마지막 팔로업은 붙이지 않는다
    { target: list.find((x) => x.id === 가나), stage: 'followup1', withPdf: true, 첨부: [], 말: /추가 안내 자료가 필요하시면/, 무시: true },
  ];
  for (const c of 경우) {
    const d = 임시폴더(t);
    const r = k.꾸러미만들기({ target: c.target, contact: { to: 'x@target.example.org', ...맞춤첫글, confirmed: true, sourceUrl: 'https://target.example.org/' }, profile: 프로필, stage: c.stage, outDir: d, withPdf: c.withPdf, renderPdf, ledgerEntry: c.stage === 'initial' ? null : 원장, now: Date.parse('2026-12-07T00:00:00Z') });
    const m = mime(r.eml);
    const 이름 = `${c.target.id} ${c.stage} pdf=${c.withPdf}`;
    assert.equal(m.첨부.length, c.첨부.length, 이름);
    assert.deepEqual(m.첨부이름, c.첨부, 이름);
    assert.match(m.글, c.말, 이름);
    assert.equal(r.hasPdf, c.첨부.length > 0, 이름);
    assert.equal(r.pdfIgnored, Boolean(c.무시), 이름);
    assert.deepEqual(k.첨부약속검사(m.글, m.첨부.length > 0), [], 이름);
    assert.doesNotMatch(m.글, /강사 소개서를 (?:다시 )?(?:함께 )?붙|강사 소개서와[^.\n]*붙/, 이름);
    assert.match(m.머리, /^From: sales@example\.com\r\n/m, 이름);
  }
});

test('꾸러미 CA5: --pdf인데 PDF를 못 만들면 첨부 없이 조용히 성공하지 않고 PDF_RENDER_FAILED로 막는다(.eml 없음)', async (t) => {
  const k = await 불러오기('꾸러미.mjs'); const { shift, 모두 } = await 대상만들기();
  const a1 = shift.find((x) => x.id === 'SHIFT-A1');
  for (const renderPdf of [() => ({ ok: false, error: 'Chrome을 찾지 못했다' }), () => { throw new Error('렌더 프로세스가 죽었다'); }, () => null]) {
    const d = 임시폴더(t);
    assert.throws(() => k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, outDir: d, withPdf: true, renderPdf }), (e) => e.code === 'PDF_RENDER_FAILED');
    const 남은 = []; const 걷기 = (x) => { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const p = path.join(x, e.name); if (e.isDirectory()) 걷기(p); else 남은.push(e.name); } };
    걷기(d);
    assert.equal(남은.some((f) => f.endsWith('.eml')), false);
  }
  // CLI도 원인을 분명히 던진다
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  const 보관 = path.join(임시폴더(t), '영업');
  const w = await 불러오기('원장.mjs');
  w.초기화({ dir: 보관 });
  fs.writeFileSync(path.join(보관, '프로필.json'), JSON.stringify(프로필));
  w.연락처저장({ dir: 보관, id: 'SHIFT-A1', to: 'edu@a1.example.com' });
  await assert.rejects(cli.main(['꾸러미', 'SHIFT-A1', '--pdf', '--실행', '--보관폴더', 보관], { 출력: () => {}, targets: 모두, store: 가짜보관소(), renderPdf: () => ({ ok: false, error: 'Chrome을 찾지 못했다' }) }), (e) => e.code === 'PDF_RENDER_FAILED' && /Chrome을 찾지 못했다/.test(e.message));
  assert.deepEqual(w.원장읽기({ dir: 보관 }).entries, {});
});

test('꾸러미 GA8: From은 프로필 → 연결 계정 순으로 정하고, 없으면 FROM_EMAIL_MISSING — 만든 .eml에는 언제나 From이 있다', async (t) => {
  const k = await 불러오기('꾸러미.mjs'); const { shift } = await 대상만들기();
  const a1 = shift.find((x) => x.id === 'SHIFT-A1');
  assert.throws(() => k.eml만들기({ to: 'a@example.org', subject: 'Hello', body: '본문' }), (e) => e.code === 'FROM_EMAIL_MISSING');
  const d = 임시폴더(t);
  assert.throws(() => k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: { ...프로필, 보내는이메일: '' }, outDir: d }), (e) => e.code === 'FROM_EMAIL_MISSING');
  assert.deepEqual(fs.readdirSync(d), []);
  const r = k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: { ...프로필, 보내는이메일: '' }, outDir: d, fromEmail: 'Drafts@Example.com' });
  assert.equal(r.from, 'drafts@example.com');
  assert.match(mime(r.eml).머리, /^From: drafts@example\.com\r\n/);
  const r2 = k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, outDir: 임시폴더(t), fromEmail: 'drafts@example.com' });
  assert.match(mime(r2.eml).머리, /^From: sales@example\.com\r\n/); // 프로필이 먼저
});

test('eml만들기: 헤더 CRLF · 첨부 이름 인젝션 · 10MB 상한을 막는다', async () => {
  const k = await 불러오기('꾸러미.mjs');
  const 기본 = { from: 'sales@example.com', to: 'a@example.org', subject: 'Hello', body: '본문' };
  assert.throws(() => k.eml만들기({ ...기본, subject: 'x\r\nBcc: c@example.net' }), (e) => e.code === 'HEADER_INJECTION');
  assert.throws(() => k.eml만들기({ ...기본, to: 'a@example.org\r\nBcc: c@example.net' }), (e) => e.code === 'INVALID_TO');
  assert.throws(() => k.eml만들기({ ...기본, from: 'x y@example.net' }), (e) => e.code === 'INVALID_TO');
  assert.throws(() => k.eml만들기({ ...기본, attachments: [{ filename: 'a.pdf\r\nX: y', content: Buffer.from('1') }] }), (e) => e.code === 'HEADER_INJECTION');
  assert.throws(() => k.eml만들기({ ...기본, attachments: [{ filename: 'a.pdf', content: Buffer.from('1'), contentType: 'application/pdf\r\nX: y' }] }), (e) => e.code === 'HEADER_INJECTION');
  assert.throws(() => k.eml만들기({ ...기본, attachments: [{ filename: 'a.pdf', content: Buffer.alloc(k.첨부상한 + 1) }] }), (e) => e.code === 'ATTACHMENT_TOO_LARGE');
  const 아스키 = k.eml만들기({ ...기본, attachments: [{ filename: 'p.pdf', content: Buffer.from('%PDF') }] }).toString();
  assert.match(아스키, /^From: sales@example\.com\r\n/);
  assert.match(아스키, /\r\nSubject: Hello\r\n/);
  assert.match(아스키, /Content-Disposition: attachment; filename="p\.pdf"/);
});

// ── 지메일 ────────────────────────────────────────────────────────────────────

test('지메일 CA7: founder@synk.im 임시보관함 연결은 FOUNDER_NOT_ALLOWED, 넓은 스코프는 MAIL_SCOPE, 정상 계정은 자격 보관소에만 저장', async () => {
  const g = await 불러오기('지메일.mjs');
  const store = 가짜보관소();
  const clients = async () => ({ gmail: 앱 });
  const 승인 = (address, scope = `openid email ${g.GMAIL_COMPOSE_SCOPE}`) => async ({ client, scope: 요청 }) => {
    assert.equal(client.id, 앱.id);
    assert.equal(요청, `openid email ${g.GMAIL_COMPOSE_SCOPE}`);
    return { address, refreshToken: 'rt-x', scope };
  };
  await assert.rejects(g.임시보관함연결({ store, clients, authorize: 승인('founder@synk.im') }), (e) => e.code === 'FOUNDER_NOT_ALLOWED');
  await assert.rejects(g.임시보관함연결({ store, clients, authorize: 승인('Founder@Synk.im') }), (e) => e.code === 'FOUNDER_NOT_ALLOWED');
  await assert.rejects(g.임시보관함연결({ store, clients, authorize: 승인('sales@example.com', `openid email ${g.GMAIL_COMPOSE_SCOPE} https://www.googleapis.com/auth/gmail.send`) }), (e) => e.code === 'MAIL_SCOPE');
  await assert.rejects(g.임시보관함연결({ store, clients: async () => ({}), authorize: 승인('sales@example.com') }), (e) => e.code === 'MAIL_CONFIG');
  assert.equal(store.칸.size, 0);
  const r = await g.임시보관함연결({ store, clients, authorize: 승인('Sales@Example.com') });
  assert.equal(r.email, 'sales@example.com');
  assert.deepEqual([...store.칸.keys()], ['SYNK/SALES/gmail-draft-account']);
  assert.deepEqual(g.임시보관함계정읽기(store), { email: 'sales@example.com', refreshToken: 'rt-x', clientId: 앱.id, clientSecret: '' });
  const store2 = 가짜보관소({ 'SYNK/AUTO/mail-accounts': { schema: 'synk-auto-mail-index/v1', client: { id: '111111111111-other.apps.googleusercontent.com' }, accounts: [] } });
  assert.deepEqual((await g.임시보관함연결({ store: store2, clients, authorize: 승인('sales@example.com') })).warnings, [{ code: 'PROJECT_SHARED_WITH_READONLY' }]);
});

test('지메일: 임시보관함적재는 토큰을 갱신하고 draftPostOnly로 drafts.create만 부른다 · 5xx는 불확실로 돌려준다', async () => {
  const g = await 불러오기('지메일.mjs');
  const eml = Buffer.from('From: a@example.org\r\nTo: c@example.net\r\nSubject: x\r\n\r\nhi\r\n');
  let 받은;
  const 망 = 가짜망({ 메일함: { 'sales@example.com': { sent: [], inbox: [] } }, 초안: (body) => { 받은 = body; return 응답(200, { id: 'r-123', message: { id: 'm-456', threadId: 't' } }); } });
  const account = { email: 'sales@example.com', refreshToken: 'rt-draft-sales@example.com', clientId: 앱.id, clientSecret: '' };
  const r = await g.임시보관함적재({ emlBuffer: eml, account, fetchImpl: 망.fetchImpl });
  assert.deepEqual(r, { ok: true, draftId: 'r-123', messageId: 'm-456', account: 'sales@example.com' });
  assert.ok(Buffer.from(받은.message.raw, 'base64url').equals(eml));
  assert.doesNotMatch(받은.message.raw, /[+/=]/);
  assert.deepEqual(망.호출.map((c) => [c.method, c.url]), [['POST', 'https://oauth2.googleapis.com/token'], ['POST', g.DRAFT_CREATE_URL]]);
  const 실패 = 가짜망({ 초안: () => 응답(503, {}) });
  assert.deepEqual(await g.임시보관함적재({ emlBuffer: eml, account, fetchImpl: 실패.fetchImpl }), { ok: false, code: 'DRAFT_HTTP_503', uncertain: true });
  const 거절 = 가짜망({ 초안: () => 응답(400, {}) });
  assert.deepEqual(await g.임시보관함적재({ emlBuffer: eml, account, fetchImpl: 거절.fetchImpl }), { ok: false, code: 'DRAFT_HTTP_400', uncertain: false });
  assert.deepEqual(await g.임시보관함적재({ emlBuffer: eml, account: { ...account, email: 'founder@synk.im' }, fetchImpl: 거절.fetchImpl }), { ok: false, code: 'FOUNDER_NOT_ALLOWED', uncertain: false });
});

test('지메일 GB1 · GB6: 영업 발송은 준비한 초안 · 아는 스레드 · 운영자 등록 발송만(기관 이름 든 일반 업무 메일은 아님), 회신은 보낸 스레드 전체와 이어진 회신 제목만', async () => {
  const g = await 불러오기('지메일.mjs');
  const { 모두, shift, 가나, 다라, 마바 } = await 대상만들기();
  const a1 = shift.find((x) => x.id === 'SHIFT-A1');
  const now = Date.parse('2026-12-10T00:00:00Z');
  const 메일함 = {
    'me@example.com': {
      sent: [
        // 가나: 준비한 초안(12-04) 뒤 같은 제목으로 보냄 → 영업 발송
        { id: 's-ga', to: '"국제팀" <intl@ga.example.org>', subject: '협력 문의 드립니다', t: now - 3 * 일, threadId: 'th-ga' },
        // 가나 도메인의 다른 사람에게 보낸 무관한 업무 메일 → 영업 발송 아님
        { id: 's-ga-biz', to: 'billing@ga.example.org', subject: '세금계산서 발행 건', t: now - 2 * 일, threadId: 'th-biz' },
        // 준비하기 전에 보낸 같은 제목 → 아님
        { id: 's-ga-old', to: 'intl@ga.example.org', subject: '협력 문의 드립니다', t: now - 8 * 일, threadId: 'th-old' },
        // 마바: 등록 주소가 marketing@ — 초안 없이 보냈지만 운영자가 발송등록(제목)했다 → 영업 발송
        { id: 's-ma', to: 'marketing@ma.example.com', subject: '마바대학교 유학생 한국어 협력 제안', t: now - 3 * 일, threadId: 'th-ma' },
        // 다라(GB6): 영업 초안 · 발송 이력이 없는 기관에 기관 이름이 든 일반 업무 메일 → 영업 발송 아님
        { id: 's-da-biz', to: 'info@da.example.net', subject: '다라대학교 증명서 발급 문의', t: now - 3 * 일, threadId: 'th-da-biz' },
        // SHIFT-A1: 정본 제목 그대로 보냈고 운영자가 그 스레드를 발송등록했다 → 영업 발송
        { id: 's-a1', to: 'edu@a1.example.com', subject: a1.subject, t: now - 3 * 일, threadId: 'th-a1' },
        // SHIFT-A2: 정본 제목 그대로지만 초안 · 등록 · 아는 스레드가 없다 → 영업 발송 아님
        { id: 's-a2', to: 'edu@a2.example.com', subject: shift.find((x) => x.id === 'SHIFT-A2').subject, t: now - 3 * 일, threadId: 'th-a2' },
        { id: 's0', to: 'edu@a1.example.com', subject: a1.subject, t: now - 90 * 일 }, // 조회 기간 밖
      ],
      inbox: [
        { id: 'i-ga', from: '국제교류팀 <staff@mail.ga.example.org>', subject: 'Re: 협력 문의 — 인증번호 482913, 자세한 건 https://x.example.org/a?token=abc 또는 kim@example.org', t: now - 일, threadId: 'th-ga' },
        // GB7: 참조로 받은 다른 기관 담당자가 같은 스레드에 전체 답장 → 회신(주소 필터 없이 스레드 직접 조회)
        { id: 'i-ga-cc', from: '협력기관 <partner@coop.example.net>', subject: 'Re: 협력 문의 드립니다', t: now - 일 / 2, threadId: 'th-ga' },
        { id: 'i-ga-news', from: 'info@ga.example.org', subject: '입학 설명회 안내', t: now - 일, threadId: 'th-news' }, // 다른 스레드 · 회신 제목 아님
        { id: 'i-ga-no', from: 'noreply@ga.example.org', subject: 'Re: 협력 문의 드립니다', t: now - 일, threadId: 'th-ga' }, // 시스템 주소
        { id: 'i-ga-ooo', from: 'intl@ga.example.org', subject: '자동 회신: 부재중', t: now - 일, threadId: 'th-ga', auto: 'auto-replied' }, // Auto-Submitted
        { id: 'i-ga-before', from: 'intl@ga.example.org', subject: 'Re: 협력 문의 드립니다', t: now - 9 * 일, threadId: 'th-ga' }, // 첫 발송 전
        { id: 'i-ma', from: '"마케팅팀" <marketing@ma.example.com>', subject: 'Re: 마바대학교 유학생 한국어 협력 제안', t: now - 일, threadId: 'th-ma' }, // 등록 주소 marketing@ → 회신
        { id: 'i-ma-promo', from: 'marketing@ma.example.com', subject: '캠퍼스 소식지', t: now - 일, threadId: 'th-promo' }, // 같은 주소라도 다른 스레드 소식지는 아님
        { id: 'i-da', from: 'info@da.example.net', subject: 'Re: 협력 문의', t: now - 일, threadId: 'th-da' }, // 다라는 보낸 적이 없다 → 회신 아님
        { id: 'i-a1', from: 'MAILER-DAEMON <mailer-daemon@a1.example.com>', subject: '배달 실패', t: now - 일, threadId: 'th-a1' },
        { id: 'i-a1-fwd', from: '교육팀 <hrd@a1.example.com>', subject: `RE: ${a1.subject}`, t: now - 일, threadId: 'th-other' }, // 다른 스레드지만 이어진 회신 제목
      ],
    },
    'founder@synk.im': { sent: [{ id: 'f1', to: 'edu@a1.example.com', subject: a1.subject, t: now - 일 }], inbox: [] },
  };
  const 망 = 가짜망({ 메일함 });
  const accounts = { schema: 'synk-auto-mail-accounts/v1', client: { id: 앱.id, secret: '' }, accounts: [{ email: 'founder@synk.im', refreshToken: 'rt-founder@synk.im' }, { email: 'me@example.com', refreshToken: 'rt-me@example.com' }] };
  const contacts = {
    'SHIFT-A1': { to: 'edu@a1.example.com', domains: ['a1.example.com'] },
    [가나]: { to: 'intl@ga.example.org', domains: ['ga.example.org'] },
    [다라]: { to: 'info@da.example.net', ...맞춤첫글 },
    [마바]: { to: 'marketing@ma.example.com' },
    'SHIFT-A2': { to: 'edu@a2.example.com' },
  };
  const ledger = {
    [가나]: { drafts: { initial: { subject: '협력 문의 드립니다', preparedAt: new Date(now - 6 * 일).toISOString(), draftId: 'r-1' } } },
    [마바]: { manualSent: [{ stage: 'initial', subject: '마바대학교 유학생 한국어 협력 제안', registeredAt: new Date(now - 일).toISOString() }] },
    'SHIFT-A1': { manualSent: [{ stage: 'initial', threadId: 'th-a1', subject: '', registeredAt: new Date(now - 일).toISOString() }] },
  };
  const r = await g.발송회신조회({ accounts, targets: 모두, contacts, ledger, sinceDays: 30, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(r.scanned, ['me@example.com']);
  assert.deepEqual(r.errors, []);
  assert.equal(망.호출.filter((c) => c.url.endsWith('/token') && String(c.body).includes('founder')).length, 0);
  assert.deepEqual(r.results[가나].sent.map((x) => [x.messageId, x.threadId, x.to, x.stage, x.via]), [['s-ga', 'th-ga', 'intl@ga.example.org', 'initial', 'draft']]);
  assert.deepEqual(r.results[가나].replies.map((x) => x.messageId).sort(), ['i-ga', 'i-ga-cc']);
  assert.equal(r.results[가나].replies.find((x) => x.messageId === 'i-ga-cc').fromDomain, 'coop.example.net');
  assert.ok(망.호출.some((c) => c.url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/threads/th-ga?')), '보낸 스레드는 threads API로 직접 읽는다');
  const 회신 = r.results[가나].replies[0];
  assert.equal(회신.fromDomain, 'mail.ga.example.org'); // 하위 도메인도 대상 도메인으로 맞춘다
  assert.equal(회신.threadId, 'th-ga');
  assert.doesNotMatch(회신.maskedSubject, /482913|token=abc|kim@|https?:/);
  assert.deepEqual(r.results[마바].sent.map((x) => [x.messageId, x.via, x.stage]), [['s-ma', 'manual', 'initial']]);
  assert.deepEqual(r.results[마바].replies.map((x) => x.messageId), ['i-ma']); // GB6: 등록 주소 marketing@는 자동 발신자가 아니다
  assert.deepEqual(r.results[다라], { sent: [], replies: [] }); // 기관 이름 든 일반 업무 메일은 영업 발송이 아니고, 연락하지 않은 곳의 메일은 회신이 아니다
  assert.deepEqual(r.results['SHIFT-A1'].sent.map((x) => [x.messageId, x.via]), [['s-a1', 'manual']]);
  assert.deepEqual(r.results['SHIFT-A1'].replies.map((x) => x.messageId), ['i-a1-fwd']); // mailer-daemon 제외 · 이어진 회신 제목 인정
  assert.deepEqual(r.results['SHIFT-A2'].sent, []); // 정본 제목이라도 초안 · 등록 · 아는 스레드가 없으면 아니다
  assert.equal(r.results['SHIFT-A3'], undefined); // 연락처 · 도메인이 없는 곳은 묻지 않는다
  assert.deepEqual(r.accountStatus, { 'me@example.com': { ok: true, truncated: false, error: null } });
  assert.doesNotMatch(JSON.stringify(r.results[가나].replies), /staff@|kim@/);
  assert.ok(망.호출.every((c) => c.method === 'GET' || c.url === 'https://oauth2.googleapis.com/token'));
  // 자동 발신자 판정 단위
  const 기준 = { 주소들: ['info@ma.example.com'], 도메인들: [] };
  assert.equal(g.자동발신자인가('info@ma.example.com', '', 기준), false);
  assert.equal(g.자동발신자인가('marketing@ma.example.com', '', 기준), false);
  assert.equal(g.자동발신자인가('newsletter@ma.example.com', '', 기준), false); // 시스템 주소가 아니면 거르지 않는다
  for (const a of ['noreply@x.example.org', 'no-reply@x.example.org', 'donotreply@x.example.org', 'do-not-reply@x.example.org', 'mailer-daemon@x.example.org', 'postmaster@x.example.org', 'bounces@x.example.org', 'bounce+abc@x.example.org']) assert.equal(g.자동발신자인가(a, '', 기준), true, a);
  assert.equal(g.자동발신자인가('info@ma.example.com', 'auto-generated', 기준), true);
  assert.equal(g.자동발신자인가('x@ma.example.com', 'no', 기준), false);
  assert.equal(g.제목맞음('Re: [다시 여쭙니다] 협력 문의', '협력 문의'), true);
  assert.equal(g.제목맞음('답장: 협력 강사 등록 문의드립니다', '[협력 강사 등록 문의] 협력 강사 등록 문의드립니다 (SYNK)'), true);
  assert.equal(g.제목맞음('세금계산서', '협력 문의'), false);
});

// ── 팔로업(통합) ──────────────────────────────────────────────────────────────

function 판짜기(t) {
  const 폴더 = 임시폴더(t, 'synk-sales-flow-');
  const 로컬 = path.join(폴더, 'local');
  fs.mkdirSync(path.join(로컬, 'synk'), { recursive: true });
  fs.writeFileSync(path.join(로컬, 'synk', 'telegram.env'), `TELEGRAM_BOT_TOKEN=${운영토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 시험설정 = path.join(폴더, 'test-telegram.env');
  fs.writeFileSync(시험설정, `TELEGRAM_BOT_TOKEN=${봇토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 액션상태 = path.join(폴더, 'ta', 'state.json');
  const actionEnv = { SYNK_TELEGRAM_BOT_TOKEN: 봇토큰, SYNK_TELEGRAM_ALLOWED_USERS: String(나), SYNK_TELEGRAM_ENV: 시험설정, LOCALAPPDATA: 로컬, SYNK_TELEGRAM_ACTIONS_STATE: 액션상태 };
  const dir = path.join(폴더, '영업');
  return { 폴더, dir, 액션상태, actionEnv };
}
const 상태읽기 = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
// 항목이 둘 이상일 때 먼저 만든 것 — 열쇠(무작위 10자리)가 숫자로만 나오면 객체 맨 앞에 서서 Object.values(...)[0]이 나중 항목을 집는다(12-17 CI)
const 첫항목 = (s) => Object.values(s.items).sort((a, b) => a.seq - b.seq)[0];
function 액션고치기(f, refId, status) {
  const s = 상태읽기(f);
  // GC6: 새 refId는 <vaultId>/<id>/<stage>/e<세대> — 시험은 「id:stage」로도 고른다
  const 맞음 = (x) => x.refId === refId || `${x.meta?.id}:${x.meta?.stage}` === refId;
  const it = Object.values(s.items).find((x) => 맞음(x) && x.status === 'pending');
  assert.ok(it, `pending ${refId}가 없다`);
  it.status = status; it.decidedAt = new Date().toISOString();
  fs.writeFileSync(f, JSON.stringify(s));
}
const 읽기계정 = async () => ({ client: 앱, accounts: [{ email: 'me@example.com', refreshToken: 'rt-me@example.com' }] });

/** 작은 판: 다라 한 곳에 첫 메일을 T0에 보냈다(followupDays 3) */
async function 작은판(t, { 초안 = () => 응답(200, { id: 'r-1', message: { id: 'm-1' } }), 연결 = true, 더메일 = {} } = {}) {
  const w = await 불러오기('원장.mjs');
  const 판 = 판짜기(t);
  const 대 = await 대상만들기();
  const T0 = Date.parse('2026-12-07T01:00:00Z');
  w.초기화({ dir: 판.dir });
  fs.writeFileSync(path.join(판.dir, '프로필.json'), JSON.stringify({ ...프로필, 보내는이메일: 'me@example.com' }));
  w.연락처저장({ dir: 판.dir, id: 대.다라, org: '다라대학교', to: 'global@da.example.net', followupDays: 3, ...맞춤첫글 });
  w.발송등록({ dir: 판.dir, id: 대.다라, org: '다라대학교', subject: '협력 문의', now: T0 }); // 초안 없이 보낸 첫 메일(GB6)
  const 메일함 = { 'me@example.com': { sent: [{ id: 's', to: 'global@da.example.net', subject: '협력 문의', t: T0, threadId: 'th-da' }], inbox: [], ...더메일 } };
  let 초안수 = 0;
  const store = 연결 ? 가짜보관소(초안자격('me@example.com')) : 가짜보관소();
  const 망 = 가짜망({ 메일함, 초안: (...a) => { 초안수 += 1; return 초안(...a); }, 자격: store });
  const 알림 = [];
  const 공통 = {
    repo: ROOT, dir: 판.dir, fetchImpl: 망.fetchImpl, store, readAccounts: 읽기계정, actionEnv: 판.actionEnv, actionStateFile: 판.액션상태,
    actionTarget: `telegram:${나}`, notify: async ({ text }) => { 알림.push(text); return { ok: true }; }, execute: true, targets: 대.모두,
  };
  return { 판, 대, T0, 메일함, 망, 공통, 알림, 초안수: () => 초안수 };
}

test('팔로업 CA6: 시험 자리에서 fetchImpl · actionStateFile 없이 동기화하면 운영 호출 전에 거절한다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = 판짜기(t);
  w.초기화({ dir: 판.dir });
  await assert.rejects(f.동기화({ dir: 판.dir, execute: true }), (e) => e.code === 'TEST_ISOLATION' && e.exitCode === 2);
  await assert.rejects(f.동기화({ dir: 판.dir, execute: true, fetchImpl: async () => { throw new Error('불리면 안 된다'); } }), (e) => e.code === 'TEST_ISOLATION');
  assert.equal(f.시험자리인가(path.join(os.tmpdir(), 'x'), {}), true);
});

test('팔로업 통합: 발송 → 연락함, 회신 → 답 옴 + 알림, 5일 무응답 → 버튼 · 중복 없음, 승인 → .eml + 임시보관함 + done, 거절 → done_rejected · 다시 묻지 않음, 공개 명단', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const p = await 불러오기('파서.mjs');
  const 판 = 판짜기(t);
  const 대 = await 대상만들기();
  const { 가나, 다라 } = 대;
  const a1 = 대.shift.find((x) => x.id === 'SHIFT-A1');
  const T0 = Date.parse('2026-12-07T01:00:00Z');
  w.초기화({ dir: 판.dir });
  fs.writeFileSync(path.join(판.dir, '프로필.json'), JSON.stringify({ ...프로필, 강사연락처: '010-1234-5678 · lecturer@example.com', 보내는이메일: 'sales@example.com' }));
  w.연락처저장({ dir: 판.dir, id: 'SHIFT-A1', to: 'edu@a1.example.com' });
  w.연락처저장({ dir: 판.dir, id: 가나, to: 'intl@ga.example.org', domains: ['ga.example.org'], ...맞춤첫글 });
  w.연락처저장({ dir: 판.dir, id: 다라, to: 'global@da.example.net', domains: ['da.example.net'], ...맞춤첫글 });
  // GB6: 초안 없이 Gmail에서 바로 보낸 첫 메일은 운영자가 발송등록해야 영업 발송으로 센다
  w.발송등록({ dir: 판.dir, id: 'SHIFT-A1', org: a1.org, subject: a1.subject, now: T0 });
  for (const id of [가나, 다라]) w.발송등록({ dir: 판.dir, id, subject: '협력 문의', now: T0 });
  const 메일함 = {
    'me@example.com': {
      sent: [
        { id: 's-a1', to: 'edu@a1.example.com', subject: a1.subject, t: T0 - 일, threadId: 'th-a1' },
        { id: 's-l1', to: 'intl@ga.example.org', subject: '협력 문의', t: T0 - 일, threadId: 'th-l1' },
        { id: 's-l2', to: 'global@da.example.net', subject: '협력 문의', t: T0 - 일, threadId: 'th-l2' },
      ],
      inbox: [
        { id: 'r-l1', from: '국제교류팀 <team@ga.example.org>', subject: 'Re: 협력 문의 (담당 010-1234-5678)', t: T0 - 일 / 2, threadId: 'th-l1' },
        { id: 'r-auto', from: 'no-reply@da.example.net', subject: '자동 응답: 부재중', t: T0 - 일 / 2, threadId: 'th-l2' },
      ],
    },
  };
  const 초안요청 = [];
  const 망 = 가짜망({ 메일함, 초안: (body, 주인) => { 초안요청.push({ body, 주인 }); return 응답(200, { id: `r-${초안요청.length}`, message: { id: `m-${초안요청.length}` } }); } });
  // 임시보관함 계정은 sales@example.com, 읽기 계정은 me@example.com뿐(+ founder는 제외)
  const store = 가짜보관소(초안자격('sales@example.com'));
  const readAccounts = async () => ({ client: 앱, accounts: [{ email: 'me@example.com', refreshToken: 'rt-me@example.com' }, { email: 'founder@synk.im', refreshToken: 'rt-founder@synk.im' }] });
  const 알림 = [];
  const 올림 = [];
  let 지금명단 = 픽스처명단;
  const 공통 = {
    repo: ROOT, dir: 판.dir, fetchImpl: 망.fetchImpl, store, readAccounts, actionEnv: 판.actionEnv, actionStateFile: 판.액션상태, actionTarget: `telegram:${나}`,
    notify: async ({ text }) => { 알림.push(text); return { ok: true }; },
    pushPublicList: async ({ updates }) => { 올림.push(updates); 지금명단 = w.영업명단표갱신(지금명단, updates); return { ok: true, changed: true }; },
  };
  const 돌림 = (더) => f.동기화({ ...공통, targets: [...대.shift, ...p.영업명단파싱(지금명단)], ...더 });

  // 미리보기(execute: false)는 아무것도 쓰지 않는다
  const 원장전 = fs.readFileSync(path.join(판.dir, '원장.json'), 'utf8');
  const 미리 = await 돌림({ now: T0 });
  assert.deepEqual(미리.sentDetected.map((x) => x.id).sort(), [가나, 다라, 'SHIFT-A1'].sort());
  assert.equal(fs.readFileSync(path.join(판.dir, '원장.json'), 'utf8'), 원장전);
  assert.equal(망.텔레그램().length, 0);
  assert.equal(알림.length, 0);

  // ① 발송 · 회신
  const 처음행 = { firstContact: '', sentItem: '', lastContact: '', status: '찾음', nextAction: '첫 연락 준비' }; // GC8: 계산 때 본 행 값
  const r1 = await 돌림({ now: T0, execute: true, syncPublicList: true });
  assert.deepEqual(r1.warnings, [{ code: 'DRAFT_ACCOUNT_NOT_IN_READ_ACCOUNTS', account: 'sales@example.com' }]);
  assert.deepEqual(r1.scanned, ['me@example.com']);
  assert.equal(r1.mailScanSkippedOrFailed, false);
  let 원장 = w.원장읽기({ dir: 판.dir }).entries;
  assert.equal(원장['SHIFT-A1'].status, '연락함');
  assert.deepEqual(원장['SHIFT-A1'].sentMessageIds, ['s-a1']);
  assert.deepEqual(원장['SHIFT-A1'].sentThreadIds, ['th-a1']);
  assert.equal(원장['SHIFT-A1'].org, a1.org);
  assert.equal(원장['SHIFT-A1'].firstSentAt, new Date(T0 - 일).toISOString());
  assert.equal(원장[다라].status, '연락함');
  assert.equal(원장[가나].status, '답 옴');
  assert.equal(원장[가나].replyCount, 1);
  assert.deepEqual(원장[가나].replyMessageIds, ['r-l1']);
  assert.deepEqual(원장[가나].notifiedReplyIds, ['r-l1']);
  assert.equal(알림.length, 1); // 자동 응답은 알리지 않는다
  // GB7: 기관 · 회신 시각 · 계정 별칭 · 안내만(제목 · 주소 · 전화 없음)
  assert.equal(알림[0], '📬 영업 회신이 왔어요\n기관: 가나대학교\n회신 시각: 12월 6일 22:00\n계정: me*** 메일함\n받은편지함에서 확인해 주세요.');
  assert.doesNotMatch(알림[0], /@|010-1234-5678|협력 문의|제목/);
  assert.deepEqual(r1.repliesDetected, [{ id: 가나, replies: [{ date: new Date(T0 - 일 / 2).toISOString() }] }]);
  assert.equal(r1.followupRequests.length, 0);
  // 공개 명단: LAB · PATH 중 원장과 다른 행만, 화이트리스트 꼴로
  assert.equal(올림.length, 1);
  assert.deepEqual(올림[0], {
    'LAB|가나대학교': { status: '답 옴', firstContact: '2026-12-06', sentItem: '첫 제안', lastContact: '2026-12-06', nextAction: '답장 확인', expectedRow: 처음행 },
    'LAB|다라대학교': { status: '연락함', firstContact: '2026-12-06', sentItem: '첫 제안', lastContact: '2026-12-06', nextAction: '2026-12-11 1차 팔로업', expectedRow: 처음행 },
  });
  assert.equal(지금명단.split('\n').length, 픽스처명단.split('\n').length);
  assert.equal(w.개인정보찾기(지금명단).length, w.개인정보찾기(픽스처명단).length);

  // 다시 돌려도 같은 발송 · 회신은 두 번 세지 않고, 명단이 원장과 같으면 올리지 않는다
  const r1b = await 돌림({ now: T0 + 일 / 4, execute: true, syncPublicList: true });
  assert.deepEqual([r1b.sentDetected, r1b.repliesDetected], [[], []]);
  assert.equal(알림.length, 1);
  assert.equal(올림.length, 1);
  assert.deepEqual(r1b.publicList, { ok: true, changed: false });

  // ② 5일 무응답: 다라(기본 5일)만 버튼, SHIFT-A1은 7일이라 아직, 가나는 답이 와서 제외
  const T5 = T0 + 4 * 일 + 일 / 2; // 마지막 발송 뒤 5.5일
  const 텔레그램앞 = 망.텔레그램().length;
  const r2 = await 돌림({ now: T5, execute: true });
  assert.deepEqual(r2.followupRequests.map((x) => [x.id, x.stage, x.ok, x.duplicate]), [[다라, 'followup1', true, false]]);
  const 보낸버튼 = 망.텔레그램().slice(텔레그램앞);
  assert.equal(보낸버튼.length, 1);
  const 버튼글 = JSON.parse(보낸버튼[0].body);
  assert.match(버튼글.text, /기관: 다라대학교/);
  assert.match(버튼글.text, /단계: 2차/);
  assert.match(버튼글.text, /추가 안내 자료가 필요하시면/);
  // GB8: 서명(이름 · 연락처) 없는 본문만, 메일 · 전화 꼴 없음
  assert.doesNotMatch(버튼글.text, /@|010-1234-5678|시험 강사 드림|lecturer/);
  assert.deepEqual(버튼글.reply_markup.inline_keyboard[0].map((b) => b.text), ['📝 팔로업 임시보관함 생성', '⏭️ 건너뛰기']);
  let 항목들 = Object.values(상태읽기(판.액션상태).items);
  // GC6: refId는 <vaultId>/<id>/<stage>/e<세대>
  const 보관함 = w.원장읽기({ dir: 판.dir }).vaultId;
  assert.match(보관함, /^[0-9a-f]{32}$/);
  assert.deepEqual(항목들.map((x) => [x.kind, x.refId, x.status]), [['sales-followup', `${보관함}/${다라}/followup1/e1`, 'pending']]);
  // GC10 · CC4 · GC4 · GC5: meta에는 원문 제목 · 주소가 없고 보관함 id · 기관 세대 · 첨부 여부 · 해시만
  assert.deepEqual(항목들[0].meta, {
    id: 다라, org: '다라대학교', orgEpoch: 1, stage: 'followup1', vaultId: 보관함, withPdf: false, lastSentAt: new Date(T0 - 일).toISOString(), sentCount: 1, replyCount: 0,
    fromEmailHash: 항목들[0].meta.fromEmailHash, draftAccountHash: 항목들[0].meta.draftAccountHash,
  });
  assert.match(항목들[0].meta.fromEmailHash, /^[0-9a-f]{16}$/);
  assert.match(항목들[0].meta.draftAccountHash, /^[0-9a-f]{16}$/);
  assert.doesNotMatch(JSON.stringify(항목들[0].meta), /@|협력 문의|여쭙니다/);
  assert.doesNotMatch(버튼글.text, new RegExp(보관함)); // 보관함 id는 로컬 액션 state(meta)에만 — 텔레그램 글에는 없다

  // 같은 날 · 다음 날 다시 돌아도 같은 버튼을 또 보내지 않는다(CA4)
  const r2b = await 돌림({ now: T5 + 일, execute: true });
  assert.deepEqual(r2b.followupRequests.map((x) => [x.id, x.duplicate]), [[다라, true]]);
  assert.equal(망.텔레그램().length, 텔레그램앞 + 1);

  // ③ 승인 → .eml + 임시보관함 + done 답장
  액션고치기(판.액션상태, `${다라}:followup1`, 'approved');
  const r3 = await 돌림({ now: T5 + 일, execute: true });
  assert.deepEqual(r3.executed.map((x) => [x.id, x.stage, x.status, x.draftId]), [[다라, 'followup1', 'done', 'r-1']]);
  assert.equal(초안요청.length, 1);
  assert.equal(초안요청[0].주인, 'sales@example.com');
  const 올린 = mime(Buffer.from(초안요청[0].body.message.raw, 'base64url'));
  assert.match(올린.머리, /\r\nTo: global@da\.example\.net\r\n/);
  assert.match(올린.머리, /^From: sales@example\.com\r\n/);
  assert.equal(올린.첨부.length, 0);
  원장 = w.원장읽기({ dir: 판.dir }).entries;
  const 기록 = 원장[다라].drafts.followup1;
  assert.equal(기록.status, 'ready');
  assert.equal(기록.draftId, 'r-1');
  assert.equal(기록.account, 'sales@example.com');
  assert.equal(기록.subject, '[다시 여쭙니다] 협력 문의');
  assert.equal(기록.preparedAt, new Date(T5 + 일).toISOString());
  assert.equal(기록.uploadToken, undefined);
  assert.ok(fs.existsSync(path.join(판.dir, 기록.eml)));
  항목들 = Object.values(상태읽기(판.액션상태).items);
  assert.equal(항목들[0].status, 'done');
  assert.match(JSON.parse(망.텔레그램().at(-1).body).text, /다라대학교 2차\(첫 팔로업\) 초안을 Gmail 임시보관함/);

  // 같은 회차가 또 돌아도 초안을 두 번 만들지 않고, 보내지 않은 1차 팔로업이 있으니 2차 팔로업도 묻지 않는다
  const r3b = await 돌림({ now: T5 + 3 * 일, execute: true });
  assert.deepEqual(r3b.executed, []);
  assert.deepEqual(r3b.followupRequests.map((x) => x.id), ['SHIFT-A1']); // A1은 7일이 지나 따로 묻는다
  assert.equal(초안요청.length, 1);

  // 1차 팔로업을 보냈다(준비한 초안 제목 · 같은 스레드) → 다시 5일 무응답이면 마지막(followup2) 버튼
  메일함['me@example.com'].sent.push({ id: 's-l2-f1', to: 'global@da.example.net', subject: '[다시 여쭙니다] 협력 문의', t: T5 + 2 * 일, threadId: 'th-l2' });
  const r4 = await 돌림({ now: T5 + 3 * 일, execute: true });
  assert.deepEqual(r4.sentDetected, [{ id: 다라, count: 1 }]);
  assert.deepEqual(r4.followupRequests.filter((x) => x.id === 다라), []);
  const r5 = await 돌림({ now: T5 + 7.5 * 일, execute: true });
  assert.deepEqual(r5.followupRequests.filter((x) => x.id === 다라).map((x) => [x.id, x.stage, x.duplicate]), [[다라, 'followup2', false]]);

  // 거절 → done_rejected, 다음 회차에 다시 묻지 않는다
  액션고치기(판.액션상태, `${다라}:followup2`, 'rejected');
  const r6 = await 돌림({ now: T5 + 8 * 일, execute: true });
  assert.deepEqual(r6.rejected, [{ id: 다라, stage: 'followup2' }]);
  assert.equal(Object.values(상태읽기(판.액션상태).items).find((x) => x.refId === `${보관함}/${다라}/followup2/e1`).status, 'done_rejected');
  assert.deepEqual(w.원장읽기({ dir: 판.dir }).entries[다라].skippedStages, ['followup2']);
  for (const 뒤 of [9, 20, 40]) {
    const r = await 돌림({ now: T5 + 뒤 * 일, execute: true });
    assert.deepEqual(r.followupRequests.filter((x) => x.id === 다라), []);
  }
  assert.equal(초안요청.length, 1);
  const 버튼들 = Object.values(상태읽기(판.액션상태).items).map((x) => [x.refId, x.status]).sort();
  assert.deepEqual(버튼들, [[`${보관함}/${다라}/followup1/e1`, 'done'], [`${보관함}/${다라}/followup2/e1`, 'done_rejected'], [`${보관함}/SHIFT-A1/followup1/e1`, 'pending']].sort());
});

test('팔로업: 임시보관함 결과가 불확실하면 needs_reconciliation으로 마감하고 다시 시도하지 않는다 · 연결이 없으면 로컬 .eml만', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  for (const 경우 of ['불확실', '연결없음']) {
    const 판 = await 작은판(t, { 초안: () => 응답(502, {}), 연결: 경우 === '불확실' });
    const { 다라 } = 판.대;
    const r0 = await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
    assert.deepEqual(r0.warnings, []); // 초안 계정 = 읽기 계정
    assert.deepEqual(r0.followupRequests.map((x) => x.id), [다라]);
    액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
    const r1 = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
    const 항목 = Object.values(상태읽기(판.판.액션상태).items)[0];
    const 기록 = w.원장읽기({ dir: 판.판.dir }).entries[다라].drafts.followup1;
    assert.ok(fs.existsSync(path.join(판.판.dir, 기록.eml)));
    if (경우 === '불확실') {
      assert.equal(r1.executed[0].status, 'needs_reconciliation');
      assert.equal(항목.status, 'needs_reconciliation');
      assert.equal(기록.status, 'uncertain');
      assert.equal(기록.uncertain, true);
    } else {
      assert.equal(r1.executed[0].status, 'done');
      assert.equal(r1.executed[0].local, true);
      assert.equal(항목.status, 'done');
      assert.equal(기록.status, 'local');
      assert.equal(기록.local, true);
      assert.match(JSON.parse(판.망.텔레그램().at(-1).body).text, /임시보관함연결/);
    }
    const r2 = await f.동기화({ ...판.공통, now: 판.T0 + 6 * 일 });
    assert.deepEqual([r2.executed, r2.followupRequests], [[], []]);
    assert.equal(판.초안수(), 경우 === '불확실' ? 1 : 0);
  }
});

test('팔로업 GA1: 같은 대상 · 단계를 두 요청이 함께 적재해도 Gmail은 한 번만 불리고, 성공 · 확실한 실패 · 불확실 · 만들기 실패를 원장에 정확히 남긴다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const k = await 불러오기('꾸러미.mjs');
  const 대 = await 대상만들기();
  const 가나대상 = 대.list.find((x) => x.id === 대.가나);
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  w.연락처저장({ dir: d, id: 대.가나, org: '가나대학교', to: 'intl@ga.example.org', ...맞춤첫글 });
  const contact = w.연락처읽기({ dir: d }).contacts[대.가나];
  const now = Date.parse('2026-12-07T00:00:00Z');
  const build = () => k.꾸러미만들기({ target: 가나대상, contact, profile: 프로필, stage: 'initial', outDir: path.join(d, '꾸러미'), privateRoot: d, now });
  const account = { email: 'sales@example.com', refreshToken: 'rt', clientId: 앱.id, clientSecret: '' };
  let 불림 = 0;
  const 느린적재 = (결과) => async () => { 불림 += 1; await new Promise((r) => setTimeout(r, 40)); return 결과; };
  const 한번 = (upload, 더 = {}) => f.초안적재({ dir: d, id: 대.가나, stage: 'initial', target: 가나대상, build, account, upload, now, ...더 });
  const 기록 = () => w.원장읽기({ dir: d }).entries[대.가나]?.drafts?.initial;

  // 동시에 둘 → Gmail 1번, 다른 하나는 DRAFT_UPLOAD_IN_PROGRESS
  const 둘 = await Promise.allSettled([한번(느린적재({ ok: true, draftId: 'd-1', messageId: 'm-1' })), 한번(느린적재({ ok: true, draftId: 'd-2', messageId: 'm-2' }))]);
  assert.equal(불림, 1);
  assert.deepEqual(둘.map((x) => x.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(둘.find((x) => x.status === 'rejected').reason.code, 'DRAFT_UPLOAD_IN_PROGRESS');
  assert.deepEqual([기록().status, 기록().draftId, 기록().uploadToken], ['ready', 'd-1', undefined]);
  assert.equal(w.원장읽기({ dir: d }).entries[대.가나].status, '임시보관함');
  assert.equal(w.원장읽기({ dir: d }).entries[대.가나].org, '가나대학교');
  // 이미 draftId가 있으면 거절
  await assert.rejects(한번(느린적재({ ok: true, draftId: 'd-3' })), (e) => e.code === 'ALREADY_PREPARED_OR_SENT');
  assert.equal(불림, 1);

  // 확실한 실패(4xx) → 이전 상태로 되돌린다 · 다시 시도할 수 있다
  const d2 = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d2 });
  const 한번2 = (upload, 더 = {}) => f.초안적재({ dir: d2, id: 대.가나, stage: 'initial', target: 가나대상, build: () => k.꾸러미만들기({ target: 가나대상, contact, profile: 프로필, outDir: path.join(d2, '꾸러미'), privateRoot: d2, now }), account, upload, now, ...더 });
  const 기록2 = () => w.원장읽기({ dir: d2 }).entries[대.가나]?.drafts?.initial;
  const 실패 = await 한번2(async () => ({ ok: false, code: 'DRAFT_HTTP_400', uncertain: false }));
  assert.deepEqual([실패.ok, 실패.uncertain, 실패.code], [false, false, 'DRAFT_HTTP_400']);
  assert.equal(기록2(), undefined);
  // 로컬 .eml 기록이 있으면 그 상태로 되돌린다
  w.원장갱신({ dir: d2 }, (x) => { x.entries[대.가나] = { ...w.항목다듬기(x.entries[대.가나]), drafts: { initial: { status: 'local', draftId: null, eml: '꾸러미/x.eml' } } }; });
  await 한번2(async () => ({ ok: false, code: 'DRAFT_HTTP_403', uncertain: false }));
  assert.deepEqual(기록2(), { status: 'local', draftId: null, eml: '꾸러미/x.eml' });
  // 만들기가 던지면 예약을 되돌린다
  await assert.rejects(f.초안적재({ dir: d2, id: 대.가나, stage: 'initial', target: 가나대상, build: () => { throw Object.assign(new Error('x'), { code: 'PDF_RENDER_FAILED' }); }, account, upload: async () => assert.fail('부르면 안 된다'), now }), (e) => e.code === 'PDF_RENDER_FAILED');
  assert.deepEqual(기록2(), { status: 'local', draftId: null, eml: '꾸러미/x.eml' });
  // 불확실(5xx · 시간 초과 · 던짐) → uncertain으로 남기고 자동 재적재를 막는다
  const 불확 = await 한번2(async () => { throw new Error('socket hang up'); });
  assert.deepEqual([불확.ok, 불확.uncertain], [false, true]);
  assert.equal(기록2().status, 'uncertain');
  await assert.rejects(한번2(async () => assert.fail('부르면 안 된다')), (e) => e.code === 'DRAFT_NEEDS_RECONCILIATION');
  // 확인한 뒤 --강제로만 다시
  const 강제 = await 한번2(async () => ({ ok: true, draftId: 'd-9', messageId: null }), { force: true });
  assert.equal(강제.ok, true);
  assert.equal(기록2().draftId, 'd-9');
  // 끊긴 적재(5분 넘은 uploading)는 불확실로 본다
  w.원장갱신({ dir: d2 }, (x) => { x.entries[대.가나].drafts.initial = { status: 'uploading', uploadToken: 'old', startedAt: new Date(now - 10 * 60_000).toISOString() }; });
  await assert.rejects(한번2(async () => assert.fail('부르면 안 된다')), (e) => e.code === 'DRAFT_NEEDS_RECONCILIATION');
});

test('cli GA6 · CA3: 꾸러미 --실행은 로컬 .eml(status local)만 남기고, 임시보관함적재 --실행은 --강제 없이 첫 적재를 한다 · 두 번째는 막는다', async (t) => {
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  const w = await 불러오기('원장.mjs');
  const 대 = await 대상만들기();
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  fs.writeFileSync(path.join(d, '프로필.json'), JSON.stringify({ ...프로필, 보내는이메일: '' }));
  w.연락처저장({ dir: d, id: 대.가나, org: '가나대학교', to: 'intl@ga.example.org', ...맞춤첫글 });
  let 초안수 = 0;
  const 망 = 가짜망({ 초안: () => { 초안수 += 1; return 응답(200, { id: `r-${초안수}`, message: { id: 'm' } }); } });
  const 출력 = [];
  const deps = { 출력: (s) => 출력.push(s), targets: 대.모두, store: 가짜보관소(초안자격('drafts@example.com')), fetchImpl: 망.fetchImpl };
  assert.equal(await cli.main(['꾸러미', 대.가나, '--실행', '--json', '--보관폴더', d], deps), 0);
  let e = w.원장읽기({ dir: d }).entries[대.가나];
  // GB4 · CB1: 로컬 꾸러미는 localDrafts에만 — Gmail 적재 기록 drafts는 건드리지 않는다
  assert.deepEqual([e.localDrafts.initial.status, e.localDrafts.initial.draftId, e.drafts.initial, e.status], ['local', null, undefined, '초안 준비']);
  assert.equal(초안수, 0);
  // From: 프로필이 비어 연결 계정을 썼다
  assert.match(fs.readFileSync(path.join(d, e.localDrafts.initial.eml), 'utf8'), /^From: drafts@example\.com\r\n/);
  // 로컬 기록만 있으니 --강제 없이 적재된다
  assert.equal(await cli.main(['임시보관함적재', 대.가나, '--실행', '--json', '--보관폴더', d], deps), 0);
  e = w.원장읽기({ dir: d }).entries[대.가나];
  assert.deepEqual([e.drafts.initial.status, e.drafts.initial.draftId, e.status], ['ready', 'r-1', '임시보관함']);
  assert.equal(초안수, 1);
  await assert.rejects(cli.main(['임시보관함적재', 대.가나, '--실행', '--보관폴더', d], deps), (x) => x.code === 'ALREADY_PREPARED_OR_SENT');
  await assert.rejects(cli.main(['꾸러미', 대.가나, '--실행', '--보관폴더', d], deps), (x) => x.code === 'ALREADY_PREPARED_OR_SENT');
  assert.equal(초안수, 1);
  // GB4 · CB1: 꾸러미 --실행 --강제로 로컬 .eml을 다시 만들어도 Gmail 적재 기록(draftId · ready)은 그대로라 임시보관함적재가 중복 초안을 막는다
  const 앞로컬 = e.localDrafts.initial.eml;
  assert.equal(await cli.main(['꾸러미', 대.가나, '--실행', '--강제', '--보관폴더', d], deps), 0);
  e = w.원장읽기({ dir: d }).entries[대.가나];
  assert.deepEqual([e.drafts.initial.status, e.drafts.initial.draftId], ['ready', 'r-1']);
  assert.notEqual(e.localDrafts.initial.eml, 앞로컬);
  await assert.rejects(cli.main(['임시보관함적재', 대.가나, '--실행', '--보관폴더', d], deps), (x) => x.code === 'ALREADY_PREPARED_OR_SENT');
  assert.equal(초안수, 1);
  // 불확실 · 적재 중 기록도 로컬 재생성이 덮지 않는다
  w.원장갱신({ dir: d }, (x) => { x.entries[대.가나].drafts.initial = { status: 'uncertain', uncertain: true, draftId: null, uploadError: 'DRAFT_HTTP_503' }; });
  assert.equal(await cli.main(['꾸러미', 대.가나, '--실행', '--강제', '--보관폴더', d], deps), 0);
  assert.deepEqual(w.원장읽기({ dir: d }).entries[대.가나].drafts.initial, { status: 'uncertain', uncertain: true, draftId: null, uploadError: 'DRAFT_HTTP_503' });
  await assert.rejects(cli.main(['임시보관함적재', 대.가나, '--실행', '--보관폴더', d], deps), (x) => x.code === 'DRAFT_NEEDS_RECONCILIATION');
  w.원장갱신({ dir: d }, (x) => { x.entries[대.가나].drafts.initial = { status: 'uploading', uploadToken: 'u', startedAt: new Date().toISOString(), prevDraftId: 'r-1' }; });
  await assert.rejects(cli.main(['꾸러미', 대.가나, '--실행', '--강제', '--보관폴더', d], deps), (x) => x.code === 'DRAFT_UPLOAD_IN_PROGRESS');
  assert.equal(w.원장읽기({ dir: d }).entries[대.가나].drafts.initial.uploadToken, 'u');
  assert.equal(초안수, 1);
  // 4xx 실패면 원장을 이전 상태로 돌리고 원인을 던진다
  w.연락처저장({ dir: d, id: 대.다라, org: '다라대학교', to: 'global@da.example.net', ...맞춤첫글 });
  const 거절망 = 가짜망({ 초안: () => 응답(400, {}) });
  await assert.rejects(cli.main(['임시보관함적재', 대.다라, '--실행', '--보관폴더', d], { ...deps, fetchImpl: 거절망.fetchImpl }), (x) => x.code === 'DRAFT_HTTP_400');
  assert.equal(w.원장읽기({ dir: d }).entries[대.다라]?.drafts?.initial, undefined);
  // 기관이 바뀐 대상은 만들지 않는다(GB2)
  w.원장갱신({ dir: d }, (x) => { x.entries['SHIFT-A2'] = { ...w.항목다듬기(), org: '예전 기관' }; });
  w.연락처저장({ dir: d, id: 'SHIFT-A2', to: 'edu@a2.example.com' });
  await assert.rejects(cli.main(['꾸러미', 'SHIFT-A2', '--실행', '--보관폴더', d], deps), (x) => x.code === 'ORG_MISMATCH');
  await assert.rejects(cli.main(['임시보관함적재', 'SHIFT-A2', '--실행', '--보관폴더', d], deps), (x) => x.code === 'ORG_MISMATCH');
});

test('팔로업 GB4 · CB4: 승인 사이에 새 발송 · 회신이 확인되면 초안을 만들지 않고 failed로 마감한다(지문에 마지막 발송 · 횟수 · 본문 해시)', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  // 지문은 마지막 발송 · 보낸 수 · 회신 수 · 단계 · 주소 · 제목 · 본문에 따라 바뀐다
  const 바탕 = { entry: { lastSentAt: '2026-12-01T00:00:00Z', sentMessageIds: ['a'], replyCount: 0 }, stage: 'followup1', to: 'x@example.org', subject: 's', body: 'b' };
  const 하나 = f.팔로업지문(바탕);
  for (const 바꿈 of [
    { entry: { ...바탕.entry, lastSentAt: '2026-12-02T00:00:00Z' } }, { entry: { ...바탕.entry, sentMessageIds: ['a', 'b'] } }, { entry: { ...바탕.entry, replyCount: 1 } },
    { stage: 'followup2' }, { to: 'y@example.org' }, { subject: 't' }, { body: 'c' },
  ]) assert.notEqual(f.팔로업지문({ ...바탕, ...바꿈 }), 하나, JSON.stringify(바꿈));
  assert.equal(f.팔로업지문({ ...바탕, to: 'X@Example.org' }), 하나);
  for (const 경우 of ['새 발송', '새 회신']) {
    const 판 = await 작은판(t);
    const { 다라 } = 판.대;
    const r0 = await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
    assert.deepEqual(r0.followupRequests.map((x) => x.id), [다라]);
    액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
    if (경우 === '새 발송') 판.메일함['me@example.com'].sent.push({ id: 's2', to: 'global@da.example.net', subject: 'Re: 협력 문의 자료 보충', t: 판.T0 + 3.6 * 일, threadId: 'th-da' });
    else 판.메일함['me@example.com'].inbox.push({ id: 'i2', from: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판.T0 + 3.6 * 일, threadId: 'th-da' });
    const r1 = await f.동기화({ ...판.공통, now: 판.T0 + 3.7 * 일 });
    assert.deepEqual(r1.executed.map((x) => [x.id, x.status, x.code]), [[다라, 'failed', 'STALE_FOLLOWUP']], 경우);
    assert.equal(판.초안수(), 0);
    assert.equal(w.원장읽기({ dir: 판.판.dir }).entries[다라].drafts.followup1, undefined);
    assert.equal(Object.values(상태읽기(판.판.액션상태).items)[0].status, 'failed');
    assert.match(JSON.parse(판.망.텔레그램().at(-1).body).text, /그사이 새 연락이나 회신이 확인되어 팔로업 초안 생성을 취소했어요\./);
  }
});

test('팔로업 GB3: 메일 조회가 한 계정도 성공하지 못하면 팔로업 요청 · 승인 실행을 모두 건너뛰고 mailScanSkippedOrFailed를 남긴다', async (t) => {
  const f = await 불러오기('팔로업.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  // 앞 회차: 발송을 원장에 적는다
  const r0 = await f.동기화({ ...판.공통, now: 판.T0 + 일 });
  assert.equal(r0.mailScanSkippedOrFailed, false);
  // 조회 실패 회차: 3일이 지났어도 묻지 않는다
  판.망.상태.토큰실패 = true;
  const r1 = await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  assert.equal(r1.mailScanSkippedOrFailed, true);
  assert.deepEqual(r1.scanned, []);
  assert.deepEqual(r1.errors.map((e) => e.code), ['TOKEN_HTTP_401']);
  assert.deepEqual(r1.followupRequests, []);
  assert.equal(판.망.텔레그램().length, 0);
  // 조회가 되면 묻고, 승인 뒤 조회가 다시 실패하면 실행하지 않고 approved로 둔다
  판.망.상태.토큰실패 = false;
  assert.deepEqual((await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 })).followupRequests.map((x) => x.id), [다라]);
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  판.망.상태.토큰실패 = true;
  const r3 = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
  assert.equal(r3.mailScanSkippedOrFailed, true);
  assert.deepEqual(r3.executed, []);
  assert.equal(판.초안수(), 0);
  assert.equal(Object.values(상태읽기(판.판.액션상태).items)[0].status, 'approved');
  // 읽기 계정이 아예 없어도 같은 안전 정지
  const r4 = await f.동기화({ ...판.공통, readAccounts: async () => ({ client: 앱, accounts: [] }), now: 판.T0 + 4 * 일 });
  assert.equal(r4.mailScanSkippedOrFailed, true);
  assert.deepEqual(r4.executed, []);
  판.망.상태.토큰실패 = false;
  const r5 = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r5.executed.map((x) => x.status), ['done']);
});

test('팔로업 GB10 · CB5: 회신 알림이 실패하면 notifiedReplyIds에 적지 않고 다음 회차에 다시 알리며, 성공한 회신은 다시 알리지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  판.메일함['me@example.com'].inbox.push({ id: 'i-1', from: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판.T0 + 일, threadId: 'th-da' });
  const 보낸글 = [];
  let 성공 = false;
  const notify = async ({ text }) => { 보낸글.push(text); if (!성공) throw new Error('텔레그램 502'); return { ok: true }; };
  const r1 = await f.동기화({ ...판.공통, notify, now: 판.T0 + 2 * 일 });
  assert.deepEqual(r1.notified, [{ id: 다라, ok: false }]);
  let e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
  assert.equal(e.status, '답 옴');
  assert.deepEqual(e.notifiedReplyIds, []);
  assert.deepEqual(e.replyLog.map((x) => x.messageId), ['i-1']);
  // ok가 true가 아니면(예: { ok: false }) 성공으로 치지 않는다
  const r2 = await f.동기화({ ...판.공통, notify: async ({ text }) => { 보낸글.push(text); return { ok: false }; }, now: 판.T0 + 2.5 * 일 });
  assert.deepEqual(r2.notified, [{ id: 다라, ok: false }]);
  성공 = true;
  const r3 = await f.동기화({ ...판.공통, notify, now: 판.T0 + 3 * 일 });
  assert.deepEqual(r3.notified, [{ id: 다라, ok: true }]);
  e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
  assert.deepEqual(e.notifiedReplyIds, ['i-1']);
  const r4 = await f.동기화({ ...판.공통, notify, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r4.notified, []);
  assert.equal(보낸글.length, 3);
  assert.ok(보낸글.every((x) => x.includes('기관: 다라대학교') && !x.includes('협력 문의')));
});

test('팔로업 CB3 · GA2 · CC3: 승인 뒤 일시 실패(PDF)는 재시도 시각 전엔 건너뛰고 뒤에 다시 하며, 마지막 시도 실패 · 영구 실패는 답장으로 알린다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = 판짜기(t);
  const 대 = await 대상만들기();
  const a1 = 대.shift.find((x) => x.id === 'SHIFT-A1');
  const T0 = Date.parse('2026-12-07T01:00:00Z');
  const 준비 = (dir) => {
    w.초기화({ dir });
    fs.writeFileSync(path.join(dir, '프로필.json'), JSON.stringify({ ...프로필, 보내는이메일: 'me@example.com' }));
    w.연락처저장({ dir, id: 'SHIFT-A1', to: 'edu@a1.example.com' });
    w.발송등록({ dir, id: 'SHIFT-A1', subject: a1.subject, now: T0 });
  };
  준비(판.dir);
  let 초안수 = 0;
  const store = 가짜보관소(초안자격('me@example.com'));
  const 망 = 가짜망({ 메일함: { 'me@example.com': { sent: [{ id: 's', to: 'edu@a1.example.com', subject: a1.subject, t: T0, threadId: 'th' }], inbox: [] } }, 초안: () => { 초안수 += 1; return 응답(200, { id: 'r-1', message: { id: 'm' } }); }, 자격: store });
  let pdf됨 = false;
  const renderPdf = (html, pdf) => { if (!pdf됨) return { ok: false, error: 'Chrome 없음' }; fs.writeFileSync(pdf, '%PDF-1.4\n%%EOF\n'); return { ok: true, pdfPath: pdf }; };
  const 공통 = { repo: ROOT, dir: 판.dir, fetchImpl: 망.fetchImpl, store, readAccounts: 읽기계정, actionEnv: 판.actionEnv, actionStateFile: 판.액션상태, actionTarget: `telegram:${나}`, notify: async () => ({ ok: true }), execute: true, targets: 대.모두, withPdf: true, renderPdf };
  const r0 = await f.동기화({ ...공통, now: T0 + 7.5 * 일 });
  assert.deepEqual(r0.followupRequests.map((x) => x.id), ['SHIFT-A1']);
  assert.match(JSON.parse(망.텔레그램().at(-1).body).text, /맞춤 제안서 PDF를 다시 함께 붙여 드립니다/);
  액션고치기(판.액션상태, 'SHIFT-A1:followup1', 'approved');
  const T실패 = T0 + 8 * 일;
  const r1 = await f.동기화({ ...공통, now: T실패 });
  assert.deepEqual(r1.executed.map((x) => [x.status, x.code]), [['retry', 'PDF_RENDER_FAILED']]);
  let 항목 = Object.values(상태읽기(판.액션상태).items)[0];
  assert.equal(항목.status, 'approved');
  assert.equal(항목.retryCount, 1);
  const 다시시각 = Date.parse(항목.nextRetryAt);
  assert.equal(다시시각, T실패 + 60_000); // 가짜 시계 기준 재시도 시각
  assert.equal(w.원장읽기({ dir: 판.dir }).entries['SHIFT-A1'].drafts.followup1, undefined); // 예약을 되돌렸다
  assert.equal(초안수, 0);
  // GA2: 재시도 시각 직전에는 건너뛰고(PDF가 이제 되어도), 직후에는 실행해 done
  pdf됨 = true;
  const r2 = await f.동기화({ ...공통, now: 다시시각 - 1 });
  assert.deepEqual(r2.executed, []);
  assert.equal(초안수, 0);
  assert.equal(Object.values(상태읽기(판.액션상태).items)[0].status, 'approved');
  // 회차 사이에 승인 meta의 withPdf로 다시 만든다(GC4) — 지금 회차에서 --pdf를 빼도 PDF를 붙인다
  const r3 = await f.동기화({ ...공통, withPdf: false, now: 다시시각 + 1 });
  assert.deepEqual(r3.executed.map((x) => x.status), ['done']);
  assert.equal(초안수, 1);
  const 기록 = w.원장읽기({ dir: 판.dir }).entries['SHIFT-A1'].drafts.followup1;
  assert.equal(기록.hasPdf, true);
  assert.deepEqual(기록.attachments, ['제안서_SHIFT-A1.pdf']);
  // GC10: 적재 완료 답장에는 전체 주소 대신 계정 별칭만
  const 완료답 = JSON.parse(망.텔레그램().at(-1).body).text;
  assert.match(완료답, /임시보관함\(me\*\*\* 메일함\)/);
  assert.doesNotMatch(완료답, /@/);

  // CC3: 마지막 시도(상한)까지 일시 실패면 failed로 마감하고 실패 답장을 보낸다
  const 판3 = 판짜기(t);
  준비(판3.dir);
  pdf됨 = false;
  const 공통3 = { ...공통, dir: 판3.dir, actionEnv: 판3.actionEnv, actionStateFile: 판3.액션상태 };
  await f.동기화({ ...공통3, now: T0 + 7.5 * 일 });
  액션고치기(판3.액션상태, 'SHIFT-A1:followup1', 'approved');
  let 시각 = T0 + 8 * 일;
  const 결과들 = [];
  for (let i = 0; i < f.재시도상한; i++) {
    const r = await f.동기화({ ...공통3, now: 시각 });
    결과들.push(...r.executed.map((x) => x.status));
    시각 += 2 * 60_000;
  }
  assert.deepEqual(결과들, ['retry', 'retry', 'failed']);
  assert.equal(Object.values(상태읽기(판3.액션상태).items)[0].status, 'failed');
  assert.match(JSON.parse(망.텔레그램().at(-1).body).text, new RegExp(`${f.재시도상한}번 시도했지만 만들지 못했어요\\(PDF_RENDER_FAILED\\)`));
  assert.equal(초안수, 1);

  // 영구 실패: 승인 뒤 서명(본문)이 바뀌어 지문이 달라졌다
  const 판2 = 판짜기(t);
  준비(판2.dir);
  const 공통2 = { ...공통, dir: 판2.dir, actionEnv: 판2.actionEnv, actionStateFile: 판2.액션상태, withPdf: false };
  await f.동기화({ ...공통2, now: T0 + 7.5 * 일 });
  액션고치기(판2.액션상태, 'SHIFT-A1:followup1', 'approved');
  fs.writeFileSync(path.join(판2.dir, '프로필.json'), JSON.stringify({ ...프로필, 강사이름: '바뀐 강사', 보내는이메일: 'me@example.com' }));
  const r9 = await f.동기화({ ...공통2, now: T0 + 8 * 일 });
  assert.deepEqual(r9.executed.map((x) => [x.status, x.code]), [['failed', 'FINGERPRINT_CHANGED']]);
  // GB5: 승인 실행(③) 뒤에 새 버튼(②)을 평가하므로 마지막 글은 새 버튼일 수 있다 — 실패 답장을 찾아 본다
  const 답 = 망.텔레그램().map((c) => JSON.parse(c.body).text || '').filter((x) => /FINGERPRINT_CHANGED/.test(x)).at(-1);
  assert.match(답, /원인을 확인한 뒤 CLI로 다시 준비해 주세요\./);
  assert.doesNotMatch(답, /다음 확인 때 다시 여쭐게요/);
  assert.equal(첫항목(상태읽기(판2.액션상태)).status, 'failed');
});

test('팔로업 GB5 · CB1: --명단동기화는 이번 회차 변화만이 아니라 원장 전체와 지금 명단을 견줘 다른 LAB · PATH 행을 모두 올린다(실패하면 다음 회차에 다시)', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const p = await 불러오기('파서.mjs');
  const 판 = 판짜기(t);
  const 대 = await 대상만들기();
  w.초기화({ dir: 판.dir });
  fs.writeFileSync(path.join(판.dir, '프로필.json'), JSON.stringify(프로필));
  const T0 = Date.parse('2026-12-07T01:00:00Z');
  // 예전 회차에서 원장만 바뀌고 명단은 못 올린 상태(가나 연락함 · 마바 답 옴 · 다라 찾음 · SHIFT 연락함)
  w.원장갱신({ dir: 판.dir }, (x) => {
    x.entries[대.가나] = { ...w.항목다듬기(), org: '가나대학교', status: '연락함', firstSentAt: new Date(T0).toISOString(), lastSentAt: new Date(T0).toISOString(), sentMessageIds: ['a'] };
    x.entries[대.마바] = { ...w.항목다듬기(), org: '마바대학교', status: '답 옴', firstSentAt: new Date(T0).toISOString(), lastSentAt: new Date(T0 + 6 * 일).toISOString(), sentMessageIds: ['b', 'c', 'd'], sentStages: { initial: { at: new Date(T0).toISOString() }, followup1: { at: new Date(T0 + 3 * 일).toISOString() }, followup2: { at: new Date(T0 + 6 * 일).toISOString() } }, repliedAt: new Date(T0 + 7 * 일).toISOString() };
    x.entries[대.다라] = { ...w.항목다듬기(), org: '다라대학교', status: '초안 준비' };
    x.entries['SHIFT-A1'] = { ...w.항목다듬기(), status: '연락함', firstSentAt: new Date(T0).toISOString(), lastSentAt: new Date(T0).toISOString(), sentMessageIds: ['e'] };
  });
  const 망 = 가짜망({ 메일함: { 'me@example.com': { sent: [], inbox: [] } } });
  let 지금명단 = 픽스처명단;
  const 올림 = [];
  let 실패 = true;
  const 공통 = {
    repo: ROOT, dir: 판.dir, fetchImpl: 망.fetchImpl, store: 가짜보관소(), readAccounts: 읽기계정, actionEnv: 판.actionEnv, actionStateFile: 판.액션상태,
    notify: async () => ({ ok: true }), execute: true, syncPublicList: true,
    pushPublicList: async ({ updates }) => { 올림.push(updates); if (실패) throw Object.assign(new Error('push 거절'), { code: 'PUSH_FAILED' }); 지금명단 = w.영업명단표갱신(지금명단, updates); return { ok: true, changed: true }; },
  };
  const 돌림 = (now) => f.동기화({ ...공통, targets: [...대.shift, ...p.영업명단파싱(지금명단)], now });
  const 처음행 = { firstContact: '', sentItem: '', lastContact: '', status: '찾음', nextAction: '첫 연락 준비' };
  const 기대 = {
    'LAB|가나대학교': { status: '연락함', firstContact: '2026-12-07', sentItem: '첫 제안', lastContact: '2026-12-07', nextAction: '2026-12-12 1차 팔로업', expectedRow: 처음행 },
    'PATH|마바대학교': { status: '답 옴', firstContact: '2026-12-07', sentItem: '첫 제안 · 1~2차 팔로업', lastContact: '2026-12-14', nextAction: '답장 확인', expectedRow: 처음행 },
  };
  const r1 = await 돌림(T0 + 8 * 일);
  assert.equal(r1.publicList.ok, false);
  assert.deepEqual(올림[0], 기대); // 이번 회차에 바뀐 것이 없어도 차이 전체를 올린다(아직 연락 전인 다라 · SHIFT는 뺀다)
  실패 = false;
  const r2 = await 돌림(T0 + 9 * 일);
  assert.deepEqual(r2.publicList, { ok: true, changed: true });
  assert.deepEqual(올림[1], 기대);
  const r3 = await 돌림(T0 + 10 * 일);
  assert.deepEqual(r3.publicList, { ok: true, changed: false });
  assert.equal(올림.length, 2);
  // 기관이 바뀐(ORG_MISMATCH) 원장 항목은 명단에 쓰지 않고 막음으로 알린다
  const 다른명단 = 지금명단.replace('| LAB | 가나대학교 |', '| LAB | 가나대학교 새이름 |');
  const 새대상 = [...대.shift, ...p.영업명단파싱(다른명단)];
  w.원장갱신({ dir: 판.dir }, (x) => { const 새id = p.명단id('LAB', '가나대학교 새이름'); x.entries[새id] = { ...x.entries[대.가나], org: '가나대학교' }; });
  const r4 = await f.동기화({ ...공통, targets: 새대상, now: T0 + 11 * 일 });
  assert.ok(r4.blocked.some((b) => b.id === p.명단id('LAB', '가나대학교 새이름') && b.codes.includes('ORG_MISMATCH')));
  assert.equal(올림.length, 2);
});

test('팔로업 GC7: 다음단계는 실제로 보낸 단계(sentStages) 기준 · 최대 2회 상한 · 준비만 한 초안 · 건너뛰기를 지키고, 공개행값은 화이트리스트 꼴만 낸다', async () => {
  const f = await 불러오기('팔로업.mjs');
  const 이른 = '2026-12-01T00:00:00Z', 늦은 = '2026-12-05T00:00:00Z';
  const 첫 = { initial: { at: 이른 } };
  assert.equal(f.다음단계({ drafts: {}, lastSentAt: 이른, sentStages: 첫 }), 'followup1');
  assert.equal(f.다음단계({ drafts: {}, lastSentAt: 이른, sentMessageIds: ['a'] }), 'followup1'); // 옛 원장: 보낸 기록이 있으면 첫 메일을 보낸 것
  assert.equal(f.다음단계({ drafts: {}, lastSentAt: 이른, sentStages: {}, sentMessageIds: [] }), null); // 보낸 적 없음
  // 1차 팔로업 초안을 만들었지만 아직 안 보냄 → 묻지 않는다(로컬 꾸러미도 같다)
  assert.equal(f.다음단계({ drafts: { followup1: { createdAt: '2026-12-03T00:00:00Z' } }, lastSentAt: 늦은, sentStages: 첫 }), null);
  assert.equal(f.다음단계({ localDrafts: { followup1: { createdAt: '2026-12-03T00:00:00Z' } }, lastSentAt: 늦은, sentStages: 첫 }), null);
  // 같은 스레드로 첫 메일 수정본을 또 보냈다(lastSentAt이 늦어짐) — 1차 팔로업을 보낸 것이 아니다
  assert.equal(f.다음단계({ drafts: { followup1: { createdAt: '2026-12-03T00:00:00Z' } }, lastSentAt: 늦은, sentStages: 첫, sentMessageIds: ['a', 'b'] }), null);
  // 1차 팔로업을 실제로 보냈다 → 마지막 팔로업
  const 둘 = { ...첫, followup1: { at: 늦은 } };
  assert.equal(f.다음단계({ drafts: { followup1: { createdAt: '2026-12-03T00:00:00Z' } }, lastSentAt: 늦은, sentStages: 둘 }), 'followup2');
  assert.equal(f.다음단계({ drafts: {}, lastSentAt: 늦은, sentStages: { ...둘, followup2: { at: 늦은 } } }), null);
  assert.equal(f.다음단계({ drafts: {}, lastSentAt: 늦은, sentStages: 둘 }, 1), null);
  assert.equal(f.다음단계({ drafts: {}, lastSentAt: 늦은, sentStages: 첫 }, 0), null);
  assert.equal(f.다음단계({ drafts: {}, lastSentAt: 늦은, sentStages: 첫, skippedStages: ['followup1'] }), null);
  assert.equal(f.다음단계({ drafts: {}, lastSentAt: 늦은, sentStages: 첫 }, 5), 'followup1');
  const now = Date.parse('2026-12-10T00:00:00Z');
  assert.deepEqual(f.공개행값({ status: '찾음' }, 5, now), {});
  assert.deepEqual(f.공개행값({ status: '임시보관함', drafts: { initial: { draftId: 'r' } } }, 5, now), {});
  assert.deepEqual(f.공개행값({ status: '연락함', firstSentAt: 이른, lastSentAt: 이른, sentMessageIds: ['a'], sentStages: 첫, drafts: { followup1: { createdAt: '2026-12-03T00:00:00Z' } } }, 5, now),
    { status: '연락함', firstContact: '2026-12-01', sentItem: '첫 제안', lastContact: '2026-12-01', nextAction: '답장 확인' });
  // 보낸 것은 보낸 통수가 아니라 보낸 단계로(첫 메일을 두 번 보내도 「첫 제안」)
  assert.equal(f.공개행값({ status: '연락함', firstSentAt: 이른, lastSentAt: 늦은, sentMessageIds: ['a', 'b'], sentStages: 첫 }, 5, now).sentItem, '첫 제안');
  const 이차 = f.공개행값({ status: '연락함', firstSentAt: 이른, lastSentAt: 늦은, sentMessageIds: ['a', 'b'], sentStages: 둘, drafts: { followup1: { createdAt: '2026-12-03T00:00:00Z' } } }, 5, now);
  assert.deepEqual([이차.sentItem, 이차.nextAction], ['첫 제안 · 1차 팔로업', '2026-12-10 2차 팔로업']);
  assert.deepEqual(f.공개행값({ status: '멈춤', firstSentAt: 이른, lastSentAt: 이른, sentMessageIds: ['a'] }, 5, now).status, '보류');
  assert.deepEqual(f.공개행값({ status: '거절', firstSentAt: 이른, lastSentAt: 이른, sentMessageIds: ['a'] }, 5, now).nextAction, '종료');
  assert.equal(f.연락처가리기('담당 kim@example.org · 010-1234-5678 · 02-123-4567'), '담당 [메일] · [전화] · [전화]');
});

test('공개 명단 동기화(CA9): origin/master 격리 worktree에서만 고치고 작업본은 건드리지 않으며 worktree를 지운다', async (t) => {
  const f = await 불러오기('팔로업.mjs');
  const 폴더 = 임시폴더(t, 'synk-sales-git-');
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(폴더, 'no-global'), GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid' };
  for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|COMMON_DIR)$/.test(k)) delete env[k];
  const git = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, env, encoding: 'utf8' }); assert.equal(r.status, 0, `${a.join(' ')}: ${r.stderr}`); return r.stdout; };
  const 원격 = path.join(폴더, 'origin.git'), 씨앗 = path.join(폴더, 'seed'), 작업본 = path.join(폴더, 'work');
  git(폴더, 'init', '--bare', '-b', 'master', 원격);
  git(폴더, 'init', '-b', 'master', 씨앗);
  fs.mkdirSync(path.join(씨앗, 'docs'));
  fs.writeFileSync(path.join(씨앗, 'docs', '영업_명단.md'), 픽스처명단);
  git(씨앗, 'add', '.'); git(씨앗, 'commit', '-m', 'seed'); git(씨앗, 'remote', 'add', 'origin', 원격); git(씨앗, 'push', 'origin', 'master');
  git(폴더, 'clone', 원격, 작업본);
  fs.writeFileSync(path.join(작업본, 'docs', '영업_명단.md'), `${픽스처명단}\n작업본에만 있는 줄\n`);
  const 본 = [];
  const run = (cmd, args, opt) => spawnSync(cmd, args, { encoding: 'utf8', env, ...opt });
  const r = await f.공개명단동기화({
    repo: 작업본, run, updates: { 'PATH|마바대학교': { status: '연락함', firstContact: '2026-12-07', sentItem: '첫 제안', lastContact: '2026-12-07' } },
    올리기: async ({ worktree, file, message, text }) => {
      본.push({ worktree, file, message });
      assert.notEqual(path.resolve(worktree), path.resolve(작업본));
      const 글 = fs.readFileSync(path.join(worktree, file), 'utf8');
      assert.equal(글, text);
      assert.match(글, /\| PATH \| 마바대학교 \| 국제협력처 국제협력과 \| 2026-12-07 \| 첫 제안 \| 2026-12-07 \| 연락함 \|/);
      assert.doesNotMatch(글, /작업본에만 있는 줄/); // origin/master 기준
      assert.equal(git(worktree, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'HEAD'); // detached
      return { ok: true };
    },
  });
  assert.deepEqual(r, { ok: true, changed: true, skippedConflicts: [] });
  assert.equal(본.length, 1);
  assert.equal(본[0].message, 'chore(영업): 영업 명단 발송·회신 상태 동기화');
  assert.equal(fs.existsSync(본[0].worktree), false);
  assert.match(fs.readFileSync(path.join(작업본, 'docs', '영업_명단.md'), 'utf8'), /작업본에만 있는 줄/);
  assert.equal(git(작업본, 'worktree', 'list').trim().split('\n').length, 1);
  assert.equal(git(작업본, '-c', 'core.quotepath=false', 'status', '--porcelain').trim(), 'M docs/영업_명단.md');
  // 개인정보 · 자유 글이 섞인 갱신은 올리기 전에 막고 worktree도 지운다
  for (const nextAction of ['a@example.org에 다시', '홍길동에게 다시 연락']) {
    await assert.rejects(f.공개명단동기화({ repo: 작업본, run, updates: { 'PATH|마바대학교': { nextAction } }, 올리기: async () => assert.fail('올리면 안 된다') }), (e) => e.code === 'PUBLIC_LIST_PII');
  }
  assert.equal(git(작업본, 'worktree', 'list').trim().split('\n').length, 1);
});

test('cli: 인자 풀기 · 목록 · 미리보기 기본(쓰지 않음) · From 없음 안내', async (t) => {
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  assert.throws(() => cli.인자풀기(['꾸러미', 'SHIFT-A1', '--실행', '--미리보기']), /함께/);
  assert.throws(() => cli.인자풀기(['꾸러미', '--모름']), /모르는 옵션/);
  const 출력 = [];
  assert.equal(await cli.main(['목록', '--json'], { 출력: (s) => 출력.push(s) }), 0);
  const 목록 = JSON.parse(출력[0]);
  assert.ok(목록.length >= 60);
  // GB14: id 접두사가 아니라 브랜드로 고르고, 두 브랜드 모두 있으며 id는 모두 안정 해시 꼴이다
  for (const 브랜드 of ['LAB', 'PATH']) {
    const 줄 = 목록.filter((x) => x.brand === 브랜드);
    assert.ok(줄.length >= 1, 브랜드);
    for (const x of 줄) assert.match(x.id, /^LIST-[0-9a-f]{8}$/, `${브랜드} ${x.org}`);
  }
  assert.deepEqual([...new Set(목록.map((x) => x.brand))].sort(), ['LAB', 'PATH', 'SHIFT']);
  const d = path.join(임시폴더(t), '영업');
  assert.equal(await cli.main(['초기화', '--보관폴더', d], { 출력: () => {} }), 0);
  assert.equal(fs.existsSync(d), false);
  assert.equal(await cli.main(['초기화', '--보관폴더', d, '--실행'], { 출력: () => {} }), 0);
  assert.equal(fs.existsSync(path.join(d, '원장.json')), true);
  const 꾸 = [];
  // 주소 · 강사 이름 · 보내는 주소가 없어 체크리스트가 막는다(임시보관함 연결도 없음)
  assert.equal(await cli.main(['꾸러미', 'SHIFT-A1', '--보관폴더', d, '--json'], { 출력: (s) => 꾸.push(s), store: 가짜보관소() }), 1);
  assert.deepEqual(JSON.parse(꾸[0]).check.problems.map((p) => p.code), ['INVALID_TO', 'FROM_EMAIL_MISSING', 'UNRESOLVED_PLACEHOLDER']);
  assert.equal(fs.existsSync(path.join(d, '꾸러미')), false);
  // 연결한 임시보관함 계정이 있으면 From으로 쓴다
  const 꾸2 = [];
  await cli.main(['꾸러미', 'SHIFT-A1', '--보관폴더', d, '--json'], { 출력: (s) => 꾸2.push(s), store: 가짜보관소(초안자격('drafts@example.com')) });
  assert.deepEqual(JSON.parse(꾸2[0]).check.problems.map((p) => p.code), ['INVALID_TO', 'UNRESOLVED_PLACEHOLDER']);
  // LAB에 --pdf를 주면 무시한다고 알린다
  const { 모두, 가나 } = await 대상만들기();
  const 꾸3 = [];
  fs.writeFileSync(path.join(d, '프로필.json'), JSON.stringify(프로필));
  const w = await 불러오기('원장.mjs');
  w.연락처저장({ dir: d, id: 가나, to: 'intl@ga.example.org', ...맞춤첫글 });
  assert.equal(await cli.main(['꾸러미', 가나, '--pdf', '--보관폴더', d], { 출력: (s) => 꾸3.push(s), store: 가짜보관소(), targets: 모두 }), 0);
  assert.match(꾸3[0], /LAB에는 맞춤 제안서 PDF를 붙이지 않아 --pdf를 무시/);
  assert.match(꾸3[0], /첨부: 없음/);
  assert.equal(await cli.main(['없는명령'], { 출력: () => {} }), 2);
});

test('cli CA7: 직접 실행 판정은 실경로 · Windows 대소문자를 맞춰 본다(링크로 불러도 돈다)', async (t) => {
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  const 진짜 = path.join(PKG, 'cli.mjs');
  assert.equal(cli.직접실행인가(진짜, 진짜), true);
  assert.equal(cli.직접실행인가(undefined, 진짜), false);
  assert.equal(cli.직접실행인가(path.join(PKG, 'lib', '원장.mjs'), 진짜), false);
  assert.equal(cli.직접실행인가('C:\\Users\\Me\\SYNK\\tools\\영업자동화\\CLI.mjs', 'c:\\users\\me\\synk\\tools\\영업자동화\\cli.mjs', 'win32'), true);
  assert.equal(cli.직접실행인가('/a/CLI.mjs', '/a/cli.mjs', 'linux'), false);
  const 링크 = path.join(임시폴더(t), 'cli-link.mjs');
  try { fs.symlinkSync(진짜, 링크, 'file'); } catch { return t.skip('심볼릭 링크를 만들 수 없다'); }
  assert.equal(cli.직접실행인가(링크, 진짜), true);
  const r = spawnSync(process.execPath, [링크, '없는명령'], { encoding: 'utf8', cwd: ROOT });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stdout, /쓰는 법/);
});

test('예약설치.ps1: 받기예약과 같은 안전 꼴(마커 · -Apply · -Remove · 운영 사본 숨김실행 · 매일 19:00 동기화 --실행)', () => {
  const s = fs.readFileSync(path.join(PKG, '예약설치.ps1'), 'utf8');
  assert.match(s, /\[synk-managed: sales-followup v1\]/);
  assert.match(s, /param\(\[switch\]\$Apply, \[switch\]\$Remove, \[switch\]\$Outreach\)/);
  // 12-14 첫 연락 묶음(-Outreach): 다른 이름 · 마커, 08:30부터 30분마다 13시간, 첫연락 --실행
  assert.match(s, /'SYNK 첫 연락 묶음'/);
  assert.match(s, /\[synk-managed: sales-outreach v1\]/);
  assert.match(s, /첫연락 --실행/);
  assert.match(s, /-Daily -At '08:30'/);
  assert.match(s, /-RepetitionInterval \(New-TimeSpan -Minutes 30\) -RepetitionDuration \(New-TimeSpan -Hours 13\)/);
  assert.match(s, /\$t\[\$i \+ 1\] -ceq \$command/);
  // 첫 연락은 놓친 회차를 밤늦게 몰아 돌리지 않는다(12-14 GPT GC1)
  assert.match(s, /-StartWhenAvailable:\(-not \$Outreach\)/);
  assert.match(s, /synk\/ops\/SYNK-appsscript/);
  assert.match(s, /tools\/숨김실행\.py/);
  assert.match(s, /tools\/영업자동화\/cli\.mjs/);
  assert.match(s, /동기화 --실행/);
  assert.match(s, /-Daily -At '19:00'/);
  assert.match(s, /Description -cne \$marker/);
  assert.doesNotMatch(s, /명단동기화/); // 기본 예약은 비공개 원장만 갱신한다
  assert.doesNotMatch(s, /--pdf/); // 예약은 PDF 렌더(Chrome)에 기대지 않는다 — 첨부 없는 문안으로 묻는다
});

// ── 3회차(2차 교차 검수 auto-3p-t3-sales-v2) 회귀 시험 ─────────────────────────────

test('지메일 GB2: 영업 초안 연결은 전용 OAuth 앱(sales_draft_oauth_clients.json · 보관소 항목)만 읽고 PC 자동회신 발송 앱 설정은 보지 않는다', async (t) => {
  const g = await 불러오기('지메일.mjs');
  const 소스 = fs.readFileSync(path.join(PKG, 'lib', '지메일.mjs'), 'utf8');
  assert.doesNotMatch(소스, /readSendClients|mail-send-oauth-clients/);
  const 집 = 임시폴더(t);
  // 발송 앱 설정 파일이 있어도 쓰지 않는다
  fs.mkdirSync(path.join(집, 'SYNK_보안'));
  fs.writeFileSync(path.join(집, 'mail-send-oauth-clients.json'), JSON.stringify({ gmail: { clientId: '222222222222-sendapp.apps.googleusercontent.com' } }));
  const 빈보관소 = 가짜보관소();
  assert.deepEqual(await g.영업초안앱읽기({ home: 집, store: 빈보관소 }), {});
  await assert.rejects(g.임시보관함연결({ store: 빈보관소, home: 집, authorize: async () => assert.fail('승인하면 안 된다') }), (e) => e.code === 'MAIL_CONFIG' && /sales_draft_oauth_clients\.json/.test(e.message));
  // ② ~/SYNK_보안/sales_draft_oauth_clients.json
  fs.writeFileSync(path.join(집, 'SYNK_보안', 'sales_draft_oauth_clients.json'), JSON.stringify({ gmail: { clientId: '333333333333-salesdraft.apps.googleusercontent.com', clientSecret: 's' } }));
  assert.deepEqual(await g.영업초안앱읽기({ home: 집, store: 빈보관소 }), { gmail: { id: '333333333333-salesdraft.apps.googleusercontent.com', secret: 's' }, source: 'file' });
  let 받은앱;
  const r = await g.임시보관함연결({ store: 빈보관소, home: 집, authorize: async ({ client }) => { 받은앱 = client; return { address: 'sales@example.com', refreshToken: 'rt', scope: `openid email ${COMPOSE}` }; } });
  assert.equal(r.email, 'sales@example.com');
  assert.equal(받은앱.id, '333333333333-salesdraft.apps.googleusercontent.com');
  assert.equal(빈보관소.읽기('SYNK/SALES/gmail-draft-account').client.id, '333333333333-salesdraft.apps.googleusercontent.com');
  // ① 옵션 clientFile이 먼저 · ③ 자격 보관소 항목
  const 따로 = path.join(집, 'custom.json');
  fs.writeFileSync(따로, JSON.stringify({ id: '444444444444-custom.apps.googleusercontent.com' }));
  assert.equal((await g.영업초안앱읽기({ clientFile: 따로, home: 집, store: 빈보관소 })).gmail.id, '444444444444-custom.apps.googleusercontent.com');
  const 보관 = 가짜보관소({ 'SYNK/AUTO/sales-draft-oauth-clients.json': { gmail: { id: '555555555555-vaultapp.apps.googleusercontent.com', secret: '' } } });
  assert.deepEqual(await g.영업초안앱읽기({ home: 임시폴더(t), store: 보관 }), { gmail: { id: '555555555555-vaultapp.apps.googleusercontent.com', secret: '' }, source: 'store' });
  assert.equal(g.영업초안앱꼴({ gmail: { id: 'not-a-client' } }), null);
});

test('원장 GB3: 적재 중 · 불확실을 draftId보다 먼저 보고, --강제 재적재 예약은 draftId를 비우고 prevDraftId에만 남긴다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const 지금 = Date.parse('2026-12-10T00:00:00Z');
  assert.equal(w.초안상태({ status: 'uploading', draftId: 'old', startedAt: new Date(지금 - 60_000).toISOString() }, 지금), 'uploading');
  assert.equal(w.초안상태({ status: 'uploading', draftId: 'old', startedAt: new Date(지금 - 10 * 60_000).toISOString() }, 지금), 'uncertain');
  assert.equal(w.초안상태({ status: 'uncertain', draftId: 'old' }, 지금), 'uncertain');
  assert.equal(w.초안상태({ status: 'ready', draftId: 'd' }, 지금), 'ready');
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  w.원장갱신({ dir: d }, (x) => { x.entries['SHIFT-A1'] = { ...w.항목다듬기(), drafts: { initial: { status: 'ready', draftId: 'd-old', subject: '제목' } } }; });
  const { uploadToken, prev } = w.적재예약({ dir: d, id: 'SHIFT-A1', stage: 'initial', force: true, now: 지금 });
  const 예약 = w.원장읽기({ dir: d }).entries['SHIFT-A1'].drafts.initial;
  assert.deepEqual([예약.status, 예약.draftId, 예약.prevDraftId, 예약.uploadToken], ['uploading', undefined, 'd-old', uploadToken]);
  assert.equal(w.초안상태(예약, 지금), 'uploading');
  assert.deepEqual(w.초안막음(w.원장읽기({ dir: d }).entries['SHIFT-A1'], 'initial', { now: 지금, force: true }).code, 'DRAFT_UPLOAD_IN_PROGRESS');
  // 되돌리면 이전 Gmail 기록(draftId)으로 돌아간다
  assert.deepEqual(w.적재마감({ dir: d, id: 'SHIFT-A1', stage: 'initial', uploadToken, 되돌림: true, prev }), { ok: true });
  assert.deepEqual(w.원장읽기({ dir: d }).entries['SHIFT-A1'].drafts.initial, { status: 'ready', draftId: 'd-old', subject: '제목' });
});

test('꾸러미 GB5: 시도마다 고유 폴더에 쓰고, 적재가 실패해 원장이 되돌아가도 원장이 가리키는 이전 .eml · 미리보기는 1바이트도 바뀌지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const k = await 불러오기('꾸러미.mjs');
  const 대 = await 대상만들기();
  const 가나대상 = 대.list.find((x) => x.id === 대.가나);
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  const contact = w.연락처저장({ dir: d, id: 대.가나, org: '가나대학교', to: 'intl@ga.example.org', ...맞춤첫글 });
  const account = { email: 'sales@example.com', refreshToken: 'rt', clientId: 앱.id, clientSecret: '' };
  const build = (now, 더 = {}) => () => k.꾸러미만들기({ target: 가나대상, contact: { ...contact, ...더 }, profile: 프로필, outDir: path.join(d, '꾸러미'), privateRoot: d, now });
  const T1 = Date.parse('2026-12-07T00:00:00Z');
  const 첫 = await f.초안적재({ dir: d, id: 대.가나, stage: 'initial', target: 가나대상, build: build(T1), account, upload: async () => ({ ok: true, draftId: 'd-1', messageId: 'm-1' }), now: T1 });
  const 기록 = w.원장읽기({ dir: d }).entries[대.가나].drafts.initial;
  const 첫eml = path.join(d, 기록.eml);
  const 첫미리 = path.join(path.dirname(첫eml), '미리보기.json');
  assert.match(기록.eml, /^꾸러미\/LIST-[0-9a-f]{8}\/initial\/\d{8}T\d{6}Z-[0-9a-f]{8}\/LIST-[0-9a-f]{8}_initial\.eml$/);
  const 앞바이트 = [fs.readFileSync(첫eml), fs.readFileSync(첫미리)];
  assert.equal(첫.ok, true);
  // --강제로 같은 시각(같은 초)에 다시 만들고 Gmail이 400으로 거절 → 원장은 이전 기록으로, 이전 파일은 그대로
  const 둘 = await f.초안적재({ dir: d, id: 대.가나, stage: 'initial', target: 가나대상, build: build(T1, { customBody: '안녕하세요.\n\n다른 본문입니다.\n\n(공통 서명)' }), account, upload: async () => ({ ok: false, code: 'DRAFT_HTTP_400', uncertain: false }), now: T1, force: true });
  assert.equal(둘.ok, false);
  assert.notEqual(둘.꾸러미.emlPath, 첫eml);
  assert.equal(path.dirname(path.dirname(둘.꾸러미.emlPath)), path.dirname(path.dirname(첫eml)));
  assert.deepEqual(w.원장읽기({ dir: d }).entries[대.가나].drafts.initial, 기록);
  assert.ok(fs.readFileSync(첫eml).equals(앞바이트[0]));
  assert.ok(fs.readFileSync(첫미리).equals(앞바이트[1]));
  // PDF 실패 같은 만들기 실패는 이번 시도 폴더만 지운다(CA3: 앞서 만든 형제 시도 폴더 · 파일은 그대로)
  const a1 = 대.shift.find((x) => x.id === 'SHIFT-A1');
  const 단계폴더 = path.join(d, '꾸러미', 'SHIFT-A1', 'initial');
  const 형제 = k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, outDir: path.join(d, '꾸러미'), privateRoot: d, now: T1 });
  const 형제바이트 = fs.readFileSync(형제.emlPath);
  assert.throws(() => k.꾸러미만들기({ target: a1, contact: { to: 'edu@a1.example.com' }, profile: 프로필, outDir: path.join(d, '꾸러미'), privateRoot: d, withPdf: true, renderPdf: () => ({ ok: false, error: 'x' }), now: T1 }), (e) => e.code === 'PDF_RENDER_FAILED');
  assert.deepEqual(fs.readdirSync(단계폴더), [path.basename(형제.attemptDir)]);
  assert.ok(fs.readFileSync(형제.emlPath).equals(형제바이트));
});

test('지메일 CB2 · GA5 · GB12: 같은 도메인 대상들 중 정확한 주소 대상에만 한 번 배정하고, 두 번째 수신자도 대조하며, 쪽상한 뒤 nextPageToken이면 truncated', async () => {
  const g = await 불러오기('지메일.mjs');
  const { 모두, 가나, 다라 } = await 대상만들기();
  const now = Date.parse('2026-12-10T00:00:00Z');
  const 준비 = new Date(now - 6 * 일).toISOString();
  const 메일함 = { 'me@example.com': { sent: [
    { id: 's-exact', to: 'intl@ga.example.org', subject: '협력 문의', t: now - 3 * 일, threadId: 'th-1' }, // 가나 정확 · 다라는 같은 도메인
    { id: 's-dom', to: 'someone@ga.example.org', subject: '협력 문의', t: now - 3 * 일, threadId: 'th-2' }, // 둘 다 도메인만 → 배정 안 함
    { id: 's-second', to: 'other@elsewhere.example.com, office@ga.example.org', subject: '협력 문의', t: now - 2 * 일, threadId: 'th-3' }, // 두 번째 수신자가 다라 정확
  ], inbox: [] } };
  const 망 = 가짜망({ 메일함 });
  const contacts = { [가나]: { to: 'intl@ga.example.org', domains: ['ga.example.org'] }, [다라]: { to: 'office@ga.example.org', domains: ['ga.example.org'] } };
  const 초안 = { localDrafts: { initial: { subject: '협력 문의', preparedAt: 준비 } } };
  const ledger = { [가나]: 초안, [다라]: 초안 };
  const accounts = [{ email: 'me@example.com', refreshToken: 'rt-me@example.com', clientId: 앱.id }];
  const r = await g.발송회신조회({ accounts, targets: 모두, contacts, ledger, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(r.results[가나].sent.map((x) => x.messageId), ['s-exact']);
  assert.deepEqual(r.results[다라].sent.map((x) => [x.messageId, x.to]), [['s-second', 'office@ga.example.org']]);
  assert.deepEqual(r.accountStatus['me@example.com'], { ok: true, truncated: false, error: null });
  // GB12: 쪽상한(5쪽) 뒤에도 nextPageToken → truncated
  망.상태.끝없는쪽 = true;
  const r2 = await g.발송회신조회({ accounts, targets: 모두, contacts, ledger, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(r2.accountStatus['me@example.com'], { ok: true, truncated: true, error: null });
  const 검색쪽 = 망.호출.filter((c) => c.url.includes('/messages?') && c.url.includes('in%3Asent') && c.url.includes(encodeURIComponent('intl@ga.example.org')));
  assert.ok(검색쪽.length >= 1 + g.쪽상한);
});

test('지메일 GB6 · GC7: 영업발송판정은 초안 · 스레드 · 운영자 등록만 인정하고 단계는 머리표까지 맞춰 고른다', async () => {
  const g = await 불러오기('지메일.mjs');
  const 준비 = '2026-12-01T00:00:00Z', 보냄 = '2026-12-05T00:00:00Z';
  const entry = {
    drafts: { initial: { subject: '협력 문의', preparedAt: 준비 }, followup1: { subject: '[다시 여쭙니다] 협력 문의', preparedAt: 준비 } },
    sentThreadIds: ['th-known'], firstSentAt: '2026-12-03T00:00:00Z',
  };
  assert.deepEqual(g.영업발송판정({ entry, subject: '협력 문의', threadId: 'x', date: 보냄 }), { via: 'draft', stage: 'initial' });
  assert.deepEqual(g.영업발송판정({ entry, subject: '[다시 여쭙니다] 협력 문의', threadId: 'x', date: 보냄 }), { via: 'draft', stage: 'followup1' });
  // 첫 메일 수정본을 같은 스레드로(머리표 없음) → initial(1차 팔로업 아님)
  assert.deepEqual(g.영업발송판정({ entry, subject: 'Re: 협력 문의', threadId: 'th-known', date: 보냄 }), { via: 'draft', stage: 'initial' });
  // 아는 스레드 · 제목 무관 · 확인된 첫 영업 발송 뒤 → 발송이지만 단계는 모름
  assert.deepEqual(g.영업발송판정({ entry, subject: '자료 보충', threadId: 'th-known', date: 보냄 }), { via: 'thread', stage: null });
  // GB1: 같은 스레드여도 첫 영업 발송 전(일반 메일) · 첫 발송 기록이 없으면 영업 발송이 아니다
  assert.equal(g.영업발송판정({ entry, subject: '자료 보충', threadId: 'th-known', date: '2026-12-02T00:00:00Z' }), null);
  assert.equal(g.영업발송판정({ entry: { ...entry, firstSentAt: null }, subject: '자료 보충', threadId: 'th-known', messageId: 'g-1', date: 보냄 }), null);
  assert.deepEqual(g.영업발송판정({ entry: { ...entry, firstSentAt: null, sentMessageIds: ['g-1'] }, subject: '자료 보충', threadId: 'th-known', messageId: 'g-1', date: 보냄 }), { via: 'thread', stage: null });
  // 초안 · 스레드 · 등록 없는 일반 업무 메일(기관 이름이 제목에 있어도) → 아님
  assert.equal(g.영업발송판정({ entry: {}, subject: '신한대학교 증명서 발급 문의', threadId: 'y', date: 보냄 }), null);
  assert.equal(g.영업발송판정({ entry, subject: '협력 문의', threadId: 'x', date: '2026-11-20T00:00:00Z' }), null); // 준비 전
  assert.deepEqual(g.영업발송판정({ entry: { manualSent: [{ stage: 'followup2', messageId: 'm-9' }] }, subject: '아무 제목', threadId: 'z', messageId: 'm-9', date: 보냄 }), { via: 'manual', stage: 'followup2' });
});

test('원장 GB8 · GB9: --기관바꿈은 연락처와 원장을 한 잠금에서 새 기관으로 바꾸고 이전 원장은 archivedEntries에 보존 · 주소만 바꾸면 autoDomains만 바뀐다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  const { 모두 } = await 대상만들기();
  const a1 = 모두.find((x) => x.id === 'SHIFT-A1');
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  fs.writeFileSync(path.join(d, '프로필.json'), JSON.stringify(프로필));
  w.연락처저장({ dir: d, id: 'SHIFT-A1', org: '예전 협회', to: 'edu@old.example.com', domains: ['old-campus.example.com'] });
  w.원장갱신({ dir: d }, (x) => { x.entries['SHIFT-A1'] = { ...w.항목다듬기(), org: '예전 협회', status: '연락함', sentMessageIds: ['s-old'], firstSentAt: '2026-11-01T00:00:00Z', lastSentAt: '2026-11-01T00:00:00Z' }; });
  const 조용 = { 출력: () => {}, targets: 모두, store: 가짜보관소() };
  // 바꿈 없이 새 기관(정본 SHIFT-A1의 지금 기관)으로 저장하면 거절
  await assert.rejects(cli.main(['연락처등록', 'SHIFT-A1', '--주소', 'edu@a1.example.com', '--보관폴더', d, '--실행'], 조용), (e) => e.code === 'ORG_MISMATCH');
  await assert.rejects(cli.main(['꾸러미', 'SHIFT-A1', '--실행', '--보관폴더', d], 조용), (e) => e.code === 'ORG_MISMATCH');
  assert.equal(await cli.main(['연락처등록', 'SHIFT-A1', '--주소', 'edu@a1.example.com', '--기관바꿈', '--보관폴더', d, '--실행'], 조용), 0);
  const 원장 = w.원장읽기({ dir: d });
  assert.deepEqual([원장.entries['SHIFT-A1'].org, 원장.entries['SHIFT-A1'].status, 원장.entries['SHIFT-A1'].sentMessageIds], [a1.org, '찾음', []]);
  assert.equal(원장.archivedEntries.length, 1);
  assert.deepEqual([원장.archivedEntries[0].id, 원장.archivedEntries[0].org, 원장.archivedEntries[0].entry.sentMessageIds], ['SHIFT-A1', '예전 협회', ['s-old']]);
  const c = w.연락처읽기({ dir: d }).contacts['SHIFT-A1'];
  assert.deepEqual([c.org, c.to, c.manualDomains, c.autoDomains], [a1.org, 'edu@a1.example.com', [], ['a1.example.com']]);
  // GB1 · GB2 세대: 새 원장 항목은 2세대 · 바꾼 시각이 있고, 연락처도 같은 세대다
  assert.deepEqual([원장.entries['SHIFT-A1'].orgEpoch, typeof 원장.entries['SHIFT-A1'].orgChangedAt, c.orgEpoch, 원장.archivedEntries[0].orgEpoch], [2, 'string', 2, 1]);
  // 새 기관으로 꾸러미 · 임시보관함적재가 ORG_MISMATCH 없이 된다
  assert.equal(await cli.main(['꾸러미', 'SHIFT-A1', '--실행', '--보관폴더', d], 조용), 0);
  const 망 = 가짜망({ 초안: () => 응답(200, { id: 'r-new', message: { id: 'm' } }) });
  assert.equal(await cli.main(['임시보관함적재', 'SHIFT-A1', '--실행', '--보관폴더', d], { ...조용, store: 가짜보관소(초안자격('sales@example.com')), fetchImpl: 망.fetchImpl }), 0);
  assert.equal(w.원장읽기({ dir: d }).entries['SHIFT-A1'].drafts.initial.draftId, 'r-new');
  // GB9: 직접 지정 도메인은 주소만 바꿀 때 보존되고 autoDomains만 바뀐다
  w.연락처저장({ dir: d, id: 'SHIFT-A1', domains: ['campus.example.com'] });
  w.연락처저장({ dir: d, id: 'SHIFT-A1', to: 'hrd@other.example.net' });
  let v = w.연락처읽기({ dir: d }).contacts['SHIFT-A1'];
  assert.deepEqual([v.manualDomains, v.autoDomains, [...v.domains].sort()], [['campus.example.com'], ['other.example.net'], ['campus.example.com', 'other.example.net']]);
  // 직접 지정한 도메인이 자동 도메인과 같아도 주소를 바꾸면 직접 지정분은 남는다
  w.연락처저장({ dir: d, id: 'SHIFT-A1', domains: ['other.example.net'] });
  w.연락처저장({ dir: d, id: 'SHIFT-A1', to: 'x@third.example.org' });
  v = w.연락처읽기({ dir: d }).contacts['SHIFT-A1'];
  assert.deepEqual([v.manualDomains, v.autoDomains], [['other.example.net'], ['third.example.org']]);
  // 무료 메일 주소면 autoDomains는 비고 manualDomains는 그대로
  w.연락처저장({ dir: d, id: 'SHIFT-A1', to: `hrd.office@${무료}` });
  v = w.연락처읽기({ dir: d }).contacts['SHIFT-A1'];
  assert.deepEqual([v.manualDomains, v.autoDomains], [['other.example.net'], []]);
});

test('파서 GB10 · GB13: 7번(literacy)까지 읽고, SHIFT 30곳은 첫 메일 제목 · 본문이 내미는 과정 · 시간으로 매핑해 첫 메일 · 제안서 · 팔로업이 같은 과정을 말한다', async () => {
  const p = await 불러오기('파서.mjs'); const k = await 불러오기('꾸러미.mjs');
  const { buildProposalData } = await import(pathToFileURL(path.join(ROOT, 'tools', 'shift-ops', 'lib', 'proposal.mjs')).href);
  const { LECTURES } = await import(pathToFileURL(path.join(ROOT, 'tools', 'shift-ops', 'lib', 'catalog.mjs')).href);
  // GB13: 번호 ↔ 강의 id는 shift-ops 카탈로그 순서와 같다(7번 리터러시 포함)
  assert.deepEqual(Object.entries(p.번호강의).map(([n, id]) => [Number(n), id]), LECTURES.map((l) => [l.no, l.id]));
  assert.deepEqual(p.추천강의매핑('7번, 1번'), { shiftLecture: 'literacy', duration: '2h' });
  assert.deepEqual(p.추천강의목록('하루 7시간 ①, ②, 7번'), [{ shiftLecture: 'automation', duration: 'day' }, { shiftLecture: 'maker', duration: 'day' }, { shiftLecture: 'literacy', duration: '2h' }]);
  // 7번 추천 행이 섞여도 전체 파싱이 깨지지 않는다
  const 칠 = `${출강픽스처}\n`.replace('| B20 |', '| A7 | 가상 고교 | 학교 | 확인 | [공식 누리집에서 확인] | 7번 |\n| B20 |')
    + ['', '### A7. 가상 고교', '', '> **제목**: [강사 소개] 고교생 AI 리터러시와 진로 2시간', '>', '> 안녕하세요.', '>', '> (공통 서명)', ''].join('\n');
  const 칠결과 = p.출강목록파싱(칠);
  assert.deepEqual(칠결과.map((x) => [x.id, x.shiftLecture, x.duration]), [['SHIFT-A4', 'report', '2h'], ['SHIFT-A7', 'literacy', '2h'], ['SHIFT-B20', 'promo', '2h']]);
  // GB10: 실제 SHIFT-A8은 표 첫 추천(1번)이 아니라 메일이 말한 「업무 자동화」 「4시간 워크숍」
  const shift = p.전체대상읽기({ repo: ROOT }).filter((t) => t.brand === 'SHIFT');
  const a8 = shift.find((t) => t.id === 'SHIFT-A8');
  assert.match(a8.recommendedLecturesRaw, /^1번/);
  assert.deepEqual([a8.shiftLecture, a8.duration, a8.lectureSource], ['automation', '4h', 'mail']);
  assert.match(a8.subject, /업무 자동화/);
  assert.match(a8.bodyTemplate, /4시간 워크숍/);
  // 매핑 단위: 제목이 하루 과정이면 하루 ①/②, 곁가지(…판도 있습니다)는 시간을 정하지 않는다
  assert.deepEqual(p.메일과정매핑({ subject: '[x] AI 문서와 업무 자동화 하루 과정', body: '', recommended: '3번' }), { shiftLecture: 'automation', duration: 'day', source: 'mail' });
  assert.deepEqual(p.메일과정매핑({ subject: '[x] 내 업무 도구 만들기', body: '오전에는 에이전트를, 오후에는 도구를 만듭니다. 4시간 판으로 나눠 열 수도 있습니다.', recommended: '4번' }), { shiftLecture: 'maker', duration: 'day', source: 'mail' });
  assert.deepEqual(p.메일과정매핑({ subject: '[x] AI 영상과 업무 자동화 실습', body: '「AI 영상, 싸 보이지 않게」는 4시간 동안 만듭니다. 반복 업무 자동화 4시간 과정도 함께 열 수 있습니다.', recommended: '3번, 5번' }), { shiftLecture: 'video', duration: '4h', source: 'mail' });
  assert.equal(shift.length, 30);
  const 길이말 = { day: /하루|7시간/, '4h': /4시간/, '2h': /2시간/ };
  const 강의 = new Map(LECTURES.map((l) => [l.id, l]));
  for (const t of shift) {
    assert.ok(강의.has(t.shiftLecture), t.id);
    // 제안서(PDF) 데이터가 같은 강의 · 길이로 만들어진다
    const 제안 = buildProposalData({ lecture: t.shiftLecture, org: t.org, audience: t.audience, duration: t.duration, issuedAt: '2026-12-07' });
    assert.deepEqual([제안.lecture.id, 제안.duration], [t.shiftLecture, t.duration], t.id);
    // 제목이 시간을 말하면 그 시간과 같다(하루 · 4시간 · 2시간)
    const 제목시간 = Object.entries(길이말).filter(([, re]) => re.test(t.subject)).map(([d]) => d);
    if (제목시간.length) assert.ok(제목시간.includes(t.duration), `${t.id} 제목 시간 ${제목시간} ≠ ${t.duration}`);
    // 메일에서 읽은 대상은 제목 · 본문에 그 과정의 말이 있다
    if (t.lectureSource === 'mail') {
      const 말 = { automation: /자동화/, report: /보고서|문서/, maker: /바이브코딩|코딩 없이|도구/, video: /영상/, promo: /홍보|가게|소개글/, talk: /첫걸음|AI/, literacy: /리터러시|진로/ }[t.shiftLecture];
      assert.match(`${t.subject}\n${t.bodyTemplate}`, 말, t.id);
    }
    // 팔로업 문안의 과정 이름이 같은 강의 · 길이를 말한다
    const f1 = k.초안문안조립({ target: t, contact: {}, profile: 프로필, stage: 'followup1', firstSentAt: '2026-12-07T01:00:00Z' });
    const 과정 = k.과정이름(t);
    assert.ok(f1.body.includes(과정), t.id);
    if (t.duration === 'day') assert.match(과정, /하루/, t.id);
    else { assert.ok(과정.includes(강의.get(t.shiftLecture).title), t.id); assert.ok(과정.includes(t.duration === '4h' ? '4시간' : '2시간'), t.id); }
  }
});

test('꾸러미 GB11 · CB4: 첨부 약속은 과거형 · 격식체까지 잡고 「덧붙입니다」는 빼며, URL · 소수의 마침표에서 문장을 자르지 않는다', async () => {
  const k = await 불러오기('꾸러미.mjs');
  for (const 말 of ['첨부합니다', '첨부하였습니다', '첨부했습니다', '첨부해드렸습니다', '첨부해 드렸습니다', '첨부드렸습니다', '첨부드립니다', '붙입니다', '붙여드렸습니다', '붙여 드립니다', '동봉합니다', '동봉했습니다', '동봉하였습니다']) {
    assert.deepEqual(k.첨부약속찾기(`안녕하세요.\n강의계획서를 ${말}. 감사합니다.`), [`강의계획서를 ${말}.`], 말);
  }
  for (const 아님 of ['한 가지 덧붙입니다.', '말씀을 덧붙여 드립니다.', '필요하시면 바로 보내 드리겠습니다.', '첨부 파일은 없습니다.']) assert.deepEqual(k.첨부약속찾기(아님), [], 아님);
  // URL · 소수 안의 마침표는 문장 끝이 아니다 — 약속 문장 전체가 한 문장으로 잡힌다
  assert.deepEqual(k.첨부약속찾기('자세한 안내는 https://synk.im/shift/lectures/ 와 synk.im/a.b 에 있고 1.5배 분량의 강의계획서를 첨부하였습니다. 다음 줄'), ['자세한 안내는 https://synk.im/shift/lectures/ 와 synk.im/a.b 에 있고 1.5배 분량의 강의계획서를 첨부하였습니다.']);
  // 줄 단위: 마침표 없는 줄도 따로 본다
  assert.deepEqual(k.첨부약속찾기('첫 줄은 그냥 인사\n소개서를 동봉했습니다\n끝'), ['소개서를 동봉했습니다']);
  // 체크리스트: PDF가 없는데 과거형으로 첨부를 말하면 막는다 · PDF가 있으면 허용 문장만
  assert.deepEqual(k.첨부약속검사('안녕하세요.\n자료를 첨부해드렸습니다.\n', false), ['자료를 첨부해드렸습니다.']);
  assert.deepEqual(k.첨부약속검사(`안녕하세요.\n${k.제안서첨부문장}\n버전 1.5 안내는 synk.im/a 에 있습니다.\n`, true), []);
  // SHIFT 정본 틀의 「강사 소개서와 강의계획서를 붙입니다.」는 실제 첨부에 맞춰 바뀐다(문장 하나만 바뀌고 앞뒤는 그대로)
  const 바뀜 = k.초안문안조립({ target: { id: 'SHIFT-X', brand: 'SHIFT', org: '가상 기관', subject: '[강사 소개] 제목', bodyTemplate: '안녕하세요.\n\n자세한 건 synk.im/shift 에 있습니다. 강사 소개서와 강의계획서를 동봉하였습니다. 등록 양식이 있으면 알려 주십시오.\n\n(공통 서명)', shiftLecture: 'report', duration: '2h' }, profile: 프로필, hasPdf: false });
  assert.match(바뀜.body, /자세한 건 synk\.im\/shift 에 있습니다\. 맞춤 제안서나 강사 소개 자료가 필요하시면 바로 보내 드리겠습니다\. 등록 양식이 있으면 알려 주십시오\./);
});

test('팔로업 GC1 · GB12: 대상이 기대는 계정의 조회가 오류 · 절단 없이 됐을 때만 팔로업을 묻고 실행하며, 읽기 계정이 모두 실패하면 ok: false(CLI 1)', async (t) => {
  const f = await 불러오기('팔로업.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  // 읽기 계정 둘: me(발송 계정)와 other — other만 성공해도 다라(me로 보냄)는 묻지 않는다
  const 둘 = async () => ({ client: 앱, accounts: [{ email: 'me@example.com', refreshToken: 'rt-me@example.com' }, { email: 'other@example.com', refreshToken: 'rt-other@example.com' }] });
  const r0 = await f.동기화({ ...판.공통, readAccounts: 둘, now: 판.T0 + 일 });
  assert.deepEqual(r0.scanned.sort(), ['me@example.com', 'other@example.com']);
  const 원래 = 판.망.fetchImpl;
  const 한쪽실패 = async (url, init) => {
    if (String(url) === 'https://oauth2.googleapis.com/token' && String(init.body).includes('rt-me%40example.com')) return 응답(401, {});
    return 원래(url, init);
  };
  const r1 = await f.동기화({ ...판.공통, fetchImpl: 한쪽실패, readAccounts: 둘, now: 판.T0 + 3.5 * 일 });
  assert.deepEqual(r1.scanned, ['other@example.com']);
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.followupRequests, []);
  assert.deepEqual(r1.blocked.filter((b) => b.id === 다라).map((b) => b.codes), [['MAIL_SCAN_INCOMPLETE']]);
  // 절단(nextPageToken이 계속) — 조회는 됐지만 끝까지 읽지 못한 계정은 무응답 판정에 쓰지 않는다
  판.망.상태.끝없는쪽 = true;
  const r2 = await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  assert.equal(r2.accountStatus['me@example.com'].truncated, true);
  assert.deepEqual(r2.followupRequests, []);
  assert.deepEqual(r2.blocked.filter((b) => b.id === 다라).map((b) => b.codes), [['MAIL_SCAN_INCOMPLETE']]);
  판.망.상태.끝없는쪽 = false;
  // 정상 조회면 묻고, 승인 뒤 그 계정이 절단되면 실행하지 않고 approved로 둔다
  assert.deepEqual((await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 })).followupRequests.map((x) => x.id), [다라]);
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  판.망.상태.끝없는쪽 = true;
  const r3 = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r3.executed, []);
  assert.equal(Object.values(상태읽기(판.판.액션상태).items)[0].status, 'approved');
  판.망.상태.끝없는쪽 = false;
  // 모두 실패 → ok: false, CLI는 비-0
  판.망.상태.토큰실패 = true;
  const r4 = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
  assert.deepEqual([r4.ok, r4.mailScanSkippedOrFailed, r4.executed], [false, true, []]);
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  // 격리 주입 없이 시험 자리에서 부르면 운영 호출 전에 거절
  await assert.rejects(cli.main(['동기화', '--보관폴더', 판.판.dir], { 출력: () => {}, store: 판.공통.store, targets: 판.대.모두 }), (e) => e.code === 'TEST_ISOLATION');
  // 모든 읽기 계정 실패 → CLI 종료 코드 1, 요약에 건너뜀 안내
  const 찍힘 = [];
  const { repo, dir, store, targets, fetchImpl, ...주입 } = 판.공통;
  assert.equal(await cli.main(['동기화', '--실행', '--보관폴더', dir], { 출력: (x) => 찍힘.push(x), store, targets, fetchImpl, now: 판.T0 + 4 * 일, 동기화주입: 주입 }), 1);
  assert.match(찍힘.join('\n'), /메일 조회가 한 계정도 되지 않아/);
  판.망.상태.토큰실패 = false;
  const r5 = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r5.executed.map((x) => x.status), ['done']);
});

test('팔로업 GC2: 승인 실행은 예약과 같은 잠금 안에서 최신 원장을 다시 보고, 클레임 뒤 회신이 기록됐으면 Gmail을 부르지 않고 STALE_FOLLOWUP', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  // 클레임 직후(바깥 확인이 끝난 뒤) 다른 회차가 회신을 기록한다
  const 끼어든액션 = { ...액션, 실행클레임: (...a) => {
    const r = 액션.실행클레임(...a);
    w.원장갱신({ dir: 판.판.dir }, (x) => { const e = w.항목다듬기(x.entries[다라]); e.replyCount = 1; x.entries[다라] = e; });
    return r;
  } };
  const r = await f.동기화({ ...판.공통, 액션: 끼어든액션, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r.executed.map((x) => [x.status, x.code]), [['failed', 'STALE_FOLLOWUP']]);
  assert.equal(판.초안수(), 0);
  assert.equal(w.원장읽기({ dir: 판.판.dir }).entries[다라].drafts.followup1, undefined);
  // 적재예약의 검증 훅 단위: 던지면 예약하지 않는다
  assert.throws(() => w.적재예약({ dir: 판.판.dir, id: 다라, stage: 'followup2', 검증: () => { throw Object.assign(new Error('x'), { code: 'STALE_FOLLOWUP' }); } }), (e) => e.code === 'STALE_FOLLOWUP');
  assert.equal(w.원장읽기({ dir: 판.판.dir }).entries[다라].drafts.followup2, undefined);
});

test('팔로업 GC3 · GC5: 지문에 발신 주소 · 적재 계정이 들어가고, 다른 보관함(vaultId)의 승인 · 거절은 클레임하지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 바탕 = { entry: { lastSentAt: '2026-12-01T00:00:00Z', sentMessageIds: ['a'] }, stage: 'followup1', to: 'x@example.org', subject: 's', body: 'b', fromEmail: 'a@example.com', draftAccount: 'a@example.com' };
  const 하나 = f.팔로업지문(바탕);
  for (const 바꿈 of [{ fromEmail: 'b@example.com' }, { draftAccount: 'b@example.com' }, { draftAccount: null }, { withPdf: true }]) assert.notEqual(f.팔로업지문({ ...바탕, ...바꿈 }), 하나, JSON.stringify(바꿈));
  // GC3: 승인 뒤 임시보관함 계정이 바뀌면 실행하지 않는다
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  const 다른계정 = 가짜보관소(초안자격('other@example.com'));
  const 둘 = async () => ({ client: 앱, accounts: [{ email: 'me@example.com', refreshToken: 'rt-me@example.com' }, { email: 'other@example.com', refreshToken: 'rt-other@example.com' }] });
  const r = await f.동기화({ ...판.공통, store: 다른계정, readAccounts: 둘, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r.executed.map((x) => [x.status, x.code]), [['failed', 'FINGERPRINT_CHANGED']]);
  assert.equal(판.초안수(), 0);
  // GC5: 보관함 id가 다른 요청(다른 PC · 다른 보관 폴더)은 승인 · 거절 모두 건드리지 않는다
  const 판2 = await 작은판(t);
  await f.동기화({ ...판2.공통, now: 판2.T0 + 3.5 * 일 });
  const 상태 = 상태읽기(판2.판.액션상태);
  const 항목 = Object.values(상태.items)[0];
  항목.meta.vaultId = 'f'.repeat(32);
  항목.status = 'approved';
  fs.writeFileSync(판2.판.액션상태, JSON.stringify(상태));
  const r2 = await f.동기화({ ...판2.공통, now: 판2.T0 + 4 * 일 });
  assert.deepEqual(r2.executed, []);
  assert.equal(Object.values(상태읽기(판2.판.액션상태).items)[0].status, 'approved');
  const s2 = 상태읽기(판2.판.액션상태); Object.values(s2.items)[0].status = 'rejected'; fs.writeFileSync(판2.판.액션상태, JSON.stringify(s2));
  const r3 = await f.동기화({ ...판2.공통, now: 판2.T0 + 4 * 일 });
  assert.deepEqual(r3.rejected, []);
  assert.equal(Object.values(상태읽기(판2.판.액션상태).items)[0].status, 'rejected');
  assert.equal(w.원장읽기({ dir: 판2.판.dir }).entries[판2.대.다라].skippedStages, undefined);
  // 보관함 id는 원장에만 있고 처음 한 번 만들어진 뒤 바뀌지 않는다
  const id1 = w.보관함id({ dir: 판2.판.dir });
  assert.match(id1, /^[0-9a-f]{32}$/);
  assert.equal(w.보관함id({ dir: 판2.판.dir }), id1);
});

test('팔로업 GC6 · CC5: Gmail 초안을 만든 뒤 마감을 못 하면 다시 시도하지 않고 미마감_초안.jsonl(0600)에 draftId를 남겨 needs_reconciliation', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const g = await 불러오기('지메일.mjs');
  assert.equal(g.발송금지오류인가({ code: 'MAIL_SEND_FORBIDDEN' }), true);
  assert.equal(g.발송금지오류인가(new Error('MAIL_SEND_FORBIDDEN')), true);
  assert.equal(g.발송금지오류인가(new Error('x: MAIL_SEND_FORBIDDEN 금지')), true);
  assert.equal(g.발송금지오류인가(new Error('other')), false);
  let 판;
  // Gmail이 초안을 만드는 사이 다른 작업이 예약 토큰을 바꿨다(UPLOAD_TOKEN_MISMATCH)
  판 = await 작은판(t, { 초안: () => {
    w.원장갱신({ dir: 판.판.dir }, (x) => { x.entries[판.대.다라].drafts.followup1.uploadToken = '남의-토큰'; });
    return 응답(200, { id: 'r-made', message: { id: 'm' } });
  } });
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  const r1 = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r1.executed.map((x) => [x.status, x.code, x.draftId]), [['needs_reconciliation', 'UPLOAD_TOKEN_MISMATCH', 'r-made']]);
  assert.equal(Object.values(상태읽기(판.판.액션상태).items)[0].status, 'needs_reconciliation');
  const 비상 = path.join(판.판.dir, '미마감_초안.jsonl');
  const 줄 = fs.readFileSync(비상, 'utf8').trim().split('\n').map((x) => JSON.parse(x));
  assert.deepEqual(줄.map((x) => [x.id, x.stage, x.draftId, x.finalizeError]), [[다라, 'followup1', 'r-made', 'UPLOAD_TOKEN_MISMATCH']]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(비상).mode & 0o777, 0o600);
  // 다음 회차에도 다시 시도하지 않는다
  await f.동기화({ ...판.공통, now: 판.T0 + 5 * 일 });
  assert.equal(판.초안수(), 1);
  // 마감 자체가 던져도(잠금 · 디스크) 같은 길
  const 판2 = await 작은판(t);
  const d2 = 판2.판.dir;
  const r = await f.초안적재({
    dir: d2, id: 판2.대.다라, stage: 'followup1', target: 판2.대.list.find((x) => x.id === 판2.대.다라), account: { email: 'me@example.com', refreshToken: 'rt', clientId: 앱.id },
    build: () => ({ eml: Buffer.from('x'), emlPath: path.join(d2, 'x.eml'), subject: 's', attachments: [] }),
    upload: async () => { fs.writeFileSync(path.join(d2, '원장.json'), '{깨짐'); return { ok: true, draftId: 'r-2' }; }, now: 판2.T0,
  });
  assert.deepEqual([r.ok, r.needsReconciliation, r.code, r.draftId, r.emergencyLogged], [false, true, 'DRAFT_FINALIZE_FAILED', 'r-2', true]);
  assert.match(fs.readFileSync(path.join(d2, '미마감_초안.jsonl'), 'utf8'), /"draftId":"r-2"/);
  // MAIL_SEND_FORBIDDEN(code만 있어도)은 삼키지 않고 예약을 되돌린 뒤 던진다
  const 판3 = await 작은판(t);
  await assert.rejects(f.초안적재({
    dir: 판3.판.dir, id: 판3.대.다라, stage: 'followup1', target: 판3.대.list.find((x) => x.id === 판3.대.다라), account: { email: 'me@example.com', refreshToken: 'rt', clientId: 앱.id },
    build: () => ({ eml: Buffer.from('x'), emlPath: path.join(판3.판.dir, 'x.eml'), subject: 's', attachments: [] }),
    upload: async () => { throw Object.assign(new Error('금지'), { code: 'MAIL_SEND_FORBIDDEN' }); }, now: 판3.T0,
  }), (e) => e.code === 'MAIL_SEND_FORBIDDEN');
  assert.equal(w.원장읽기({ dir: 판3.판.dir }).entries[판3.대.다라].drafts.followup1, undefined);
});

test('팔로업 GC7: 같은 스레드로 첫 메일 수정본을 보내도 1차 팔로업 발송으로 치지 않고, 실제 1차 팔로업을 보내야 sentStages · 공개 「보낸 것」이 바뀐다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 일 });
  let e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
  assert.deepEqual(Object.keys(e.sentStages), ['initial']);
  assert.deepEqual(e.sentAccounts, ['me@example.com']);
  // 1차 팔로업 초안을 만들어 둔 뒤, 같은 스레드로 첫 메일 수정본(머리표 없는 제목)을 보냈다
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
  판.메일함['me@example.com'].sent.push({ id: 's-fix', to: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판.T0 + 4.2 * 일, threadId: 'th-da' });
  await f.동기화({ ...판.공통, now: 판.T0 + 4.5 * 일 });
  e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
  assert.deepEqual(e.sentMessageIds, ['s', 's-fix']);
  assert.deepEqual(Object.keys(e.sentStages), ['initial']);
  assert.equal(f.다음단계(e), null); // 1차 팔로업 초안은 아직 안 보냄
  assert.equal(f.공개행값(e, 3, 판.T0 + 5 * 일).sentItem, '첫 제안');
  // 실제 1차 팔로업 발송
  판.메일함['me@example.com'].sent.push({ id: 's-f1', to: 'global@da.example.net', subject: '[다시 여쭙니다] 협력 문의', t: 판.T0 + 5 * 일, threadId: 'th-da' });
  await f.동기화({ ...판.공통, now: 판.T0 + 5.5 * 일 });
  e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
  assert.deepEqual(Object.keys(e.sentStages).sort(), ['followup1', 'initial']);
  assert.equal(e.sentStages.followup1.messageId, 's-f1');
  assert.equal(f.다음단계(e), 'followup2');
  assert.equal(f.공개행값(e, 3, 판.T0 + 6 * 일).sentItem, '첫 제안 · 1차 팔로업');
});

test('공개 명단 GC8 · GC9: expectedRow와 지금 행이 다르면 덮지 않고 skippedConflicts, 문서에 @synk.im 밖 이메일 · 전화가 있으면 PUBLIC_LIST_PII', async () => {
  const w = await 불러오기('원장.mjs');
  const 처음 = { firstContact: '', sentItem: '', lastContact: '', status: '찾음', nextAction: '첫 연락 준비' };
  const 값 = { status: '연락함', firstContact: '2026-12-07', sentItem: '첫 제안', lastContact: '2026-12-07', nextAction: '2026-12-12 1차 팔로업' };
  // 담당자가 그사이 다라를 「제외」로 바꿨다 → 다라는 건너뛰고 가나만 고친다
  const 사람고침 = 픽스처명단.replace('| LAB | 다라대학교 | 국제교류처 |  |  |  | 찾음 | 첫 연락 준비 |', '| LAB | 다라대학교 | 국제교류처 |  |  |  | 제외 | 종료 |');
  const r = w.영업명단표갱신상세(사람고침, { 'LAB|가나대학교': { ...값, expectedRow: 처음 }, 'LAB|다라대학교': { ...값, expectedRow: 처음 } });
  assert.equal(r.changed, true);
  assert.deepEqual(r.skippedConflicts, [{ key: 'LAB|다라대학교', columns: ['status', 'nextAction'] }]);
  assert.match(r.text, /\| LAB \| 다라대학교 \| 국제교류처 \|  \|  \|  \| 제외 \| 종료 \|/);
  assert.match(r.text, /\| LAB \| 가나대학교 \| 국제처 국제교류팀 \| 2026-12-07 \| 첫 제안 \|/);
  // 이미 바라는 값이면(앞 회차에 올림) 충돌이 아니다
  const 다시 = w.영업명단표갱신상세(r.text, { 'LAB|가나대학교': { ...값, expectedRow: 처음 } });
  assert.deepEqual([다시.changed, 다시.skippedConflicts], [false, []]);
  // GC9: 표 밖 본문에 외부 주소 · 전화가 원래 있었어도 「늘지 않았으니 통과」가 아니다
  for (const 끼움 of ['문의: someone@example.org', '전화 010-1234-5678', '대표 02-123-4567']) {
    const 더럽 = 픽스처명단.replace('앞 글은 그대로 남아야 한다.', `앞 글은 그대로 남아야 한다. ${끼움}`);
    assert.throws(() => w.영업명단표갱신(더럽, { 'LAB|가나대학교': 값 }), (e) => e.code === 'PUBLIC_LIST_PII', 끼움);
  }
  // SYNK 공식 공개 주소는 괜찮다
  const 공식 = 픽스처명단.replace('앞 글은 그대로 남아야 한다.', '앞 글은 그대로 남아야 한다. 문의 hello@synk.im');
  assert.doesNotThrow(() => w.영업명단표갱신(공식, { 'LAB|가나대학교': 값 }));
  // 살아 있는 공개 명단은 지금 걸리는 것이 없다
  assert.deepEqual(w.공개문서개인정보찾기(fs.readFileSync(path.join(ROOT, 'docs', '영업_명단.md'), 'utf8')), []);
});

test('팔로업 GC13: 회신 알림은 잠금 안 notifyingReplyIds 예약 뒤 보내고, 성공하면 notifiedReplyIds로 옮기고 실패하면 예약을 푼다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  판.메일함['me@example.com'].inbox.push({ id: 'i-1', from: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판.T0 + 일, threadId: 'th-da' });
  const 보는중 = [];
  let 겹친회차 = null;
  const notify = async () => {
    const e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
    보는중.push(e.notifyingReplyIds.map((x) => x.messageId));
    // 알림 도중 다른 회차가 돌아도 같은 회신을 또 알리지 않는다
    if (!겹친회차) 겹친회차 = await f.동기화({ ...판.공통, notify: async () => assert.fail('중복 알림'), now: 판.T0 + 2 * 일 });
    return { ok: true };
  };
  const r1 = await f.동기화({ ...판.공통, notify, now: 판.T0 + 2 * 일 });
  assert.deepEqual(보는중, [['i-1']]);
  assert.deepEqual(r1.notified, [{ id: 다라, ok: true }]);
  assert.deepEqual(겹친회차.notified, []);
  let e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
  assert.deepEqual([e.notifyingReplyIds, e.notifiedReplyIds], [[], ['i-1']]);
  // 실패하면 예약을 풀어 다음 회차에 다시
  판.메일함['me@example.com'].inbox.push({ id: 'i-2', from: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판.T0 + 2.5 * 일, threadId: 'th-da' });
  await f.동기화({ ...판.공통, notify: async () => ({ ok: false }), now: 판.T0 + 3 * 일 });
  e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
  assert.deepEqual([e.notifyingReplyIds, e.notifiedReplyIds], [[], ['i-1']]);
  // 멈춘 회차의 낡은 예약(10분 넘음)은 다시 알린다
  w.원장갱신({ dir: 판.판.dir }, (x) => { x.entries[다라].notifyingReplyIds = [{ messageId: 'i-2', at: new Date(판.T0 + 3 * 일 - 11 * 60_000).toISOString() }]; });
  const r3 = await f.동기화({ ...판.공통, now: 판.T0 + 3 * 일 });
  assert.deepEqual(r3.notified, [{ id: 다라, ok: true }]);
  assert.deepEqual(w.원장읽기({ dir: 판.판.dir }).entries[다라].notifiedReplyIds, ['i-1', 'i-2']);
});

test('팔로업 GA3 · GA4: actionStateFile만 주고 fetchImpl이 없으면 TEST_ISOLATION · compose 스코프 없는 자격의 초안 요청은 가짜 Gmail이 403으로 거절한다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const g = await 불러오기('지메일.mjs');
  const 판 = 판짜기(t);
  w.초기화({ dir: 판.dir });
  await assert.rejects(f.동기화({ dir: 판.dir, execute: true, actionStateFile: 판.액션상태 }), (e) => e.code === 'TEST_ISOLATION' && e.exitCode === 2);
  await assert.rejects(f.동기화({ dir: 판.dir, execute: false, actionStateFile: 판.액션상태, actionEnv: 판.actionEnv }), (e) => e.code === 'TEST_ISOLATION');
  assert.equal(fs.existsSync(판.액션상태), false);
  // GA4: 자격에 gmail.compose가 없으면 403(확실한 실패) — 시험 성공 자격은 compose를 갖는다
  const eml = Buffer.from('From: a@example.org\r\nTo: c@example.net\r\nSubject: x\r\n\r\nhi\r\n');
  const account = { email: 'sales@example.com', refreshToken: 'rt-draft-sales@example.com', clientId: 앱.id, clientSecret: '' };
  const 좁은 = 가짜망({ 자격: 가짜보관소(초안자격('sales@example.com', 'openid email')) });
  assert.deepEqual(await g.임시보관함적재({ emlBuffer: eml, account, fetchImpl: 좁은.fetchImpl }), { ok: false, code: 'DRAFT_HTTP_403', uncertain: false });
  const 남의 = 가짜망({ 자격: 가짜보관소(초안자격('other@example.com')) });
  assert.deepEqual(await g.임시보관함적재({ emlBuffer: eml, account, fetchImpl: 남의.fetchImpl }), { ok: false, code: 'DRAFT_HTTP_403', uncertain: false });
  const 맞는 = 가짜망({ 자격: 가짜보관소(초안자격('sales@example.com')), 초안: () => 응답(200, { id: 'r-ok', message: { id: 'm' } }) });
  assert.equal((await g.임시보관함적재({ emlBuffer: eml, account, fetchImpl: 맞는.fetchImpl })).draftId, 'r-ok');
  assert.ok(초안자격('x@example.com')['SYNK/SALES/gmail-draft-account'].scope.split(' ').includes(COMPOSE));
});

test('예약설치.ps1 GC11: 같은 마커여도 다른 Windows 사용자(Principal.UserId · SID)가 등록한 작업이면 -Apply · -Remove 모두 거절한다', () => {
  const s = fs.readFileSync(path.join(PKG, '예약설치.ps1'), 'utf8');
  assert.match(s, /\$currentSid = \$identity\.User\.Value/);
  assert.match(s, /\$existing\.Principal\.UserId/);
  assert.match(s, /Translate\(\[Security\.Principal\.SecurityIdentifier\]\)/);
  assert.match(s, /if \(-not \$sameUser\) \{ throw /);
  // GA4 · CA1: 대입문이 아니라 실제 throw 가드(소유자 · 작성자 · 실행 동작)가 -Remove 분기와 Register-ScheduledTask보다 먼저다
  const 제거 = s.indexOf('if ($Remove)'), 등록 = s.indexOf('Register-ScheduledTask');
  assert.ok(제거 > 0 && 등록 > 0);
  for (const 가드 of [/if \(-not \$sameUser\) \{ throw /, /if \(-not \$sameAuthor\) \{ throw /, /if \(-not \$ourAction\) \{ throw /, /Description -cne \$marker\) \{ throw /]) {
    const m = 가드.exec(s);
    assert.ok(m, `가드가 없다: ${가드}`);
    assert.ok(m.index < 제거 && m.index < 등록, `가드가 -Remove · 등록보다 뒤에 있다: ${가드}`);
  }
  // 그 가드들은 $existing이 있을 때의 블록 안에 있다(작업이 없으면 새로 건다)
  const 블록 = s.slice(s.indexOf('if ($existing) {'), 제거);
  for (const 낱말 of ['$sameUser', '$sameAuthor', '$ourAction']) assert.ok(블록.includes(`if (-not ${낱말}) { throw `), 낱말);
});

// ── 4회차(3차 교차 검수 auto-3p-t3-sales-v3 · Fable 5.2 설계 검토) 회귀 시험 ─────────────────

/** A→B→A 기관 왕복(--기관바꿈 두 번) — 기관 이름은 처음과 같지만 세대는 둘 오른다 */
function 기관왕복(w, dir, id, org = '다라대학교') {
  w.연락처저장({ dir, id, org: '다른 기관', to: 'x@other.example.org', allowOrgChange: true });
  w.연락처저장({ dir, id, org, to: 'global@da.example.net', followupDays: 3, ...맞춤첫글, allowOrgChange: true });
}
const 바쁨 = () => Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });

test('기둥 A GB1 · GB2: 유효연락처는 세대 · 기관이 맞는 연락처만 쓰고, --기관바꿈은 원장이 이미 새 기관이면 이력을 지키며 기관 없는 옛 연락처는 초기화한다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const c = { to: 'a@x.example.org', org: 'A' };
  assert.equal(w.유효연락처(null, {}), null);
  assert.equal(w.유효연락처(c, undefined), c);
  assert.equal(w.유효연락처(c, { org: 'A' }), c);
  assert.equal(w.유효연락처({ ...c, orgEpoch: 2 }, { org: 'A', orgEpoch: 2 }).to, c.to);
  assert.equal(w.유효연락처({ ...c, orgEpoch: 1 }, { org: 'A', orgEpoch: 2 }), null);
  assert.equal(w.유효연락처(c, { org: 'A', orgEpoch: 2 }), null); // 세대 없는 옛 연락처 + 2세대 원장
  assert.equal(w.유효연락처(c, { org: 'B' }), null); // 기관이 명시적으로 다름
  // GA2 · CA3: 원장에 기관이 있고 연락처는 기관 · 세대 둘 다 없어도, 원장이 기관 교체를 겪지 않은 1세대면 같은 기관 옛 연락처로 이어 쓴다
  assert.equal(w.유효연락처({ to: c.to }, { org: 'A' }).to, c.to);
  assert.equal(w.유효연락처({ to: c.to }, { org: 'A', orgChangedAt: '2026-12-01T00:00:00Z' }), null); // 기관 교체를 겪은 원장
  assert.equal(w.유효연락처({ to: c.to }, { org: 'A', orgEpoch: 2 }), null);
  assert.equal(w.유효연락처({ to: c.to, orgEpoch: 1 }, { org: 'A' }).to, c.to);
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  // GB2: 원장이 이미 새 기관이면 --기관바꿈이어도 새 기관의 발송 이력을 지우지 않고 세대만 1로 채운다
  w.원장갱신({ dir: d }, (x) => { x.entries['SHIFT-A1'] = { status: '연락함', org: '새 협회', sentMessageIds: ['s-new'], firstSentAt: '2026-12-01T00:00:00Z', lastSentAt: '2026-12-01T00:00:00Z' }; });
  const 앞 = w.연락처저장({ dir: d, id: 'SHIFT-A1', org: '새 협회', to: 'hrd@a.example.org', allowOrgChange: true });
  let 원장 = w.원장읽기({ dir: d });
  assert.deepEqual([원장.entries['SHIFT-A1'].sentMessageIds, 원장.entries['SHIFT-A1'].orgEpoch, 원장.entries['SHIFT-A1'].status, (원장.archivedEntries || []).length, 앞.orgEpoch], [['s-new'], 1, '연락함', 0, 1]);
  // 같은 기관 · 같은 세대로 증명된 연락처는 --기관바꿈에서도 보존(메모 유지)
  w.연락처저장({ dir: d, id: 'SHIFT-A1', customNote: '남길 메모' });
  assert.equal(w.연락처저장({ dir: d, id: 'SHIFT-A1', org: '새 협회', allowOrgChange: true }).customNote, '남길 메모');
  // GB1: 기관이 비어 있는 옛 연락처는 같은 기관이라는 증명이 없어 초기화한다(옛 주소 · 맞춤 글을 이어 쓰지 않는다)
  const v0 = JSON.parse(fs.readFileSync(path.join(d, '연락처.json'), 'utf8'));
  v0.contacts['SHIFT-A2'] = { to: 'legacy@b.example.org', customSubject: '옛 제목', customNote: '옛 메모' };
  v0.contacts['SHIFT-A3'] = { to: 'legacy@c.example.org', customSubject: '옛 제목' };
  fs.writeFileSync(path.join(d, '연락처.json'), JSON.stringify(v0));
  const 새 = w.연락처저장({ dir: d, id: 'SHIFT-A2', org: '비 협회', to: 'new@b.example.org', allowOrgChange: true });
  // GA1: 원장 항목이 없던 대상도 기관을 바꾸면 원장 항목을 열어 세대를 올린다
  assert.deepEqual([새.customSubject, 새.customNote, 새.org, 새.orgEpoch, 새.to], [undefined, '', '비 협회', 2, 'new@b.example.org']);
  assert.deepEqual(['org', 'orgEpoch'].map((k) => w.원장읽기({ dir: d }).entries['SHIFT-A2'][k]), ['비 협회', 2]);
  assert.ok(w.원장읽기({ dir: d }).entries['SHIFT-A2'].orgChangedAt);
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A3', org: '씨 협회', allowOrgChange: true }), (e) => e.code === 'INVALID_TO');
  // 바꿈 없이 이어 쓰는데 원장 세대와 맞지 않는 옛 연락처면 처음부터(주소를 다시 줘야 한다)
  w.원장갱신({ dir: d }, (x) => { x.entries['SHIFT-A2'] = { ...w.항목다듬기(), org: '비 협회', orgEpoch: 3 }; });
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A2', customNote: 'x' }), (e) => e.code === 'INVALID_TO');
  assert.equal(w.연락처저장({ dir: d, id: 'SHIFT-A2', to: 'again@b.example.org' }).orgEpoch, 3);
  원장 = w.원장읽기({ dir: d });
  assert.equal(원장.entries['SHIFT-A2'].orgEpoch, 3);
});

test('기둥 A GB3: --기관바꿈 중 연락처 쓰기가 실패하면 원장 이전 바이트를 되돌리고, 되돌리기마저 실패해도 세대가 달라 옛 연락처가 새 기관 초안 · 조회에 쓰이지 않는다', async (t) => {
  const w = await 불러오기('원장.mjs'); const f = await 불러오기('팔로업.mjs');
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  const { 모두 } = await 대상만들기();
  const a1 = { ...모두.find((x) => x.id === 'SHIFT-A1'), verifyStatus: '확인' };
  const 판 = 판짜기(t);
  const d = 판.dir;
  w.초기화({ dir: d });
  fs.writeFileSync(path.join(d, '프로필.json'), JSON.stringify(프로필));
  w.연락처저장({ dir: d, id: 'SHIFT-A1', org: '예전 협회', to: 'edu@old.example.com' });
  w.원장갱신({ dir: d }, (x) => { x.entries['SHIFT-A1'] = { ...w.항목다듬기(), org: '예전 협회', status: '연락함', sentMessageIds: ['s-old'], firstSentAt: '2026-11-01T00:00:00Z', lastSentAt: '2026-11-01T00:00:00Z' }; });
  const 원장파일 = path.join(d, '원장.json');
  const 원장앞 = fs.readFileSync(원장파일);
  t.after(() => w.쓰기훅설정(null));
  // ① 연락처 쓰기 EBUSY → 원장 이전 바이트 복원
  w.쓰기훅설정((파일) => { if (path.basename(파일) === '연락처.json') throw 바쁨(); });
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A1', org: a1.org, to: 'edu@a1.example.com', allowOrgChange: true }), (e) => e.code === 'EBUSY');
  assert.ok(fs.readFileSync(원장파일).equals(원장앞));
  // ② 복원마저 실패(정전 흉내) → 원장만 새 세대. 옛 연락처는 유효연락처가 null로 본다
  let 원장쓰기 = 0;
  w.쓰기훅설정((파일) => {
    const b = path.basename(파일);
    if (b === '연락처.json') throw 바쁨();
    if (b === '원장.json' && ++원장쓰기 > 1) throw Object.assign(new Error('EIO'), { code: 'EIO' });
  });
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A1', org: a1.org, to: 'edu@a1.example.com', allowOrgChange: true }), (e) => e.code === 'EBUSY');
  w.쓰기훅설정(null);
  const 원장 = w.원장읽기({ dir: d });
  const 옛 = w.연락처읽기({ dir: d }).contacts['SHIFT-A1'];
  assert.deepEqual([원장.entries['SHIFT-A1'].org, 원장.entries['SHIFT-A1'].orgEpoch, 옛.to, 옛.orgEpoch], [a1.org, 2, 'edu@old.example.com', 1]);
  assert.equal(w.유효연락처(옛, 원장.entries['SHIFT-A1']), null);
  // 꾸러미는 옛 주소로 만들지 않는다(받는 주소 없음)
  const 조용 = { 출력: () => {}, targets: [a1], store: 가짜보관소() };
  await assert.rejects(cli.main(['꾸러미', 'SHIFT-A1', '--실행', '--보관폴더', d], 조용), (e) => e.code === 'INVALID_TO');
  // 동기화도 옛 주소 · 도메인으로 조회하지 않는다
  const 망 = 가짜망({ 메일함: { 'me@example.com': { sent: [{ id: 's-old', to: 'edu@old.example.com', subject: a1.subject, t: Date.parse('2026-11-01T00:00:00Z') }], inbox: [] } } });
  await f.동기화({ repo: ROOT, dir: d, fetchImpl: 망.fetchImpl, store: 가짜보관소(), readAccounts: 읽기계정, actionEnv: 판.actionEnv, actionStateFile: 판.액션상태, targets: [a1], execute: false, now: Date.parse('2026-12-07T00:00:00Z') });
  assert.equal(망.호출.some((c) => decodeURIComponent(c.url).includes('old.example.com')), false);
});

test('기둥 A GC3: 동기화 도중 기관이 A→B→A로 바뀌면(세대 1→3) 조회 결과를 새 세대 원장에 합치지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  const 원래 = 판.공통.fetchImpl;
  let 바꿈 = false;
  const fetchImpl = async (url, init) => {
    const r = await 원래(url, init);
    if (!바꿈 && String(url).includes('/messages?')) { 바꿈 = true; 기관왕복(w, 판.판.dir, 다라); }
    return r;
  };
  const r = await f.동기화({ ...판.공통, fetchImpl, now: 판.T0 + 일 });
  assert.equal(바꿈, true);
  const e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
  assert.deepEqual([e.org, e.orgEpoch, e.status, e.sentMessageIds, e.lastCheckedAt ?? null], ['다라대학교', 3, '찾음', [], null]);
  assert.ok(r.blocked.some((b) => b.id === 다라 && b.codes.includes('ORG_CHANGED')));
  assert.deepEqual(r.sentDetected, []);
  // 다음 회차(바뀐 뒤 시작)는 새 세대 기준으로 정상 조회한다 — 새 기관에는 등록 · 초안 증거가 없어 옛 메일을 발송으로 치지 않는다
  const r2 = await f.동기화({ ...판.공통, now: 판.T0 + 2 * 일 });
  assert.equal(r2.blocked.some((b) => b.codes.includes('ORG_CHANGED')), false);
  assert.deepEqual(w.원장읽기({ dir: 판.판.dir }).entries[다라].sentMessageIds, []);
});

test('기둥 A GC3 · GC4 불변식: 버튼 · 승인 · 거절 · 기관교체 · 동기화 순서를 섞어도 옛 세대 버튼이 새 세대 원장에 초안 · 건너뛰기를 남기지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  for (const 순서 of [['승인', '바꿈'], ['바꿈', '승인'], ['거절', '바꿈'], ['바꿈', '거절'], ['승인', '실행', '바꿈'], ['거절', '실행', '바꿈']]) {
    const 판 = await 작은판(t);
    const { 다라 } = 판.대;
    const 이름 = 순서.join('→');
    await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 }); // 버튼(1세대)
    let 실행결과 = null;
    for (const 할일 of 순서) {
      if (할일 === '바꿈') 기관왕복(w, 판.판.dir, 다라);
      else if (할일 === '실행') 실행결과 = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
      else 액션고치기(판.판.액션상태, `${다라}:followup1`, 할일 === '승인' ? 'approved' : 'rejected');
    }
    const r = await f.동기화({ ...판.공통, now: 판.T0 + 4.5 * 일 });
    const 원장 = w.원장읽기({ dir: 판.판.dir });
    const e = 원장.entries[다라];
    // 불변식: 새 세대(3) 원장에는 옛 버튼의 결과(초안 · 건너뛰기)가 없다
    assert.equal(e.orgEpoch, 3, 이름);
    assert.deepEqual([e.drafts, e.localDrafts, e.skippedStages], [{}, {}, undefined], 이름);
    const 항목 = Object.values(상태읽기(판.판.액션상태).items).find((x) => x.meta?.id === 다라);
    if (순서.includes('실행')) {
      // 바꾸기 전에 실행됐으면 그 결과는 옛 세대 원장과 함께 archivedEntries로 옮겨 보존된다
      const 옛 = 원장.archivedEntries.find((x) => x.orgEpoch === 1)?.entry;
      if (순서[0] === '승인') { assert.equal(판.초안수(), 1, 이름); assert.equal(옛.drafts.followup1.draftId, 'r-1', 이름); assert.equal(항목.status, 'done', 이름); }
      else { assert.deepEqual(옛.skippedStages, ['followup1'], 이름); assert.equal(항목.status, 'done_rejected', 이름); }
      assert.ok(실행결과, 이름);
    } else if (순서.includes('승인')) {
      assert.equal(판.초안수(), 0, 이름);
      assert.deepEqual(r.executed.map((x) => [x.status, x.code]), [['failed', 'ORG_CHANGED']], 이름);
      assert.equal(항목.status, 'failed', 이름);
    } else {
      assert.deepEqual(r.rejected, [{ id: 다라, stage: 'followup1', orgChanged: true }], 이름);
      assert.equal(항목.status, 'done_rejected', 이름);
    }
  }
});

test('기둥 C GC5 · GC6: refId는 보관함 · 세대를 담아 두 보관함이 한 액션 상태를 써도 겹치지 않고, vaultId 없는 구버전 버튼은 기본 보관함(허용)에서 발급 시각이 기관 교체 뒤일 때만 1회 처리한다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  assert.equal(f.팔로업refId('a'.repeat(32), 'LIST-0000abcd', 'followup1', 2), `${'a'.repeat(32)}/LIST-0000abcd/followup1/e2`);
  assert.notEqual(f.팔로업refId('a'.repeat(32), 'X', 'followup1', 1), f.팔로업refId('a'.repeat(32), 'X', 'followup1', 2));
  assert.deepEqual(f.요청열쇠({ refId: `${'b'.repeat(32)}/SHIFT-A1/followup2/e3` }), { id: 'SHIFT-A1', stage: 'followup2' });
  assert.deepEqual(f.요청열쇠({ refId: 'SHIFT-A1:followup1' }), { id: 'SHIFT-A1', stage: 'followup1' });
  assert.equal(f.요청열쇠({ refId: 'x/y' }), null);
  const 판1 = await 작은판(t), 판2 = await 작은판(t);
  assert.ok(w.기본보관함인가(판1.판.dir, { SYNK_SALES_DIR: 판1.판.dir }));
  assert.equal(w.기본보관함인가(판1.판.dir, { SYNK_SALES_DIR: 판2.판.dir }), false);
  // 두 보관함이 같은 액션 상태 파일을 쓴다
  const 공유 = { actionStateFile: 판1.판.액션상태, actionEnv: 판1.판.actionEnv };
  await f.동기화({ ...판1.공통, now: 판1.T0 + 3.5 * 일 });
  await f.동기화({ ...판2.공통, ...공유, now: 판2.T0 + 3.5 * 일 });
  let 항목들 = Object.values(상태읽기(판1.판.액션상태).items);
  const v1 = w.원장읽기({ dir: 판1.판.dir }).vaultId, v2 = w.원장읽기({ dir: 판2.판.dir }).vaultId;
  assert.deepEqual(항목들.map((x) => x.refId).sort(), [`${v1}/${판1.대.다라}/followup1/e1`, `${v2}/${판2.대.다라}/followup1/e1`].sort());
  assert.ok(항목들.every((x) => x.status === 'pending'));
  for (const x of 항목들) 액션고치기(판1.판.액션상태, x.refId, 'approved');
  const r1 = await f.동기화({ ...판1.공통, now: 판1.T0 + 4 * 일 });
  assert.deepEqual(r1.executed.map((x) => x.status), ['done']);
  항목들 = Object.values(상태읽기(판1.판.액션상태).items);
  assert.deepEqual(항목들.map((x) => [x.meta.vaultId === v1, x.status]).sort(), [[false, 'approved'], [true, 'done']]);
  const r2 = await f.동기화({ ...판2.공통, ...공유, now: 판2.T0 + 4 * 일 });
  assert.deepEqual(r2.executed.map((x) => x.status), ['done']);

  // GC5: 구버전 버튼(meta.vaultId · orgEpoch 없음, refId id:stage)
  const 옛꼴로 = (판, 바꿈) => {
    const s = 상태읽기(판.판.액션상태);
    const it = Object.values(s.items)[0];
    delete it.meta.vaultId; delete it.meta.orgEpoch; it.refId = `${판.대.다라}:followup1`;
    바꿈(it);
    fs.writeFileSync(판.판.액션상태, JSON.stringify(s));
  };
  const 판3 = await 작은판(t);
  await f.동기화({ ...판3.공통, now: 판3.T0 + 3.5 * 일 });
  옛꼴로(판3, (it) => { it.status = 'approved'; });
  // 기본 보관함이 아니고 허용도 없으면 건드리지 않는다
  assert.deepEqual((await f.동기화({ ...판3.공통, now: 판3.T0 + 4 * 일 })).executed, []);
  assert.equal(첫항목(상태읽기(판3.판.액션상태)).status, 'approved');
  // 허용하면 1회 호환 처리
  const r3 = await f.동기화({ ...판3.공통, allowLegacyNoVaultId: true, now: 판3.T0 + 4 * 일 });
  assert.deepEqual(r3.executed.map((x) => [x.status, x.draftId]), [['done', 'r-1']]);
  assert.equal(판3.초안수(), 1);
  // 발급 시각이 기관 교체(orgChangedAt)보다 앞선 구버전 버튼은 새 기관에 쓰지 않고 안전 종결(승인 · 거절 모두)
  for (const 결정 of ['approved', 'rejected']) {
    const 판4 = await 작은판(t);
    await f.동기화({ ...판4.공통, now: 판4.T0 + 3.5 * 일 });
    옛꼴로(판4, (it) => { it.status = 결정; it.sentAt = new Date(판4.T0 + 3.5 * 일).toISOString(); });
    w.원장갱신({ dir: 판4.판.dir }, (x) => { x.entries[판4.대.다라].orgChangedAt = new Date(판4.T0 + 3.6 * 일).toISOString(); });
    const r4 = await f.동기화({ ...판4.공통, allowLegacyNoVaultId: true, now: 판4.T0 + 4 * 일 });
    if (결정 === 'approved') assert.deepEqual(r4.executed.map((x) => [x.status, x.code]), [['failed', 'ORG_CHANGED']]);
    else assert.deepEqual(r4.rejected, [{ id: 판4.대.다라, stage: 'followup1', orgChanged: true }]);
    assert.equal(판4.초안수(), 0);
    assert.equal(w.원장읽기({ dir: 판4.판.dir }).entries[판4.대.다라].skippedStages, undefined);
  }
});

test('기둥 C GB13 · CB2: 보관함id는 vaultId 없는 옛 원장의 entries를 그대로 둔 채 한 번만 채우고, 파일이 없을 때만 새로 만들며, 깨진 JSON · 읽기 오류는 덮지 않고 던진다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  const 파일 = path.join(d, '원장.json');
  const 옛 = { schema: 'synk-sales-ledger/v1', entries: { 'SHIFT-A1': { status: '연락함', sentMessageIds: ['s-1'] } }, archivedEntries: [{ id: 'SHIFT-A2' }] };
  fs.writeFileSync(파일, JSON.stringify(옛));
  const id1 = w.보관함id({ dir: d });
  assert.match(id1, /^[0-9a-f]{32}$/);
  const 뒤 = JSON.parse(fs.readFileSync(파일, 'utf8'));
  assert.deepEqual([뒤.entries, 뒤.archivedEntries, 뒤.vaultId], [옛.entries, 옛.archivedEntries, id1]);
  assert.equal(w.보관함id({ dir: d }), id1);
  // 깨진 JSON은 그대로 두고 던진다
  fs.writeFileSync(파일, '{깨짐');
  assert.throws(() => w.보관함id({ dir: d }), (e) => e.code === 'SALES_FILE_BROKEN');
  assert.equal(fs.readFileSync(파일, 'utf8'), '{깨짐');
  // 읽기 오류(파일 자리가 폴더 — EISDIR)도 덮지 않는다
  fs.rmSync(파일); fs.mkdirSync(파일);
  assert.throws(() => w.보관함id({ dir: d }), (e) => ['EISDIR', 'EPERM', 'EACCES'].includes(e.code));
  assert.ok(fs.statSync(파일).isDirectory());
  // 정말 없을 때만 새로 만든다
  fs.rmSync(파일, { recursive: true });
  const id2 = w.보관함id({ dir: d });
  assert.equal(JSON.parse(fs.readFileSync(파일, 'utf8')).vaultId, id2);
  assert.equal(w.보관함id({ dir: d }), id2);
});

test('기둥 B GB10 · GC7: 모든 단계에서 이미 보낸(또는 등록한) 단계 · 뒤 단계를 보낸 앞 단계 초안을 막고, 「보낸 것」은 기록된 단계만 조합한다', async () => {
  const w = await 불러오기('원장.mjs'); const f = await 불러오기('팔로업.mjs');
  const 막 = (e, s, 더) => w.초안막음(e, s, 더)?.code ?? null;
  const 보냄 = (...단계) => ({ sentStages: Object.fromEntries(단계.map((s, i) => [s, { at: '2026-12-01T00:00:00Z', messageId: `m-${i}` }])), sentMessageIds: 단계.map((_, i) => `m-${i}`) });
  assert.equal(막(보냄('initial', 'followup1'), 'followup1'), 'ALREADY_PREPARED_OR_SENT');
  assert.equal(막(보냄('initial', 'followup2'), 'followup2'), 'ALREADY_PREPARED_OR_SENT');
  assert.equal(막(보냄('initial', 'followup2'), 'followup1'), 'ALREADY_PREPARED_OR_SENT'); // 뒤 단계를 이미 보냈다
  assert.equal(막(보냄('initial'), 'followup1'), null);
  assert.equal(막({ manualSent: [{ stage: 'followup1', subject: 'x' }] }, 'followup1'), 'ALREADY_PREPARED_OR_SENT'); // 운영자 등록
  assert.equal(막({ manualSent: [{ stage: 'followup2', threadId: 't' }] }, 'followup1'), 'ALREADY_PREPARED_OR_SENT');
  assert.equal(막(보냄('initial', 'followup1'), 'followup1', { force: true }), null);
  const 표 = (...단계) => w.단계상태요약(보냄(...단계)).sentItemLabel;
  assert.deepEqual([표('initial'), 표('initial', 'followup1'), 표('initial', 'followup2'), 표('initial', 'followup1', 'followup2'), 표('followup1'), 표('followup2'), 표('followup1', 'followup2')],
    ['첫 제안', '첫 제안 · 1차 팔로업', '첫 제안 · 2차 팔로업', '첫 제안 · 1~2차 팔로업', '1차 팔로업', '2차 팔로업', '1~2차 팔로업']);
  assert.equal(w.단계상태요약({ sentMessageIds: ['old'] }).sentItemLabel, '첫 제안'); // 옛 원장
  // 공개행값: 첫 제안 + 2차 팔로업만 보냈으면 없는 1차를 지어내지 않고, 명단 화이트리스트도 받는다
  const e = { ...보냄('initial', 'followup2'), status: '연락함', firstSentAt: '2026-12-01T00:00:00Z', lastSentAt: '2026-12-05T00:00:00Z' };
  const 값 = f.공개행값(e, 5, Date.parse('2026-12-06T00:00:00Z'));
  assert.equal(값.sentItem, '첫 제안 · 2차 팔로업');
  assert.equal(w.영업명단표갱신(픽스처명단, { 'LAB|가나대학교': { sentItem: 값.sentItem } }).includes('| 첫 제안 · 2차 팔로업 |'), true);
});

test('기둥 B GC1: 이미 아는 발송이라도 단계 · 계정 · 스레드가 비어 있으면 동기화가 채운다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  w.원장갱신({ dir: 판.판.dir }, (x) => {
    const e = w.항목다듬기(x.entries[다라]);
    Object.assign(e, { sentMessageIds: ['s'], firstSentAt: new Date(판.T0).toISOString(), lastSentAt: new Date(판.T0).toISOString(), status: '연락함' });
    x.entries[다라] = e;
  });
  const r = await f.동기화({ ...판.공통, now: 판.T0 + 일 });
  const e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
  assert.deepEqual([e.sentMessageIds, e.sentStages.initial?.messageId, e.sentAccounts, e.sentThreadIds], [['s'], 's', ['me@example.com'], ['th-da']]);
  assert.deepEqual(r.sentDetected, []); // 새 발송은 아니다
});

test('기둥 B GB4: --강제 재적재는 이전 초안(draftId · 제목 · 준비 시각)을 보존하고, Gmail에 남은 옛 초안을 보내도 발송으로 잡는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const k = await 불러오기('꾸러미.mjs'); const g = await 불러오기('지메일.mjs');
  const 대 = await 대상만들기();
  const 가나대상 = 대.list.find((x) => x.id === 대.가나);
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  const contact = w.연락처저장({ dir: d, id: 대.가나, org: '가나대학교', to: 'intl@ga.example.org', ...맞춤첫글 });
  const account = { email: 'sales@example.com', refreshToken: 'rt', clientId: 앱.id, clientSecret: '' };
  const build = (now, 더 = {}) => () => k.꾸러미만들기({ target: 가나대상, contact: { ...contact, ...더 }, profile: 프로필, outDir: path.join(d, '꾸러미'), privateRoot: d, now });
  const T1 = Date.parse('2026-12-07T00:00:00Z'), T2 = T1 + 일;
  await f.초안적재({ dir: d, id: 대.가나, stage: 'initial', target: 가나대상, build: build(T1), account, upload: async () => ({ ok: true, draftId: 'd-1', messageId: 'm-1' }), now: T1 });
  let 적재중 = null;
  const r = await f.초안적재({
    dir: d, id: 대.가나, stage: 'initial', target: 가나대상, build: build(T2, { customSubject: '협력 문의 드립니다(수정본)' }), account, force: true, now: T2,
    upload: async () => { 적재중 = w.원장읽기({ dir: d }).entries[대.가나].drafts.initial; return { ok: true, draftId: 'd-2', messageId: 'm-2' }; },
  });
  assert.equal(r.ok, true);
  assert.deepEqual([적재중.status, 적재중.prevDraftId, 적재중.prevSubject, 적재중.prevPreparedAt], ['uploading', 'd-1', '협력 문의', new Date(T1).toISOString()]);
  const 기록 = w.원장읽기({ dir: d }).entries[대.가나].drafts.initial;
  assert.deepEqual([기록.draftId, 기록.subject, 기록.prevDrafts], ['d-2', '협력 문의 드립니다(수정본)', [{ draftId: 'd-1', subject: '협력 문의', preparedAt: new Date(T1).toISOString() }]]);
  // 옛 초안 제목으로 보낸 메일도 그 단계 발송이다
  const entry = w.원장읽기({ dir: d }).entries[대.가나];
  assert.deepEqual(g.영업발송판정({ entry, subject: '협력 문의', threadId: 'x', messageId: 'm', date: new Date(T2 + 일).toISOString() }), { via: 'draft', stage: 'initial' });
});

test('기둥 B GB5 · GB6 · GB7: 회신 기점은 확인된 영업 발송 시각뿐 · 수신자 정확 일치 대상이 있으면 그 대상으로만 판정 · 등록은 messageId → threadId → 제목 계층', async () => {
  const g = await 불러오기('지메일.mjs');
  const { 모두, 가나, 다라 } = await 대상만들기();
  const now = Date.parse('2026-12-10T00:00:00Z');
  const accounts = [{ email: 'me@example.com', refreshToken: 'rt-me@example.com', clientId: 앱.id }];
  // GB5: 같은 스레드의 영업 전 일반 발송(o1) 뒤 회신(r0)은 영업 회신이 아니다
  const 메일함 = { 'me@example.com': {
    sent: [
      { id: 'o1', to: 'intl@ga.example.org', subject: '일반 업무', t: now - 10 * 일, threadId: 'th-x' },
      { id: 's1', to: 'intl@ga.example.org', subject: '협력 문의', t: now - 3 * 일, threadId: 'th-x' },
      { id: 'o2', to: 'intl@ga.example.org', subject: '다른 일', t: now - 40 * 일, threadId: 'th-y' }, // 조회 기간(30일) 밖의 일반 발송
    ],
    inbox: [
      { id: 'r0', from: 'intl@ga.example.org', subject: 'Re: 일반 업무', t: now - 5 * 일, threadId: 'th-x' },
      { id: 'r1', from: 'intl@ga.example.org', subject: 'Re: 협력 문의', t: now - 2 * 일, threadId: 'th-x' },
      { id: 'r2', from: 'intl@ga.example.org', subject: 'Re: 다른 일', t: now - 8 * 일, threadId: 'th-y' }, // 그 일반 발송에 대한 늦은 답
    ],
  } };
  const 망 = 가짜망({ 메일함 });
  const contacts = { [가나]: { to: 'intl@ga.example.org' } };
  const r = await g.발송회신조회({ accounts, targets: 모두, contacts, ledger: { [가나]: { localDrafts: { initial: { subject: '협력 문의', preparedAt: new Date(now - 6 * 일).toISOString() } } } }, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(r.results[가나].sent.map((x) => x.messageId), ['s1']);
  assert.deepEqual(r.results[가나].replies.map((x) => x.messageId), ['r1']);
  // 아는 스레드라도 그 안에 확인된 영업 발송이 없으면 기점 미정 — 회신 판정을 보류한다
  const r2 = await g.발송회신조회({ accounts, targets: 모두, contacts, ledger: { [가나]: { sentMessageIds: ['s-elsewhere'], sentThreadIds: ['th-y'], firstSentAt: new Date(now - 20 * 일).toISOString(), lastSentAt: new Date(now - 20 * 일).toISOString() } }, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(r2.results[가나].replies.map((x) => x.messageId), []);
  // GB6: A(가나)에게 정확히 보낸 메일이 B(다라)의 초안 제목과 같아도 B로 귀속하지 않고, A에게 보낸 일반 메일도 영업 발송이 아니다
  const 망2 = 가짜망({ 메일함: { 'me@example.com': { sent: [
    { id: 'x1', to: 'intl@ga.example.org', subject: '다라 협력 문의', t: now - 2 * 일 },
    { id: 'x2', to: 'intl@ga.example.org', subject: '아무 일반 메일', t: now - 2 * 일 },
    { id: 'x3', to: 'office@ga.example.org', subject: '다라 협력 문의', t: now - 2 * 일 },
  ], inbox: [] } } });
  const r3 = await g.발송회신조회({
    accounts, targets: 모두, fetchImpl: 망2.fetchImpl, now,
    contacts: { [가나]: { to: 'intl@ga.example.org', domains: ['ga.example.org'] }, [다라]: { to: 'office@ga.example.org', domains: ['ga.example.org'] } },
    ledger: { [가나]: {}, [다라]: { localDrafts: { initial: { subject: '다라 협력 문의', preparedAt: new Date(now - 5 * 일).toISOString() } } } },
  });
  assert.deepEqual([r3.results[가나].sent.map((x) => x.messageId), r3.results[다라].sent.map((x) => x.messageId)], [[], ['x3']]);
  // GB7: 등록에 messageId가 있으면 그 메시지만 — 같은 제목 · 스레드의 다른 메일은 아니다
  const 날 = new Date(now).toISOString();
  assert.equal(g.등록맞춤({ messageId: 'm-1', subject: '협력 문의' }, { subject: '협력 문의', threadId: 't', messageId: 'm-2' }), null);
  assert.equal(g.등록맞춤({ messageId: 'm-1', threadId: 't' }, { subject: 'x', threadId: 't', messageId: 'm-2' }), null);
  assert.equal(g.등록맞춤({ messageId: 'm-1' }, { subject: 'x', messageId: 'm-1' }), 'message');
  assert.equal(g.등록맞춤({ threadId: 't-1', subject: '협력 문의' }, { subject: '협력 문의', threadId: 't-2', messageId: 'm' }), null);
  assert.equal(g.등록맞춤({ threadId: 't-1' }, { subject: 'x', threadId: 't-1' }), 'thread');
  assert.equal(g.등록맞춤({ subject: '협력 문의' }, { subject: 'Re: 협력 문의' }), 'subject');
  assert.equal(g.영업발송판정({ entry: { manualSent: [{ stage: 'initial', messageId: 'm-1', subject: '협력 문의' }] }, subject: '협력 문의', threadId: 't', messageId: 'm-2', date: 날 }), null);
});

test('기둥 B GB8 · GB9: 연락처가 없어도 등록한 messageId · threadId로 직접 읽고, 스레드 등록 단계는 그 단계에 맞는 첫 메시지 하나에만 묶는다', async () => {
  const g = await 불러오기('지메일.mjs');
  const { 모두, 가나 } = await 대상만들기();
  const now = Date.parse('2026-12-10T00:00:00Z');
  const accounts = [{ email: 'me@example.com', refreshToken: 'rt-me@example.com', clientId: 앱.id }];
  const 망 = 가짜망({ 메일함: { 'me@example.com': { sent: [
    { id: 't0', to: 'someone@ga.example.org', subject: '협력 문의', t: now - 5 * 일, threadId: 'th-m' },
    { id: 't1', to: 'someone@ga.example.org', subject: 'Re: 협력 문의', t: now - 3 * 일, threadId: 'th-m' },
    { id: 't2', to: 'someone@ga.example.org', subject: 'Re: 협력 문의', t: now - 2 * 일, threadId: 'th-m' },
    { id: 'solo', to: 'z@zz.example.com', subject: '아무', t: now - 일, threadId: 'th-solo' },
  ], inbox: [{ id: 'rr', from: 'someone@ga.example.org', subject: 'Re: 협력 문의', t: now - 일, threadId: 'th-m' }] } } });
  const ledger = { [가나]: { manualSent: [{ stage: 'initial', messageId: 't0' }, { stage: 'followup1', threadId: 'th-m' }] } };
  const r = await g.발송회신조회({ accounts, targets: 모두, contacts: {}, ledger, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(r.results[가나].sent.map((x) => [x.messageId, x.stage, x.via]), [['t0', 'initial', 'manual'], ['t1', 'followup1', 'manual'], ['t2', null, 'manual']]);
  assert.deepEqual(r.results[가나].replies.map((x) => x.messageId), ['rr']);
  // 대조 기준이 없으니 주소 검색(from:() · to:())은 하지 않는다
  const 검색 = 망.호출.filter((c) => c.url.includes('/messages?')).map((c) => new URL(c.url).searchParams.get('q'));
  assert.equal(검색.some((q) => /\(\)/.test(q)), false);
  // 첫 메일이 따로 묶이지 않았고 답장도 아니면 팔로업 단계를 주지 않는다
  assert.equal(g.영업발송판정({ entry: { manualSent: [{ stage: 'followup1', threadId: 'th' }] }, subject: '협력 문의', threadId: 'th', messageId: 'a', date: new Date(now).toISOString() }).stage, null);
  assert.equal(g.영업발송판정({ entry: { manualSent: [{ stage: 'followup1', threadId: 'th' }] }, subject: 'Re: 협력 문의', threadId: 'th', messageId: 'b', date: new Date(now).toISOString() }).stage, 'followup1');
  assert.equal(g.영업발송판정({ entry: { manualSent: [{ stage: 'followup1', threadId: 'th' }], sentStages: { followup1: { messageId: 'b' } } }, subject: 'Re: 협력 문의', threadId: 'th', messageId: 'c', date: new Date(now).toISOString() }).stage, null);
});

test('기둥 B GC2: 승인 실행은 Gmail 적재 직전(잠금 밖)에 원장 · Gmail 스레드 회신을 다시 보고, 회신 · 기관 교체면 적재하지 않고 예약을 되돌린다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const k = await 불러오기('꾸러미.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  // 이번 회차 조회(스레드 1번째 읽기) 뒤, 적재 직전 확인(2번째 읽기) 사이에 회신이 온다
  let 읽음 = 0;
  const 원래 = 판.공통.fetchImpl;
  const fetchImpl = async (url, init) => {
    if (/\/threads\/th-da\?/.test(String(url)) && ++읽음 === 2) 판.메일함['me@example.com'].inbox.push({ id: 'late', from: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판.T0 + 3.8 * 일, threadId: 'th-da' });
    return 원래(url, init);
  };
  const r = await f.동기화({ ...판.공통, fetchImpl, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r.executed.map((x) => [x.status, x.code]), [['failed', 'REPLY_RECEIVED_BEFORE_UPLOAD']]);
  assert.equal(판.초안수(), 0);
  assert.equal(w.원장읽기({ dir: 판.판.dir }).entries[다라].drafts.followup1, undefined);
  // 잠금 밖 재검증: 만드는 사이 원장이 답 옴 · 기관 교체로 바뀌면 upload를 부르지 않는다
  const 대 = await 대상만들기();
  const 가나대상 = 대.list.find((x) => x.id === 대.가나);
  for (const 바꿈 of ['답 옴', '기관']) {
    const d = path.join(임시폴더(t), '영업');
    w.초기화({ dir: d });
    const contact = w.연락처저장({ dir: d, id: 대.가나, org: '가나대학교', to: 'intl@ga.example.org', ...맞춤첫글 });
    let 불림 = 0;
    const r2 = await f.초안적재({
      dir: d, id: 대.가나, stage: 'initial', target: 가나대상, account: { email: 'sales@example.com', refreshToken: 'rt', clientId: 앱.id }, now: 판.T0,
      build: () => {
        if (바꿈 === '답 옴') w.원장갱신({ dir: d }, (x) => { x.entries[대.가나].status = '답 옴'; });
        else 기관왕복(w, d, 대.가나, '가나대학교');
        return k.꾸러미만들기({ target: 가나대상, contact, profile: 프로필, outDir: path.join(d, '꾸러미'), privateRoot: d, now: 판.T0 });
      },
      upload: async () => { 불림 += 1; return { ok: true, draftId: 'x' }; },
    });
    assert.deepEqual([r2.ok, r2.aborted, r2.code, 불림], [false, true, 바꿈 === '답 옴' ? 'REPLY_RECEIVED_BEFORE_UPLOAD' : 'ORG_CHANGED', 0], 바꿈);
    if (바꿈 === '답 옴') assert.deepEqual([w.원장읽기({ dir: d }).entries[대.가나].drafts, w.원장읽기({ dir: d }).entries[대.가나].status], [{}, '답 옴']);
  }
});

test('기둥 D CC1 · GC9: 임시보관함 자격이 깨지면 ② · ③을 건너뛰어 대기 버튼을 닫지 않고, 회신 알림 예약 시각은 실제 예약 시각이다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  const 깨짐 = 가짜보관소({ 'SYNK/SALES/gmail-draft-account': { schema: 'broken' } });
  const r = await f.동기화({ ...판.공통, store: 깨짐, now: 판.T0 + 4 * 일 });
  assert.ok(r.warnings.some((x) => x.code === 'DRAFT_ACCOUNT_BROKEN'));
  assert.deepEqual([r.executed, r.followupRequests], [[], []]);
  assert.equal(Object.values(상태읽기(판.판.액션상태).items)[0].status, 'approved');
  // 자격을 고치면 다음 회차에 그대로 실행된다
  const r2 = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r2.executed.map((x) => x.status), ['done']);
  // GC9: 주입 clock이 있으면 그 시각, 없으면 now에서 흐른 실제 시간만큼 더한 시각
  for (const 주입 of [true, false]) {
    const 판2 = await 작은판(t);
    판2.메일함['me@example.com'].inbox.push({ id: 'i-1', from: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판2.T0 + 일, threadId: 'th-da' });
    const 시각 = Date.parse('2026-12-09T09:30:00Z');
    const now = 판2.T0 + 2 * 일;
    let 본 = null;
    await f.동기화({
      ...판2.공통, now, ...(주입 ? { clock: () => 시각 } : {}),
      notify: async () => { 본 = w.원장읽기({ dir: 판2.판.dir }).entries[판2.대.다라].notifyingReplyIds; return { ok: true }; },
    });
    assert.equal(본.length, 1);
    if (주입) assert.equal(본[0].at, new Date(시각).toISOString());
    else { const at = Date.parse(본[0].at); assert.ok(at >= now && at < now + 60_000, 본[0].at); }
  }
});

test('기둥 D CB4: cli 꾸러미가 원장 갱신에 실패하면 방금 만든 시도 폴더를 지운다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  const { 모두 } = await 대상만들기();
  const a1 = { ...모두.find((x) => x.id === 'SHIFT-A1'), verifyStatus: '확인' };
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  fs.writeFileSync(path.join(d, '프로필.json'), JSON.stringify(프로필));
  w.연락처저장({ dir: d, id: 'SHIFT-A1', org: a1.org, to: 'edu@a1.example.com' });
  const 조용 = { 출력: () => {}, targets: [a1], store: 가짜보관소() };
  t.after(() => w.쓰기훅설정(null));
  w.쓰기훅설정((파일) => { if (path.basename(파일) === '원장.json') throw 바쁨(); });
  await assert.rejects(cli.main(['꾸러미', 'SHIFT-A1', '--실행', '--보관폴더', d], 조용), (e) => e.code === 'EBUSY');
  w.쓰기훅설정(null);
  const 단계폴더 = path.join(d, '꾸러미', 'SHIFT-A1', 'initial');
  assert.deepEqual(fs.existsSync(단계폴더) ? fs.readdirSync(단계폴더) : [], []);
  // 정상이면 시도 폴더 하나와 localDrafts 기록이 남는다
  assert.equal(await cli.main(['꾸러미', 'SHIFT-A1', '--실행', '--보관폴더', d], 조용), 0);
  assert.equal(fs.readdirSync(단계폴더).length, 1);
  assert.ok(w.원장읽기({ dir: d }).entries['SHIFT-A1'].localDrafts.initial.eml);
});

test('기둥 D GB11 · GB12: 길이는 택일 표현을 하루로 오판하지 않고, 첨부 약속 문장 경계는 앞 문장 · 날짜 · 소수를 보존한다', async () => {
  const p = await 불러오기('파서.mjs'); const k = await 불러오기('꾸러미.mjs');
  const 길이 = (글) => p.길이찾기(글);
  assert.deepEqual(
    ['오전 또는 오후 2시간', '오전/오후 중 선택, 2시간', '오전·오후 중 택1 4시간 과정', '하루 7시간', '7시간 과정', '오전 2시간, 오후 2시간', '오전에는 보고서, 오후에는 자동화', '4시간', '2시간', '오전 또는 오후', '3.5시간'].map(길이),
    ['2h', '2h', '4h', 'day', 'day', '4h', 'day', '4h', '2h', null, null],
  );
  for (const [앞, 약속] of [['SHIFT-101.', '강사 소개서를 붙입니다.'], ['https://synk.im/shift.', '강사 소개서를 붙입니다.'], ['문의는 010-0000-0000.', '맞춤 제안서 PDF를 붙입니다.'], ['"제안했습니다.")', '강사 소개서를 붙입니다.'], ['2026. 12. 6.', '강사 소개서를 붙입니다.']]) {
    assert.deepEqual(k.첨부약속찾기(`${앞} ${약속}`), [약속], 앞);
  }
  assert.deepEqual(k.첨부약속찾기('3.5시간 과정 소개서를 붙입니다.'), ['3.5시간 과정 소개서를 붙입니다.']);
  const 틀 = (줄) => ({ id: 'SHIFT-X', brand: 'SHIFT', org: '가상 기관', subject: '[강사 소개] 제목', bodyTemplate: `안녕하세요.\n\n${줄}\n\n(공통 서명)`, shiftLecture: 'report', duration: '2h' });
  for (const 앞 of ['SHIFT-101.', 'https://synk.im/shift.', '문의는 010-0000-0000.', '"제안했습니다.")', '일정은 2026. 12. 6.']) {
    const 몸 = k.초안문안조립({ target: 틀(`${앞} 강사 소개서를 붙입니다. 3.5시간 과정입니다.`), profile: 프로필, hasPdf: false }).body;
    assert.ok(몸.includes(`${앞} 맞춤 제안서나 강사 소개 자료가 필요하시면 바로 보내 드리겠습니다. 3.5시간 과정입니다.`), `${앞} → ${몸.split('\n')[2]}`);
  }
});

test('기둥 D CB3 · GC8: icacls 고아 SID는 「*SID」로 지우고, 예약설치.ps1은 SID 정규화 · 작성자 · 실행 동작까지 확인한다', async () => {
  const w = await 불러오기('원장.mjs');
  assert.deepEqual(['S-1-5-21-1-2-3-1002', '*s-1-5-21-1-2-3-1002', 'BUILTIN\\Users', 'DESKTOP-X\\other'].map(w.SID주체인자), ['*S-1-5-21-1-2-3-1002', '*S-1-5-21-1-2-3-1002', 'BUILTIN\\Users', 'DESKTOP-X\\other']);
  const 나SID = 'S-1-5-21-1111111111-2222222222-3333333333-1001', 고아 = 'S-1-5-21-1111111111-2222222222-3333333333-1002';
  const dir = 'C:\\Users\\me\\Documents\\SYNK-보관함\\영업';
  let 조였나 = false;
  const 지움 = [];
  const run = (cmd, args) => {
    if (cmd === 'whoami') return { status: 0, stdout: `"desktop-x\\me","${나SID}"\r\n` };
    if (args.length === 1) return { status: 0, stdout: 조였나 ? `. DESKTOP-X\\me:(OI)(CI)(F)\r\n` : `. DESKTOP-X\\me:(OI)(CI)(F)\r\n  ${고아}:(OI)(CI)(RX)\r\n  BUILTIN\\Users:(RX)\r\n` };
    if (args.includes('/remove:g')) 지움.push(args[args.indexOf('/remove:g') + 1]);
    조였나 = true;
    return { status: 0, stdout: '' };
  };
  assert.equal(w.비공개권한검사및조임(dir, { platform: 'win32', run }).tightened, true);
  assert.deepEqual(지움, [`*${고아}`, 'BUILTIN\\Users']);
  const s = fs.readFileSync(path.join(PKG, '예약설치.ps1'), 'utf8');
  assert.match(s, /function Resolve-Sid/);
  assert.match(s, /Translate\(\[Security\.Principal\.SecurityIdentifier\]\)/);
  assert.match(s, /\$author = \[string\]\$existing\.Author/);
  assert.match(s, /\$ourAction = Test-OurAction \$existing/);
  // r2 GA15: 작업 사본($PSScriptRoot)은 허용하지 않고 운영 사본의 cli.mjs · 팔로업예약.ps1만 본다
  assert.doesNotMatch(s, /\$PSScriptRoot/);
  assert.match(s, /팔로업예약\.ps1/);
});

test('가짜 Gmail GA1 · GA2 · GA3 · CA2 · CA7: 접근 토큰 스코프를 검사하고, pageToken으로 쪽을 나누며, metadataHeaders에 적은 머리만 · DRAFT/보관 라벨을 돌려준다', async () => {
  const g = await 불러오기('지메일.mjs');
  const { 모두, 가나 } = await 대상만들기();
  const now = Date.parse('2026-12-10T00:00:00Z');
  const eml = Buffer.from('From: a@example.org\r\nTo: c@example.net\r\nSubject: x\r\n\r\nhi\r\n');
  const 메일함 = { 'me@example.com': {
    sent: [1, 2, 3].map((i) => ({ id: `s${i}`, to: 'intl@ga.example.org', subject: '협력 문의', t: now - (5 - i) * 일, threadId: 'th-p' })),
    inbox: [
      { id: 'rd', from: 'intl@ga.example.org', subject: 'Re: 협력 문의', t: now - 일, threadId: 'th-p', draft: true },
      { id: 'ra', from: 'intl@ga.example.org', subject: 'Re: 협력 문의', t: now - 일 / 2, threadId: 'th-p', archived: true },
    ],
  } };
  const 망 = 가짜망({ 메일함 });
  // GA1: 읽기 토큰(gmail.readonly)으로 초안을 만들면 403, 초안 토큰(gmail.compose)으로 읽으면 403
  assert.deepEqual(await g.임시보관함적재({ emlBuffer: eml, account: { email: 'me@example.com', refreshToken: 'rt-me@example.com', clientId: 앱.id }, fetchImpl: 망.fetchImpl }), { ok: false, code: 'DRAFT_HTTP_403', uncertain: false });
  const contacts = { [가나]: { to: 'intl@ga.example.org' } };
  const ledger = { [가나]: { localDrafts: { initial: { subject: '협력 문의', preparedAt: new Date(now - 10 * 일).toISOString() } } } };
  const 틀림 = await g.발송회신조회({ accounts: [{ email: 'me@example.com', refreshToken: 'rt-draft-me@example.com', clientId: 앱.id }], targets: 모두, contacts, ledger, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(틀림.accountStatus['me@example.com'], { ok: false, truncated: false, error: 'HTTP_403' });
  assert.ok(망.상태.스코프거절.length >= 2);
  // GA2: 쪽크기 1이면 pageToken으로 세 쪽을 다 읽고 절단이 아니다
  망.상태.쪽크기 = 1;
  const r = await g.발송회신조회({ accounts: [{ email: 'me@example.com', refreshToken: 'rt-me@example.com', clientId: 앱.id }], targets: 모두, contacts, ledger, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(r.results[가나].sent.map((x) => x.messageId), ['s1', 's2', 's3']);
  assert.deepEqual(r.accountStatus['me@example.com'], { ok: true, truncated: false, error: null });
  assert.ok(망.호출.some((c) => new URL(c.url).searchParams.get('pageToken') === 'o-2'));
  // GA3 · CA7: 스레드 안 초안(DRAFT)은 회신이 아니고, 보관(INBOX 없음)된 답장은 회신이다
  assert.deepEqual(r.results[가나].replies.map((x) => x.messageId), ['ra']);
  // metadataHeaders에 적은 머리만 돌려준다
  const tok = await (await 망.fetchImpl('https://oauth2.googleapis.com/token', { method: 'POST', redirect: 'error', body: new URLSearchParams({ refresh_token: 'rt-me@example.com' }) })).json();
  const 스레드 = await (await 망.fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/threads/th-p?format=metadata&metadataHeaders=From', { redirect: 'error', headers: { authorization: `Bearer ${tok.access_token}` } })).json();
  assert.ok(스레드.messages.every((m) => m.payload.headers.every((h) => h.name === 'From')));
  assert.deepEqual(스레드.messages.map((m) => m.labelIds), [['SENT'], ['SENT'], ['SENT'], ['DRAFT'], []]);
  // CA2: 코드의 회신 검색은 언제나 -in:sent · -in:drafts를 붙인다. 붙이지 않은 from: 검색은 실제 Gmail처럼 보낸 편지도 섞여 나온다
  const 회신검색 = 망.호출.filter((c) => c.url.includes('/messages?') && new URL(c.url).searchParams.get('q').startsWith('from:'));
  assert.ok(회신검색.length && 회신검색.every((c) => /-in:sent -in:drafts -in:spam -in:trash/.test(new URL(c.url).searchParams.get('q'))));
  const 목록 = await (await 망.fetchImpl(`https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent('from:(me@example.com) after:0')}`, { redirect: 'error', headers: { authorization: `Bearer ${tok.access_token}` } })).json();
  assert.deepEqual(목록.messages.map((m) => m.id), ['s1', 's2', 's3'].slice(0, 1)); // 쪽크기 1 — 첫 쪽은 보낸 편지
  assert.equal(목록.nextPageToken, 'o-1');
});

// ── 5회차(교차 검수 auto-3p-t3-sales-v4-20261206) 회귀 시험 ─────────────────────────────

test('5회차 GA1: 원장 항목이 없던 대상도 --기관바꿈이면 세대를 올리고, cli 꾸러미는 PDF를 만드는 사이 기관이 바뀌면 ORG_CHANGED로 멈추고 시도 폴더를 지운다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const cli = await import(pathToFileURL(path.join(PKG, 'cli.mjs')).href);
  const { 모두 } = await 대상만들기();
  const a1 = { ...모두.find((x) => x.id === 'SHIFT-A1'), verifyStatus: '확인' };
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  fs.writeFileSync(path.join(d, '프로필.json'), JSON.stringify(프로필));
  w.연락처저장({ dir: d, id: 'SHIFT-A1', org: a1.org, to: 'edu@a1.example.com' });
  assert.equal(w.원장읽기({ dir: d }).entries['SHIFT-A1'], undefined); // 연락처만 있고 원장 항목은 없다
  let 바꿈 = 0;
  const renderPdf = (html, pdf) => {
    바꿈 += 1;
    w.연락처저장({ dir: d, id: 'SHIFT-A1', org: '전혀 다른 협회', to: 'hrd@other.example.org', allowOrgChange: true });
    fs.writeFileSync(pdf, '%PDF-1.4\n%%EOF\n');
    return { ok: true, pdfPath: pdf };
  };
  await assert.rejects(cli.main(['꾸러미', 'SHIFT-A1', '--pdf', '--실행', '--보관폴더', d], { 출력: () => {}, targets: [a1], store: 가짜보관소(), renderPdf }), (e) => e.code === 'ORG_CHANGED');
  assert.equal(바꿈, 1);
  const 항목 = w.원장읽기({ dir: d }).entries['SHIFT-A1'];
  assert.deepEqual([항목.org, 항목.orgEpoch, 항목.localDrafts, Boolean(항목.orgChangedAt)], ['전혀 다른 협회', 2, {}, true]);
  assert.equal(w.연락처읽기({ dir: d }).contacts['SHIFT-A1'].orgEpoch, 2);
  const 단계폴더 = path.join(d, '꾸러미', 'SHIFT-A1', 'initial');
  assert.deepEqual(fs.existsSync(단계폴더) ? fs.readdirSync(단계폴더) : [], []);
  // 그사이 메모만 고친 저장(같은 기관 · 같은 세대)은 바뀜이 아니다 — 꾸러미가 그대로 만들어진다
  const d2 = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d2 });
  fs.writeFileSync(path.join(d2, '프로필.json'), JSON.stringify(프로필));
  w.연락처저장({ dir: d2, id: 'SHIFT-A1', org: a1.org, to: 'edu@a1.example.com' });
  const 메모만 = (html, pdf) => { w.연락처저장({ dir: d2, id: 'SHIFT-A1', org: a1.org, customNote: '메모' }); fs.writeFileSync(pdf, '%PDF-1.4\n%%EOF\n'); return { ok: true, pdfPath: pdf }; };
  assert.equal(await cli.main(['꾸러미', 'SHIFT-A1', '--pdf', '--실행', '--보관폴더', d2], { 출력: () => {}, targets: [a1], store: 가짜보관소(), renderPdf: 메모만 }), 0);
  assert.equal(w.원장읽기({ dir: d2 }).entries['SHIFT-A1'].localDrafts.initial.hasPdf, true);
});

test('5회차 GA2 · CA3 · CA1: 기관 교체가 없던 1세대 원장의 옛 연락처는 같은 기관 재저장에서 확인 · 출처 · 맞춤 문안을 지키고, 교체를 겪었거나 --기관바꿈(기관 없음)으로 세대가 어긋나면 처음부터 만든다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  const 연락처파일 = path.join(d, '연락처.json');
  const v0 = JSON.parse(fs.readFileSync(연락처파일, 'utf8'));
  const 옛 = { to: 'edu@a1.example.com', confirmed: true, sourceUrl: 'https://a1.example.com/edu', customNote: '옛 메모', customSubject: '맞춤 제목', customBody: '맞춤 본문' };
  v0.contacts['SHIFT-A1'] = { ...옛 };
  v0.contacts['SHIFT-A2'] = { ...옛, to: 'edu@a2.example.com' };
  v0.contacts['SHIFT-A3'] = { ...옛, to: 'edu@a3.example.com' };
  v0.contacts['SHIFT-A4'] = { ...옛, to: 'edu@a4.example.com', org: '라 협회', orgEpoch: 1 };
  fs.writeFileSync(연락처파일, JSON.stringify(v0));
  w.원장갱신({ dir: d }, (x) => {
    x.entries['SHIFT-A1'] = { status: '연락함', org: '가 협회' };
    x.entries['SHIFT-A2'] = { status: '연락함', org: '나 협회', orgChangedAt: '2026-12-01T00:00:00Z' };
    x.entries['SHIFT-A3'] = { status: '연락함', org: '다 협회' };
    x.entries['SHIFT-A4'] = { status: '찾음', org: '라 협회', orgEpoch: 2 };
  });
  // GA2 · CA3: --기관바꿈 없이 같은 기관 · 같은 주소로 다시 저장해도 옛 확인 · 출처 · 맞춤 문안 · 메모가 남는다
  const v1 = w.연락처저장({ dir: d, id: 'SHIFT-A1', org: '가 협회', to: 'edu@a1.example.com' });
  assert.deepEqual([v1.confirmed, v1.sourceUrl, v1.customNote, v1.customSubject, v1.customBody, v1.org, v1.orgEpoch], [true, 옛.sourceUrl, '옛 메모', '맞춤 제목', '맞춤 본문', '가 협회', 1]);
  // 기관 교체를 겪은 원장(orgChangedAt)이면 세대 없는 옛 연락처는 이어 쓰지 않는다
  const v2 = w.연락처저장({ dir: d, id: 'SHIFT-A2', org: '나 협회', to: 'edu@a2.example.com' });
  assert.deepEqual([v2.confirmed, v2.sourceUrl, v2.customNote, v2.customSubject], [false, '', '', undefined]);
  // --기관바꿈으로 다른 새 기관이면 기관이 비어 있는 옛 연락처도 초기화한다(세대 +1)
  const v3 = w.연락처저장({ dir: d, id: 'SHIFT-A3', org: '새 협회', to: 'hrd@new.example.org', allowOrgChange: true });
  assert.deepEqual([v3.confirmed, v3.customNote, v3.customSubject, v3.org, v3.orgEpoch], [false, '', undefined, '새 협회', 2]);
  // CA1: --기관바꿈인데 기관을 주지 않은 호출도 세대가 어긋난 옛 연락처는 이어 쓰지 않는다(주소를 다시 줘야 한다)
  assert.throws(() => w.연락처저장({ dir: d, id: 'SHIFT-A4', customNote: '새 메모', allowOrgChange: true }), (e) => e.code === 'INVALID_TO');
  const v4 = w.연락처저장({ dir: d, id: 'SHIFT-A4', to: 'edu@a4.example.com', allowOrgChange: true });
  assert.deepEqual([v4.confirmed, v4.customNote, v4.orgEpoch], [false, '', 2]);
});

test('5회차 GA3 · GA4: sentStages에 없는 옛 발송이 남아 있으면 「첫 제안」을 유지하고, --강제 재적재를 11번 넘게 해도 첫 초안 대조 기록을 잃지 않는다', async (t) => {
  const w = await 불러오기('원장.mjs'); const g = await 불러오기('지메일.mjs');
  const at = '2026-12-07T01:00:00Z';
  // r2 GA3: 단계가 하나라도 명시돼 있으면 단계 미확정 발송(old-1)을 첫 제안으로 억지 귀속하지 않는다(구버전 원장은 동기화가 initial을 먼저 추정 기록한다)
  assert.equal(w.단계상태요약({ sentMessageIds: ['old-1', 'f1'], sentStages: { followup1: { at, messageId: 'f1' } } }).sentItemLabel, '1차 팔로업');
  assert.equal(w.단계상태요약({ sentMessageIds: ['f1'], sentStages: { followup1: { at, messageId: 'f1' } } }).sentItemLabel, '1차 팔로업');
  assert.equal(w.단계상태요약({ sentMessageIds: ['i1', 'f1'], sentStages: { initial: { at, messageId: 'i1' }, followup1: { at, messageId: 'f1' } } }).sentItemLabel, '첫 제안 · 1차 팔로업');
  assert.equal(w.단계상태요약({ sentMessageIds: ['old-1'] }).sentItemLabel, '첫 제안');
  // GA4: 같은 (draftId, subject)만 하나로 줄인다
  assert.deepEqual(w.이전초안들({ draftId: 'a', subject: 's', prevDrafts: [{ draftId: 'a', subject: 's' }, { draftId: 'a', subject: 's' }, { draftId: 'b', subject: 's' }] }).map((x) => x.draftId), ['a', 'b']);
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  const T0 = Date.parse(at);
  const 횟수 = 13;
  for (let i = 0; i < 횟수; i++) {
    const r = w.적재예약({ dir: d, id: 'SHIFT-A1', stage: 'initial', force: true, now: T0 + i * 60_000 });
    const 기록 = { status: 'ready', draftId: `d-${i}`, subject: i === 0 ? '첫 제목' : `고친 제목 ${i}`, preparedAt: new Date(T0 + i * 60_000).toISOString(), ...(r.prevDrafts.length ? { prevDrafts: r.prevDrafts } : {}) };
    assert.deepEqual(w.적재마감({ dir: d, id: 'SHIFT-A1', stage: 'initial', uploadToken: r.uploadToken, 기록 }), { ok: true });
  }
  const 마지막 = w.원장읽기({ dir: d }).entries['SHIFT-A1'].drafts.initial;
  assert.equal(마지막.prevDrafts.length, 횟수 - 1);
  assert.deepEqual(마지막.prevDrafts[0], { draftId: 'd-0', subject: '첫 제목', preparedAt: new Date(T0).toISOString() });
  // 최초 초안 제목으로 보낸 메일도 여전히 첫 메일 발송이다
  assert.deepEqual(g.영업발송판정({ entry: w.원장읽기({ dir: d }).entries['SHIFT-A1'], subject: '첫 제목', threadId: 'x', messageId: 'm', date: new Date(T0 + 일).toISOString() }), { via: 'draft', stage: 'initial' });
});

test('5회차 GA5: 초기화는 원장 잠금 안에서 만들고(다른 프로세스가 잠금을 쥐면 기다린다), 보관함id는 디스크 원장의 vaultId를 돌려준다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const 자리 = 임시폴더(t);
  const d = path.join(자리, '영업');
  const 신호 = path.join(자리, 'locked.signal');
  const 정한id = 'c'.repeat(32);
  const 원장경로 = pathToFileURL(path.join(PKG, 'lib', '원장.mjs')).href;
  const 자식글 = `import fs from 'node:fs'; import path from 'node:path';
const w = await import(${JSON.stringify(원장경로)});
w.잠금안({ dir: ${JSON.stringify(d)} }, () => {
  fs.writeFileSync(${JSON.stringify(신호)}, 'x');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1200);
  fs.writeFileSync(path.join(${JSON.stringify(d)}, '원장.json'), JSON.stringify({ schema: 'synk-sales-ledger/v1', vaultId: ${JSON.stringify(정한id)}, entries: {}, archivedEntries: [] }), { mode: 0o600 });
});`;
  const { spawn } = require('node:child_process');
  const 자식 = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', 자식글], { stdio: ['ignore', 'ignore', 'pipe'] });
  let 오류글 = '';
  자식.stderr.on('data', (b) => { 오류글 += b; });
  const 끝남 = new Promise((res) => 자식.on('exit', (c) => res(c)));
  for (let i = 0; i < 200 && !fs.existsSync(신호); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(fs.existsSync(신호), `자식이 잠금을 잡지 못했다: ${오류글}`);
  const 시작 = Date.now();
  const r = w.초기화({ dir: d });
  const 걸림 = Date.now() - 시작;
  assert.equal(await 끝남, 0, 오류글);
  assert.ok(걸림 >= 500, `초기화가 잠금을 기다리지 않았다(${걸림}ms)`);
  // 잠금을 쥔 쪽이 먼저 만든 원장은 덮지 않고, 그 vaultId를 그대로 쓴다
  assert.ok(r.existing.includes('원장.json'));
  assert.ok(r.created.includes('프로필.json') && r.created.includes('연락처.json'));
  assert.equal(w.보관함id({ dir: d }), 정한id);
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, '원장.json'), 'utf8')).vaultId, 정한id);
  // 원장이 없으면 보관함id가 만들고, 그 뒤 초기화는 그 원장을 덮지 않는다
  const d2 = path.join(자리, '영업2');
  const id2 = w.보관함id({ dir: d2 });
  assert.match(id2, /^[0-9a-f]{32}$/);
  assert.ok(w.초기화({ dir: d2 }).existing.includes('원장.json'));
  assert.equal(w.보관함id({ dir: d2 }), id2);
});

test('5회차 GB1 · GB2 · CB5 · GA7: 같은 스레드의 영업 전 일반 발송 · 등록한 초안 메시지는 발송이 아니고, 없는 등록 스레드(404)는 계정 조회를 깨지 않는다', async () => {
  const g = await 불러오기('지메일.mjs');
  const { 모두, 가나, 다라 } = await 대상만들기();
  const now = Date.parse('2026-12-10T00:00:00Z');
  const accounts = [{ email: 'me@example.com', refreshToken: 'rt-me@example.com', clientId: 앱.id }];
  const 메일함 = { 'me@example.com': {
    sent: [
      { id: 'o1', to: 'intl@ga.example.org', subject: '일반 업무', t: now - 10 * 일, threadId: 'th-g' },
      { id: 's1', to: 'intl@ga.example.org', subject: '협력 문의', t: now - 3 * 일, threadId: 'th-g' },
      { id: 'ok1', to: 'global@da.example.net', subject: '협력 제안', t: now - 2 * 일, threadId: 'th-ok' },
    ],
    inbox: [
      { id: 'r0', from: 'intl@ga.example.org', subject: 'Re: 일반 업무', t: now - 5 * 일, threadId: 'th-g' },
      { id: 'dr1', from: 'me@example.com', subject: '협력 제안(초안)', t: now - 일, threadId: 'th-dr', draft: true },
    ],
  } };
  const 망 = 가짜망({ 메일함 });
  // GB1: 원장이 이미 이 스레드를 영업 스레드로 안다(s1이 확인된 첫 영업 발송)
  const ledger = {
    [가나]: { status: '연락함', sentThreadIds: ['th-g'], sentMessageIds: ['s1'], sentStages: { initial: { at: new Date(now - 3 * 일).toISOString(), messageId: 's1' } }, firstSentAt: new Date(now - 3 * 일).toISOString(), lastSentAt: new Date(now - 3 * 일).toISOString() },
    // GB2 · CB5: 연락처 없이 등록만 한 대상 — 초안(dr1) · 실제 발송(ok1) · 없는 스레드(th-none)
    [다라]: { manualSent: [{ stage: 'initial', messageId: 'dr1' }, { stage: 'initial', messageId: 'ok1' }, { stage: 'followup1', threadId: 'th-none' }] },
  };
  const r = await g.발송회신조회({ accounts, targets: 모두, contacts: { [가나]: { to: 'intl@ga.example.org' } }, ledger, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual([r.errors, r.scanned, r.accountStatus['me@example.com']], [[], ['me@example.com'], { ok: true, truncated: false, error: null }]);
  assert.equal(r.results[가나].sent.some((x) => x.messageId === 'o1'), false); // 영업 전 일반 발송은 발송이 아니다
  assert.deepEqual(r.results[가나].replies, []); // 그 일반 발송에 온 답장도 영업 회신이 아니다
  assert.deepEqual(r.results[다라].sent.map((x) => x.messageId), ['ok1']); // 초안(DRAFT) 메시지는 빼고 실제 보낸 편지만
  // GA7: fields에 labelIds를 적지 않으면 가짜 Gmail도 labelIds를 주지 않는다 — 코드는 언제나 labelIds를 요청한다
  const tok = await (await 망.fetchImpl('https://oauth2.googleapis.com/token', { method: 'POST', redirect: 'error', body: new URLSearchParams({ refresh_token: 'rt-me@example.com' }) })).json();
  const 머리 = { redirect: 'error', headers: { authorization: `Bearer ${tok.access_token}` } };
  const 스레드 = await (await 망.fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/threads/th-g?format=metadata&fields=id,messages(id,threadId)', 머리)).json();
  assert.ok(스레드.messages.length && 스레드.messages.every((m) => !('labelIds' in m)));
  const 넣은머리 = ['From', 'To', 'Subject', 'In-Reply-To', 'References', 'Auto-Submitted'].map((h) => `metadataHeaders=${h}`).join('&');
  const 하나 = await (await 망.fetchImpl(`https://gmail.googleapis.com/gmail/v1/users/me/messages/dr1?format=metadata&${넣은머리}&fields=id,threadId`, 머리)).json();
  assert.equal('labelIds' in 하나, false);
  const 라벨요청 = 망.호출.filter((c) => /\/(?:messages|threads)\/[^?]+\?/.test(c.url) && !c.url.includes('fields=id%2CthreadId') && !c.url.includes('fields=id,'));
  assert.ok(라벨요청.length && 라벨요청.every((c) => /labelIds/.test(new URL(c.url).searchParams.get('fields'))));
});

test('5회차 GB3: 이미 첫 제안(initial)으로 묶인 메시지는 스레드 등록 팔로업 단계로 선점되지 않는다', async () => {
  const g = await 불러오기('지메일.mjs');
  const date = '2026-12-10T00:00:00Z';
  const 등록 = [{ stage: 'followup1', threadId: 'th' }];
  // 원장 sentStages.initial이 이 메시지다
  assert.equal(g.영업발송판정({ entry: { manualSent: 등록, sentStages: { initial: { messageId: 's-1' } } }, subject: 'Re: 협력 문의', threadId: 'th', messageId: 's-1', date }).stage, null);
  // 이번 회차에 initial로 확정된 메시지다
  assert.equal(g.영업발송판정({ entry: { manualSent: 등록 }, subject: 'Re: 협력 문의', threadId: 'th', messageId: 's-2', date, assigned: new Map([['initial', 's-2']]) }).stage, null);
  // 첫 제안이 다른 메시지로 묶였으면 이 답장 메일은 1차 팔로업이다
  assert.equal(g.영업발송판정({ entry: { manualSent: 등록, sentStages: { initial: { messageId: 's-1' } } }, subject: 'Re: 협력 문의', threadId: 'th', messageId: 's-3', date }).stage, 'followup1');
});

test('5회차 GB4: vaultId는 있고 orgEpoch가 없는 직전 버전 버튼도 기관 교체 전에 발급됐으면 stale-legacy로 닫는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  for (const 교체 of [true, false]) {
    const 판 = await 작은판(t);
    const { 다라 } = 판.대;
    await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
    const s = 상태읽기(판.판.액션상태);
    const it = Object.values(s.items)[0];
    assert.ok(it.meta.vaultId);
    delete it.meta.orgEpoch;
    it.status = 'approved'; it.createdAt = it.sentAt = new Date(판.T0 + 3.5 * 일).toISOString();
    fs.writeFileSync(판.판.액션상태, JSON.stringify(s));
    if (교체) w.원장갱신({ dir: 판.판.dir }, (x) => { x.entries[다라].orgChangedAt = new Date(판.T0 + 3.6 * 일).toISOString(); });
    const r = await f.동기화({ ...판.공통, now: 판.T0 + 4 * 일 });
    if (교체) {
      assert.deepEqual(r.executed.map((x) => [x.status, x.code]), [['failed', 'ORG_CHANGED']]);
      assert.equal(판.초안수(), 0);
      assert.equal(w.원장읽기({ dir: 판.판.dir }).entries[다라].drafts.followup1, undefined);
    } else {
      assert.deepEqual(r.executed.map((x) => x.status), ['done']);
      assert.equal(판.초안수(), 1);
    }
  }
});

test('5회차 GB5: 동기화는 거절 정리 → 승인 실행 → 새 버튼 순서로, 구버전 건너뛰기가 새 버튼보다 먼저 반영되고 건너뛴 단계의 승인은 적재하지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  // 구버전 건너뛰기(vaultId · orgEpoch 없음, refId id:stage)
  const s = 상태읽기(판.판.액션상태);
  const it = Object.values(s.items)[0];
  delete it.meta.vaultId; delete it.meta.orgEpoch; it.refId = `${다라}:followup1`; it.status = 'rejected';
  it.createdAt = it.sentAt = new Date(판.T0 + 3.5 * 일).toISOString(); it.decidedAt = new Date().toISOString();
  fs.writeFileSync(판.판.액션상태, JSON.stringify(s));
  const 텔레그램앞 = 판.망.텔레그램().length;
  const r = await f.동기화({ ...판.공통, allowLegacyNoVaultId: true, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r.rejected, [{ id: 다라, stage: 'followup1' }]);
  assert.deepEqual(r.followupRequests, []); // 거절이 먼저 반영돼 새 버튼을 보내지 않는다
  assert.deepEqual(w.원장읽기({ dir: 판.판.dir }).entries[다라].skippedStages, ['followup1']);
  assert.equal(Object.keys(상태읽기(판.판.액션상태).items).length, 1);
  assert.equal(판.망.텔레그램().filter((c) => /sendMessage$/.test(c.url)).length - 판.망.텔레그램().slice(0, 텔레그램앞).filter((c) => /sendMessage$/.test(c.url)).length, 0);
  // 승인이 남아 있어도 원장에 이미 건너뛴 단계면 적재하지 않고 안전 마감한다
  const 판2 = await 작은판(t);
  await f.동기화({ ...판2.공통, now: 판2.T0 + 3.5 * 일 });
  액션고치기(판2.판.액션상태, `${판2.대.다라}:followup1`, 'approved');
  w.원장갱신({ dir: 판2.판.dir }, (x) => { x.entries[판2.대.다라].skippedStages = ['followup1']; });
  const r2 = await f.동기화({ ...판2.공통, now: 판2.T0 + 4 * 일 });
  assert.deepEqual(r2.executed.map((x) => [x.status, x.code]), [['failed', 'FOLLOWUP_SKIPPED']]);
  assert.equal(판2.초안수(), 0);
  assert.equal(w.원장읽기({ dir: 판2.판.dir }).entries[판2.대.다라].drafts.followup1, undefined);
  assert.equal(Object.values(상태읽기(판2.판.액션상태).items)[0].status, 'failed');
});

test('5회차 GB6 · CB2: 비동기 회신 확인 뒤 upload 직전 · upload 뒤 마감 잠금 안에서도 답 옴을 다시 보고, 원장 재읽기 I/O 오류는 일시 오류로 다시 시도한다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const k = await 불러오기('꾸러미.mjs');
  const 대 = await 대상만들기();
  const 가나대상 = 대.list.find((x) => x.id === 대.가나);
  const T0 = Date.parse('2026-12-07T01:00:00Z');
  const 준비 = () => {
    const d = path.join(임시폴더(t), '영업');
    w.초기화({ dir: d });
    const contact = w.연락처저장({ dir: d, id: 대.가나, org: '가나대학교', to: 'intl@ga.example.org', ...맞춤첫글 });
    const build = () => k.꾸러미만들기({ target: 가나대상, contact, profile: 프로필, outDir: path.join(d, '꾸러미'), privateRoot: d, now: T0 });
    return { d, build };
  };
  const account = { email: 'sales@example.com', refreshToken: 'rt', clientId: 앱.id };
  // ① 적재전확인(Gmail 스레드)을 기다리는 사이 원장이 답 옴으로 바뀌면 upload 직전 재확인이 막는다
  {
    const { d, build } = 준비();
    let 불림 = 0;
    const r = await f.초안적재({
      dir: d, id: 대.가나, stage: 'initial', target: 가나대상, account, now: T0, build,
      적재전확인: async () => { w.원장갱신({ dir: d }, (x) => { x.entries[대.가나].status = '답 옴'; }); return false; },
      upload: async () => { 불림 += 1; return { ok: true, draftId: 'x' }; },
    });
    assert.deepEqual([r.ok, r.aborted, r.code, 불림], [false, true, 'REPLY_RECEIVED_BEFORE_UPLOAD', 0]);
    assert.deepEqual([w.원장읽기({ dir: d }).entries[대.가나].drafts, w.원장읽기({ dir: d }).entries[대.가나].status], [{}, '답 옴']);
  }
  // ② upload 도중 답이 오면 마감 잠금 안에서 draftId를 적지 않고 상태를 덮지 않으며 미마감 기록에 draftId를 남긴다
  {
    const { d, build } = 준비();
    const r = await f.초안적재({
      dir: d, id: 대.가나, stage: 'initial', target: 가나대상, account, now: T0, build,
      upload: async () => { w.원장갱신({ dir: d }, (x) => { x.entries[대.가나].status = '답 옴'; }); return { ok: true, draftId: 'late-draft' }; },
    });
    assert.deepEqual([r.ok, r.needsReconciliation, r.code, r.draftId], [false, true, 'REPLY_RECEIVED_AFTER_UPLOAD', 'late-draft']);
    const x = w.원장읽기({ dir: d }).entries[대.가나];
    assert.deepEqual([x.drafts, x.status], [{}, '답 옴']);
    assert.match(fs.readFileSync(path.join(d, f.미마감파일), 'utf8'), /"draftId":"late-draft"/);
  }
  // ③ CB2: 원장 재읽기 자체가 실패(EBUSY)하면 회신으로 닫지 않고 예약을 되돌린 뒤 일시 오류로 던진다
  {
    const { d, build } = 준비();
    const 원래 = fs.readFileSync;
    let 깨뜨림 = false;
    t.after(() => { fs.readFileSync = 원래; });
    fs.readFileSync = function (p, ...rest) {
      if (깨뜨림 && String(p).endsWith('원장.json')) { 깨뜨림 = false; throw 바쁨(); }
      return 원래.call(this, p, ...rest);
    };
    let 불림 = 0;
    await assert.rejects(f.초안적재({
      dir: d, id: 대.가나, stage: 'initial', target: 가나대상, account, now: T0, build,
      적재전확인: async () => { 깨뜨림 = true; return false; },
      upload: async () => { 불림 += 1; return { ok: true, draftId: 'x' }; },
    }), (e) => e.code === 'EBUSY' && e.transient === true);
    fs.readFileSync = 원래;
    assert.equal(불림, 0);
    assert.equal(w.원장읽기({ dir: d }).entries[대.가나].drafts.initial, undefined); // 예약을 되돌렸다
  }
  // ④ 동기화(승인 실행)에서도 재읽기 I/O 오류는 retry(approved로 남김)다 — failed로 닫지 않는다
  {
    const 판 = await 작은판(t);
    const { 다라 } = 판.대;
    await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
    액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
    const 원래 = fs.readFileSync;
    let 깨뜨림 = false, 읽음 = 0;
    t.after(() => { fs.readFileSync = 원래; });
    fs.readFileSync = function (p, ...rest) {
      if (깨뜨림 && String(p).endsWith('원장.json')) { 깨뜨림 = false; throw 바쁨(); }
      return 원래.call(this, p, ...rest);
    };
    const fetchImpl = async (url, init) => {
      if (/\/threads\/th-da\?/.test(String(url)) && ++읽음 === 2) 깨뜨림 = true; // 적재전확인의 스레드 읽기
      return 판.공통.fetchImpl(url, init);
    };
    let r;
    try { r = await f.동기화({ ...판.공통, fetchImpl, now: 판.T0 + 4 * 일 }); } finally { fs.readFileSync = 원래; }
    assert.deepEqual(r.executed.map((x) => [x.status, x.code]), [['retry', 'EBUSY']]);
    assert.equal(판.초안수(), 0);
    assert.equal(Object.values(상태읽기(판.판.액션상태).items)[0].status, 'approved');
    assert.equal(w.원장읽기({ dir: 판.판.dir }).entries[다라].drafts.followup1, undefined);
  }
});

test('5회차 GB7: 승인 실행은 회차 시작 때의 연락처가 아니라 실행 직전 최신 연락처로 지문을 보고, 그사이 받는 주소가 바뀌면 적재하지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  let 읽음 = 0;
  const fetchImpl = async (url, init) => {
    // 회차 시작(연락처 캐시) 뒤, 조회 도중 같은 기관의 주소가 바뀐다
    if (/\/threads\/th-da\?/.test(String(url)) && ++읽음 === 1) w.연락처저장({ dir: 판.판.dir, id: 다라, org: '다라대학교', to: 'other@da.example.net', confirmed: true });
    return 판.공통.fetchImpl(url, init);
  };
  const r = await f.동기화({ ...판.공통, fetchImpl, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r.executed.map((x) => [x.status, x.code]), [['failed', 'FINGERPRINT_CHANGED']]);
  assert.equal(판.초안수(), 0);
  assert.equal(w.원장읽기({ dir: 판.판.dir }).entries[다라].drafts.followup1, undefined);
  // 지문에는 받는 주소가 들어간다
  assert.notEqual(f.팔로업지문({ entry: {}, stage: 'followup1', to: 'a@x.example.org', subject: 's', body: 'b' }), f.팔로업지문({ entry: {}, stage: 'followup1', to: 'b@x.example.org', subject: 's', body: 'b' }));
});

test('5회차 GB8: 회신 알림을 보내는 사이 --기관바꿈이 일어나면 새 기관 원장의 notifiedReplyIds에 옛 회신 id를 적지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  판.메일함['me@example.com'].inbox.push({ id: 'i-1', from: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판.T0 + 일, threadId: 'th-da' });
  const r = await f.동기화({
    ...판.공통, now: 판.T0 + 2 * 일,
    notify: async () => { w.연락처저장({ dir: 판.판.dir, id: 다라, org: '다른 대학교', to: 'intl@other.example.org', allowOrgChange: true }); return { ok: true }; },
  });
  assert.deepEqual(r.notified, [{ id: 다라, ok: true }]);
  const 원장 = w.원장읽기({ dir: 판.판.dir });
  const 새 = 원장.entries[다라];
  assert.deepEqual([새.org, 새.orgEpoch, 새.notifiedReplyIds || [], 새.notifyingReplyIds || []], ['다른 대학교', 2, [], []]);
  // 옛 기관 원장은 archivedEntries에 그대로 남는다
  assert.ok(원장.archivedEntries.some((x) => x.id === 다라 && x.entry.replyMessageIds.includes('i-1')));
  // 기관이 그대로면 알림 성공 뒤 notifiedReplyIds로 옮긴다(대조군)
  const 판2 = await 작은판(t);
  판2.메일함['me@example.com'].inbox.push({ id: 'i-2', from: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판2.T0 + 일, threadId: 'th-da' });
  await f.동기화({ ...판2.공통, now: 판2.T0 + 2 * 일 });
  assert.deepEqual(w.원장읽기({ dir: 판2.판.dir }).entries[판2.대.다라].notifiedReplyIds, ['i-2']);
});

test('5회차 GB9 · GB10: 예약설치.ps1은 SID로 풀린 다른 계정을 짧은 이름으로 통과시키지 않고, 실행 인자에 우리 스크립트의 정규화 전체 경로가 있을 때만 우리 작업으로 본다', () => {
  const s = fs.readFileSync(path.join(PKG, '예약설치.ps1'), 'utf8');
  const 사용자 = s.slice(s.indexOf('function Test-CurrentUser'), s.indexOf('function ConvertTo-NormalPath'));
  assert.ok(사용자.length > 0);
  assert.doesNotMatch(사용자, /shortName/);
  assert.match(사용자, /if \(\(\$v -ieq \$currentSid\) -or \(\$v -ieq \$currentUser\)\) \{ return \$true \}/);
  assert.match(사용자, /if \(\$sid\) \{ return \[bool\]\(\$sid -ieq \$currentSid\) \}/);
  assert.match(사용자, /\$sid -ieq \$currentSid\) \}\s*return \$false\s*\}/);
  const 동작 = s.slice(s.indexOf('function Test-OurAction'), s.indexOf('if ($existing) {'));
  assert.doesNotMatch(동작, /-like '\*tools\/영업자동화\/cli\.mjs\*'/);
  assert.doesNotMatch(동작, /-like '\*팔로업예약\.ps1\*'/);
  // r2 GA15: 부분 일치(IndexOf)가 아니라 런타임 · 실행 꼴 · 정규화 경로 정확 일치로 본다(작업 사본 $PSScriptRoot는 허용하지 않는다)
  assert.doesNotMatch(동작, /IndexOf/);
  assert.match(동작, /Test-SamePath/);
  assert.match(s, /\[System\.IO\.Path\]::GetFullPath\(\$p\)/);
  assert.doesNotMatch(s, /\$PSScriptRoot/);
  assert.match(s, /Join-Path \$ops 'tools\/영업자동화\/팔로업예약\.ps1'/);
  // 정규화 경로 목록은 Test-OurAction보다 먼저 정해진다
  assert.ok(s.indexOf('$ourPaths = @(') < s.indexOf('function Test-OurAction'));
  assert.ok(s.indexOf('$script = Join-Path $ops') < s.indexOf('$ourPaths = @('));
});

test('5회차 GB11 · CB1 · GA6: 길이는 매치 구간의 택일 표현을 더하지 않고, 첨부 약속은 한국식 날짜 뒤 숫자로 시작하는 새 문장을 따로 본다', async () => {
  const p = await 불러오기('파서.mjs'); const k = await 불러오기('꾸러미.mjs');
  for (const [글, 길이] of [
    ['오전 4시간 또는 오후 4시간', '4h'], ['오전 2시간 또는 오후 2시간', '2h'], ['오전 2시간/오후 2시간', '2h'],
    ['오전 2시간, 오후 2시간 중 선택', '2h'], ['오전 2시간 중 택 오후 2시간', '2h'], ['오전 2시간, 오후 2시간', '4h'], ['오전 3시간, 오후 4시간', 'day'],
  ]) assert.equal(p.길이찾기(글), 길이, 글);
  assert.deepEqual(k.첨부약속찾기('교육일은 2026. 12. 6. 2차 강의계획서를 붙입니다.'), ['2차 강의계획서를 붙입니다.']);
  assert.deepEqual(k.첨부약속검사('교육일은 2026. 12. 6. 2차 강의계획서를 붙입니다.', true).length > 0, true);
  // 날짜 안쪽 점 · 날짜 뒤 조사 · 소수는 나누지 않는다
  assert.deepEqual(k.첨부약속찾기('2026. 12. 6.에 3.5시간 과정 맞춤 제안서 PDF를 붙입니다.'), ['2026. 12. 6.에 3.5시간 과정 맞춤 제안서 PDF를 붙입니다.']);
  assert.deepEqual(k.첨부약속찾기('일정은 2026.12.6. 맞춤 제안서 PDF를 붙입니다.'), ['맞춤 제안서 PDF를 붙입니다.']);
  assert.deepEqual(k.첨부약속검사('교육일은 2026. 12. 6. 맞춤 제안서 PDF를 붙입니다.', true), []);
});

// ── 6회차(auto-3p-t3-sales-v4-20261206-r2 GA1~GA15) 회귀 시험 ─────────────────────────────

test('r2 GA1: 기관 · 세대가 모두 빈 옛 연락처는 구버전 원장(세대 없음 · 마이그레이션 각인)이나 기관명 없는 원장에서만 이어 쓰고, 새 1세대 원장이 다른 기관 B를 가지면 쓰지 않는다', async (t) => {
  const w = await 불러오기('원장.mjs');
  const 옛 = { to: 'intl@a.example.org' };
  assert.equal(w.유효연락처(옛, { org: 'B대학교', orgEpoch: 1 }), null); // 새 1세대 원장 + 기관명 B
  assert.equal(w.유효연락처(옛, { orgName: 'B대학교', orgEpoch: 1 }), null);
  assert.equal(w.유효연락처(옛, { orgEpoch: 1, manualSent: [{ stage: 'initial', org: 'B대학교' }] }), null);
  assert.equal(w.유효연락처(옛, { orgEpoch: 1 }), 옛); // 원장에 기관명이 없다
  assert.equal(w.유효연락처(옛, { org: 'A대학교' }), 옛); // 세대가 없는 구버전 원장
  assert.equal(w.유효연락처(옛, { org: 'A대학교', orgEpoch: 1, legacyMigrated: true }), 옛); // 구버전 원장 마이그레이션 각인
  assert.equal(w.유효연락처({ ...옛, org: 'B대학교' }, { org: 'B대학교', orgEpoch: 1 }).to, 옛.to); // 연락처에 기관이 있으면 기존 규칙
  // 항목다듬기는 세대 없던 구버전 항목에만 한 번 각인한다(새 항목 · 이미 세대가 있는 항목은 각인하지 않는다)
  assert.equal(w.항목다듬기({ org: 'A대학교' }).legacyMigrated, true);
  assert.equal(w.항목다듬기(undefined).legacyMigrated, undefined);
  assert.equal(w.항목다듬기({ org: 'A대학교', orgEpoch: 1 }).legacyMigrated, undefined);
  assert.equal(w.유효연락처(옛, w.항목다듬기({ org: 'A대학교' })), 옛);
  // 실제 흐름: 원장 항목이 없던 대상에 발송등록이 새 기관 B로 1세대 원장을 열면, A 시절의 옛 연락처(기관 · 세대 없음)는 B의 수신 주소가 아니다
  const { 다라 } = await 대상만들기();
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  w.발송등록({ dir: d, id: 다라, org: '다라대학교', subject: '협력 문의' });
  const 항목 = w.원장읽기({ dir: d }).entries[다라];
  assert.deepEqual([항목.org, 항목.orgEpoch, 항목.legacyMigrated], ['다라대학교', 1, undefined]);
  assert.equal(w.유효연락처(옛, 항목), null);
});

test('r2 GA2: messageId · threadId를 함께 등록했는데 messageId가 404면, 스레드의 다른 발송은 받는 주소가 유효 연락처와 정확히 같을 때만 후보로 보고, 연락처가 없으면 스레드 추정을 하지 않는다', async () => {
  const g = await 불러오기('지메일.mjs');
  const { 모두, 가나 } = await 대상만들기();
  const now = Date.parse('2026-12-10T00:00:00Z');
  const accounts = [{ email: 'me@example.com', refreshToken: 'rt-me@example.com', clientId: 앱.id }];
  const 메일함 = { 'me@example.com': {
    sent: [
      { id: 's0', to: 'intl@ga.example.org', subject: '협력 문의', t: now - 6 * 일, threadId: 'th-x' },
      { id: 'x2', to: 'someone@unrelated.example.com', subject: 'Re: 협력 문의', t: now - 4 * 일, threadId: 'th-x' },
      { id: 'a1', to: 'intl@ga.example.org', subject: 'Re: 협력 문의', t: now - 2 * 일, threadId: 'th-x' },
    ],
    inbox: [],
  } };
  const ledger = { [가나]: {
    status: '연락함', sentThreadIds: ['th-x'], sentMessageIds: ['s0'], sentStages: { initial: { at: new Date(now - 6 * 일).toISOString(), messageId: 's0' } },
    firstSentAt: new Date(now - 6 * 일).toISOString(), lastSentAt: new Date(now - 6 * 일).toISOString(),
    manualSent: [{ stage: 'followup1', messageId: 'gone-1', threadId: 'th-x' }],
  } };
  const 망 = 가짜망({ 메일함 });
  const r = await g.발송회신조회({ accounts, targets: 모두, contacts: { [가나]: { to: 'intl@ga.example.org' } }, ledger, fetchImpl: 망.fetchImpl, now });
  assert.deepEqual(r.errors, []);
  const 보낸 = r.results[가나].sent.map((x) => x.messageId).sort();
  assert.deepEqual(보낸, ['a1', 's0']); // 다른 수신자(x2)는 후보가 아니다(s0은 이미 아는 첫 제안)
  assert.equal(보낸.includes('x2'), false);
  // 유효 연락처가 없으면 404 폴백 스레드 추정 매칭을 하지 않는다
  const r2 = await g.발송회신조회({ accounts, targets: 모두, contacts: {}, ledger, fetchImpl: 가짜망({ 메일함 }).fetchImpl, now });
  assert.deepEqual(r2.errors, []);
  // (명단의 기관 도메인 검색으로 찾은 s0 · a1은 그대로지만) 등록 스레드의 다른 수신자 발송 x2는 후보가 되지 않는다
  assert.equal(r2.results[가나].sent.some((x) => x.messageId === 'x2'), false);
  assert.ok(r2.results[가나].sent.every((x) => x.to === 'intl@ga.example.org'));
});

test('r2 GA3: 단계가 하나라도 명시된 원장은 단계 미확정 추가 발송을 initial로 억지 귀속하지 않고, sentStages가 빈 구버전만 initial로 본다', async () => {
  const w = await 불러오기('원장.mjs');
  const 요약 = w.단계상태요약({ sentMessageIds: ['f1', 'x'], sentStages: { followup1: { messageId: 'f1' } } });
  assert.deepEqual([[...요약.sentStagesSet], 요약.sentItemLabel], [['followup1'], '1차 팔로업']);
  assert.deepEqual([...w.단계상태요약({ sentMessageIds: ['x'], sentStages: {} }).sentStagesSet], ['initial']);
  assert.deepEqual([...w.단계상태요약({ sentMessageIds: ['x'] }).sentStagesSet], ['initial']);
  assert.deepEqual([...w.단계상태요약({ sentMessageIds: ['i1', 'x'], sentStages: { initial: { messageId: 'i1' } } }).sentStagesSet], ['initial']);
});

test('r2 GA4: 회차 도중 최신 원장의 기관이 회차 시작 때 대상과 달라지면 새 팔로업 버튼을 내지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  for (const 바꿈 of ['org', 'epoch']) {
    const 판 = await 작은판(t);
    const { 다라 } = 판.대;
    const 끼어든액션 = {
      ...액션,
      거절목록: (...a) => {
        if (바꿈 === 'org') w.원장갱신({ dir: 판.판.dir }, (x) => { x.entries[다라].org = '다른 대학교'; });
        else w.연락처저장({ dir: 판.판.dir, id: 다라, org: '다른 대학교', to: 'intl@other.example.org', allowOrgChange: true });
        return 액션.거절목록(...a);
      },
    };
    const 앞 = 판.망.텔레그램().length;
    const r = await f.동기화({ ...판.공통, 액션: 끼어든액션, now: 판.T0 + 3.5 * 일 });
    assert.deepEqual(r.followupRequests, [], 바꿈);
    // 기관명만 바뀐 원장은 ORG_CHANGED로 막는다(--기관바꿈은 새 기관 원장을 처음 상태로 열어 묻지 않는다)
    if (바꿈 === 'org') assert.ok(r.blocked.some((b) => b.id === 다라 && b.codes.includes('ORG_CHANGED')), 바꿈);
    assert.equal(판.망.텔레그램().length, 앞, 바꿈);
    assert.equal(fs.existsSync(판.판.액션상태) ? Object.keys(상태읽기(판.판.액션상태).items || {}).length : 0, 0, 바꿈);
  }
});

test('r2 GA5: 오전 프로그램 괄호 안의 /는 택일이 아니라 오전 · 오후를 더하고, 괄호 밖에서 오전 · 오후를 직접 가르는 /만 택일이다', async () => {
  const p = await 불러오기('파서.mjs');
  for (const [글, 길이] of [
    ['오전 2시간(보고서/메일), 오후 2시간 실습', '4h'], ['오전 3시간(보고서/메일), 오후 4시간 실습', 'day'], ['오전 2시간 (문서/표), 오후 2시간', '4h'],
    ['오전 2시간 / 오후 2시간', '2h'], ['오전 2시간/오후 2시간', '2h'], ['오전/오후 중 2시간', '2h'], ['오전 2시간(보고서/메일) 또는 오후 2시간', '2h'],
  ]) assert.equal(p.길이찾기(글), 길이, 글);
});

test('r2 GA6: 일자 뒤 점이 없는 한국식 날짜(2026. 12. 6 기준)도 안쪽 두 점에서 문장을 자르지 않는다', async () => {
  const k = await 불러오기('꾸러미.mjs');
  assert.deepEqual(k.첨부약속찾기('2026. 12. 6 기준 강의계획서를 첨부합니다.'), ['2026. 12. 6 기준 강의계획서를 첨부합니다.']);
  assert.deepEqual(k.첨부약속찾기('2026.12.6 기준 맞춤 제안서 PDF를 붙입니다.'), ['2026.12.6 기준 맞춤 제안서 PDF를 붙입니다.']);
  assert.ok(k.첨부약속검사('2026. 12. 6 기준 강의계획서를 첨부합니다.', true).length > 0);
  // 끝 점이 있는 날짜 뒤 숫자로 시작하는 새 문장은 여전히 나뉜다
  assert.deepEqual(k.첨부약속찾기('교육일은 2026. 12. 6. 2차 강의계획서를 붙입니다.'), ['2차 강의계획서를 붙입니다.']);
});

test('r2 GA7: draftId 없는 불확실 적재(503) 중 회신이 기록되면 「초안이 만들어졌을 수 있으니 확인」으로 안내한다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  let dir = null;
  const 판 = await 작은판(t, { 초안: () => { w.원장갱신({ dir }, (x) => { for (const e of Object.values(x.entries)) e.status = '답 옴'; }); return 응답(503, {}); } });
  dir = 판.판.dir;
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  액션고치기(판.판.액션상태, `${다라}:followup1`, 'approved');
  const 완료 = [];
  const 끼어든액션 = { ...액션, 실행완료: async (token, o) => { 완료.push(o); return 액션.실행완료(token, o); } };
  const r = await f.동기화({ ...판.공통, 액션: 끼어든액션, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r.executed.map((x) => [x.status, x.code, x.draftId]), [['needs_reconciliation', 'REPLY_RECEIVED_AFTER_UPLOAD', null]]);
  assert.equal(완료.length, 1);
  assert.match(완료[0].replyText, /초안이 만들어졌을 수 있으니 확인 후 정리해 주세요/);
  assert.doesNotMatch(완료[0].replyText, /들어간 이 초안/);
});

test('r2 GA8: 스레드별 발송 기점은 그 스레드 안 확정 영업 발송의 가장 이른 시각이다 — 영업 발송이 없는 스레드 · 기점 전 메일은 발송 · 회신으로 적지 않는다', async () => {
  const g = await 불러오기('지메일.mjs');
  const { 모두, 가나 } = await 대상만들기();
  const now = Date.parse('2026-12-10T00:00:00Z');
  const accounts = [{ email: 'me@example.com', refreshToken: 'rt-me@example.com', clientId: 앱.id }];
  const 메일함 = { 'me@example.com': {
    sent: [
      { id: 'a0', to: 'intl@ga.example.org', subject: '일반 업무', t: now - 7 * 일, threadId: 'th-a' },
      { id: 's1', to: 'intl@ga.example.org', subject: '협력 문의', t: now - 5 * 일, threadId: 'th-a' },
      { id: 'a2', to: 'intl@ga.example.org', subject: '자료 보충', t: now - 2 * 일, threadId: 'th-a' },
      // th-b에는 확정된 영업 발송이 없다(대상 전체 firstSentAt 뒤의 일반 발송)
      { id: 'b1', to: 'intl@ga.example.org', subject: '일반 업무', t: now - 3 * 일, threadId: 'th-b' },
    ],
    inbox: [
      { id: 'rb', from: 'intl@ga.example.org', subject: 'Re: 일반 업무', t: now - 1 * 일, threadId: 'th-b' },
      { id: 'ra', from: 'intl@ga.example.org', subject: 'Re: 협력 문의', t: now - 1 * 일, threadId: 'th-a' },
    ],
  } };
  const 첫 = new Date(now - 5 * 일).toISOString();
  const ledger = { [가나]: { status: '연락함', sentThreadIds: ['th-a', 'th-b'], sentMessageIds: ['s1'], sentStages: { initial: { at: 첫, messageId: 's1' } }, firstSentAt: 첫, lastSentAt: 첫 } };
  const r = await g.발송회신조회({ accounts, targets: 모두, contacts: { [가나]: { to: 'intl@ga.example.org' } }, ledger, fetchImpl: 가짜망({ 메일함 }).fetchImpl, now });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.results[가나].sent.map((x) => x.messageId).sort(), ['a2', 's1']); // a0(기점 전) · b1(영업 발송 없는 스레드)은 없다
  assert.deepEqual(r.results[가나].replies.map((x) => x.messageId), ['ra']); // th-b 회신은 기점이 없어 보류
  // 직접 부를 때 스레드 기점을 넘기면 그것만 본다(null이면 스레드만으로는 발송이 아니다)
  const entry = ledger[가나];
  assert.equal(g.영업발송판정({ entry, subject: '자료', threadId: 'th-b', messageId: 'b9', date: new Date(now - 일).toISOString(), threadFirstSentAt: null }), null);
  assert.equal(g.영업발송판정({ entry, subject: '자료', threadId: 'th-a', messageId: 'a9', date: new Date(now - 6 * 일).toISOString(), threadFirstSentAt: now - 5 * 일 }), null);
  assert.deepEqual(g.영업발송판정({ entry, subject: '자료', threadId: 'th-a', messageId: 'a9', date: new Date(now - 일).toISOString(), threadFirstSentAt: now - 5 * 일 }), { via: 'thread', stage: null });
});

test('r2 GA9: 스레드로 등록한 후속 단계는 이미 다른 단계(1차 팔로업 포함)에 묶인 메시지를 덮어쓰지 않는다', async () => {
  const g = await 불러오기('지메일.mjs');
  const date = '2026-12-10T00:00:00Z';
  const entry = { manualSent: [{ stage: 'followup2', threadId: 'th' }], sentStages: { initial: { messageId: 's-1' }, followup1: { messageId: 's-2' } } };
  assert.equal(g.영업발송판정({ entry, subject: 'Re: 협력 문의', threadId: 'th', messageId: 's-2', date }).stage, null);
  assert.equal(g.영업발송판정({ entry: { manualSent: entry.manualSent, sentStages: { initial: { messageId: 's-1' } } }, subject: 'Re: 협력 문의', threadId: 'th', messageId: 's-2', date, assigned: new Map([['followup1', 's-2']]) }).stage, null);
  assert.equal(g.영업발송판정({ entry, subject: 'Re: 협력 문의', threadId: 'th', messageId: 's-3', date }).stage, 'followup2');
  // 스레드로 첫 제안을 등록해도 이미 팔로업으로 묶인 메시지를 initial로 바꾸지 않는다
  assert.equal(g.영업발송판정({ entry: { manualSent: [{ stage: 'initial', threadId: 'th' }], sentStages: { followup1: { messageId: 's-2' } } }, subject: '협력 문의', threadId: 'th', messageId: 's-2', date }).stage, null);
});

test('r2 GA10: 세대 없는 구버전 승인 버튼은 클레임 뒤 잠금 안에서 최신 원장의 기관 교체 시각과 다시 견줘, 그사이 교체됐으면 적재하지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  const s = 상태읽기(판.판.액션상태);
  const it = Object.values(s.items)[0];
  delete it.meta.orgEpoch;
  it.status = 'approved'; it.createdAt = it.sentAt = new Date(판.T0 + 3.5 * 일).toISOString();
  fs.writeFileSync(판.판.액션상태, JSON.stringify(s));
  // 잠금 밖 판정(보관함판정) 뒤 · 적재 예약 전에 기관 교체 시각이 찍힌다(A→B→A 경합)
  const 끼어든액션 = {
    ...액션,
    실행클레임: (...a) => { w.원장갱신({ dir: 판.판.dir }, (x) => { x.entries[다라].orgChangedAt = new Date(판.T0 + 3.6 * 일).toISOString(); }); return 액션.실행클레임(...a); },
  };
  const r = await f.동기화({ ...판.공통, 액션: 끼어든액션, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r.executed.map((x) => [x.status, x.code]), [['failed', 'ORG_CHANGED']]);
  assert.equal(판.초안수(), 0);
  assert.equal(w.원장읽기({ dir: 판.판.dir }).entries[다라].drafts.followup1, undefined);
});

test('r2 GA11: 같은 대상 · 단계의 대기 중 구버전 버튼(옛 refId 꼴)이 있으면 새 refId 버튼을 또 내지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs');
  const 판 = await 작은판(t);
  const { 다라 } = 판.대;
  await f.동기화({ ...판.공통, now: 판.T0 + 3.5 * 일 });
  const s = 상태읽기(판.판.액션상태);
  const it = Object.values(s.items)[0];
  delete it.meta.vaultId; delete it.meta.orgEpoch; it.refId = `${다라}:followup1`;
  it.createdAt = it.sentAt = new Date(판.T0 + 3.5 * 일).toISOString();
  fs.writeFileSync(판.판.액션상태, JSON.stringify(s));
  const 보낸수 = () => 판.망.텔레그램().filter((c) => /sendMessage$/.test(c.url)).length;
  const 앞 = 보낸수();
  const r = await f.동기화({ ...판.공통, allowLegacyNoVaultId: true, now: 판.T0 + 4 * 일 });
  assert.deepEqual(r.followupRequests.map((x) => [x.id, x.stage, x.ok, x.duplicate, x.code]), [[다라, 'followup1', false, true, 'PENDING_REQUEST_EXISTS']]);
  assert.equal(Object.keys(상태읽기(판.판.액션상태).items).length, 1);
  assert.equal(보낸수(), 앞);
  // 다른 보관함의 구버전 버튼(구버전 허용 아님)은 막지 않는다 — 대조군: 구버전 버튼을 정리하면 새 버튼을 낸다
  const s2 = 상태읽기(판.판.액션상태);
  Object.values(s2.items)[0].status = 'done';
  fs.writeFileSync(판.판.액션상태, JSON.stringify(s2));
  const r2 = await f.동기화({ ...판.공통, allowLegacyNoVaultId: true, now: 판.T0 + 4.1 * 일 });
  assert.deepEqual(r2.followupRequests.map((x) => [x.ok, Boolean(x.duplicate)]), [[true, false]]);
});

test('r2 GA12 · GA13: drafts.create 바로 전에 최신 원장 · 연락처로 예약 토큰 · 추가 발송 · 회신 · 받는 주소를 다시 보고, 바뀌었으면 적재하지 않는다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs'); const k = await 불러오기('꾸러미.mjs');
  const 대 = await 대상만들기();
  const 가나대상 = 대.list.find((x) => x.id === 대.가나);
  const T0 = Date.parse('2026-12-07T01:00:00Z');
  const account = { email: 'sales@example.com', refreshToken: 'rt', clientId: 앱.id };
  const 경우들 = [
    ['UPLOAD_TOKEN_MISMATCH', (d) => w.원장갱신({ dir: d }, (x) => { x.entries[대.가나].drafts.initial.uploadToken = 'other-run'; })],
    ['SENT_CHANGED_BEFORE_UPLOAD', (d) => w.원장갱신({ dir: d }, (x) => { const e = x.entries[대.가나]; e.sentMessageIds = [...(e.sentMessageIds || []), 'new-sent']; e.lastSentAt = new Date(T0).toISOString(); })],
    ['REPLY_RECEIVED_BEFORE_UPLOAD', (d) => w.원장갱신({ dir: d }, (x) => { const e = x.entries[대.가나]; e.replyMessageIds = ['r-1']; e.replyCount = 1; })],
    ['RECIPIENT_CHANGED', (d) => w.연락처저장({ dir: d, id: 대.가나, org: '가나대학교', to: 'other@ga.example.org', confirmed: true })],
    ['ORG_CHANGED', (d) => w.연락처저장({ dir: d, id: 대.가나, org: '다른 대학교', to: 'intl@other.example.org', allowOrgChange: true })],
  ];
  for (const [기대, 바꾸기] of 경우들) {
    const d = path.join(임시폴더(t), '영업');
    w.초기화({ dir: d });
    const contact = w.연락처저장({ dir: d, id: 대.가나, org: '가나대학교', to: 'intl@ga.example.org', ...맞춤첫글 });
    const build = () => k.꾸러미만들기({ target: 가나대상, contact, profile: 프로필, outDir: path.join(d, '꾸러미'), privateRoot: d, now: T0 });
    let 불림 = 0;
    const r = await f.초안적재({
      dir: d, id: 대.가나, stage: 'initial', target: 가나대상, account, now: T0, build, 받는주소: contact.to,
      적재전확인: async () => { 바꾸기(d); return false; },
      upload: async () => { 불림 += 1; return { ok: true, draftId: 'x' }; },
    });
    assert.deepEqual([r.ok, r.aborted, r.code, 불림], [false, true, 기대, 0], 기대);
    const 초안 = w.원장읽기({ dir: d }).entries[대.가나].drafts.initial;
    if (기대 === 'UPLOAD_TOKEN_MISMATCH') assert.equal(초안.uploadToken, 'other-run'); // 남의 예약은 건드리지 않는다
    else assert.equal(초안, undefined, 기대); // 내 예약은 되돌렸다
  }
  // 대조군: 아무것도 바뀌지 않으면 한 번 적재한다
  const d = path.join(임시폴더(t), '영업');
  w.초기화({ dir: d });
  const contact = w.연락처저장({ dir: d, id: 대.가나, org: '가나대학교', to: 'intl@ga.example.org', ...맞춤첫글 });
  let 불림 = 0;
  const r = await f.초안적재({
    dir: d, id: 대.가나, stage: 'initial', target: 가나대상, account, now: T0, 받는주소: contact.to,
    build: () => k.꾸러미만들기({ target: 가나대상, contact, profile: 프로필, outDir: path.join(d, '꾸러미'), privateRoot: d, now: T0 }),
    적재전확인: async () => false, upload: async () => { 불림 += 1; return { ok: true, draftId: 'ok-1' }; },
  });
  assert.deepEqual([r.ok, 불림, w.원장읽기({ dir: d }).entries[대.가나].drafts.initial.draftId], [true, 1, 'ok-1']);
});

test('r2 GA14: 회신 알림 정리는 내 예약(notifyToken)만 지우고, 만료 뒤 다른 회차가 새로 잡은 예약은 그대로 둔다', async (t) => {
  const f = await 불러오기('팔로업.mjs'); const w = await 불러오기('원장.mjs');
  for (const 성공 of [false, true]) {
    const 판 = await 작은판(t);
    const { 다라 } = 판.대;
    판.메일함['me@example.com'].inbox.push({ id: 'i-1', from: 'global@da.example.net', subject: 'Re: 협력 문의', t: 판.T0 + 일, threadId: 'th-da' });
    let 내예약 = null;
    const r = await f.동기화({
      ...판.공통, now: 판.T0 + 2 * 일,
      notify: async () => {
        w.원장갱신({ dir: 판.판.dir }, (x) => {
          const e = x.entries[다라];
          내예약 = e.notifyingReplyIds.find((n) => n.messageId === 'i-1');
          // 내 예약이 만료돼 다른 회차가 같은 회신에 새 예약을 잡았다
          e.notifyingReplyIds = [{ messageId: 'i-1', at: new Date().toISOString(), notifyToken: 'other-run' }];
        });
        return { ok: 성공 };
      },
    });
    assert.deepEqual(r.notified, [{ id: 다라, ok: 성공 }]);
    assert.ok(내예약?.notifyToken && 내예약.notifyToken !== 'other-run');
    const e = w.원장읽기({ dir: 판.판.dir }).entries[다라];
    assert.deepEqual(e.notifyingReplyIds.map((n) => n.notifyToken), ['other-run'], String(성공));
    assert.deepEqual(e.notifiedReplyIds, 성공 ? ['i-1'] : []);
  }
});

test('r2 GA15: 예약설치.ps1은 운영 사본의 cli.mjs · 팔로업예약.ps1만, 실제 런타임 + 우리 실행 꼴 + 정규화 경로 정확 일치일 때만 우리 작업으로 본다', (t) => {
  const s = fs.readFileSync(path.join(PKG, '예약설치.ps1'), 'utf8').replace(/^\uFEFF/, '');
  assert.doesNotMatch(s, /\$PSScriptRoot/);
  const 경로칸 = s.slice(s.indexOf('$ourPaths = @('), s.indexOf('$runtimes = @('));
  assert.match(경로칸, /\$opsCli, \$opsFollowupPs1/);
  assert.match(s, /\$runtimes = @\('pythonw\.exe', 'python\.exe', 'node\.exe', 'powershell\.exe', 'pwsh\.exe'\)/);
  const 본문 = s.slice(s.indexOf('function ConvertTo-NormalPath'), s.indexOf('if ($existing) {'));
  assert.ok(본문.includes('function Test-OurActionLine') && 본문.includes('function Test-OurAction($task)'));
  // 실제 PowerShell로 판정 함수를 돌려 본다(Windows 시험 자리 — 이 예약 설치는 Windows 전용이다)
  if (process.platform !== 'win32') return; // 위 정적 단언만 본다(Windows 밖에는 이 예약이 없다)
  const ps = 'powershell.exe';
  const ops = 'C:/synk-test-ops/SYNK-appsscript';
  const 운영 = (x) => `${ops}/${x}`;
  const 경우들 = [
    ['C:/Py/pythonw.exe', `-X utf8 -B "${운영('tools/숨김실행.py')}" --한도 1800 "${운영('tools/영업자동화/cli.mjs')}" 동기화 --실행`, true],
    ['"C:/Py/python.exe"', `-B ${운영('tools/숨김실행.py').replace(/\//g, '\\')} ${운영('tools/영업자동화/cli.mjs').replace(/\//g, '\\')} 동기화`, true],
    ['C:/node/node.exe', `"${운영('tools/영업자동화/cli.mjs')}" 동기화 --실행`, true],
    ['C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe', `-NoProfile -ExecutionPolicy Bypass -File "${운영('tools/영업자동화/팔로업예약.ps1')}"`, true],
    ['C:/pwsh/pwsh.exe', `-File "${운영('tools/영업자동화/팔로업예약.ps1')}"`, true],
    ['C:/evil/evil.exe', `"${운영('tools/영업자동화/cli.mjs')}"`, false], // 임의 실행 파일 + 더미 인수
    ['C:/evil/node.exe.bat', `"${운영('tools/영업자동화/cli.mjs')}"`, false],
    ['C:/node/node.exe', `-e "1" "${운영('tools/영업자동화/cli.mjs')}"`, false],
    ['C:/node/node.exe', `C:/evil.js "${운영('tools/영업자동화/cli.mjs')}"`, false],
    ['C:/node/node.exe', '"D:/work/SYNK-appsscript/tools/영업자동화/cli.mjs" 동기화', false], // 작업 사본
    ['C:/Py/pythonw.exe', `-X utf8 -B "${운영('tools/숨김실행.py')}" C:/evil.js "${운영('tools/영업자동화/cli.mjs')}"`, false],
    ['C:/Py/pythonw.exe', `-c "import os" "${운영('tools/숨김실행.py')}" "${운영('tools/영업자동화/cli.mjs')}"`, false],
    ['C:/Py/pythonw.exe', `C:/evil.py "${운영('tools/숨김실행.py')}" "${운영('tools/영업자동화/cli.mjs')}"`, false],
    ['powershell.exe', `-Command "& '${운영('tools/영업자동화/팔로업예약.ps1')}'"`, false],
    ['pwsh.exe', `-File "${운영('tools/영업자동화/cli.mjs')}"`, false],
    ['C:/node/node.exe', `"${운영('tools/영업자동화/cli.mjs.bak')}"`, false],
  ];
  const q = (x) => `'${String(x).replace(/'/g, "''")}'`;
  const 머리 = `$ops = ${q(ops)}\n$launcher = Join-Path $ops 'tools/숨김실행.py'\n$script = Join-Path $ops 'tools/영업자동화/cli.mjs'\n`;
  const 줄 = 경우들.map(([e, a]) => `Write-Output ([string](Test-OurActionLine ${q(e)} ${q(a)}))`).join('\n');
  const 파일 = path.join(임시폴더(t), '판정.ps1');
  fs.writeFileSync(파일, `\uFEFF${머리}${본문}\n${줄}\n`);
  const r = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', 파일], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  const 나옴 = r.stdout.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  assert.deepEqual(나옴, 경우들.map(([, , x]) => (x ? 'True' : 'False')), r.stderr);
});
