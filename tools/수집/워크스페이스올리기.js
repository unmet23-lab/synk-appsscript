#!/usr/bin/env node
'use strict';
/**
 * 수집 자료를 워크스페이스 「수집」 칸에 올린다(2026-12-01). 서버 계약은
 * docs/마케팅/온라인마케팅지도/engagement/company/COLLECTED.md, 설계는 docs/디자인/수집자료_워크스페이스_20261201/설계.md.
 * 유호님 12-01 「수집되는 정보를 분리해서 적용해야 활용이 쉬울것같아」 · 「오픈소스 조사도 분리해서 제대로 확인하고 활용하기 편하게 바꿔」.
 *
 *   node tools/수집/워크스페이스올리기.js 오픈소스 [--날짜 YYYY-MM-DD] [--일수 30] [--보관함 <폴더>] [--실행]
 *
 * 칸의 판은 통째로 갈아 끼운다. 그래서 오늘 회차만이 아니라 지난 --일수(기본 30일) 회차가 추천한 것을 새것부터 모아 한 판으로 올린다.
 * 사람이 고르지 않은 추천이 다음 회차에 사라지지 않게 하려는 것이다. 판단(써 볼 것 · 써 봄 · 보류 · 안 씀)은 서버가 갖고,
 * 올린 답으로 받은 판단은 보관함의 워크스페이스판단.json에 적는다. 오픈소스조사.js가 그 「안 씀」을 다시 추천하지 않는다.
 *
 * 줄의 칸은 셋으로 나눈다(Fable 설계 검토 P2-5). facts는 모으기가 API로 읽은 값만, readme는 조사관 인용과 README 대조 결과,
 * take는 조사관이 쓴 것이다. 조사관이 말한 숫자 · 라이선스는 facts에 넣지 않는다. 「상업 가능」 같은 단정도 만들지 않는다.
 * --실행이 없으면 올리지 않고 줄 수와 첫 줄만 보인다. 올릴 때는 작업실 자동화 자격으로 들어가고 끝에 로그아웃한다.
 */
const fs = require('node:fs');
const path = require('node:path');
const 조사 = require('./오픈소스조사.js');

const 날꼴 = /^\d{4}-\d{2}-\d{2}$/;
const 판단파일 = '워크스페이스판단.json';
const 서울날 = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const 읽기 = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const 자름 = (s, n) => (typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n) : '');
const 한줄 = (s, n) => 자름(String(s ?? '').replace(/\s+/g, ' '), n);
const 천 = (n) => (Number.isFinite(n) ? Number(n).toLocaleString('en-US') : '');
const 웹주소 = (u) => { try { const p = new URL(String(u || '')); return ['http:', 'https:'].includes(p.protocol) && !p.username && !p.password ? p.href : ''; } catch { return ''; } };

/** 모으기가 읽은 값만 facts로 만든다. 최근 90일 올림은 마지막 올림 날짜로 센다. */
function 사실칸(c, 오늘) {
  if (!c) return [];
  const 칸 = [];
  const 넣기 = (label, value) => { const v = 한줄(value, 300); if (v) 칸.push({ label, value: v }); };
  넣기('어디', c.곳);
  if (c.곳 === 'GitHub') {
    넣기('별', 천(c.별));
    if (c.오름주) 넣기('이번 주', `+${천(c.오름주)}`);
    넣기('언어', c.언어);
  } else {
    넣기('좋아요', 천(c.좋아요));
    if (c.곳 === '허깅페이스 모델') { 넣기('내려받기', 천(c.내려받기)); 넣기('갈래', c.갈래); }
  }
  넣기('라이선스', c.라이선스 || '모름');
  if (c.올린날) {
    넣기('마지막 올림', c.올린날);
    const 날수 = Math.round((Date.parse(오늘) - Date.parse(c.올린날)) / 86400e3);
    if (Number.isFinite(날수)) 넣기('최근 90일 올림', 날수 <= 90 ? '있음' : '없음');
  }
  넣기('만든 날', c.만든날);
  if (c.보관됨) 넣기('보관됨', '예(더 고치지 않는 저장소)');
  return 칸.slice(0, 16);
}

const 드는일말 = Object.freeze({ 하: '적음', 중: '보통', 상: '많음' });

/** 조사관 의견 → readme(인용 대조)와 take(조사관이 쓴 것). 앞 의견이 먼저다. */
function 의견칸(의견들) {
  const 인용 = 의견들.find((o) => o.evidence?.quote && 웹주소(o.evidence?.url));
  const readme = 인용 ? { quote: 자름(인용.evidence.quote, 600), url: 웹주소(인용.evidence.url), matched: 인용.evidence.확인 === true } : null;
  const 첫 = 의견들[0] || {};
  // 조사관이 말한 라이선스 판단(「상업 이용 가능」 같은 말)은 싣지 않는다 — 라이선스는 facts의 API 값만 보인다(Fable P2-5)
  const 걸림 = [...new Set(의견들.flatMap((o) => o.risks || []))].join(' · ');
  return {
    readme,
    take: {
      where: 자름(첫.where, 600), how: 자름(첫.how, 600), gain: 자름(첫.gain, 600),
      // 화면은 「드는 일」 이름 칸 옆에 이 값만 보인다 — 이름을 값에 다시 붙이지 않는다(Fable collected-screen F4)
      // 상속된 이름(__proto__ · constructor)은 값이 아니다 — 제 키만 읽는다(GPT collected-backend-p2 GA1)
      cost: Object.hasOwn(드는일말, String(첫.effort)) ? 드는일말[String(첫.effort)] : '',
      risk: 자름(걸림, 600),
    },
  };
}

/** 보관함의 지난 회차들(새것부터)에서 칸의 판을 짓는다. → { rows, 회차들 } */
function 오픈소스판(보관함, { 오늘 = 서울날(), 일수 = 30, 한도 = 200 } = {}) {
  const 끝 = Date.parse(오늘) - 일수 * 86400e3;
  let 날들 = [];
  try { 날들 = fs.readdirSync(보관함).filter((n) => 날꼴.test(n) && n <= 오늘 && Date.parse(n) >= 끝).sort().reverse(); } catch { /* 보관함 없음 */ }
  const 본것 = 읽기(path.join(보관함, '본것.json')) || {};
  const 이름 = Object.fromEntries(Object.entries(조사.조사관들).map(([k, v]) => [k, v.이름]));
  const rows = [], 본 = new Set(), 회차들 = [];
  for (const 날 of 날들) {
    const 합침 = 읽기(path.join(보관함, 날, '합침.json'));
    const 후보 = 읽기(path.join(보관함, 날, '후보.json'));
    if (!합침 || !Array.isArray(합침.fit)) continue;
    회차들.push(날);
    const 맵 = new Map((후보?.후보 || []).map((c) => [c.id, c]));
    for (const f of 합침.fit) {
      if (본.has(f.id) || rows.length >= 한도) continue;
      const c = 맵.get(f.id);
      const url = 웹주소(c?.주소);
      if (!c || !url) continue;
      본.add(f.id);
      const { readme, take } = 의견칸(f.의견 || []);
      rows.push({
        id: 자름(f.id, 200), title: 한줄(c.이름 || f.id, 200), url, source: 한줄(c.곳, 80),
        collectedAt: 날, firstSeenAt: 날꼴.test(본것[f.id]?.처음 || '') && 본것[f.id].처음 <= 날 ? 본것[f.id].처음 : 날,
        facts: 사실칸(c, 날), readme, take,
        reviewers: [...new Set((f.의견 || []).map((o) => 이름[o.누가] || o.누가))].map((x) => 한줄(x, 24)).filter(Boolean).slice(0, 4),
        localPath: 자름(path.join(보관함, 날, '보고.md'), 260),
      });
    }
  }
  return { rows, 회차들 };
}

/** 칸 하나를 올린다. 연결은 시험이 바꿔 끼운다. 돌려주는 값: 서버 답 { stored, changed, decisions } */
async function 올리기(칸, rows, { 연결, generatedAt = new Date().toISOString() } = {}) {
  const connect = 연결 || require('../작업실예약.js').connect;
  const 직접 = !연결 && !process.env.SYNK_WORKSPACE_SESSION;
  const ws = await connect({});
  try {
    return await ws.post(`/api/collected/${칸}/snapshot`, { version: 1, generatedAt, rows });
  } finally {
    if (직접) { try { await ws.post('/api/logout', {}); } catch { /* 세션은 서버 기한에 끝난다 */ } }
  }
}

/* ── 공유 잠금: SQLite BEGIN IMMEDIATE(Fable 5.2 설계 검토 · GPT r3 GA2 · GA10) ──
 * 잠금 파일을 wx로 만들고 묵으면 지우는 방식은 지운 직후 두 실행이 함께 잡을 수 있어 버렸다. 대신 OS 파일 잠금을 쓰는 SQLite의
 * BEGIN IMMEDIATE로 배타 구간을 연다. 불변식: (1) 읽기만 하는 접근도 BEGIN IMMEDIATE로 들어간다. (2) 저널은 기본(DELETE) 그대로, WAL을 켜지 않는다.
 * (3) 잠금 안의 일은 동기이고 await하지 않는다. (4) 연결은 부를 때마다 열고 finally에서 닫는다(Windows 임시 폴더 삭제 · 핸들 정리).
 * 잡지 못하면(5초 넘게 바쁨) code=ELOCKED로 던진다. 일(db) → 값 */
function 잠금안에서(db파일, 일) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(db파일), { recursive: true });
  const db = new DatabaseSync(db파일);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('BEGIN IMMEDIATE');
    try {
      const 값 = 일(db);
      if (값 && typeof 값.then === 'function') throw new Error('잠금 안의 일은 동기여야 한다');
      db.exec('COMMIT');
      return 값;
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* 닫을 때 되돌려진다 */ }
      throw e;
    }
  } catch (e) {
    if (e?.errcode === 5) throw Object.assign(new Error(`잠금을 잡지 못했다: ${db파일}`), { code: 'ELOCKED' });
    throw e;
  } finally {
    db.close();
  }
}
const 판단잠금파일 = '워크스페이스판단.잠금.sqlite';
/** 없으면(ENOENT) null, 깨진 JSON · EPERM 등은 삼키지 않고 던진다(Fable P3: 제외 목록이 조용히 비어 전부 올라가는 사고를 막는다) */
function 엄격읽기(f) {
  let 글;
  try { 글 = fs.readFileSync(f, 'utf8'); } catch (e) { if (e?.code === 'ENOENT') return null; throw e; }
  return JSON.parse(글);
}

/** 워크스페이스판단.json을 고친다. 공유 잠금(워크스페이스판단.잠금.sqlite의 BEGIN IMMEDIATE) 안에서 최신 파일을 엄격히 다시 읽어
 *  고칠 칸만 바꾸고(다른 칸 · 다른 필드는 그대로), 임시 파일에 쓴 뒤 이름을 바꿔 원자로 저장한다(GJ1 · GA2 · GA10).
 *  고치기(앞) → 새 전체 객체 또는 null(쓰지 않음). 깨진 파일은 고치지 않고 던진다 */
function 판단파일고치기(보관함, 고치기) {
  const 파일 = path.join(보관함, 판단파일);
  return 잠금안에서(path.join(보관함, 판단잠금파일), () => {
    const 앞 = 엄격읽기(파일);
    const 새것 = 고치기(앞 && typeof 앞 === 'object' && !Array.isArray(앞) ? 앞 : {});
    if (!새것) return 파일;
    const 임시 = `${파일}.${process.pid}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.tmp`;
    try {
      fs.writeFileSync(임시, JSON.stringify(새것, null, 1));
      fs.renameSync(임시, 파일);
    } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 이미 없음 */ } throw e; }
    return 파일;
  });
}
const 시각값 = (v) => (typeof v === 'string' ? Date.parse(v) : NaN);
const 유효시각 = (v) => Number.isFinite(시각값(v));
/** 유효한 ISO 시각들 가운데 가장 늦은 것(없으면 null) */
function 최대시각(...값들) {
  let 답 = null, 답Ms = -Infinity;
  for (const v of 값들) { const ms = 시각값(v); if (Number.isFinite(ms) && ms > 답Ms) { 답 = v; 답Ms = ms; } }
  return 답;
}
const 칸of = (앞, 칸) => (앞[칸] && typeof 앞[칸] === 'object' && !Array.isArray(앞[칸]) ? 앞[칸] : {});
const 판단꼴 = (decisions) => (decisions || []).map((d) => ({ id: String(d.id), status: String(d.status) }));

/** 받은 판단을 보관함에 적는다. 오픈소스조사.js가 「안 씀」을 다시 추천하지 않는 데 쓴다.
 *  같은 칸에 적어 둔 제외 목록(삭제 · 안씀목록 · exclusionsSeq · 제외받은때)은 일절 건드리지 않는다. 안씀목록은 서버가 준 원본만 담는다(GPT r3 GA3).
 *  디자인 칸 시점 규칙(Fable 2.3절): 판단보낸때는 그 판단을 받은 요청 직전 시각(옵션.요청시각, 없으면 지금), 판단번호는 그 응답의 exclusionsSeq.
 *   - 번호가 있고 적힌 제외 번호가 더 크면 버린다. 같은 번호면 더 옛 요청의 판단은 버린다.
 *   - 번호가 없는(구버전) 판단은 적힌 제외 목록이 있으면 요청이 목록을 받은 때보다 엄격히 뒤일 때만, 그리고 적힌 판단보다 옛 요청이 아닐 때만 적는다.
 *  다른 칸은 시각이 거꾸로 가지 않을 때만 받은때 · 판단을 적는다. */
function 판단쓰기(보관함, 칸, decisions, 지금 = new Date().toISOString(), 옵션 = {}) {
  const 판단 = 판단꼴(decisions);
  if (typeof 지금 !== 'string' || !지금) 지금 = new Date().toISOString();
  if (칸 !== 'design') {
    return 판단파일고치기(보관함, (앞) => {
      const 옛칸 = 칸of(앞, 칸);
      const 지금Ms = 시각값(지금), 옛판단Ms = 시각값(옛칸.받은때);
      if (Number.isFinite(지금Ms) && Number.isFinite(옛판단Ms) && 지금Ms < 옛판단Ms) return null;
      return { ...앞, [칸]: { ...옛칸, 받은때: 지금, 판단 } };
    });
  }
  const 요청시각 = typeof 옵션?.요청시각 === 'string' && 옵션.요청시각 ? 옵션.요청시각 : 지금;
  const 요청Ms = 시각값(요청시각);
  const 번호 = Number.isSafeInteger(옵션?.exclusionsSeq) ? 옵션.exclusionsSeq : null;
  return 판단파일고치기(보관함, (앞) => {
    const 옛칸 = 칸of(앞, 'design');
    const 옛번호 = Number.isSafeInteger(옛칸.exclusionsSeq) ? 옛칸.exclusionsSeq : null;
    const 옛판단Ms = 시각값(옛칸.판단보낸때 || 옛칸.받은때);
    const 옛요청 = Number.isFinite(옛판단Ms) && !(요청Ms >= 옛판단Ms);
    if (번호 !== null) {
      if (옛번호 !== null && 옛번호 > 번호) return null;
      if ((옛번호 === null || 옛번호 === 번호) && 옛요청) return null;
    } else {
      if (옛번호 !== null && !(요청Ms > 시각값(옛칸.제외받은때))) return null;
      if (옛요청) return null;
    }
    return { ...앞, design: { ...옛칸, 판단, 받은때: 지금, 판단보낸때: 요청시각, 판단번호: 번호 } };
  });
}

/* ── 디자인 참고 칸: 선조회 → 사전 필터링 → expectedExclusionsSeq 낙관적 잠금 올리기(2026-12-08) ──
 * 정본: docs/설계_솔리오_디자인부_공동템플릿_20261208.md 9절. 워크스페이스에서 삭제(재수집 차단)하거나 「안 씀」으로 고른 출처를
 * 바로 다음 회차부터 올리지 않는다. 서버는 날짜로 자르지 않은 전체 목록과 번호를 주고, 번호가 그사이 바뀌면 판을 받지 않고 409로 최신 목록을 준다. */
const 제외번호충돌 = 'SYNK_COLLECTED_EXCLUSIONS_STALE';
const 디자인재시도 = 3;
const 아이디들 = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x))] : null);
/** 서버 답(선조회 200 · 판 올리기 409 · 200)에서 제외 목록을 꺼낸다. 꼴이 틀리면 null */
function 제외목록꼴(data) {
  const 삭제 = 아이디들(data?.deletedSourceIds), 안씀목록 = 아이디들(data?.skippedSourceIds), 번호 = data?.exclusionsSeq;
  return 삭제 && 안씀목록 && Number.isSafeInteger(번호) && 번호 >= 0 ? { deletedSourceIds: 삭제, skippedSourceIds: 안씀목록, exclusionsSeq: 번호 } : null;
}
/** 선조회: 같은 자동화 세션으로 GET /api/collected/design/exclusions. 구버전 서버(404)만 null(로컬 목록으로 대신), 그 밖의 오류는 던진다(안전 중단). */
async function 제외목록읽기(ws) {
  let data;
  try { data = await ws.get('/api/collected/design/exclusions'); }
  catch (e) { if (e && e.status === 404) return null; throw e; }
  const 꼴 = 제외목록꼴(data);
  if (!꼴) throw Object.assign(new Error('디자인 참고 제외 목록 답의 꼴이 틀렸다'), { code: 'EXCLUSIONS_SHAPE' });
  return 꼴;
}
/**
 * 디자인 칸에 서버 응답 하나(선조회 · 409의 목록만, 또는 판 올리기 성공 응답의 목록 + 판단)를 잠금 한 번으로 적는다(Fable 2.3절 표 · GPT r3 GA3 · GA8).
 *  목록: 제외목록꼴 결과 또는 null(구버전 서버), decisions: 받은 판단 배열 또는 null(목록만), 요청시각: 그 판단을 받은 POST 바로 앞 시각,
 *  응답시각: 적는 시각. 주지 않으면(운영 길) 판단파일고치기 잠금을 얻은 바로 그 안(선형화 시점)에서 찍는다. 잠금을 기다리는 사이
 *  시작한 옛 POST의 요청시각이 이 시각을 넘지 못하게 하려는 것이다(GPT r4 GA4 · GA6). 시험이 준 유효한 시각은 그대로 쓴다.
 *   1. 새 번호 < 적힌 번호: 아무것도 쓰지 않는다.
 *   2. 같은 번호: 목록을 다시 적고 제외받은때는 뒤로 가지 않는다. 판단은 적힌 판단보다 옛 요청이 아닐 때만 적는다.
 *   3. 더 큰 번호(또는 적힌 번호 없음): 목록을 바꾸고 제외받은때는 적힌 어떤 시각보다도 앞서지 않는다. 판단이 왔으면 통째로 바꾸고,
 *      목록만 왔으면 적힌 판단은 그대로 둔다(제외받은때가 그 판단보다 뒤라 옛 판단이 새 목록을 이기지 못한다).
 *   4. 구버전 응답(목록 없음): 목록은 그대로 둔다. 적힌 목록이 있으면 요청이 목록을 받은 때보다 엄격히 뒤일 때만 판단을 적는다.
 *  → 판단 파일 경로 또는 null(쓸 것이 없음)
 */
function 디자인응답쓰기(보관함, { 목록 = null, decisions = null, 요청시각, 응답시각: 준시각 } = {}) {
  const 판단 = Array.isArray(decisions) ? 판단꼴(decisions) : null;
  if (!목록 && !판단) return null;
  let 씀 = false;
  const 파일 = 판단파일고치기(보관함, (앞) => {
    // 선형화 시점: 잠금을 얻은 뒤에 시각을 찍는다(r4 GA4 · GA6)
    const 응답시각 = 유효시각(준시각) ? 준시각 : new Date().toISOString();
    const 요청 = 유효시각(요청시각) ? 요청시각 : 응답시각;
    const 요청Ms = 시각값(요청);
    const 옛 = 칸of(앞, 'design');
    const 옛번호 = Number.isSafeInteger(옛.exclusionsSeq) ? 옛.exclusionsSeq : null;
    const 옛판단Ms = 시각값(옛.판단보낸때 || 옛.받은때);
    const 판단안밀림 = !Number.isFinite(옛판단Ms) || 요청Ms >= 옛판단Ms;
    let 새;
    if (목록) {
      const 번호 = 목록.exclusionsSeq;
      if (옛번호 !== null && 번호 < 옛번호) return null;
      const 목록칸 = { 삭제: [...목록.deletedSourceIds], 안씀목록: [...목록.skippedSourceIds], exclusionsSeq: 번호 };
      if (옛번호 !== null && 번호 === 옛번호) {
        새 = { ...옛, ...목록칸, 제외받은때: 최대시각(응답시각, 옛.제외받은때) };
        if (판단 && 판단안밀림) Object.assign(새, { 판단, 받은때: 응답시각, 판단보낸때: 요청, 판단번호: 번호 });
      } else {
        새 = { ...옛, ...목록칸, 제외받은때: 최대시각(응답시각, 옛.제외받은때, 옛.판단보낸때, 옛.받은때) };
        if (판단) Object.assign(새, { 판단, 받은때: 응답시각, 판단보낸때: 요청, 판단번호: 번호 });
      }
    } else {
      if (옛번호 !== null && !(요청Ms > 시각값(옛.제외받은때))) return null;
      if (!판단안밀림) return null;
      새 = { ...옛, 판단, 받은때: 응답시각, 판단보낸때: 요청, 판단번호: null };
    }
    씀 = true;
    return { ...앞, design: 새 };
  });
  return 씀 ? 파일 : null;
}
/** 서버가 준 전체 제외 목록만 적는다(선조회 · 409). 번호는 줄지 않고 제외받은때는 뒤로 가지 않는다(GJ1 · GA3).
 *  지금을 주지 않으면 제외받은때는 잠금 안에서 실제로 적는 시각이다(r4 GA4 · GA6) */
function 제외목록쓰기(보관함, 목록, 지금) {
  return 디자인응답쓰기(보관함, { 목록, 응답시각: 지금 });
}
/** 보관함 쓰기는 서버 저장의 부산물이다. 실패(EPERM · 디스크 가득 · 깨진 파일 등)해도 경고만 남기고 업로드 결과를 지킨다(GJ3) */
function 디자인응답남기기(보관함, 응답) {
  if (!보관함 || (!응답?.목록 && !Array.isArray(응답?.decisions))) return;
  try { 디자인응답쓰기(보관함, 응답); }
  catch (e) { console.warn(`디자인 참고: 보관함 제외 목록 · 판단을 적지 못했다(서버 결과는 그대로) — ${e?.code || ''} ${e?.message || e}`.trim()); }
}
/** 디자인 칸 한 객체에서 올리지 않을 출처를 계산한다(순수 함수 · GPT r3 GA4).
 *  서버 목록(안씀목록 + 번호)이 적혀 있으면 그 목록을 쓰고, 그 목록보다 확실히 뒤에 보낸 구버전 판단이 있을 때만 판단의 「안 씀」으로 대신한다.
 *  목록이 없으면 삭제와 판단의 「안 씀」. */
function 디자인제외계산(칸 = {}) {
  const 삭제 = 아이디들(칸?.삭제) || [];
  const 판단안씀 = (Array.isArray(칸?.판단) ? 칸.판단 : []).filter((d) => d && d.status === '안 씀' && typeof d.id === 'string' && d.id).map((d) => d.id);
  if (!Array.isArray(칸?.안씀목록) || !Number.isSafeInteger(칸?.exclusionsSeq)) return new Set([...삭제, ...판단안씀]);
  const 판단시각 = 시각값(칸.판단보낸때 || 칸.받은때);
  const 제외시각 = 시각값(칸.제외받은때);
  const 구버전판단이확실히새것 = !Number.isSafeInteger(칸.판단번호) && Number.isFinite(판단시각) && Number.isFinite(제외시각) && 판단시각 > 제외시각;
  return new Set([...삭제, ...(구버전판단이확실히새것 ? 판단안씀 : (아이디들(칸.안씀목록) || []))]);
}
/** 디자인 참고에서 올리지 않을 출처. 서버 목록이 있으면 그것만(복원 · 안 씀 해제가 바로 풀린다), 없으면(404 대체 길) 보관함 파일을
 *  딱 한 번 엄격히 읽어 디자인제외계산에 넘긴다. 파일이 깨졌으면 빈 목록으로 조용히 통과하지 않고 던진다(Fable P3).
 *  404 대체 길의 읽기도 판단 잠금(워크스페이스판단.잠금.sqlite의 BEGIN IMMEDIATE) 안에서 한다(r5 GA5 · GA7). 그래서 다른 회차가 잠금 안에서
 *  제외받은때를 찍고 파일을 바꿔 끼우는 사이에는 옛 목록을 읽지 못하고 기다렸다가 새 목록을 읽는다. 보관함 폴더가 아직 없으면 잠금 파일을 만들지 않고 빈 목록이다 */
function 디자인제외(보관함, 목록 = null) {
  if (목록) return new Set([...목록.deletedSourceIds, ...목록.skippedSourceIds]);
  if (!보관함 || !fs.existsSync(보관함)) return new Set();
  return 잠금안에서(path.join(보관함, 판단잠금파일), () => {
    const 전체 = 엄격읽기(path.join(보관함, 판단파일));
    return 디자인제외계산(전체 && typeof 전체 === 'object' && !Array.isArray(전체) ? 칸of(전체, 'design') : {});
  });
}
/** 두 ISO 시각 가운데 이른 것(유효한 것만, 둘 다 아니면 뒤의 값) */
function 이른시각(a, b) {
  if (!유효시각(a)) return b;
  if (!유효시각(b)) return a;
  return 시각값(a) <= 시각값(b) ? a : b;
}
/** 디자인 참고 판 올리기. 짓기(제외 Set) → rows 또는 Promise<rows>(판을 지을 때마다 솔리오 세션을 다시 볼 수 있게 기다린다).
 *  generatedAt은 처음 정한 값을 재시도에서도 그대로 쓴다.
 *  409 번호 충돌이면 최신 목록으로 다시 걸러 최대 3번 다시 보낸다. 다 충돌하면 올리지 않은 채 던진다.
 *  POST마다 바로 앞에서 요청시각을 찍고, 성공 응답의 목록과 판단은 디자인응답쓰기 한 번(잠금 한 번)으로 보관함에 적는다(GA3 · GA8).
 *  404 대체 길(목록 없음)에서는 보관함 목록을 읽기 바로 앞에서 목록읽기시각을 찍고, 구버전 응답의 판단 기준 시각(기준시각)은 목록읽기시각과
 *  요청시각 중 이른 쪽이다(r5 GA5 · GA7). 그 목록을 읽은 뒤 다른 회차가 저장한 목록(제외받은때 ≥ 목록읽기시각)을 이 판단이 이기지 못한다.
 *  돌려주는 값: 서버 답 + { rows(올린 줄), 재시도, 제외, 받은때(POST 응답을 받은 바로 그 시각 · r5 GA1), 보낸때(요청 직전 시각), 기준시각 } */
async function 디자인올리기(짓기, { 연결, 보관함, generatedAt = new Date().toISOString(), 재시도 = 디자인재시도 } = {}) {
  const connect = 연결 || require('../작업실예약.js').connect;
  const 직접 = !연결 && !process.env.SYNK_WORKSPACE_SESSION;
  const ws = await connect({});
  try {
    let 목록 = await 제외목록읽기(ws);
    디자인응답남기기(보관함, { 목록 });
    // 404 대체 길: 보관함 목록을 읽기 바로 앞 시각(r5 GA5 · GA7)
    let 목록읽기시각 = 목록 ? null : new Date().toISOString();
    let rows = await 짓기(디자인제외(보관함, 목록));
    for (let 번 = 0; ; 번 += 1) {
      const body = { version: 1, generatedAt, rows, ...(목록 ? { expectedExclusionsSeq: 목록.exclusionsSeq } : {}) };
      const 요청시각 = new Date().toISOString();
      let 답;
      try {
        답 = await ws.post('/api/collected/design/snapshot', body);
      } catch (e) {
        const 최신 = e && e.status === 409 && e.data?.code === 제외번호충돌 ? 제외목록꼴(e.data) : null;
        if (!최신) throw e;
        if (번 >= 재시도) throw Object.assign(new Error(`디자인 참고 제외 목록이 계속 바뀌어 ${재시도}번 다시 보내도 올리지 못했다`), { code: 'EXCLUSIONS_STALE', status: 409 });
        목록 = 최신;
        목록읽기시각 = null;
        디자인응답남기기(보관함, { 목록 });
        rows = await 짓기(디자인제외(보관함, 목록));
        continue;
      }
      // 응답을 받은 바로 그 시각(저장 잠금을 기다리기 전 · r5 GA1)
      const 받은때 = new Date().toISOString();
      const 새목록 = 제외목록꼴(답);
      // 구버전 응답(목록 없음)의 판단은 404 대체 길이면 목록을 읽은 시각과 요청시각 중 이른 쪽을 기준으로 적는다(r5 GA5 · GA7)
      const 기준시각 = !새목록 && !목록 && 목록읽기시각 ? 이른시각(목록읽기시각, 요청시각) : 요청시각;
      // 응답시각은 넘기지 않는다: 디자인응답쓰기가 잠금 안에서 찍는다(r4 GA4 · GA6)
      디자인응답남기기(보관함, { 목록: 새목록, decisions: Array.isArray(답?.decisions) ? 답.decisions : null, 요청시각: 기준시각 });
      return { ...답, rows, 재시도: 번, 제외: 새목록 || 목록, 받은때, 보낸때: 요청시각, 기준시각 };
    }
  } finally {
    if (직접) { try { await ws.post('/api/logout', {}); } catch { /* 세션은 서버 기한에 끝난다 */ } }
  }
}

/** 보관함에 적힌 그 칸의 「안 씀」 id들 */
function 안씀(보관함, 칸 = 'opensource') {
  return new Set((읽기(path.join(보관함, 판단파일))?.[칸]?.판단 || []).filter((d) => d.status === '안 씀').map((d) => d.id));
}

async function main(argv) {
  const 값 = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const 무엇 = argv[0];
  if (무엇 !== '오픈소스') { console.error('쓰는 법: node tools/수집/워크스페이스올리기.js 오픈소스 [--날짜 YYYY-MM-DD] [--일수 30] [--보관함 <폴더>] [--실행]'); return 2; }
  const 보관함 = path.resolve(값('--보관함', 조사.기본보관함));
  const 오늘 = 값('--날짜', 서울날());
  const { rows, 회차들 } = 오픈소스판(보관함, { 오늘, 일수: Number(값('--일수', 30)) || 30 });
  if (!argv.includes('--실행')) {
    console.log(`올리지 않음(--실행 없음) · 오픈소스 줄 ${rows.length} · 회차 ${회차들.join(', ') || '없음'}`);
    if (rows[0]) console.log(JSON.stringify(rows[0], null, 1));
    return 0;
  }
  const 답 = await 올리기('opensource', rows);
  const 파일 = 판단쓰기(보관함, 'opensource', 답.decisions);
  console.log(JSON.stringify({ 칸: 'opensource', 줄: rows.length, 저장: 답.stored, 바뀜: 답.changed, 판단: (답.decisions || []).length, 판단파일: 파일 }));
  return 0;
}

if (require.main === module) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = e.code === 'NO_CREDENTIAL' ? 3 : 1; });
module.exports = { 잠금안에서, 엄격읽기, 판단파일고치기, 사실칸, 의견칸, 오픈소스판, 올리기, 판단쓰기, 안씀, 판단파일, 판단잠금파일, 제외목록읽기, 제외목록쓰기, 디자인응답쓰기, 디자인제외계산, 디자인제외, 디자인올리기, 제외목록꼴 };
