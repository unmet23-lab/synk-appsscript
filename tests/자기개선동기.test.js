'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 동기 = require('../tools/크레딧작업/자기개선동기.js');

const 집 = os.homedir();
const 커밋1 = 'aaaaaaaabbbbbbbbccccccccddddddddeeeeeeee';
const 커밋2 = '1234567890abcdef1234567890abcdef12345678';

function 임시방(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-rsi-sync-'));
  t.after(() => { assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir())); fs.rmSync(dir, { recursive: true, force: true }); });
  return dir;
}
const 쓰기 = (파일, 값) => { fs.mkdirSync(path.dirname(파일), { recursive: true }); fs.writeFileSync(파일, typeof 값 === 'string' ? 값 : JSON.stringify(값)); };

function 건강판(기준날, { 낡은 = 100, 자동고침 = [], 재설계 = [] } = {}) {
  return {
    version: 2,
    기준날,
    지침: { 비만문서: [{ 경로: 'docs/AI_운영원칙.md', 글자: 41000 }], 낡은곳: { 상태: '측정됨', 물러남수: 0, 사라짐수: 0, 저장소물러남수: 낡은, 저장소사라짐수: 5, 계획표수: 0 }, 만료문구: [], 허용물러남: [], 누적문구: [], 허용깨진길: [], 사람차례수: 0 },
    완성도: { 상태: '측정됨', 평균첫판통과율: 72, 전체넘김: 3, 막기뒤넘김: 1 },
    고르심: { 상태: '측정됨', 전체적중률: 64, 기다림수: 0 },
    수집: { 상태: '측정됨', 켜진수: 4, 문제수: 1, 항목: [] },
    속도: { 관문대조: { 상태: '측정됨', 못넘음3배이상: 3, 자리상위: [] }, 검수반복: { 상태: '확인불가', 사슬2회이상: 0 }, 크레딧작업: { 상태: '확인불가', 실패수: 0 } },
    후보: { 자동고침, 재설계 },
  };
}
const 날더하기 = (날, n) => new Date(Date.parse(`${날}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

function RSI방채우기(방, { 멈춤 = true } = {}) {
  for (let i = 0; i < 16; i++) {
    const 날 = 날더하기('2026-11-17', i);
    const 마지막 = 날 === '2026-12-02';
    쓰기(path.join(방, 'snapshots', `${날}.json`), 건강판(날, {
      낡은: 200 - i * 5,
      자동고침: 마지막 ? [
        { 경로: 'docs/현장노트/AI_CLI.md', 점수: 9, 만료줄: [{ 줄: 1 }, { 줄: 2 }], 낡은줄: [{ 줄: 3 }], 깨진길: [], 중복수: 1 },
        { 경로: `${집}\\Documents\\비밀.md`, 점수: 8, 만료줄: [{ 줄: 1 }], 낡은줄: [], 깨진길: [], 중복수: 0 },
        { 경로: 'docs\\마케팅\\기획장부\\제작절차.md', 점수: 3, 만료줄: [], 낡은줄: [], 깨진길: [{ 줄: 4 }], 중복수: 0 },
      ] : [],
      재설계: 마지막 ? [
        { 영역: '지침', 제목: 'docs/AI_운영원칙.md 분할 및 압축', 근거: '41,000자(상한 105%)' },
        { 영역: '수집', 제목: '수집 「디자인 사이트」 연결 및 복구', 근거: `상태 실패, ${집}\\.tmp\\수집 확인` },
      ] : [],
    }));
  }
  쓰기(path.join(방, 'runs', '202612020340-abcdef', '기록.json'), {
    version: 1, 종류: 'doc-diet', 시작: '2026-12-02T03:40:00+09:00', 상태: '올림', 커밋: 커밋1,
    경로들: ['docs/현장노트/AI_CLI.md', `${집}\\x.md`, '../밖.md'],
    무엇: `${집}\\AppData\\Local\\synk 에서 someone@example.com 에게 sk-ant-${'api03-ABCDEFGHIJKLMNOPQRSTUVWX'} 토큰으로 D:\\SYNK-worktrees\\codex 정리`,
    제안들: [
      { 제목: '반복 재검수 사슬 원인 점검', 이득: '같은 검수를 여러 번 돌리지 않아요.', 근거: '최근 14일 2회차 이상 4건', 질문: '사슬 원인부터 볼까요?' },
      { 제목: 'docs/AI_운영원칙.md 분할 및 압축', 이득: '', 근거: '', 질문: '' },
      { 제목: '반복 재검수 사슬 원인 점검', 이득: '겹침', 근거: '', 질문: '' },
    ],
  });
  쓰기(path.join(방, 'runs', '202611250340-123456', '기록.json'), {
    version: 1, 종류: 'doc-diet', 시작: '2026-11-25T03:40:00+09:00', 상태: '되돌림', 커밋: 커밋2, 경로들: ['docs/마케팅/기획장부/제작절차.md'],
    판정때: '2026-12-01T03:40:00+09:00', 판정까닭: '7일 뒤 넘김 증가',
  });
  쓰기(path.join(방, 'runs', 'not-a-run', '기록.json'), { version: 1, 상태: '올림' });
  const 교훈줄 = Array.from({ length: 12 }, (_, i) => JSON.stringify({ 때: `2026-11-${String(10 + i).padStart(2, '0')}T03:40:00+09:00`, 경로들: ['docs/현장노트/AI_CLI.md'], 걸린기준: `교훈 ${i}`, 커밋: 'f'.repeat(40), 원본커밋: 'e'.repeat(40) }));
  교훈줄.push(JSON.stringify({ 때: '2026-12-01T03:40:00+09:00', 경로들: ['docs/마케팅/기획장부/제작절차.md'], 걸린기준: '7일 뒤 영상 넘김이 2건 늘었다', 커밋: 'b'.repeat(40), 원본커밋: 커밋2 }));
  쓰기(path.join(방, 'lessons.jsonl'), 교훈줄.join('\n') + '\n');
  if (멈춤) 쓰기(path.join(방, '멈춤.json'), { 까닭: `자동 개선 커밋이 수동으로 되돌려졌다 ${집}\\Documents`, 시도: '202612020340-abcdef' });
}

test('스냅샷묶기 — 14일 추이, 정리 후보, 제안 합치기, 실행과 교훈을 묶고 PC 경로와 비밀값을 남기지 않는다', async (t) => {
  const 방 = 임시방(t);
  RSI방채우기(방);
  const 판 = 동기.스냅샷묶기({ RSI방: 방, 지금: new Date('2026-12-02T04:00:00+09:00') });
  assert.equal(await 동기.검증(판), true, '서버 검사를 그대로 통과한다');
  assert.equal(판.version, 1);
  assert.equal(판.generatedAt, '2026-12-01T19:00:00.000Z');
  assert.equal(판.latestDate, '2026-12-02');
  // 상태: 멈춤 파일의 까닭은 가려서 싣는다
  assert.equal(판.status, '멈춤');
  assert.match(판.pauseReason, /^자동 개선 커밋이 수동으로 되돌려졌다/);
  // 숫자 네 칸
  assert.deepEqual(판.metrics, { finish: { bloatedDocs: 1, staleSpots: 130 }, quality: { firstPassRate: 72, slipAfterBlock: 1 }, picks: { hitRate: 64, collectIssues: 1 }, speed: { gateMisses: 3, reviewChains: null } });
  // 추이: 최근 14일, 오래된 날부터
  assert.equal(판.trend.length, 14);
  assert.equal(판.trend[0].date, '2026-11-19');
  assert.equal(판.trend.at(-1).date, '2026-12-02');
  assert.deepEqual(판.trend.at(-1), { date: '2026-12-02', staleSpots: 130, bloatedDocs: 1, firstPassRate: 72, hitRate: 64 });
  // 정리 후보: PC 절대 경로는 빼고, 역빗금은 저장소 경로로 고친다
  assert.deepEqual(판.candidates, [
    { path: 'docs/현장노트/AI_CLI.md', expired: 2, stale: 1, broken: 0, duplicate: 1 },
    { path: 'docs/마케팅/기획장부/제작절차.md', expired: 0, stale: 0, broken: 1, duplicate: 0 },
  ]);
  // 제안: 계기판 둘이 먼저, 실행 기록의 제안이 뒤. 같은 id는 한 번만.
  // 실행 기록이 id 없이 계기판 제안과 같은 제목을 다시 내면 새 카드를 만들지 않고 계기판 제안 하나로 합친다(GC7).
  const 지침id = crypto.createHash('sha256').update('지침:docs/AI_운영원칙.md 분할 및 압축').digest('hex').slice(0, 16);
  assert.equal(동기.제안아이디({ 영역: '지침', 제목: 'docs/AI_운영원칙.md 분할 및 압축' }), 지침id);
  assert.deepEqual(판.proposals.map((p) => [p.source, p.area, p.title]), [
    ['계기판', '지침', 'docs/AI_운영원칙.md 분할 및 압축'],
    ['계기판', '수집', '수집 「디자인 사이트」 연결 및 복구'],
    ['실행', '제안', '반복 재검수 사슬 원인 점검'],
  ]);
  assert.equal(판.proposals[0].id, 지침id);
  assert.equal(판.proposals.filter((p) => p.title === 'docs/AI_운영원칙.md 분할 및 압축').length, 1, '같은 제목의 실행 제안은 계기판 제안과 합친다');
  assert.equal(판.proposals[0].gain, '핵심 문서가 짧아져 AI가 규칙을 빠뜨리지 않고 따라요.', '계기판 제안에는 영역의 이득을 붙인다');
  assert.equal(판.proposals[0].question, '이 재설계를 진행할까요?');
  assert.equal(판.proposals[0].seenAt, '2026-12-02');
  assert.equal(판.proposals[2].question, '사슬 원인부터 볼까요?');
  assert.equal(판.proposals[1].evidence.includes(집), false);
  // 실행: 새것부터, 커밋 앞 8자리, PC 경로를 뺀 대상 파일, 가린 요약, 교훈 연결
  assert.deepEqual(판.runs.map((r) => [r.id, r.date, r.state, r.commit, r.files]), [
    ['202612020340-abcdef', '2026-12-02', '올림', 'aaaaaaaa', ['docs/현장노트/AI_CLI.md']],
    ['202611250340-123456', '2026-11-25', '되돌림', '12345678', ['docs/마케팅/기획장부/제작절차.md']],
  ]);
  assert.equal(판.runs[1].lesson, '7일 뒤 영상 넘김이 2건 늘었다');
  const 요약 = 판.runs[0].summary;
  for (const 나쁨 of [집, 'someone@example.com', 'sk-ant-', 'D:\\SYNK', 'AppData']) assert.equal(요약.includes(나쁨), false, 나쁨);
  assert.match(요약, /정리$/);
  // 교훈: 최근 10건
  assert.equal(판.lessons.length, 10);
  assert.deepEqual(판.lessons.at(-1), { date: '2026-12-01', files: ['docs/마케팅/기획장부/제작절차.md'], reason: '7일 뒤 영상 넘김이 2건 늘었다', commit: '12345678' });
  // JSON 글에서는 역빗금이 둘로 이스케이프되므로 집 경로는 이스케이프한 꼴로도 찾고, 판의 모든 원문 글도 하나씩 본다(E6)
  const 글 = JSON.stringify(판);
  const 이스케이프집 = JSON.stringify(집).slice(1, -1);
  for (const 나쁨 of [집, 이스케이프집, 집.replace(/\\/g, '/'), 'someone@example.com', 'sk-ant-api03', 'D:\\\\SYNK']) assert.equal(글.includes(나쁨), false, 나쁨);
  const 원문글 = [];
  const 훑기 = (v) => { if (typeof v === 'string') 원문글.push(v); else if (v && typeof v === 'object') for (const x of Object.values(v)) 훑기(x); };
  훑기(판);
  assert.ok(원문글.length > 20);
  for (const s of 원문글) {
    for (const 나쁨 of [집, 집.replace(/\\/g, '/'), 'someone@example.com', 'sk-ant-api03', 'D:\\SYNK', 'AppData']) assert.equal(s.includes(나쁨), false, `${나쁨} in ${s}`);
  }
});

test('스냅샷묶기 — 꺼둠, 주의(최근 되돌림 · 묵은 판 · 판 없음), 정상을 가른다', (t) => {
  const 방 = 임시방(t);
  assert.deepEqual([동기.스냅샷묶기({ RSI방: 방, 지금: new Date('2026-12-02T04:00:00+09:00') }).status, 동기.스냅샷묶기({ RSI방: 방 }).pauseReason], ['주의', '아직 계기판 판이 없어요']);
  RSI방채우기(방, { 멈춤: false });
  const 지금 = new Date('2026-12-02T04:00:00+09:00');
  let 판 = 동기.스냅샷묶기({ RSI방: 방, 지금 });
  assert.deepEqual([판.status, 판.pauseReason], ['주의', '최근 7일 안에 자동 되돌림 기록이 있어요']);
  판 = 동기.스냅샷묶기({ RSI방: 방, 지금: new Date('2026-12-04T04:00:00+09:00') });
  assert.deepEqual([판.status, 판.pauseReason], ['주의', '마지막 계기판 판이 2026-12-02이에요']);
  fs.rmSync(path.join(방, 'runs', '202611250340-123456'), { recursive: true });
  assert.equal(동기.스냅샷묶기({ RSI방: 방, 지금 }).status, '정상');
  쓰기(path.join(방, '꺼둠'), '');
  assert.deepEqual([동기.스냅샷묶기({ RSI방: 방, 지금 }).status, 동기.스냅샷묶기({ RSI방: 방, 지금 }).pauseReason], ['꺼둠', '']);
});

test('제안아이디 — 쓸 만한 기존 id는 그대로, 없으면 sha256(영역:제목) 앞 16자, 띄어쓰기 차이는 같은 제안', () => {
  assert.equal(동기.제안아이디({ id: 'run-202612020340-1', 제목: '아무거나' }), 'run-202612020340-1');
  const 해시 = crypto.createHash('sha256').update('관문:성과가 큰 편을 막는 관문 완화 검토').digest('hex').slice(0, 16);
  assert.equal(동기.제안아이디({ id: 'a b', 영역: '관문', 제목: '성과가 큰 편을 막는 관문 완화 검토' }), 해시);
  assert.equal(동기.제안아이디({ 영역: '관문', 제목: '  성과가 큰 편을   막는 관문 완화 검토 ' }), 해시);
  assert.equal(동기.제안아이디('관문', '성과가 큰 편을 막는 관문 완화 검토'), 해시);
  assert.match(동기.제안아이디({ 제목: '영역 없음' }), /^[0-9a-f]{16}$/);
});

// 업로드 전용 토큰(시험용 가짜 값)과 서버 대역. 서버처럼 JSON 머리말과 상태를 붙여 답한다.
const 시험토큰 = 'TestOnlyUploadToken_0123456789abcdefghijkl';
const 답하기 = (값, { status = 200, 종류 = 'application/json; charset=utf-8' } = {}) => new Response(typeof 값 === 'string' ? 값 : JSON.stringify(값), { status, headers: { 'content-type': 종류 } });
function 가짜서버(답) {
  const 부름 = [];
  const fetchImpl = async (주소, 옵션) => { 부름.push({ 주소, 옵션, 본문: JSON.parse(옵션.body) }); return typeof 답 === 'function' ? 답(주소, 옵션) : 답하기(답); };
  return { 부름, fetchImpl };
}

test('동기화 — 업로드 전용 토큰 하나로 판을 POST하고, 판단을 workspace-decisions.json에 바꿔 넣는다(로그인 · 쿠키 · 로그아웃 없음)', async (t) => {
  const 방 = 임시방(t);
  RSI방채우기(방);
  const 지침id = 동기.제안아이디({ 영역: '지침', 제목: 'docs/AI_운영원칙.md 분할 및 압축' });
  const 서버 = 가짜서버({ stored: true, changed: true, receivedAt: '2026-12-01T19:00:01.000Z', decisions: [
    { id: 지침id, status: '안 함', decidedAt: '2026-12-01T10:00:00.000Z' },
    { id: 'gone-proposal', status: '승인', decidedAt: '2026-11-30T10:00:00.000Z' },
  ] });
  const r = await 동기.동기화({ RSI방: 방, 토큰: 시험토큰, fetchImpl: 서버.fetchImpl, env: {}, 지금: new Date('2026-12-02T04:00:00+09:00') });
  // 부른 것은 판 올리기 한 번뿐이다
  assert.equal(서버.부름.length, 1);
  const [{ 주소, 옵션, 본문 }] = 서버.부름;
  assert.equal(주소, 'https://workspace.synk.im/api/rsi-health/snapshot');
  assert.equal(옵션.method, 'POST');
  assert.equal(옵션.redirect, 'error');
  assert.deepEqual(옵션.headers, { authorization: `Bearer ${시험토큰}`, 'content-type': 'application/json', accept: 'application/json' });
  assert.ok(옵션.signal instanceof AbortSignal, '30초 시간 제한이 붙는다');
  assert.equal(본문.proposals.length, 3);
  assert.equal(JSON.stringify(본문).includes(시험토큰), false, '판 본문에는 토큰이 없다');
  assert.deepEqual([r.됨, r.저장, r.바뀜, r.판단, r.상태], [true, true, true, 2, '멈춤']);
  const 파일 = path.join(방, 'workspace-decisions.json');
  assert.equal(r.판단파일, 파일);
  const 적힌 = JSON.parse(fs.readFileSync(파일, 'utf8'));
  assert.equal(적힌.받은때, '2026-12-01T19:00:00.000Z');
  assert.deepEqual(적힌.판단, [
    { id: 지침id, status: '안 함', decidedAt: '2026-12-01T10:00:00.000Z', 제목: 'docs/AI_운영원칙.md 분할 및 압축', 출처: '워크스페이스' },
    { id: 'gone-proposal', status: '승인', decidedAt: '2026-11-30T10:00:00.000Z', 제목: '', 출처: '워크스페이스' },
  ]);
  assert.equal(fs.readFileSync(파일, 'utf8').includes(시험토큰), false, '판단 파일에도 토큰이 없다');
  assert.deepEqual(fs.readdirSync(방).filter((n) => n.endsWith('.tmp')), [], '임시 파일이 남지 않는다');
  assert.deepEqual([...동기.안함아이디들(방)], [지침id]);
  // 다음 회차에 그 제안이 판에서 빠져도 제목을 이어 둔다
  fs.rmSync(path.join(방, 'snapshots', '2026-12-02.json'));
  await 동기.동기화({ RSI방: 방, 토큰: 시험토큰, fetchImpl: 서버.fetchImpl, env: {}, 지금: new Date('2026-12-02T05:00:00+09:00') });
  assert.equal(동기.판단읽기(방).판단[0].제목, 'docs/AI_운영원칙.md 분할 및 압축');

  // 서버가 거절하면 던지고 앞 판단 파일은 그대로 둔다. 401은 토큰을 다시 받으라는 뜻이다(종료 코드 3)
  const 앞 = fs.readFileSync(파일, 'utf8');
  const 거절 = 가짜서버(() => 답하기({ error: '시스템 건강 업로드 토큰을 확인해 주세요.', code: 'SYNK_RSI_HEALTH_UPLOAD_TOKEN' }, { status: 401 }));
  await assert.rejects(동기.동기화({ RSI방: 방, 토큰: 시험토큰, fetchImpl: 거절.fetchImpl, env: {} }), (e) => {
    assert.equal(e.code, 'UPLOAD_TOKEN_REFUSED'); assert.equal(e.status, 401); assert.equal(e.serverCode, 'SYNK_RSI_HEALTH_UPLOAD_TOKEN');
    assert.match(e.message, /올리기 실패\(401\).*새 토큰을 발급해 토큰저장으로 다시 저장해 주세요/);
    assert.equal(e.message.includes(시험토큰), false);
    return true;
  });
  for (const [상태, 답] of [[403, { error: '시스템 건강 판은 업로드 전용 토큰으로만 올릴 수 있어요.', code: 'SYNK_RSI_HEALTH_TOKEN_ONLY' }], [500, '<html>오류</html>'], [503, { error: '잠시 멈추는 중' }]]) {
    const 실패 = 가짜서버(() => 답하기(답, { status: 상태, 종류: typeof 답 === 'string' ? 'text/html' : 'application/json' }));
    await assert.rejects(동기.동기화({ RSI방: 방, 토큰: 시험토큰, fetchImpl: 실패.fetchImpl, env: {} }), { code: 'UPLOAD_FAILED', status: 상태 });
    assert.equal(fs.readFileSync(파일, 'utf8'), 앞, `${상태}에 판단 파일을 바꾸지 않는다`);
  }
  // 연결이 끊겨도(던짐) 판단 파일은 그대로다
  await assert.rejects(동기.동기화({ RSI방: 방, 토큰: 시험토큰, fetchImpl: async () => { throw new TypeError('fetch failed'); }, env: {} }), /fetch failed/);
  assert.equal(fs.readFileSync(파일, 'utf8'), 앞);

  // 200이어도 JSON이 아니거나 판 올리기의 답 꼴이 아니면 던지고 판단 파일을 건드리지 않는다(GD2)
  for (const [답, 종류] of [['<!doctype html><html>로그인</html>', 'text/html; charset=utf-8'], ['{"stored":true,"decisions":[]}', 'text/plain'], ['{깨짐', 'application/json']]) {
    await assert.rejects(동기.동기화({ RSI방: 방, 토큰: 시험토큰, fetchImpl: 가짜서버(() => 답하기(답, { 종류 })).fetchImpl, env: {} }), { code: 'BAD_RESPONSE' }, 답);
    assert.equal(fs.readFileSync(파일, 'utf8'), 앞);
  }
  for (const 답 of [
    { error: '<!doctype html><html>로그인</html>' }, null, [], { stored: true }, { stored: 'yes', decisions: [] },
    { stored: true, decisions: {} }, { stored: true, decisions: [{ id: 'bad id', status: '승인' }] }, { stored: true, decisions: [{ id: 지침id, status: '좋음' }] },
    { stored: true, decisions: [{ id: '__proto__', status: '안 함' }] }, { stored: true, decisions: [{ id: 'sk-ant-' + 'api03-ABCDEFGHIJKLMNOPQRST', status: '안 함' }] }, { stored: true, decisions: [null] },
  ]) {
    await assert.rejects(동기.동기화({ RSI방: 방, 토큰: 시험토큰, fetchImpl: 가짜서버(답).fetchImpl, env: {} }), { code: 'BAD_RESPONSE' }, JSON.stringify(답));
    assert.equal(fs.readFileSync(파일, 'utf8'), 앞, '이상한 답은 판단 파일을 바꾸지 않는다');
  }
  assert.doesNotThrow(() => 동기.판단답확인({ stored: false, decisions: [] }));
  // 시험이 끼우는 연결 대역은 post 하나만 부른다(로그아웃 없음)
  const 연결부름 = [];
  await 동기.동기화({ RSI방: 방, 연결: async () => ({ post: async (경로) => { 연결부름.push(경로); return { stored: true, changed: false, receivedAt: null, decisions: [] }; } }) });
  assert.deepEqual(연결부름, ['/api/rsi-health/snapshot']);
});

test('동기화 — 토큰이 없으면 판을 묶기 전에 NO_CREDENTIAL로 멈추고, 환경 변수가 보관소보다 먼저이며, https 출처로만 보낸다', async (t) => {
  const 방 = 임시방(t);
  RSI방채우기(방);
  const 서버 = 가짜서버({ stored: true, changed: true, receivedAt: null, decisions: [] });
  let 읽음 = 0;
  const 없음 = () => { 읽음++; return null; };
  // 토큰이 없다: 원격을 부르지 않고, 판단 파일도 만들지 않는다
  await assert.rejects(동기.동기화({ RSI방: 방, fetchImpl: 서버.fetchImpl, 자격읽기: 없음, env: {} }), (e) => {
    assert.equal(e.code, 'NO_CREDENTIAL');
    assert.equal(e.message, '시스템 건강 업로드 전용 토큰이 없어요. 워크스페이스 「시스템 건강」에서 토큰을 발급해 저장해 주세요.');
    return true;
  });
  assert.deepEqual([읽음, 서버.부름.length, fs.existsSync(path.join(방, 'workspace-decisions.json'))], [1, 0, false]);
  // 보관소의 값이 깨졌거나 꼴이 틀려도 NO_CREDENTIAL이고, 그 값을 글에 싣지 않는다
  for (const 보관 of [{ 깨짐: true }, { origin: 'https://workspace.synk.im' }, { token: 'short' }, { token: `${시험토큰} 공백` }]) {
    await assert.rejects(동기.동기화({ RSI방: 방, fetchImpl: 서버.fetchImpl, 자격읽기: () => 보관, env: {} }), (e) => e.code === 'NO_CREDENTIAL' && !e.message.includes(시험토큰));
  }
  assert.equal(서버.부름.length, 0);
  // 보관소: 토큰과 함께 둔 출처로 보낸다
  await 동기.동기화({ RSI방: 방, fetchImpl: 서버.fetchImpl, 자격읽기: () => ({ origin: 'https://workspace.example.test/', token: 시험토큰 }), env: {} });
  assert.equal(서버.부름.at(-1).주소, 'https://workspace.example.test/api/rsi-health/snapshot');
  assert.equal(서버.부름.at(-1).옵션.headers.authorization, `Bearer ${시험토큰}`);
  // 환경 변수 SYNK_RSI_UPLOAD_TOKEN이 있으면 보관소를 읽지 않는다. SYNK_WORKSPACE_ORIGIN이 출처를 정한다
  읽음 = 0;
  const 다른토큰 = 'EnvironmentUploadToken_abcdefghijklmnopqrstu';
  await 동기.동기화({ RSI방: 방, fetchImpl: 서버.fetchImpl, 자격읽기: () => { 읽음++; return { token: 시험토큰 }; }, env: { SYNK_RSI_UPLOAD_TOKEN: ` ${다른토큰}\n`, SYNK_WORKSPACE_ORIGIN: 'http://127.0.0.1:4321' } });
  assert.equal(읽음, 0);
  assert.deepEqual([서버.부름.at(-1).주소, 서버.부름.at(-1).옵션.headers.authorization], ['http://127.0.0.1:4321/api/rsi-health/snapshot', `Bearer ${다른토큰}`]);
  // 인자로 준 토큰과 주소가 가장 먼저다
  await 동기.동기화({ RSI방: 방, 토큰: 시험토큰, 주소: 'https://other.example.test', fetchImpl: 서버.fetchImpl, env: { SYNK_RSI_UPLOAD_TOKEN: 다른토큰, SYNK_WORKSPACE_ORIGIN: 'https://workspace.synk.im' } });
  assert.deepEqual([서버.부름.at(-1).주소, 서버.부름.at(-1).옵션.headers.authorization], ['https://other.example.test/api/rsi-health/snapshot', `Bearer ${시험토큰}`]);
  // 평문 http(로컬 밖), 길이나 쿼리가 붙은 주소, 사용자 정보가 든 주소로는 토큰을 보내지 않는다
  const 앞부름 = 서버.부름.length;
  for (const 주소 of ['http://workspace.synk.im', 'https://workspace.synk.im/api', 'https://workspace.synk.im/?x=1', 'https://user:pw@workspace.synk.im', 'ftp://workspace.synk.im', '아무 글'])
    await assert.rejects(동기.동기화({ RSI방: 방, 토큰: 시험토큰, 주소, fetchImpl: 서버.fetchImpl, env: {} }), { code: 'BAD_ORIGIN' }, 주소);
  assert.equal(서버.부름.length, 앞부름);
  assert.deepEqual(['https://workspace.synk.im', 'https://workspace.synk.im/', 'http://localhost:8080/'].map(동기.출처맞춤), ['https://workspace.synk.im', 'https://workspace.synk.im', 'http://localhost:8080']);
  // 작업실 로그인 · 쿠키 · 로그아웃 길이 원본에 남아 있지 않다
  const 원본 = fs.readFileSync(path.join(__dirname, '..', 'tools', '크레딧작업', '자기개선동기.js'), 'utf8');
  for (const 옛것 of ['작업실예약', '/api/login', '/api/logout', 'cookie', 'SYNK_WORKSPACE_SESSION']) assert.equal(원본.toLowerCase().includes(옛것.toLowerCase()), false, 옛것);
  assert.equal(동기.업로드자격이름, 'SYNK/RSI/workspace-upload-token');
});

test('가리기 — 띄어쓰기가 든 절대 경로를 통째로 가리고, 꾸러미@판은 남기며, 이모지를 반쪽으로 자르지 않는다', async () => {
  const 가림 = [
    ['"D:\\Client Work\\Example Person\\report.json" 을 읽음', '"<경로>" 을 읽음'],
    ["'C:\\Users\\Example Person\\Documents\\메모.md' 확인", "'<경로>' 확인"],
    ['"/Users/Example Person/Library/x.json" 열기', '"<집>" 열기'],
    ["'/home/example person/notes/a.md' 열기", "'<집>' 열기"],
    // 큰따옴표 안의 작은따옴표에서 끊기지 않는다(카본 G1)
    ['"C:\\Users\\Kim\'s PC\\Documents\\note.md" 확인', '"<경로>" 확인'],
    ['"/Users/O\'Connor/work/a.md" 열기', '"<집>" 열기'],
    ['D:\\Client Work\\Example Person\\report.json 에서 고침', '<경로> 에서 고침'],
    // 따옴표 없는 빗금 경로는 띄어쓰기 앞까지만 가린다(띄어쓰기 뒤가 폴더인지 문장인지 가를 수 없다). 따옴표로 감싸면 위처럼 통째로 가린다
    ['E:/Shared Drive/Team Docs/plan.md 를 봄', '<경로> Drive/Team Docs/plan.md 를 봄'],
    ['\\\\nas\\Team Share\\Example Person\\a.md 정리', '<경로> 정리'],
    ['열기 /Users/Example Person/Desktop/x.md 끝', '열기 <집> Person/Desktop/x.md 끝'],
    ['C:\\a\\b.md; D:\\c d\\e.md 둘', '<경로> <경로> 둘'],
    ...(process.platform === 'win32' && /^[A-Za-z]:\\/.test(집)
      ? [[`${집}\\Client Work\\Example Person\\x.md 를 고침`, '<경로> 를 고침']]
      : /^\/(?:Users|home|root)(?:\/|$)/i.test(집)
        ? [[`"${집}/Client Work/Example Person/x.md" 를 고침`, '"<집>" 를 고침']]
        : []),
  ];
  for (const [값, 기대] of 가림) {
    const 글 = 동기.가리기(값, 200);
    assert.equal(글, 기대, 값);
    for (const 남으면안됨 of ['Example Person', 'Client Work', 'Team Share', 'example person', 'Shared Drive', 'Kim', 'Connor', 'note.md']) assert.equal(글.includes(남으면안됨), false, `${값} → ${글}`);
  }
  // 역빗금 경로는 역빗금으로만 마디를 이어, 뒤에 오는 한글 문장과 빗금이 든 저장소 상대 경로를 먹지 않는다(E4)
  for (const [값, 기대] of [
    ['D:\\Client Work\\Example Person\\report.json 처리 실패', '<경로> 처리 실패'],
    ['C:\\Users\\q1212\\synk 에서 docs/현장노트/AI_CLI.md 정리', '<경로> 에서 docs/현장노트/AI_CLI.md 정리'],
    ...(process.platform === 'win32' && /^[A-Za-z]:\\/.test(집)
      ? [[`${집}\\synk 에서 docs/현장노트/AI_CLI.md 정리`, '<경로> 에서 docs/현장노트/AI_CLI.md 정리']]
      : /^\/(?:Users|home|root)(?:\/|$)/i.test(집)
        ? [[`${집}/synk 에서 docs/현장노트/AI_CLI.md 정리`, '<집> 에서 docs/현장노트/AI_CLI.md 정리']]
        : []),
    ['D:\\SYNK-worktrees\\codex 사본 실패로 수요일/일요일 회차 넘김', '<경로> 사본 실패로 수요일/일요일 회차 넘김'],
    ['\\\\nas\\share\\x 정리 뒤 docs/a.md 확인', '<경로> 정리 뒤 docs/a.md 확인'],
  ]) assert.equal(동기.가리기(값, 200), 기대, 값);
  // 꾸러미@판 표기는 이메일이 아니어서 그대로 두고, 실제 이메일은 가린다(서버 RSI_SECRET과 같은 꼴)
  assert.equal(동기.가리기('node@22.11.0 과 eslint@9.15.0, @playwright/test@1.49.0 으로 시험', 200), 'node@22.11.0 과 eslint@9.15.0, @playwright/test@1.49.0 으로 시험');
  for (const 메일 of ['user@example.com 에게 알림', 'a.b+c@mail.example.co.kr 확인']) assert.equal(/@example|@mail/.test(동기.가리기(메일, 200)), false, 메일);
  // 한글 사용자 이름의 이메일과 Bearer 토큰도 가린다. 다듬기가 영문 뒤만 가려 한글 이름이 남는 일도 없다(GD3)
  const 베어러 = 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl';
  for (const [값, 기대] of [
    ['홍길동@example.com 에게 알림', '<메일> 에게 알림'],
    ['담당 김유호123@mail.example.co.kr 확인', '담당 <메일> 확인'],
    [`Authorization: ${베어러} 로 호출`, 'Authorization: Bearer [가림] 로 호출'],
    ['bearer abcdefgh12345678== 토큰', 'Bearer [가림] 토큰'],
    // 앞 8자 안이나 중간에 !#$%@가 섞인 토큰도 통째로 가린다(카본 G2)
    ['Authorization: Bearer abcdefgh!rest_of_32char_token 로 호출', 'Authorization: Bearer [가림] 로 호출'],
    ['Bearer ab#$%@cdefgh12 토큰', 'Bearer [가림] 토큰'],
    ['node@22.11.0 으로 올림', 'node@22.11.0 으로 올림'],
  ]) {
    const 글 = 동기.가리기(값, 200);
    assert.equal(글, 기대, 값);
    for (const 남으면안됨 of ['홍길동', '김유호', 'eyJhbGci', 'abcdefgh1234', 'rest_of', 'cdefgh12']) assert.equal(글.includes(남으면안됨), false, `${값} → ${글}`);
  }
  // 가린 글은 서버 검사도 지난다. 가리지 않은 원문은 서버가 거절한다
  const { RSI_SECRET } = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'rsi-health.mjs')).href);
  for (const 원문 of ['홍길동@example.com 에게 알림', `Authorization: ${베어러} 로 호출`, 'Bearer abcdefgh!rest_of_32char_token', 'Bearer ab#$%@cdefgh12 토큰']) {
    assert.equal(RSI_SECRET.test(원문), true, 원문);
    assert.equal(RSI_SECRET.test(동기.가리기(원문, 200)), false, 원문);
  }
  assert.equal(동기.아이디맞나('홍길동@example.com'), false);
  // 이모지(대리 쌍) 한가운데서 자르지 않는다
  const 이모지 = `${'가'.repeat(9)}😀끝`;
  const 잘림 = 동기.가리기(이모지, 10);
  assert.equal(잘림, '가'.repeat(9));
  assert.equal(잘림.isWellFormed(), true);
  assert.equal(동기.안전하게자르기('ab😀', 3), 'ab');
  assert.equal(동기.안전하게자르기('ab😀', 4), 'ab😀');
  assert.equal(동기.안전하게자르기('a\ud83d', 5), 'a', '끝의 반쪽은 버린다');
  assert.equal(동기.안전하게자르기('a\ud83db', 5), 'a\ufffdb', '가운데 반쪽도 온전한 글로 돌려준다');
});

test('날과 때 — 없는 날은 예외 없이 거르고, 빈 때는 1970년이 되지 않으며, BOM이 있는 기록도 읽는다', async (t) => {
  for (const 날 of ['2026-13-01', '2026-12-32', '2026-02-30', '2026-1-01', '', null, 20261201]) assert.equal(동기.실제날(날), false, String(날));
  assert.equal(동기.실제날('2028-02-29'), true);
  for (const 때 of [null, undefined, '', false, true, 0, -5, '아님']) assert.equal(동기.KST날(때), '', String(때));
  assert.equal(동기.KST날('2026-12-01T16:00:00.000Z'), '2026-12-02');
  const 방 = 임시방(t);
  RSI방채우기(방, { 멈춤: false });
  // 없는 날 이름의 스냅샷은 건너뛰고, 판 안의 잘못된 기준날은 파일 이름 날로 바꾼다
  쓰기(path.join(방, 'snapshots', '2026-13-01.json'), 건강판('2026-13-01'));
  쓰기(path.join(방, 'snapshots', '2026-12-32.json'), 건강판('2026-12-32'));
  const 마지막 = JSON.parse(fs.readFileSync(path.join(방, 'snapshots', '2026-12-02.json'), 'utf8'));
  쓰기(path.join(방, 'snapshots', '2026-12-02.json'), '\uFEFF' + JSON.stringify({ ...마지막, 기준날: '2026-02-30' }));
  // 시작이 비어 있는 실행 기록은 id의 날을 쓴다(1970-01-01이 되지 않게). 옛 기록의 후보경로 한 줄은 파일 하나다
  쓰기(path.join(방, 'runs', '202611300340-0a0b0c', '기록.json'), '\uFEFF' + JSON.stringify({ version: 1, 시작: null, 상태: '수정안함', 후보경로: 'docs/현장노트/AI_CLI.md' }));
  const 판 = 동기.스냅샷묶기({ RSI방: 방, 지금: new Date('2026-12-02T04:00:00+09:00') });
  assert.equal(await 동기.검증(판), true);
  assert.equal(판.latestDate, '2026-12-02');
  assert.equal(판.metrics.finish.staleSpots, 130, 'BOM이 있는 최신 판도 읽는다');
  const 옛실행 = 판.runs.find((r) => r.id === '202611300340-0a0b0c');
  assert.deepEqual([옛실행.date, 옛실행.files], ['2026-11-30', ['docs/현장노트/AI_CLI.md']]);
  assert.equal(JSON.stringify(판).includes('1970-01-01'), false);
  // 메모장 같은 편집기가 BOM을 붙여 저장한 workspace-decisions.json도 읽는다: 판정용 읽기와 바꿔 넣기 전의 엄격한 읽기 모두(E3)
  const 판단파일 = path.join(방, 'workspace-decisions.json');
  fs.writeFileSync(판단파일, '\uFEFF' + JSON.stringify({ version: 1, 받은때: null, 판단: [{ id: 'pc-only', status: '안 함', decidedAt: '2026-12-01T09:00:00.000Z', 제목: 'PC에서 고름', 출처: '솔리오' }] }), 'utf8');
  assert.equal(fs.readFileSync(판단파일)[0], 0xEF, '파일 앞에 실제 UTF-8 BOM 바이트가 있다');
  assert.deepEqual([...동기.안함아이디들(방)], ['pc-only']);
  동기.판단쓰기(방, [{ id: 'web-1', status: '승인', decidedAt: '2026-12-02T00:00:00.000Z' }], new Date('2026-12-02T10:00:00.000Z'));
  assert.deepEqual(동기.판단읽기(방).판단.map((d) => [d.id, d.출처]).sort(), [['pc-only', '솔리오'], ['web-1', '워크스페이스']], 'BOM 파일의 솔리오 판단을 깨진 파일로 보지 않고 합친다');
  // 정규식은 눈에 안 보이는 BOM 글자가 아니라 6글자 ASCII 이스케이프로 쓴다(편집기가 그 글자를 지워도 뜻이 바뀌지 않게)
  const 원본 = fs.readFileSync(path.join(__dirname, '..', 'tools', '크레딧작업', '자기개선동기.js'), 'utf8');
  assert.equal(원본.split(".replace(/^\\uFEFF/, '')").length - 1, 2, 'JSON읽기와 판단파일읽기엄격 두 곳');
  assert.equal(원본.includes('\uFEFF'), false, '원본에 BOM 글자가 그대로 들어 있지 않다');
});

test('파일잠금실행 — 낡은 잠금은 회수 잠금(.reclaim)을 쥔 한 쪽만, 적힌 프로세스가 끝났을 때만 치우고 곧바로 새로 쥔다', (t) => {
  const 방 = 임시방(t);
  const 잠금 = path.join(방, 'workspace-decisions.json.lock'), 회수 = `${잠금}.reclaim`;
  const 옛때 = (파일, ms) => { const 때 = new Date(Date.now() - ms); fs.utimesSync(파일, 때, 때); };
  const 죽은pid = spawnSync(process.execPath, ['-e', '0'], { windowsHide: true }).pid;
  // 1) 30초 넘었어도 적힌 프로세스가 살아 있으면 치우지 않는다(PC 앱의 JSON 꼴과 예전 꼴 모두)
  for (const 글 of [`${JSON.stringify({ pid: process.pid, at: '2026-12-02T00:00:00.000Z' })}\n`, `${process.pid} abcdef 2026-12-02T00:00:00.000Z\n`]) {
    fs.writeFileSync(잠금, 글);
    옛때(잠금, 60000);
    assert.throws(() => 동기.파일잠금실행(잠금, () => 'x'), { code: 'LOCKED' }, 글);
    assert.equal(fs.readFileSync(잠금, 'utf8'), 글, '산 프로세스의 잠금은 그대로다');
    assert.equal(fs.existsSync(회수), false, '회수 잠금을 남기지 않는다');
    fs.rmSync(잠금);
  }
  // 2) 끝난 프로세스의 낡은 잠금은 치우고 쥔다. 쥔 동안 잠금에는 내 pid와 표가 적혀 있고, 끝나면 내 잠금만 푼다
  fs.writeFileSync(잠금, `${JSON.stringify({ pid: 죽은pid, at: '2026-12-02T00:00:00.000Z' })}\n`);
  옛때(잠금, 60000);
  const 안에서 = 동기.파일잠금실행(잠금, () => ({ 글: JSON.parse(fs.readFileSync(잠금, 'utf8')), 회수: fs.existsSync(회수) }));
  assert.equal(안에서.글.pid, process.pid);
  assert.match(안에서.글.token, /^[0-9a-f]{12}$/);
  assert.equal(안에서.회수, false, '새 잠금을 쥔 뒤 회수 잠금은 바로 놓는다');
  assert.deepEqual([fs.existsSync(잠금), fs.existsSync(회수)], [false, false]);
  // 3) 다른 쪽이 회수 중이면(120초 안의 .reclaim) 낡은 잠금을 건드리지 않고 기다리다 멈춘다
  const 남의잠금 = `${JSON.stringify({ pid: 죽은pid, at: '2026-12-02T00:00:00.000Z' })}\n`;
  fs.writeFileSync(잠금, 남의잠금);
  옛때(잠금, 60000);
  fs.writeFileSync(회수, '다른 쪽 회수\n');
  assert.throws(() => 동기.파일잠금실행(잠금, () => 'x'), { code: 'LOCKED' });
  assert.equal(fs.readFileSync(잠금, 'utf8'), 남의잠금);
  assert.equal(fs.readFileSync(회수, 'utf8'), '다른 쪽 회수\n', '남의 회수 잠금은 지우지 않는다');
  // 4) 120초 넘게 남은 회수 잠금은 끊긴 쪽이 남긴 것이라 치우고, 낡은 잠금을 회수해 쥔다
  옛때(회수, 180000);
  assert.equal(동기.파일잠금실행(잠금, () => 'ok'), 'ok');
  assert.deepEqual([fs.existsSync(잠금), fs.existsSync(회수)], [false, false]);
  // 5) 경쟁: 낡은 잠금을 본 뒤 회수 잠금을 쥐는 사이 다른 쪽이 먼저 회수해 새 잠금을 쥐었다.
  //    회수 잠금 안에서 다시 보면 새 잠금이라 지우지 않는다(예전에는 남의 새 잠금까지 지워 두 쪽이 함께 쥐었다)
  fs.writeFileSync(잠금, 남의잠금);
  옛때(잠금, 60000);
  const 새잠금 = `${JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token: 'feedfacecafe' })}\n`;
  const 원래쓰기 = fs.writeFileSync;
  let 끼어듦 = 0;
  fs.writeFileSync = function (파일, ...나머지) {
    if (String(파일) === 회수 && 끼어듦 === 0) { 끼어듦++; fs.unlinkSync(잠금); 원래쓰기.call(fs, 잠금, 새잠금, { flag: 'wx' }); }
    return 원래쓰기.call(fs, 파일, ...나머지);
  };
  try {
    assert.throws(() => 동기.파일잠금실행(잠금, () => 'x'), { code: 'LOCKED' });
  } finally { fs.writeFileSync = 원래쓰기; }
  assert.equal(끼어듦, 1);
  assert.equal(fs.readFileSync(잠금, 'utf8'), 새잠금, '다른 쪽이 막 쥔 새 잠금은 지우지 않는다');
  assert.equal(fs.existsSync(회수), false);
  fs.rmSync(잠금);
  // 6) 30초 안의 잠금은 적힌 프로세스가 끝났어도 치우지 않는다
  fs.writeFileSync(잠금, 남의잠금);
  assert.throws(() => 동기.파일잠금실행(잠금, () => 'x'), { code: 'LOCKED' });
  assert.equal(fs.readFileSync(잠금, 'utf8'), 남의잠금);
  assert.equal(fs.existsSync(회수), false, '낡지 않은 잠금에는 회수 잠금을 쥐지 않는다');
});

test('스냅샷묶기 — 최근 14일은 달력으로 세고, 손으로 되돌린 때로 7일 주의를 정한다', (t) => {
  const 방 = 임시방(t);
  RSI방채우기(방, { 멈춤: false });
  // 11월 25일 판이 빠져도 14일 밖인 11월 18일 판을 끌어오지 않는다
  fs.rmSync(path.join(방, 'snapshots', '2026-11-25.json'));
  const 지금 = new Date('2026-12-02T04:00:00+09:00');
  let 판 = 동기.스냅샷묶기({ RSI방: 방, 지금 });
  assert.equal(판.trend.length, 13);
  assert.equal(판.trend[0].date, '2026-11-19');
  assert.equal(판.trend.some((p) => p.date === '2026-11-18'), false);
  // 오늘(KST)보다 뒤의 날 이름은 싣지 않는다
  쓰기(path.join(방, 'snapshots', '2026-12-05.json'), 건강판('2026-12-05'));
  판 = 동기.스냅샷묶기({ RSI방: 방, 지금 });
  assert.equal(판.trend.some((p) => p.date === '2026-12-05'), false);
  fs.rmSync(path.join(방, 'snapshots', '2026-12-05.json'));
  // 한 달 전에 올린 커밋을 어제 손으로 되돌렸으면 「주의」다(되돌림.때로 7일을 센다)
  fs.rmSync(path.join(방, 'runs', '202611250340-123456'), { recursive: true });
  assert.equal(동기.스냅샷묶기({ RSI방: 방, 지금 }).status, '정상');
  쓰기(path.join(방, 'runs', '202610200340-c0ffee', '기록.json'), {
    version: 1, 시작: '2026-10-20T03:40:00+09:00', 끝: '2026-10-20T04:20:00+09:00', 상태: '수동되돌림', 커밋: 커밋2, 경로들: ['docs/현장노트/AI_CLI.md'],
    되돌림: { 커밋: 커밋1, 때: '2026-12-01T12:00:00+09:00' },
  });
  판 = 동기.스냅샷묶기({ RSI방: 방, 지금 });
  assert.deepEqual([판.status, 판.pauseReason], ['주의', '최근 7일 안에 직접 되돌림 기록이 있어요']);
  // 되돌린 때에서 7일이 지나면 주의가 풀린다
  쓰기(path.join(방, 'snapshots', '2026-12-08.json'), 건강판('2026-12-08'));
  판 = 동기.스냅샷묶기({ RSI방: 방, 지금: new Date('2026-12-08T13:00:00+09:00') });
  assert.deepEqual([판.status, 판.pauseReason], ['정상', '']);
});

test('판단쓰기 — PC 앱이 남긴 판단(출처 솔리오)은 지우지 않고, 같은 제안은 나중에 고른 쪽을 남기며, 맵 꼴도 읽는다', (t) => {
  const 방 = 임시방(t);
  const 파일 = path.join(방, 'workspace-decisions.json');
  쓰기(파일, { version: 1, 받은때: '2026-12-01T00:00:00.000Z', 판단: [
    { id: 'pc-only', status: '안 함', decidedAt: '2026-12-01T09:00:00.000Z', 제목: 'PC에서만 고름', note: '메모', 출처: '솔리오' },
    { id: 'both-newer-pc', status: '보류', decidedAt: '2026-12-02T09:00:00.000Z', 제목: '둘 다', 출처: '솔리오' },
    { id: 'both-newer-ws', status: '보류', decidedAt: '2026-11-01T09:00:00.000Z', 제목: '둘 다 옛', 출처: '솔리오' },
    { id: 'cleared-on-ws', status: '승인', decidedAt: '2026-11-30T09:00:00.000Z', 제목: '서버에서 지움', 출처: '워크스페이스' },
    { id: 'old-no-source', status: '승인', decidedAt: '2026-11-30T09:00:00.000Z', 제목: '옛 판 줄' },
  ] });
  동기.판단쓰기(방, [
    { id: 'both-newer-pc', status: '승인', decidedAt: '2026-12-01T09:00:00.000Z' },
    { id: 'both-newer-ws', status: '안 함', decidedAt: '2026-12-01T09:00:00.000Z' },
  ], new Date('2026-12-02T10:00:00.000Z'));
  const 줄 = Object.fromEntries(동기.판단읽기(방).판단.map((d) => [d.id, [d.status, d.출처]]));
  assert.deepEqual(줄, { 'both-newer-pc': ['보류', '솔리오'], 'both-newer-ws': ['안 함', '워크스페이스'], 'pc-only': ['안 함', '솔리오'] });
  assert.equal(동기.판단읽기(방).판단.find((d) => d.id === 'pc-only').note, '메모');
  assert.deepEqual([...동기.안함아이디들(방)].sort(), ['both-newer-ws', 'pc-only']);
  // 처음 설계의 맵 꼴
  쓰기(파일, { 'map-id': { status: '안 함', note: '', decidedAt: '2026-12-01T00:00:00.000Z' } });
  assert.deepEqual([...동기.안함아이디들(방)], ['map-id']);
  동기.판단쓰기(방, [], new Date('2026-12-02T10:00:00.000Z'));
  assert.deepEqual([...동기.안함아이디들(방)], ['map-id'], '맵 꼴의 판단도 덮지 않고 옮겨 둔다');
  // 맵 꼴 줄도 서버에 더 새 판단이 있으면 서버가 이긴다
  동기.판단쓰기(방, [{ id: 'map-id', status: '승인', decidedAt: '2026-12-02T00:00:00.000Z' }], new Date('2026-12-02T10:00:00.000Z'));
  assert.deepEqual(동기.판단읽기(방).판단.map((d) => [d.id, d.status, d.출처]), [['map-id', '승인', '워크스페이스']]);
  assert.deepEqual(fs.readdirSync(방).filter((n) => n.endsWith('.lock') || n.endsWith('.tmp')), [], '잠금과 임시 파일이 남지 않는다');
});

test('판단쓰기 — 솔리오에서 지운 표시는 옛 웹 판단을 되살리지 않고, 서버에서도 지워지면 함께 정리된다', (t) => {
  const 방 = 임시방(t);
  const 파일 = path.join(방, 'workspace-decisions.json');
  쓰기(파일, { version: 1, 받은때: '2026-12-01T00:00:00.000Z', 판단: [
    // 웹에서 12월 1일에 「안 함」, 솔리오에서 12월 2일에 지움
    { id: 'cleared-on-pc', status: '', decidedAt: '2026-12-02T09:00:00.000Z', 제목: '솔리오에서 지움', 출처: '솔리오' },
    // 솔리오에서 지운 뒤 웹에서 다시 고름
    { id: 'redecided-on-web', status: '', decidedAt: '2026-12-01T09:00:00.000Z', 제목: '웹에서 다시', 출처: '솔리오' },
    // 웹에서도 지워진 판단의 지움 표시
    { id: 'gone-everywhere', status: '', decidedAt: '2026-12-01T09:00:00.000Z', 제목: '모두 지움', 출처: '솔리오' },
    // 이 앱이 모르는 꼴의 솔리오 줄도 지우지 않는다
    { id: 'a.b', status: '보류', decidedAt: '2026-12-01T09:00:00.000Z', 제목: '옛 번호', 출처: '솔리오' },
  ] });
  const 서버 = [
    { id: 'cleared-on-pc', status: '안 함', decidedAt: '2026-12-01T09:00:00.000Z' },
    { id: 'redecided-on-web', status: '승인', decidedAt: '2026-12-02T09:00:00.000Z' },
  ];
  동기.판단쓰기(방, 서버, new Date('2026-12-02T10:00:00.000Z'));
  const 줄 = Object.fromEntries(동기.판단읽기(방).판단.map((d) => [d.id, [d.status, d.출처]]));
  assert.deepEqual(줄, { 'cleared-on-pc': ['', '솔리오'], 'redecided-on-web': ['승인', '워크스페이스'], 'a.b': ['보류', '솔리오'] });
  assert.deepEqual([...동기.안함아이디들(방)], [], '지움 표시는 「안 함」이 아니다');
  // 다음 동기화에서도 서버가 옛 「안 함」을 그대로 주는 동안 지움 표시가 남아 이긴다. 웹에서 지우면 표시도 버린다
  동기.판단쓰기(방, 서버, new Date('2026-12-03T10:00:00.000Z'));
  assert.equal(동기.판단읽기(방).판단.find((d) => d.id === 'cleared-on-pc').status, '');
  동기.판단쓰기(방, 서버.slice(1), new Date('2026-12-04T10:00:00.000Z'));
  assert.equal(동기.판단읽기(방).판단.some((d) => d.id === 'cleared-on-pc'), false);
});

test('판단쓰기 — 읽다 막히거나 깨진 판단 파일은 그대로 두고 던지며, 공유 잠금을 지킨다', (t) => {
  const 방 = 임시방(t);
  const 파일 = path.join(방, 'workspace-decisions.json'), 잠금 = `${파일}.lock`;
  const 솔리오 = { version: 1, 받은때: null, 판단: [{ id: 'pc-only', status: '안 함', decidedAt: '2026-12-01T09:00:00.000Z', 제목: 'PC', 출처: '솔리오' }] };
  // 깨진 JSON, 꼴이 다른 JSON: 솔리오 판단을 지우지 않고 던진다
  for (const 글 of ['{"version":1,"판단":[{"id":"pc-only"', '[]', '"글"', JSON.stringify({ version: 1, 판단: '목록 아님' })]) {
    쓰기(파일, 글);
    assert.throws(() => 동기.판단쓰기(방, [{ id: 'web-1', status: '승인', decidedAt: '2026-12-02T00:00:00.000Z' }]), { code: 'DECISIONS_UNREADABLE' }, 글);
    assert.equal(fs.readFileSync(파일, 'utf8'), 글, '깨진 파일을 덮지 않는다');
    assert.equal(fs.existsSync(잠금), false, '던져도 잠금을 푼다');
  }
  // 읽기 자체가 막히면(여기서는 폴더라 EISDIR) 없는 파일로 보지 않고 던진다
  fs.rmSync(파일);
  fs.mkdirSync(파일);
  assert.throws(() => 동기.판단쓰기(방, []), { code: 'DECISIONS_UNREADABLE' });
  fs.rmSync(파일, { recursive: true });
  // 동기화도 같은 까닭으로 멈추고 판단 파일을 건드리지 않는다
  쓰기(파일, '{깨짐');
  RSI방채우기(방, { 멈춤: false });
  return (async () => {
    await assert.rejects(동기.동기화({ RSI방: 방, 지금: new Date('2026-12-02T04:00:00+09:00'), 연결: async () => ({ post: async (경로) => (경로 === '/api/logout' ? {} : { stored: true, changed: false, receivedAt: null, decisions: [] }) }) }), { code: 'DECISIONS_UNREADABLE' });
    assert.equal(fs.readFileSync(파일, 'utf8'), '{깨짐');
    쓰기(파일, 솔리오);
    // 다른 쪽(PC 앱)이 막 잡은 잠금은 기다리다 멈추고, 파일은 그대로다
    fs.writeFileSync(잠금, '다른 프로세스\n', { flag: 'wx' });
    const 시작 = Date.now();
    assert.throws(() => 동기.판단쓰기(방, [{ id: 'web-1', status: '승인', decidedAt: '2026-12-02T00:00:00.000Z' }]), { code: 'LOCKED' });
    assert.ok(Date.now() - 시작 >= 1000, '30ms씩 50번 기다린다');
    assert.equal(fs.readFileSync(잠금, 'utf8'), '다른 프로세스\n', '남의 잠금은 지우지 않는다');
    assert.deepEqual(JSON.parse(fs.readFileSync(파일, 'utf8')), 솔리오);
    // 30초 넘게 남은 잠금은 끊긴 프로세스 것이라 치우고 쓴다
    const 옛때 = new Date(Date.now() - 60000);
    fs.utimesSync(잠금, 옛때, 옛때);
    동기.판단쓰기(방, [{ id: 'web-1', status: '승인', decidedAt: '2026-12-02T00:00:00.000Z' }]);
    assert.deepEqual(동기.판단읽기(방).판단.map((d) => d.id).sort(), ['pc-only', 'web-1']);
    assert.equal(fs.existsSync(잠금), false);
    // 잠금 안에서 다시 부르면(같은 프로세스) 기다리지 않는다
    assert.equal(동기.파일잠금실행(잠금, () => 동기.파일잠금실행(잠금, () => 'ok')), 'ok');
    assert.equal(fs.existsSync(잠금), false);
  })();
});

test('CLI — --실행 없이는 원격을 부르지 않고 요약과 서버 검사 결과만 보인다', (t) => {
  const 방 = 임시방(t);
  RSI방채우기(방);
  const { spawnSync } = require('node:child_process');
  const env = { ...process.env };
  delete env.SYNK_RSI_UPLOAD_TOKEN;
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '크레딧작업', '자기개선동기.js'), '--rsi방', 방, '--조용히'], { encoding: 'utf8', env, windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^올리지 않음\(--실행 없음\)\. 서버 검사 통과\. 상태 멈춤/);
  assert.equal(fs.existsSync(path.join(방, 'workspace-decisions.json')), false);
  const 틀림 = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '크레딧작업', '자기개선동기.js'), '--모름'], { encoding: 'utf8', env, windowsHide: true });
  assert.equal(틀림.status, 2);
  // 경로가 빠진 --rsi방 뒤의 옵션을 경로로 먹지 않는다: 원격을 부르기 전에 사용 오류(2)로 멈춘다
  for (const 인자 of [['--rsi방', '--실행'], ['--실행', '--rsi방'], ['--rsi방', ''], ['--rsi방', '   '], ['위치인자'], ['--rsi방', 방, '남는것']]) {
    const r2 = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '크레딧작업', '자기개선동기.js'), ...인자], { encoding: 'utf8', env, windowsHide: true });
    assert.equal(r2.status, 2, JSON.stringify(인자));
    assert.match(r2.stderr, /쓰는 법/);
  }
  assert.equal(fs.existsSync(path.join(방, 'workspace-decisions.json')), false);
  assert.deepEqual(동기.인자읽기(['--조용히', '--rsi방', '--실행이라는 폴더']), { 오류: '--rsi방 뒤에 RSI 방 경로를 주세요.' });
  assert.deepEqual(동기.인자읽기(['--rsi방', '방-이름', '--실행', '--조용히']), { 실행: true, 조용히: true, RSI방: '방-이름' });
  assert.deepEqual(동기.인자읽기([]), { 실행: false, 조용히: false, RSI방: null });
});

test('CLI 토큰저장 — 표준 입력의 첫 줄을 { origin, token }으로 보관소에 두고, 토큰을 화면에 찍지 않으며, 틀린 꼴과 주소는 저장하지 않는다', async (t) => {
  const 찍힘 = [];
  const 원래 = { log: console.log, error: console.error };
  console.log = (...x) => 찍힘.push(x.join(' '));
  console.error = (...x) => 찍힘.push(x.join(' '));
  t.after(() => { console.log = 원래.log; console.error = 원래.error; });
  const 저장 = [];
  const 도구 = (입력, env = {}) => ({ 표준입력읽기: async () => 입력, 자격쓰기: (값) => 저장.push(JSON.parse(값)), 대화형: () => { throw new Error('대화형을 부르면 안 된다'); }, env });
  assert.equal(await 동기.main(['토큰저장', '--표준입력'], 도구(`﻿${시험토큰}\r\n둘째 줄\n`)), 0);
  assert.deepEqual(저장, [{ origin: 'https://workspace.synk.im', token: 시험토큰 }]);
  assert.equal(await 동기.main(['토큰저장', '--주소', 'https://workspace.example.test/', '--표준입력'], 도구(시험토큰)), 0);
  assert.deepEqual(저장.at(-1), { origin: 'https://workspace.example.test', token: 시험토큰 });
  assert.equal(await 동기.main(['토큰저장', '--표준입력'], 도구(시험토큰, { SYNK_WORKSPACE_ORIGIN: 'http://127.0.0.1:9' })), 0);
  assert.equal(저장.at(-1).origin, 'http://127.0.0.1:9');
  // 틀린 꼴 · 빈 입력 · 틀린 주소는 저장하지 않고 2로 끝난다
  const 앞 = 저장.length;
  for (const 입력 of ['', 'short', `${시험토큰.slice(0, 20)} ${시험토큰.slice(20)}`, '한글토큰'.repeat(10)])
    assert.equal(await 동기.main(['토큰저장', '--표준입력'], 도구(입력)), 2, 입력);
  assert.equal(await 동기.main(['토큰저장', '--주소', 'http://workspace.synk.im', '--표준입력'], 도구(시험토큰)), 2);
  assert.equal(저장.length, 앞);
  // --표준입력이 없으면 화면에 보이지 않는 입력 창(대화형)을 부른다
  let 대화형주소 = null;
  assert.equal(await 동기.main(['토큰저장'], { 대화형: (출처) => { 대화형주소 = 출처; }, env: {} }), 0);
  assert.equal(대화형주소, 'https://workspace.synk.im');
  assert.equal(await 동기.main(['토큰저장'], { 대화형: () => { throw Object.assign(new Error('토큰 꼴이 맞지 않아 저장하지 않았어요.'), { code: 'USAGE' }); }, env: {} }), 2);
  assert.ok(찍힘.some((줄) => 줄.includes('SYNK/RSI/workspace-upload-token')), '어디에 저장했는지 알린다');
  assert.equal(찍힘.some((줄) => 줄.includes(시험토큰) || 줄.includes(시험토큰.slice(0, 20))), false, '토큰은 어떤 출력에도 없다');
  // 인자 읽기: 토큰저장의 옵션은 --주소와 --표준입력뿐이고, 잘못 붙여 넣은 토큰은 되풀이하지 않는다
  assert.deepEqual(동기.인자읽기(['토큰저장', '--표준입력', '--주소', 'https://workspace.example.test']), { 명령: '토큰저장', 주소: 'https://workspace.example.test', 표준입력: true });
  assert.deepEqual(동기.인자읽기(['토큰저장']), { 명령: '토큰저장', 주소: null, 표준입력: false });
  for (const 인자 of [['토큰저장', '--주소'], ['토큰저장', '--주소', '--표준입력'], ['토큰저장', '--실행'], ['토큰저장', 시험토큰], ['--실행', '토큰저장']]) {
    const 결과 = 동기.인자읽기(인자);
    assert.equal(typeof 결과.오류, 'string', JSON.stringify(인자));
    assert.equal(결과.오류.includes(시험토큰), false);
  }
  const { spawnSync } = require('node:child_process');
  const 도구경로 = path.join(__dirname, '..', 'tools', '크레딧작업', '자기개선동기.js');
  const env = { ...process.env };
  delete env.SYNK_RSI_UPLOAD_TOKEN;
  // 실제 실행: 틀린 꼴 · 위치 인자로 준 토큰은 보관소에 닿기 전에 2로 멈추고 토큰을 찍지 않는다
  for (const [인자, 입력] of [[['토큰저장', '--표준입력'], 'short\n'], [['토큰저장', 시험토큰], ''], [['토큰저장', '--주소', 'http://evil.example', '--표준입력'], `${시험토큰}\n`], [[시험토큰], '']]) {
    const r = spawnSync(process.execPath, [도구경로, ...인자], { input: 입력, encoding: 'utf8', env, windowsHide: true });
    assert.equal(r.status, 2, JSON.stringify(인자.map((a) => (a === 시험토큰 ? '<token>' : a))));
    assert.equal(`${r.stdout}${r.stderr}`.includes(시험토큰), false);
    assert.match(r.stderr, /쓰는 법|토큰 꼴/);
  }
});

test('제안 id — 객체 열쇠 이름이나 키처럼 보이는 id는 쓰지 않고 해시로 만들며, 실행이 이어 쓴 계기판 id는 한 카드로 합친다', async (t) => {
  const 해시 = (영역, 제목) => crypto.createHash('sha256').update(`${영역}:${제목}`).digest('hex').slice(0, 16);
  for (const id of ['__proto__', 'constructor', 'prototype', 'sk-ant-' + 'api03-ABCDEFGHIJKLMNOPQRST', 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ12', 'AKIAABCDEFGHIJKLMNOP', 'xoxb-1234567890-abcdef', 'a.b.c.d', 'abc'])
    assert.equal(동기.제안아이디({ id, 영역: '관문', 제목: '관문 완화' }), 해시('관문', '관문 완화'), id);
  assert.equal(동기.제안아이디({ id: 'run-202612020340-1', 제목: '아무거나' }), 'run-202612020340-1');
  // 사후가 계기판 제안의 id와 영역을 이어 쓴 실행 제안은 계기판 카드와 하나다
  const 방 = 임시방(t);
  RSI방채우기(방, { 멈춤: false });
  const 지침id = 해시('지침', 'docs/AI_운영원칙.md 분할 및 압축');
  쓰기(path.join(방, 'runs', '202612020340-abcdef', '기록.json'), {
    version: 1, 종류: 'doc-diet', 시작: '2026-12-02T03:40:00+09:00', 상태: '수정안함',
    제안들: [{ id: 지침id, 영역: '지침', 제목: 'docs/AI_운영원칙.md 분할 및 압축', 이득: '', 근거: '', 질문: '' }, { id: '__proto__', 제목: '키 같은 id', 이득: '', 근거: '', 질문: '' }],
  });
  const 판 = 동기.스냅샷묶기({ RSI방: 방, 지금: new Date('2026-12-02T04:00:00+09:00') });
  assert.equal(await 동기.검증(판), true);
  assert.equal(판.proposals.filter((p) => p.id === 지침id).length, 1);
  assert.equal(판.proposals.find((p) => p.title === '키 같은 id').id, 해시('제안', '키 같은 id'));
});

test('주입한 env의 RSI 방을 쓰고(카본 G4), 모르는 인자는 짧은 옵션 이름만 되풀이한다(카본 G3)', async (t) => {
  const 방 = 임시방(t);
  RSI방채우기(방);
  assert.equal(동기.기본RSI방({ SYNK_RSI_DIR: 방 }), 방);
  assert.equal(동기.기본RSI방({ LOCALAPPDATA: 방 }), path.join(방, 'synk', 'rsi'));
  const 판단 = { stored: true, changed: false, receivedAt: '2026-12-01T19:00:01.000Z', decisions: [{ id: 'env-proposal', status: '보류', decidedAt: '2026-12-01T10:00:00.000Z' }] };
  // RSI방을 주지 않으면 동기화와 main 모두 넘겨받은 env의 방을 쓴다(이 PC의 LOCALAPPDATA를 건드리지 않는다)
  const r = await 동기.동기화({ 토큰: 시험토큰, fetchImpl: 가짜서버(판단).fetchImpl, env: { SYNK_RSI_DIR: 방 }, 지금: new Date('2026-12-02T04:00:00+09:00') });
  assert.equal(r.판단파일, path.join(방, 'workspace-decisions.json'));
  fs.rmSync(r.판단파일);
  const 원래 = console.log;
  console.log = () => {};
  t.after(() => { console.log = 원래; });
  assert.equal(await 동기.main(['--실행', '--조용히'], { env: { SYNK_RSI_DIR: 방, SYNK_RSI_UPLOAD_TOKEN: 시험토큰 }, fetchImpl: 가짜서버(판단).fetchImpl }), 0);
  assert.equal(동기.판단읽기(방).판단[0].id, 'env-proposal');
  // --로 시작해도 길거나 = 값이 붙은 인자(잘못 붙여 넣은 토큰)는 되풀이하지 않는다
  assert.deepEqual(동기.인자읽기(['--모름']), { 오류: '모르는 인자: --모름' });
  for (const 인자 of [`--token=${시험토큰}`, `--${시험토큰}`, '--abcdefghijklmnopqrstu'])
    assert.deepEqual(동기.인자읽기([인자]), { 오류: '모르는 인자: (가림)' }, 인자);
  assert.equal(동기.인자읽기(['토큰저장', `--token=${시험토큰}`]).오류.includes(시험토큰), false);
});
