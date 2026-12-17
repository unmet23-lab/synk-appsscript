'use strict';
// 솔리오 「시스템 건강」(2026-12-02): 무인 자기 개선(RSI)의 계기판을 읽고, 그 자리에서 멈추고 다시 켜고 제안을 고르고 되돌린다.
// 자리는 %LOCALAPPDATA%\synk\rsi 하나다(SYNK_RSI_DIR로 바꿀 수 있다). 파일 꼴은 tools/시스템건강.js와 tools/크레딧작업/자기개선.js가 정한다.
// 볼 계정은 방문자 분석 · 계정 건강과 같은 목록이다(%LOCALAPPDATA%\synk\site-visits\viewers.json의 synk_user_ids). 폴더가 없거나
// 로그인 전이거나 목록에 없는 계정이면 available:false라 솔리오에 이 프로그램이 서지 않는다.
// 읽기(snapshot)는 파일만 읽는다. 외부 명령이나 셸을 띄우지 않는다. 고치기는 정해진 네 가지뿐이고, 모두 계정을 다시 확인한다.
//   setPaused  true면 꺼둠 파일을 만들고, false면 꺼둠과 멈춤.json을 지운다(1클릭 재개). 지우기는 자기개선.js와 같은 잠금
//              (멈춤.json.lock) 안에서 멈춤.json을 디스크에서 새로 읽고 한다. 되돌리기 기록 맞추기 대기(대기수동되돌림)나 진행 중인
//              수동 되돌리기(진행수동되돌림)가 남았으면 PENDING_REVERT, 멈춤.json을 읽지 못하면 STOP_UNREADABLE로 답하고 지우지 않는다.
//              새벽 회차가 그 기록으로 실행 기록을 맞춘다.
//   decide     제안마다의 결정을 workspace-decisions.json에 임시 파일을 쓴 뒤 이름 바꾸기로 저장한다. 이 파일은 워크스페이스 동기화
//              (tools/크레딧작업/자기개선동기.js 판단쓰기)도 쓰고 자기개선.js가 「안 함」 제안을 거르는 데 읽는다. 그래서 그 꼴
//              { version:1, 받은때, 판단:[{ id, status, decidedAt, 제목 }] }로 쓰고, 이 결정의 줄 하나만 바꾸며 다른 줄과 칸은 그대로 둔다.
//              읽고 합치고 쓰기는 동기화와 같은 잠금(workspace-decisions.json.lock) 안에서 한다. 지우기는 줄을 빼지 않고
//              status가 빈 글인 줄(지운 때와 출처 솔리오)을 남겨, 그보다 오래된 웹 결정이 동기화 때 되살아나지 않게 한다.
//              제안 번호도 그쪽 제안아이디와 같은 공식(sha256(영역:제목) 앞 16자리)이라 두 곳의 결정이 같은 제안을 가리킨다.
//              읽지 못한 결정 파일(TOO_LARGE · UNREADABLE)은 옮기거나 덮지 않고 거절하며, 쓸 글이 2MB를 넘어도 TOO_LARGE로 거절한다.
//              화면이 본 결정 때(expectedDecidedAt)가 잠금 안의 최신 파일과 다르면 쓰지 않고 CHANGED와 최신 판을 돌려준다.
//   refresh    시스템건강.js를 셸 없이 띄워 오늘의 앱 스냅샷(snapshots/<날>.app.json)을 잰다. 새벽 회차가 쓰는 <날>.json은
//              7일 검증의 근거라(자기개선.js 뒤스냅샷후보들) 덮지 않는다. 읽을 때는 같은 날의 두 파일 가운데 나중에 쓴 것부터 보고,
//              그 파일이 깨졌으면 같은 날의 다른 파일을 쓴다.
//   revert     실행 기록(runs/*/기록.json)에 있는 자동 반영 커밋(상태 올림 · 유지)만 자기개선.js 되돌리기 <커밋> --실행으로 되돌린다.
//              제시간(10분)에 끝나지 않으면 자기개선.js 되돌리기확인 <커밋>으로 원격 반영과 이 PC의 기록을 한 번 맞춘 뒤 답한다.
// 두 도구는 이 PC의 node.exe로 셸 없이 띄운다(사무실 일 맡기기와 같은 찾기, subscription-common.cjs candidatePaths). 설치한 platform 판은
// RunAsNode 퓨즈가 꺼져 있어(tools/package.cjs PLATFORM_FUSES) 앱 실행 파일을 Node로 쓸 수 없다. 그 판에서 node.exe가 없으면 NODE_MISSING이다.
// 포장 전 개발 판만 node.exe가 없을 때 Electron 실행 파일을 Node로 띄운다(ELECTRON_RUN_AS_NODE). 화면에 넘기는 글은
// renderer/rsi-health-model.mjs가 다시 다듬는다. 여기서는 꼴과 길이만 거르고, 경로는 저장소 안의 상대 경로만 넘긴다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { ID } = require('./site-visits.cjs');
const { defaultViewersFile } = require('./sns-health.cjs');
const { candidatePaths } = require('./subscription-common.cjs');

const SUMMARY_VERSION = 1;
const SNAPSHOT_VERSION = 2;
// 결정 파일은 서버 한도(rsi-health.mjs RSI_LIMITS.decisions 2,000건)까지 담으므로 따로 2MB까지 읽는다
const MAX = Object.freeze({ snapshot: 1024 * 1024, file: 512 * 1024, decisionsFile: 2 * 1024 * 1024 });
const LIMITS = Object.freeze({ runs: 15, runScan: 80, snapshotScan: 30, lessons: 10, trend: 14, proposals: 12, decisions: 2000, note: 300, paths: 6 });
// 되돌리기는 푸시(최대 5분)와 시험, 원격 다시 확인까지 기다린다
const TIMEOUT = Object.freeze({ refresh: 60000, revert: 600000 });
// 자기개선.js · 자기개선동기.js와 나눠 쓰는 잠금 파일. 30초 넘었고 적힌 프로세스가 살아 있지 않은 잠금만 치운다.
// 치우기는 회수 잠금(<잠금>.reclaim) 하나를 쥔 쪽만 한다. 회수 잠금이 120초 넘게 남았으면 회수하던 프로세스가 죽은 것이라 치운다
const LOCK = Object.freeze({ staleMs: 30000, waitMs: 30, tries: 50, reclaimStaleMs: 120000 });
const RUN_ID = /^\d{12}-[0-9a-f]{6}$/;
const SNAPSHOT_NAME = /^(\d{4}-\d{2}-\d{2})(\.app)?\.json$/;
const COMMIT = /^[0-9a-f]{40}$/;
// 제안 번호: 공식 번호(16자리 hex)나 안전한 열쇠(4~64자, 마침표 없음). preload.cjs와 renderer/rsi-health-model.mjs도 같은 규칙이다
const PROPOSAL_ID = /^(?:[0-9a-f]{16}|[A-Za-z0-9:_-]{4,64})$/;
// API 키 꼴(sk- · ghp_ 같은 GitHub 토큰 · AKIA · AIza · xox)로 시작하는 낱말은 번호로 받지 않는다
const SECRET_ID = /(?:^|[^A-Za-z0-9])(?:sk-|gh[pousr]_|AKIA|AIza|xox)/;
const STATUSES = Object.freeze(['승인', '보류', '안 함', '']);
const REVERTIBLE = Object.freeze(['올림', '유지']);
const COLLECT_TROUBLE = Object.freeze(['실패', '지연', '기록없음', '파일없음']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// 제어문자, 보이지 않는 글자, 글 방향을 뒤집는 글자(소스에 그 글자를 직접 쓰지 않는다)
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/;
const DAY = 864e5;

function defaultDir(env = process.env, platform = process.platform) {
  if (env.SYNK_RSI_DIR) return env.SYNK_RSI_DIR;
  if (platform !== 'win32' || !env.LOCALAPPDATA) return null;
  return path.join(env.LOCALAPPDATA, 'synk', 'rsi');
}
/** 두 도구를 찾는 자리: 운영 사본(예약이 쓰는 코드)이 먼저, 그다음 이 앱을 지은 저장소(개발 실행). 설치된 앱에는 저장소가 없어 운영 사본만 남는다 */
function defaultScripts(env = process.env, platform = process.platform) {
  const roots = [];
  if (platform === 'win32' && env.LOCALAPPDATA) roots.push(path.join(env.LOCALAPPDATA, 'synk', 'ops', 'SYNK-appsscript'));
  roots.push(path.resolve(__dirname, '..', '..'));
  return {
    health: roots.map(root => path.join(root, 'tools', '시스템건강.js')),
    improve: roots.map(root => path.join(root, 'tools', '크레딧작업', '자기개선.js')),
  };
}
/** 한국 시각의 날(YYYY-MM-DD). 새벽 회차가 스냅샷 이름에 쓰는 날과 같다 */
function kstDay(t) { return new Date(t + 9 * 3600e3).toISOString().slice(0, 10); }
/**
 * 제안의 고정 번호. 같은 제안은 스냅샷이 바뀌어도 같은 번호라 결정이 따라간다. 워크스페이스 동기화의 제안아이디
 * (tools/크레딧작업/자기개선동기.js)와 같은 공식이다: 제안에 번호 규칙(validId)을 지키는 id가 있으면 그것, 없으면 sha256(「영역:제목」)의 앞 16자리.
 * 영역이 비면 「제안」이고, 두 글 모두 빈칸을 하나로 접고 앞뒤를 자른다. 공식이 갈리면 솔리오의 「안 함」이 자기개선.js에 닿지 않는다
 */
function proposalId(area, title, given) {
  if (validId(given)) return given;
  return crypto.createHash('sha256').update(`${normText(area || '제안')}:${normText(title)}`, 'utf8').digest('hex').slice(0, 16);
}
function normText(value) { return String(value ?? '').replace(/\s+/g, ' ').trim(); }
/** 제안 번호의 규칙. 화면(preload · 모델)과 같다. 객체 꼴을 바꾸는 이름과 API 키 꼴은 받지 않는다 */
function validId(id) { return typeof id === 'string' && PROPOSAL_ID.test(id) && !FORBIDDEN_KEYS.has(id) && !SECRET_ID.test(id); }

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const obj = value => (isObject(value) ? value : {});
const str = (value, max) => (typeof value === 'string' ? value.slice(0, max) : typeof value === 'number' && Number.isFinite(value) ? String(value) : '');
const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const iso = value => (typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)) ? value : null);
const commitOf = value => (typeof value === 'string' && COMMIT.test(value) ? value : null);
const list = (value, max) => (Array.isArray(value) ? value.slice(0, max) : []);
const count = value => (Array.isArray(value) ? value.length : null);
const measured = state => (state === '측정됨' ? '측정됨' : '확인불가');
const texts = (value, max, each) => list(value, max).filter(x => typeof x === 'string' && x).map(x => x.slice(0, each));
const filled = value => Array.isArray(value) && value.length > 0;

/** 계기판 한 장 → 추이 한 줄의 숫자. 재지 못한 칸은 null이다(0으로 보이지 않는다) */
function metricsOf(s) {
  const guide = obj(s.지침), old = obj(guide.낡은곳), done = obj(s.완성도), pick = obj(s.고르심), collect = obj(s.수집), speed = obj(s.속도);
  const gate = obj(speed.관문대조), again = obj(speed.검수반복), credit = obj(speed.크레딧작업);
  return {
    비만: count(guide.비만문서),
    낡은곳: old.상태 === '측정됨' ? (num(old.물러남수) ?? 0) + (num(old.사라짐수) ?? 0) : null,
    만료: count(guide.만료문구),
    깨진길: count(guide.허용깨진길),
    첫판통과율: done.상태 === '측정됨' ? num(done.평균첫판통과율) : null,
    넘김: done.상태 === '측정됨' ? num(done.전체넘김) : null,
    적중률: pick.상태 === '측정됨' ? num(pick.전체적중률) : null,
    수집문제: collect.상태 === '측정됨' ? num(collect.문제수) : null,
    관문3배: gate.상태 === '측정됨' ? num(gate.못넘음3배이상) : null,
    재검수: again.상태 === '측정됨' ? num(again.사슬2회이상) : null,
    크레딧주의: credit.상태 === '측정됨' ? num(credit.실패수) : null,
  };
}

/** 최신 계기판 한 장을 화면이 쓰는 꼴로 옮긴다. 구역마다 아는 칸만 옮기고, 줄 내용(문서 원문)은 넘기지 않는다 */
function latestOf(file, s) {
  const guide = obj(s.지침), old = obj(guide.낡은곳), done = obj(s.완성도), pick = obj(s.고르심), collect = obj(s.수집), speed = obj(s.속도), cand = obj(s.후보);
  const gate = obj(speed.관문대조), again = obj(speed.검수반복), credit = obj(speed.크레딧작업);
  return {
    day: file.day, from: file.app ? 'app' : 'daily', at: iso(s.시각),
    // 자기개선.js가 원격(origin)을 받지 못한 채 잰 판이면 참이다. 화면은 이 판을 정상으로 말하지 않고 확인을 부탁한다
    원격미확인: s.원격미확인 === true,
    지침: {
      비만문서: list(guide.비만문서, 10).filter(isObject).map(d => ({ 경로: str(d.경로, 200), 글자: num(d.글자), 상한비율: num(d.상한비율) })).filter(d => d.경로),
      낡은곳: { 상태: measured(old.상태), 물러남수: num(old.물러남수), 사라짐수: num(old.사라짐수), 계획표수: num(old.계획표수) },
      만료수: count(guide.만료문구), 누적수: count(guide.누적문구), 깨진길수: count(guide.허용깨진길),
      중복수: Array.isArray(guide.허용중복) ? guide.허용중복.reduce((sum, x) => sum + (num(x?.중복수) ?? 0), 0) : null,
      사람차례수: num(guide.사람차례수),
    },
    완성도: {
      상태: measured(done.상태), 평균첫판통과율: num(done.평균첫판통과율), 전체넘김: num(done.전체넘김), 막기뒤넘김: num(done.막기뒤넘김),
      올릴차례: list(done.올릴차례, 5).filter(isObject).map(x => ({ 길: str(x.길, 20), 이름: str(x.이름, 80), 편수: num(x.편수) })).filter(x => x.이름),
    },
    고르심: { 상태: measured(pick.상태), 전체적중률: num(pick.전체적중률), 기다림수: num(pick.기다림수) },
    수집: {
      상태: measured(collect.상태), 켜진수: num(collect.켜진수), 문제수: num(collect.문제수),
      문제: list(collect.항목, 60).filter(x => isObject(x) && (x.읽는곳있음 === false || COLLECT_TROUBLE.includes(x.상태))).slice(0, 5)
        .map(x => ({ 이름: str(x.이름, 80), 상태: str(x.상태, 20), 경과일: num(x.경과일), 읽는곳있음: x.읽는곳있음 !== false })).filter(x => x.이름),
    },
    속도: {
      관문대조: { 상태: measured(gate.상태), 전체편수: num(gate.전체편수), 못넘음3배이상: num(gate.못넘음3배이상), 자리상위: list(gate.자리상위, 5).filter(isObject).map(x => ({ 자리: str(x.자리, 40), 수: num(x.수) })).filter(x => x.자리) },
      검수반복: { 상태: measured(again.상태), 사슬2회이상: num(again.사슬2회이상), 목록: list(again.목록, 6).filter(isObject).map(x => ({ 이름: str(x.이름, 60), 회차: num(x.회차) })).filter(x => x.이름) },
      크레딧작업: { 상태: measured(credit.상태), 실패수: num(credit.실패수), 실패목록: list(credit.실패목록, 5).filter(isObject).map(x => ({ 작업: str(x.작업, 60), 상태: str(x.상태, 20) })).filter(x => x.작업) },
    },
    자동고침: list(cand.자동고침, 5).filter(isObject).map(g => ({ 경로: str(g.경로, 200), 점수: num(g.점수), 만료: count(g.만료줄) ?? 0, 깨진길: count(g.깨진길) ?? 0, 낡은: count(g.낡은줄) ?? 0, 중복: num(g.중복수) ?? 0 })).filter(g => g.경로),
    재설계: list(cand.재설계, 5).filter(isObject).map(x => ({ 영역: str(x.영역, 40), 제목: str(x.제목, 160), 근거: str(x.근거, 200) })).filter(x => x.제목),
  };
}

/** 실행 기록 한 장. 자기개선.js의 기록들()처럼 판 1만 받는다 */
function runOf(id, v) {
  const paths = [v.경로들, v.시도경로들, v.후보경로].find(x => Array.isArray(x) && x.length) || [];
  const ideas = Array.isArray(v.제안들) ? v.제안들 : Array.isArray(v.제안) ? v.제안 : [];
  return {
    id, 종류: str(v.종류, 40), 상태: str(v.상태, 20), 시작: iso(v.시작), 끝: iso(v.끝), 판정때: iso(v.판정때),
    커밋: commitOf(v.커밋), 경로들: texts(paths, LIMITS.paths, 200),
    까닭: str(v.까닭, 240), 판정까닭: str(v.판정까닭, 240), 전: str(v.전, 200), 후: str(v.후, 200), 무엇: str(v.무엇, 200),
    // 번호는 자른 글이 아니라 원래 영역과 제목으로 낸다(동기화의 제안아이디와 같다). 제안이 번호를 달고 왔는지(explicitId)도 남기고,
    // 제목은 빈칸을 접은 뒤 160자로 자른다(titleKey와 같은 규칙). 그래서 160자를 넘어 잘린 제목도 proposalsOf가 계기판 제안과 같은 제안인지 맞춘다
    제안들: ideas.slice(0, 2).filter(isObject).filter(p => typeof p.제목 === 'string' && p.제목.trim())
      .map(p => ({ id: proposalId(typeof p.영역 === 'string' ? p.영역 : '', p.제목, p.id), explicitId: validId(p.id), 영역: str(p.영역, 40), 제목: titleKey(p.제목), 이득: str(p.이득, 200), 근거: str(p.근거, 200), 질문: str(p.질문, 160) })),
  };
}
/** 제안 제목을 견주는 꼴: 빈칸을 접고 화면에 넘기는 길이(160자)로 자른다. 계기판 제안과 실행 제안이 같은 규칙으로 견준다 */
function titleKey(title) { return normText(str(normText(title), 160)); }
function lessonOf(v) {
  return { 때: iso(v.때), 종류: str(v.종류, 40), 경로들: texts(v.경로들, LIMITS.paths, 200), 걸린기준: str(v.걸린기준, 240), 커밋: commitOf(v.커밋), 원본커밋: commitOf(v.원본커밋) };
}
function pauseOf(v) {
  const stop = obj(v);
  return {
    까닭: str(stop.까닭, 240), 때: iso(stop.때), 커밋: commitOf(stop.커밋), 되돌린커밋: commitOf(stop.되돌린커밋),
    시도: typeof stop.시도 === 'string' && RUN_ID.test(stop.시도) ? stop.시도 : null,
    // 맞출 되돌리기 기록: 새벽 회차를 기다리는 것(대기수동되돌림)과 지금 도는 수동 되돌리기(진행수동되돌림)
    대기: (Array.isArray(stop.대기수동되돌림) ? stop.대기수동되돌림.length : 0) + (Array.isArray(stop.진행수동되돌림) ? stop.진행수동되돌림.length : 0),
  };
}
/**
 * workspace-decisions.json의 결정 줄들. 두 꼴을 읽는다.
 *   { version:1, 받은때, 판단:[{ id, status, decidedAt, 제목, note? }] } 워크스페이스 동기화가 쓰는 꼴이다. 이 앱도 이 꼴로 쓴다
 *   { [id]: { status, note, decidedAt } } 처음 설계의 맵 꼴이다. 읽기만 하고, 이 앱이 쓸 때 위 꼴로 옮긴다.
 *     옮긴 줄에는 동기화의 판단읽기(자기개선동기.js)와 같이 제목 빈 글과 출처 「맵」을 붙인다
 * meta는 판단 꼴의 바깥 칸(받은때 따위)이다. 쓸 때 그대로 돌려 둔다. 줄은 앞에서 자르지 않고 모두 읽는다(덜어 내기는 쓸 때 오래된 줄부터)
 */
function decisionEntries(value) {
  if (isObject(value) && Array.isArray(value.판단)) return { meta: value, list: value.판단 };
  if (isObject(value) && !('판단' in value)) {
    const list = Object.entries(value).filter(([id, d]) => validId(id) && isObject(d))
      .map(([id, d]) => ({ id, status: d.status, decidedAt: d.decidedAt, 제목: '', 출처: '맵', ...(typeof d.note === 'string' ? { note: d.note } : {}) }));
    return { meta: null, list };
  }
  return { meta: null, list: [] };
}
/**
 * 결정 줄에서 꼴이 맞는 것만 번호별로 남긴다(같은 번호는 뒤의 줄). status가 빈 글인 줄은 지운 표시라 앞의 결정을 거둔다.
 * 프로토타입이 없는 객체라 어떤 번호도 객체의 꼴을 바꾸지 못한다
 */
function decisionsOf(value) {
  const out = Object.create(null);
  for (const d of decisionEntries(value).list) {
    if (!isObject(d) || !validId(d.id) || !STATUSES.includes(d.status)) continue;
    if (d.status === '') { delete out[d.id]; continue; }
    const note = typeof d.note === 'string' && d.note.length <= LIMITS.note && !HIDDEN.test(d.note) ? d.note : '';
    out[d.id] = { status: d.status, note, decidedAt: iso(d.decidedAt) };
  }
  return out;
}
/**
 * 화면에서 온 결정 한 건. 꼴이 틀리면 null(저장하지 않는다). note가 없으면 undefined로 두어 있던 메모를 지킨다.
 * expectedDecidedAt은 화면이 본 그 제안의 결정 때다(결정 없음은 null). 생략하면 undefined라 확인하지 않는다
 */
function decisionInput(input) {
  if (!isObject(input)) return null;
  const { id, status } = input;
  if (!validId(id) || !STATUSES.includes(status)) return null;
  let note;
  if (input.note !== undefined && input.note !== null) {
    if (typeof input.note !== 'string' || input.note.length > LIMITS.note || HIDDEN.test(input.note)) return null;
    note = input.note;
  }
  const expectedDecidedAt = seenAtInput(input.expectedDecidedAt);
  if (expectedDecidedAt === false) return null;
  return { id, status, note, ...(expectedDecidedAt !== undefined ? { expectedDecidedAt } : {}) };
}
/**
 * 되돌리기 도구의 답(JSON 한 덩이)에서 결과 · 되돌린 커밋 · 까닭만 꺼낸다. 앞 로그에 「{」가 섞여도 되게, 마지막 「}」에서
 * 뒤쪽 「{」부터 거꾸로 맞춰 보아 결과(글)를 가진 마지막 객체를 쓴다
 */
function outcomeOf(stdout) {
  const text = String(stdout || ''), to = text.lastIndexOf('}');
  for (let from = to < 0 ? -1 : text.lastIndexOf('{', to); from >= 0; from = from > 0 ? text.lastIndexOf('{', from - 1) : -1) {
    try {
      const v = JSON.parse(text.slice(from, to + 1));
      if (isObject(v) && typeof v.결과 === 'string') return { 결과: str(v.결과, 20), 커밋: commitOf(v.커밋), 이유: str(v.이유, 240) };
    } catch { /* 앞의 「{」에서 다시 해 본다 */ }
  }
  return null;
}
/**
 * 부를 때의 계정과 로그인 세대(sessionGeneration)를 잡아 두고, 일이 끝난 뒤에도 같을 때만 답을 넘긴다(main.cjs rsiHealthCall).
 * 그사이 로그아웃하거나 계정이 바뀌었거나 다시 로그인했으면 판(snapshot)과 결과(outcome)를 버리고 SIGN_IN_REQUIRED로 답한다
 */
async function sameLoginCall(getStatus, work) {
  const status = getStatus();
  if (status?.signedIn !== true || !status.account) return { ok: false, code: 'SIGN_IN_REQUIRED' };
  const held = status.account.synk_user_id, generation = status.sessionGeneration;
  const result = await work(status.account);
  const now = getStatus();
  return now?.signedIn === true && now.account?.synk_user_id === held && now.sessionGeneration === generation ? result : { ok: false, code: 'SIGN_IN_REQUIRED' };
}
/** 스크립트가 든 저장소의 뿌리(tools 폴더의 부모). 찾지 못하면 스크립트 옆이다 */
function repoOf(script) {
  let dir = path.dirname(script);
  while (path.basename(dir) !== 'tools' && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return path.basename(dir) === 'tools' ? path.dirname(dir) : path.dirname(script);
}
/** 이름 바꾸기가 백신이나 다른 읽기로 잠깐 막히면 조금 쉬었다 다시 한다(Windows) */
function pause(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* 쉬지 못해도 다시 해 본다 */ } }
/** 프로세스가 살아 있는가(자기개선.js 살아있나와 같다). 권한이 없어 묻지 못한 프로세스(EPERM)도 살아 있다 */
function pidAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error?.code === 'EPERM'; }
}
/** 잠금 파일 글에 적힌 프로세스 번호. 이 앱은 JSON({ pid, at }), 자기개선동기.js는 「pid 무작위 때」 한 줄로 적는다. 못 읽으면 null */
function lockPidOf(text) {
  if (typeof text !== 'string') return null;
  try { const v = JSON.parse(text); if (isObject(v) && Number.isSafeInteger(v.pid)) return v.pid; } catch { /* 한 줄 꼴일 수 있다 */ }
  const m = /^\s*(\d{1,10})(?:\s|$)/.exec(text);
  return m ? Number(m[1]) : null;
}
/** 화면이 본 결정 때(낙관적 잠금). 생략은 undefined(확인하지 않는다), 결정 없음은 null, 아니면 40자 안의 날짜 글이다. 꼴이 틀리면 false */
function seenAtInput(value) {
  if (value === undefined || value === null) return value;
  return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)) ? value : false;
}

function createRsiHealth({
  dir = defaultDir(), viewersFile = defaultViewersFile(), scriptPath = null, improveScript = null,
  fsImpl = fs, execImpl = execFile, env = process.env, now = () => Date.now(), timeouts = TIMEOUT, alive = pidAlive,
  nodePath = null, packaged = false, electron = !!process.versions.electron, platform = process.platform, home = os.homedir(), execPath = process.execPath,
} = {}) {
  const scripts = defaultScripts(env, platform);
  const limits = { ...TIMEOUT, ...(isObject(timeouts) ? timeouts : {}) };
  const cache = new Map(); // 파일 → { mtimeMs, size, result }
  let busy = null; // 'refresh' | 'revert'
  const at = (...parts) => path.join(dir, ...parts);

  function statOf(file) { try { return fsImpl.statSync(file); } catch { return null; } }
  function isFile(file) { return !!statOf(file)?.isFile(); }
  function present() { return !!dir && !!statOf(dir)?.isDirectory(); }
  /** 볼 수 있는 계정 번호 목록. 파일이 없거나 깨졌으면 null(아무에게도 보이지 않는다). 계정 건강과 같다 */
  function viewers() {
    if (!viewersFile) return null;
    try {
      const v = JSON.parse(fsImpl.readFileSync(viewersFile, 'utf8'));
      const ids = Array.isArray(v?.synk_user_ids) ? v.synk_user_ids.filter(id => typeof id === 'string' && ID.test(id)) : [];
      return ids.length ? ids : null;
    } catch { return null; }
  }
  function allowed(account) {
    if (!isObject(account) || typeof account.synk_user_id !== 'string' || !ID.test(account.synk_user_id)) return false;
    const ids = viewers();
    return !!ids && ids.includes(account.synk_user_id);
  }
  /** 고치기 앞의 관문. 볼 계정이 아니면 폴더가 있는지도 알리지 않는다 */
  function gate(account) {
    if (!allowed(account)) return { ok: false, code: 'NOT_ALLOWED' };
    if (!present()) return { ok: false, code: 'NOT_AVAILABLE' };
    return null;
  }
  /** JSON 파일 하나. 없음 → null, 너무 큼 → { problem:'TOO_LARGE' }, 깨짐 → { problem:'UNREADABLE' }, 읽음 → { value }. useCache=true면 바뀌었을 때만 다시 읽는다 */
  function readJson(file, max, { useCache = true } = {}) {
    const stat = statOf(file);
    if (!stat || !stat.isFile()) { cache.delete(file); return null; }
    if (stat.size > max) return { problem: 'TOO_LARGE' };
    const hit = useCache ? cache.get(file) : null;
    if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit.result;
    let result;
    try {
      const text = fsImpl.readFileSync(file, 'utf8');
      result = text.length > max ? { problem: 'TOO_LARGE' } : { value: JSON.parse(text.replace(/^\uFEFF/, '')) };
    } catch { result = { problem: 'UNREADABLE' }; }
    // 읽기 막힘 같은 잠깐의 문제는 담아 두지 않는다. 파일이 그대로여도 다음 읽기가 디스크에서 다시 읽는다
    if (result.problem) { cache.delete(file); return result; }
    if (useCache) {
      if (cache.size > 300) cache.clear();
      cache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, result });
    }
    return result;
  }
  /**
   * 잠금 파일 하나를 쥔 채 fn을 돌린다. 자기개선.js(멈춤.json.lock)와 자기개선동기.js(workspace-decisions.json.lock)가 같은 파일을 쓴다.
   * 만들기(wx)로 쥐고, 남이 쥐었으면 30ms씩 쉬며 50번까지 다시 해 본다. 끝내 쥐지 못하면 BUSY, 쥘 수 없는 자리면 WRITE_FAILED를 던진다.
   * 30초 넘은 잠금은 바로 지우지 않는다. 두 쪽이 같은 낡은 잠금을 보고 하나가 새로 쥔 뒤 다른 하나가 그 새 잠금을 지우면 둘이 함께 쥐게 된다.
   * 그래서 회수 잠금(<잠금>.reclaim)을 wx로 쥔 쪽만, 그 안에서 잠금을 다시 보고 여전히 30초 넘었고 적힌 프로세스가 살아 있지 않을 때만 지운 뒤
   * 회수 잠금을 풀기 전에 새 잠금을 wx로 쥔다. 쥔 잠금은 끝에 꼭 푼다
   */
  function withFileLock(lockPath, fn) {
    const fail = code => Object.assign(new Error(`lock ${code}`), { code });
    const mark = `${JSON.stringify({ pid: process.pid, at: new Date(now()).toISOString() })}\n`;
    const reclaimPath = `${lockPath}.reclaim`;
    /** 만들기(wx)로 파일 하나를 쥔다. 남이 쥐었으면 false, 쥘 수 없는 자리면 WRITE_FAILED */
    const take = file => {
      try { fsImpl.writeFileSync(file, mark, { encoding: 'utf8', flag: 'wx' }); return true; } catch (error) {
        if (error?.code !== 'EEXIST') throw fail('WRITE_FAILED');
        return false;
      }
    };
    /** 내가 쓴 잠금일 때만 지운다(자기개선동기.js 파일잠금실행과 같다). 이미 없거나 남의 것이면 그대로 둔다 */
    const letGo = file => { try { if (fsImpl.readFileSync(file, 'utf8') === mark) fsImpl.unlinkSync(file); } catch { /* 이미 치워졌다 */ } };
    const unlinkGone = file => { try { fsImpl.unlinkSync(file); } catch (gone) { if (gone?.code !== 'ENOENT') throw fail('WRITE_FAILED'); } };
    /** 그 잠금이 아직 낡았고 적은 프로세스가 죽었는가. 이 프로세스가 적은 잠금은 이 함수가 기다리는 동안 쥐고 있을 수 없으니 남은 것이다 */
    const abandoned = () => {
      const stat = statOf(lockPath);
      if (!stat) return true;
      if (now() - stat.mtimeMs < LOCK.staleMs) return false;
      let text;
      try { text = fsImpl.readFileSync(lockPath, 'utf8'); } catch (error) { return error?.code === 'ENOENT'; }
      const pid = lockPidOf(text);
      return pid === null || pid === process.pid || !alive(pid);
    };
    /** 낡은 잠금을 회수 잠금 안에서 다시 보고 치운 뒤 새로 쥔다. 쥐었으면 true, 회수할 때가 아니거나 남이 회수 중이면 false */
    const reclaim = () => {
      if (!take(reclaimPath)) {
        // 회수하던 프로세스가 죽어 남은 회수 잠금은 120초 뒤에 치운다. 이번에는 쥐지 않고 다음 바퀴에 다시 해 본다
        const stat = statOf(reclaimPath);
        if (stat && now() - stat.mtimeMs >= LOCK.reclaimStaleMs) unlinkGone(reclaimPath);
        return false;
      }
      try {
        if (!abandoned()) return false;
        if (statOf(lockPath)) unlinkGone(lockPath);
        return take(lockPath);
      } finally { letGo(reclaimPath); }
    };
    let held = false;
    for (let i = 0; i <= LOCK.tries && !held; i += 1) {
      if (take(lockPath)) { held = true; break; }
      const stat = statOf(lockPath);
      if (!stat) continue; // 그사이 풀렸다. 바로 다시 쥐어 본다
      if (now() - stat.mtimeMs >= LOCK.staleMs && reclaim()) { held = true; break; }
      if (i < LOCK.tries) pause(LOCK.waitMs);
    }
    if (!held) throw fail('BUSY');
    try { return fn(); } finally {
      // 남은 잠금은 30초 뒤 낡은 잠금으로 회수된다
      letGo(lockPath);
    }
  }
  /** 날마다 그날의 후보 파일들(새벽 회차의 <날>.json, 앱의 <날>.app.json)을 나중에 쓴 것부터 둔다. 최근 날부터 */
  function snapshotFiles() {
    let names;
    try { names = fsImpl.readdirSync(at('snapshots')); } catch { return []; }
    const byDay = new Map();
    for (const name of names) {
      const m = typeof name === 'string' ? SNAPSHOT_NAME.exec(name) : null;
      if (!m) continue;
      const file = at('snapshots', name), stat = statOf(file);
      if (!stat?.isFile()) continue;
      if (!byDay.has(m[1])) byDay.set(m[1], []);
      byDay.get(m[1]).push({ app: !!m[2], file, mtimeMs: stat.mtimeMs });
    }
    return [...byDay.entries()]
      .map(([day, files]) => ({ day, files: files.sort((a, b) => b.mtimeMs - a.mtimeMs || Number(b.app) - Number(a.app)) }))
      .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  }
  function runList(max) {
    let names;
    try { names = fsImpl.readdirSync(at('runs')).filter(name => typeof name === 'string' && RUN_ID.test(name)); } catch { return []; }
    names.sort().reverse();
    const out = [];
    for (const id of names) {
      if (out.length >= max) break;
      const v = readJson(at('runs', id, '기록.json'), MAX.file)?.value;
      if (isObject(v) && v.version === 1) out.push(runOf(id, v));
    }
    return out;
  }
  /** 교훈은 덧붙이기만 하는 파일이라 커질 수 있다. 끝의 512KB만 읽어 최근 것부터 */
  function readLessons() {
    let fd = null;
    try {
      const stat = statOf(at('lessons.jsonl'));
      if (!stat?.isFile()) return [];
      fd = fsImpl.openSync(at('lessons.jsonl'), 'r');
      const size = fsImpl.fstatSync(fd).size, len = Math.min(size, MAX.file), start = size - len;
      const buf = Buffer.alloc(len);
      fsImpl.readSync(fd, buf, 0, len, start);
      let lines = buf.toString('utf8').split(/\r?\n/);
      if (start > 0) lines = lines.slice(1); // 잘린 첫 줄은 버린다
      const out = [];
      for (const line of lines) {
        if (!line.trim()) continue;
        try { const v = JSON.parse(line); if (isObject(v)) out.push(v); } catch { /* 깨진 줄 하나는 그 줄만 버린다 */ }
      }
      return out.slice(-LIMITS.lessons).reverse().map(lessonOf);
    } catch { return []; } finally { if (fd !== null) try { fsImpl.closeSync(fd); } catch { /* 닫기 실패는 무시 */ } }
  }
  /**
   * 제안: 최신 계기판의 재설계 후보와 최근 실행의 제안을 고정 번호로 합치고, 결정을 붙인다.
   * 번호를 달고 오지 않은 실행 제안의 제목이 계기판 제안과 같으면 같은 제안이라 카드를 하나만 둔다. 실행 제안의 제목은 runOf가
   * 160자로 잘라 두므로, 견주기는 두 쪽 모두 160자로 자르고 빈칸을 접은 글(titleKey)로 한다
   */
  function proposalsOf(latestRaw, latest, runs, decisions) {
    const out = [], seen = new Set(), snapTitles = new Set();
    const add = (p, from, extra) => {
      if (out.length >= LIMITS.proposals || !isObject(p) || typeof p.제목 !== 'string' || !p.제목.trim()) return;
      const title = titleKey(p.제목), area = typeof p.영역 === 'string' ? p.영역 : '';
      // 실행 제안의 id는 runOf가 원래 제목으로 붙이고, 번호를 달고 왔는지는 explicitId에 남긴다
      if (from === 'run' && p.explicitId !== true && snapTitles.has(title)) return;
      const id = proposalId(area, p.제목, p.id);
      if (seen.has(id)) return;
      seen.add(id);
      if (from === 'snapshot') snapTitles.add(title);
      out.push({ id, 영역: str(p.영역, 40), 제목: str(p.제목, 160), 이득: str(p.이득, 200), 근거: str(p.근거, 200), 질문: str(p.질문, 160), from, ...extra, decision: decisions[id] || null });
    };
    for (const p of list(obj(latestRaw?.후보).재설계, 5)) add(p, 'snapshot', { day: latest?.day || null });
    for (const r of runs) for (const p of r.제안들) add(p, 'run', { run: r.id, day: r.시작 ? kstDay(Date.parse(r.시작)) : null });
    return out;
  }
  function read() {
    let latest = null, latestRaw = null, problem = null;
    const trend = [], entries = snapshotFiles().slice(0, LIMITS.snapshotScan);
    for (const entry of entries) {
      if (trend.length >= LIMITS.trend) break;
      if (latest && Date.parse(latest.day) - Date.parse(entry.day) >= LIMITS.trend * DAY) break;
      // 그날의 파일을 나중에 쓴 것부터 읽어, 꼴이 맞는 첫 파일을 그날의 판으로 쓴다. 가장 최근 파일이 깨졌으면 그 까닭을 남긴다
      let picked = null;
      for (const file of entry.files) {
        const got = readJson(file.file, MAX.snapshot), v = got?.value;
        if (isObject(v) && v.version === SNAPSHOT_VERSION) { picked = { file, v }; break; }
        if (!latest && !problem) problem = got?.problem || (isObject(v) ? 'VERSION' : 'UNREADABLE');
      }
      if (!picked) continue;
      const { file, v } = picked;
      if (!latest) {
        latestRaw = v; latest = latestOf({ day: entry.day, app: file.app }, v);
        // 가장 최근의 유효한 새벽 판이 원격을 확인하지 못했다고 적었으면, 그 뒤 솔리오에서 잰 앱 판이 원격 확인을 했다고(false) 적지 않은 한
        // 그 경고를 잇는다. 앱 판은 이 PC의 파일만 다시 잰 것이라 새벽 판의 원격 확인 실패를 풀지 못한다. 자정을 넘겨 잰 앱 판이면 전날 새벽 판을 본다
        if (file.app && v.원격미확인 !== false && !latest.원격미확인) {
          for (const f of entries.flatMap(e => e.files)) {
            const daily = f.app ? null : readJson(f.file, MAX.snapshot)?.value;
            if (isObject(daily) && daily.version === SNAPSHOT_VERSION) { latest.원격미확인 = daily.원격미확인 === true; break; }
          }
        }
      }
      trend.push({ day: entry.day, from: file.app ? 'app' : 'daily', at: iso(v.시각), ...metricsOf(v) });
    }
    const runs = runList(LIMITS.runs);
    const offStat = statOf(at('꺼둠')), off = !!offStat;
    const paused = !!statOf(at('멈춤.json'));
    // 멈춤.json이 깨졌거나 너무 크면 그 까닭(problem)을 함께 넘긴다. 다시 켜기가 그 파일을 지우지 않으니 화면이 단추를 잠그고 알린다
    // 멈춤.json과 workspace-decisions.json은 같은 클럭 틱에 같은 크기로 바뀔 수 있는 상태 파일이라 캐시하지 않고 디스크에서 읽는다
    const stopGot = paused ? readJson(at('멈춤.json'), MAX.file, { useCache: false }) : null;
    const pauseInfo = paused ? { ...pauseOf(stopGot?.value), problem: stopGot?.problem || null } : null;
    const decisions = decisionsOf(readJson(at('workspace-decisions.json'), MAX.decisionsFile, { useCache: false })?.value);
    return {
      version: SUMMARY_VERSION,
      readAt: new Date(now()).toISOString(),
      status: off ? 'off' : paused ? 'paused' : latest ? 'ok' : 'empty',
      paused, off, offAt: off ? new Date(offStat.mtimeMs).toISOString() : null, pauseInfo,
      running: runs.some(r => r.상태 === '도는 중'),
      latest, snapshotProblem: problem, trend, runs,
      lessons: readLessons(),
      proposals: proposalsOf(latestRaw, latest, runs, decisions),
      decisions: { ...decisions },
    };
  }

  /**
   * @param account 로그인한 계정 { synk_user_id, display_name } (main.cjs의 accountStatus().account)
   * @returns { ok:true, available:false } 폴더 없음 · 로그인 전 · 볼 계정이 아님
   *          { ok:true, available:true, summary } 읽음
   *          { ok:false, available:true, code:'UNREADABLE' } 볼 계정인데 읽다가 막힘
   */
  function snapshot(account) {
    if (!present() || !allowed(account)) return { ok: true, available: false };
    try { return { ok: true, available: true, summary: read() }; } catch { return { ok: false, available: true, code: 'UNREADABLE' }; }
  }

  function removeFile(file) {
    let stat;
    try { stat = fsImpl.lstatSync(file); } catch (error) { if (error?.code === 'ENOENT') return; throw error; }
    if (stat.isDirectory()) throw Object.assign(new Error('not a file'), { code: 'NOT_A_FILE' });
    fsImpl.unlinkSync(file);
  }
  function setPaused(account, paused) {
    if (typeof paused !== 'boolean') return { ok: false, code: 'INVALID' };
    const denied = gate(account);
    if (denied) return denied;
    const off = at('꺼둠'), stop = at('멈춤.json');
    try {
      if (paused) {
        try { fsImpl.writeFileSync(off, `솔리오 시스템 건강에서 일시 정지했습니다. ${new Date(now()).toISOString()}\n`, { encoding: 'utf8', flag: 'wx' }); }
        catch (error) { if (error?.code !== 'EEXIST') throw error; }
      } else {
        // 되돌리는 동안 멈춤.json을 지우면 되돌리기 도구가 맞추던 기록과 엇갈린다
        if (busy === 'revert') return { ok: false, code: 'BUSY' };
        for (const file of [off, stop]) { const stat = statOf(file); if (stat?.isDirectory()) return { ok: false, code: 'NOT_A_FILE' }; }
        // 자기개선.js가 멈춤.json에 되돌리기 기록을 덧쓰는 동안 지우지 않게 같은 잠금을 쥐고, 쥔 뒤의 파일을 디스크에서 새로 읽는다.
        // 읽지 못한 멈춤.json(깨짐 · 너무 큼 · 읽기 막힘)은 맞출 기록이 들었는지 알 수 없으니 지우지 않고 STOP_UNREADABLE로 답한다
        const refused = withFileLock(at('멈춤.json.lock'), () => {
          cache.delete(stop);
          const stopGot = readJson(stop, MAX.file);
          if (stopGot?.problem) return 'STOP_UNREADABLE';
          if (filled(stopGot?.value?.대기수동되돌림) || filled(stopGot?.value?.진행수동되돌림)) return 'PENDING_REVERT';
          removeFile(off);
          removeFile(stop);
          return null;
        });
        if (refused) return { ok: false, code: refused };
      }
    } catch (error) {
      return { ok: false, code: ['NOT_A_FILE', 'BUSY'].includes(error?.code) ? error.code : 'WRITE_FAILED' };
    }
    return { ok: true, action: paused ? 'pause' : 'resume', snapshot: snapshot(account) };
  }

  function writeAtomic(file, text) {
    const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try {
      fsImpl.writeFileSync(temp, text, { encoding: 'utf8', flag: 'wx' });
      for (let i = 0; ; i += 1) {
        try { fsImpl.renameSync(temp, file); break; } catch (error) {
          if (i >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes(error?.code)) throw error;
          pause(40 * (i + 1));
        }
      }
    } catch (error) {
      try { fsImpl.rmSync(temp, { force: true }); } catch { /* 임시 파일이 남아도 다음 저장이 덮지 않는다 */ }
      throw error;
    }
  }
  function decide(account, input) {
    const d = decisionInput(input);
    if (!d) return { ok: false, code: 'INVALID' };
    const denied = gate(account);
    if (denied) return denied;
    const file = at('workspace-decisions.json');
    // 제안 제목을 함께 적는다(워크스페이스 동기화가 쓰는 칸). 지금 보이는 제안에 없으면 앞 줄의 제목을 쓴다
    let title = '';
    try { title = read().proposals.find(p => p.id === d.id)?.제목 || ''; } catch { title = ''; }
    let refused = null;
    try {
      // 동기화(자기개선동기.js 판단쓰기)와 같은 잠금 안에서 최신 파일을 읽고 이 줄만 합쳐 쓴다. 두 쪽이 서로의 결정을 덮지 않는다
      refused = withFileLock(at('workspace-decisions.json.lock'), () => {
        cache.delete(file);
        const got = readJson(file, MAX.decisionsFile);
        // 읽지 못한 결정 파일(너무 큼 · 깨짐 · 읽기 막힘)은 옮기지도 덮지도 않고 저장을 거절한다. 유효한데 큰 파일이나 잠깐 막힌 읽기에서
        // 새 결정 한 줄만 남기면 동기화가 쌓은 「안 함」 수천 건이 사라진다
        if (got?.problem) return got.problem;
        // 아는 꼴(판단 꼴 · 맵 꼴)이 아닌 JSON도 그 위에 새 파일을 쓰면 내용이 사라지니 거절한다
        if (got && !isObject(got.value)) return 'UNREADABLE';
        if (got && '판단' in got.value && !Array.isArray(got.value.판단)) return 'UNREADABLE';
        const { meta, list: lines } = decisionEntries(got?.value);
        // 화면이 본 결정 때와 지금 파일의 결정 때가 다르면 그사이 동기화나 다른 창이 바꾼 것이다. 덮지 않고 최신 판을 돌려준다.
        // 지금 결정은 화면과 같은 읽기(decisionsOf)로 낸다: 지운 줄(status 빈 글)은 결정 없음(null)이다
        if (d.expectedDecidedAt !== undefined) {
          const current = decisionsOf(got?.value)[d.id];
          const actualAt = current ? current.decidedAt : null;
          if (actualAt !== d.expectedDecidedAt) return 'CHANGED';
        }
        const prev = [...lines].reverse().find(x => isObject(x) && x.id === d.id) || null;
        // 이 결정의 줄만 바꾼다. 다른 줄은 이 앱이 모르는 꼴이어도 그대로 둔다(워크스페이스에서 정한 결정)
        const rest = lines.filter(x => !(isObject(x) && x.id === d.id));
        const decidedAt = new Date(now()).toISOString();
        const 제목 = title || (typeof prev?.제목 === 'string' ? prev.제목.slice(0, 160) : '');
        const note = d.note === undefined ? (typeof prev?.note === 'string' && prev.note.length <= LIMITS.note && !HIDDEN.test(prev.note) ? prev.note : '') : d.note;
        // 지우기도 줄을 빼지 않고 지운 때를 남긴다. 동기화가 이보다 오래된 웹 결정으로 이 제안을 되살리지 못한다
        const line = d.status === ''
          ? { id: d.id, status: '', decidedAt, 제목, 출처: '솔리오' }
          : { id: d.id, status: d.status, decidedAt, 제목, ...(note ? { note } : {}), 출처: '솔리오' };
        const next = [...rest, line];
        // 서버 한도(2,000건)를 넘으면 앞(오래된) 줄부터 덜어 낸다. 읽을 때는 자르지 않는다
        const kept = next.length > LIMITS.decisions ? next.slice(-LIMITS.decisions) : next;
        const out = { ...(meta || {}), version: Number.isInteger(meta?.version) ? meta.version : 1, 받은때: typeof meta?.받은때 === 'string' ? meta.받은때 : null, 판단: kept };
        const payload = `${JSON.stringify(out, null, 2)}\n`;
        // 다음 읽기(이 앱 · 동기화)가 받지 못할 크기로는 바꿔 넣지 않는다. 있던 파일은 그대로 둔다
        if (Buffer.byteLength(payload, 'utf8') > MAX.decisionsFile) return 'TOO_LARGE';
        writeAtomic(file, payload);
        cache.delete(file);
        return null;
      });
    } catch (error) {
      return { ok: false, code: error?.code === 'BUSY' ? 'BUSY' : 'WRITE_FAILED' };
    }
    if (refused === 'CHANGED') return { ok: false, code: 'CHANGED', snapshot: snapshot(account) };
    if (refused) return { ok: false, code: refused };
    return { ok: true, action: 'decide', id: d.id, status: d.status, snapshot: snapshot(account) };
  }

  function findScript(given, fallback) {
    for (const file of given ? [given] : fallback) if (typeof file === 'string' && file && isFile(file)) return file;
    return null;
  }
  /** 이 PC의 node.exe 후보: PATH와 사용자 bin, npm 폴더(사무실 일 맡기기와 같은 찾기)와 Program Files의 nodejs. 셸 없이 띄울 실행 파일만 둔다 */
  function nodeCandidates() {
    const list = candidatePaths('node', { platform, env, home }).filter(file => path.isAbsolute(file) && (platform !== 'win32' || path.extname(file).toLowerCase() === '.exe'));
    if (platform === 'win32') for (const root of [env.ProgramFiles, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]) if (root) list.push(path.join(root, 'nodejs', 'node.exe'));
    return [...new Set(list)];
  }
  /** 스크립트를 돌릴 Node. 넣어 준 길이 먼저, 본체가 Node면(개발 · 시험) 지금 실행 파일, Electron이면 이 PC의 node.exe,
      그것도 없으면 포장 전 판만 Electron 실행 파일을 Node로 쓴다. 설치판은 RunAsNode 퓨즈가 꺼져 있어 null(NODE_MISSING)이다 */
  function nodeRunner() {
    if (typeof nodePath === 'string' && nodePath) return { file: nodePath, asNode: false };
    if (!electron) return { file: execPath, asNode: false };
    for (const file of nodeCandidates()) if (isFile(file)) return { file, asNode: false };
    return packaged ? null : { file: execPath, asNode: true };
  }
  /** 자식의 환경: 본체의 Electron 변수는 넘기지 않고, RSI 방은 이 본체가 읽는 자리로 맞춘다 */
  function childEnv(asNode) {
    const out = {};
    for (const [key, value] of Object.entries(env || {})) if (!/^ELECTRON_/i.test(key)) out[key] = value;
    out.SYNK_RSI_DIR = dir;
    if (asNode) out.ELECTRON_RUN_AS_NODE = '1';
    return out;
  }
  /** Node 스크립트 하나를 셸 없이 띄운다 */
  function runNode(script, args, timeout) {
    const runner = nodeRunner();
    if (!runner) return Promise.resolve({ ok: false, code: 'NODE_MISSING', stdout: '' });
    return new Promise(resolve => {
      try {
        execImpl(runner.file, [script, ...args], {
          cwd: repoOf(script), env: childEnv(runner.asNode),
          timeout, windowsHide: true, shell: false, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8',
        }, (error, stdout) => {
          if (!error) { resolve({ ok: true, stdout: String(stdout || '') }); return; }
          const timedOut = error.killed === true || error.code === 'ETIMEDOUT' || (error.signal && error.code == null);
          resolve({ ok: false, code: timedOut ? 'TIMEOUT' : 'FAILED', stdout: String(stdout || error.stdout || '') });
        });
      } catch { resolve({ ok: false, code: 'FAILED', stdout: '' }); }
    });
  }

  async function refresh(account) {
    const denied = gate(account);
    if (denied) return denied;
    if (busy) return { ok: false, code: 'BUSY' };
    const script = findScript(scriptPath, scripts.health);
    if (!script) return { ok: false, code: 'SCRIPT_MISSING' };
    const target = at('snapshots', `${kstDay(now())}.app.json`);
    busy = 'refresh';
    try {
      fsImpl.mkdirSync(path.dirname(target), { recursive: true });
      const before = statOf(target);
      const run = await runNode(script, ['--저장', target], limits.refresh);
      if (!run.ok) return { ok: false, code: run.code };
      const after = statOf(target);
      if (!after?.isFile() || (before && after.mtimeMs === before.mtimeMs && after.ctimeMs === before.ctimeMs && after.size === before.size && after.ino === before.ino)) return { ok: false, code: 'NOT_WRITTEN' };
      cache.delete(target);
      return { ok: true, action: 'refresh', snapshot: snapshot(account) };
    } catch {
      return { ok: false, code: 'FAILED' };
    } finally {
      busy = null;
    }
  }

  async function revert(account, input) {
    const commit = isObject(input) && typeof input.commit === 'string' && COMMIT.test(input.commit) ? input.commit : null;
    if (!commit) return { ok: false, code: 'INVALID' };
    const denied = gate(account);
    if (denied) return denied;
    if (busy) return { ok: false, code: 'BUSY' };
    // 되돌리기 도구가 보는 범위(최근 기록 80장)에서 이 커밋이 자동 반영(올림 · 유지)으로 남아 있어야 한다
    if (!runList(LIMITS.runScan).some(r => r.커밋 === commit && REVERTIBLE.includes(r.상태))) return { ok: false, code: 'NOT_REVERTIBLE' };
    const script = findScript(improveScript, scripts.improve);
    if (!script) return { ok: false, code: 'SCRIPT_MISSING' };
    busy = 'revert';
    try {
      const run = await runNode(script, ['되돌리기', commit, '--실행'], limits.revert);
      const outcome = outcomeOf(run.stdout);
      if (run.ok && outcome?.결과 === '되돌림') return { ok: true, action: 'revert', commit, outcome, snapshot: snapshot(account) };
      if (run.code === 'TIMEOUT') {
        // 시간이 다 돼 끊긴 되돌리기는 푸시까지 갔을 수 있다. 자기개선.js 되돌리기확인이 원격 반영을 보고 이 PC의 멈춤.json과
        // 실행 기록을 맞춘다. 반영됐으면 되돌림으로 답하고, 아니면(진행중 · 미반영 · 확인 실패) 맞춘 뒤의 판과 함께 시간 초과로 답한다.
        // 진행중은 Windows에서 끊긴 자식의 git push가 아직 도는 동안(최대 10분)이다. 그동안 도구가 진행수동되돌림과 멈춤.json을 지키므로,
        // 같이 보내는 판에서 화면은 보호 중인 멈춤(다시 켜기 잠김)을 바로 보인다
        const check = await runNode(script, ['되돌리기확인', commit], Math.min(limits.refresh, 60000));
        const checkOutcome = outcomeOf(check.stdout);
        if (check.ok && checkOutcome?.결과 === '되돌림') return { ok: true, action: 'revert', commit, outcome: checkOutcome, snapshot: snapshot(account) };
        return { ok: false, code: 'TIMEOUT', commit, outcome: checkOutcome || outcome, snapshot: snapshot(account) };
      }
      return { ok: false, code: run.code === 'NODE_MISSING' ? run.code : 'REVERT_FAILED', commit, outcome };
    } finally {
      busy = null;
    }
  }

  return { snapshot, setPaused, decide, refresh, revert, isBusy: () => busy, dir, viewersFile };
}

module.exports = {
  createRsiHealth, defaultDir, defaultScripts, kstDay, proposalId, validId, decisionInput, outcomeOf, sameLoginCall, pidAlive, lockPidOf,
  SUMMARY_VERSION, SNAPSHOT_VERSION, MAX, LIMITS, TIMEOUT, LOCK, STATUSES, REVERTIBLE,
};
