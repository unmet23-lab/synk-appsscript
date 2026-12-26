#!/usr/bin/env node
'use strict';
/**
 * GitHub 시험이 두 번 이어 같은 자리에서 깨지거나, 통과했다 깨졌다를 되풀이하면 AI 회차를 불러 고치게 한다(2026-12-22 유호님 「웅」).
 * 새벽 손님 걷기(tools/손님걷기.mjs)가 손님 화면에서 찾은 흠도 같은 회차가 맡는다(12-26).
 *
 * 왜: 12-19부터 올리기 전에는 직접 이어진 시험만 돌고 나머지는 올린 뒤 GitHub가 확인한다(tools/lib/올리기전좁히기.cjs). 그런데 빨개지면
 *   알려 주던 10분 예약(tools/ci빨간불.js --알림)은 12-02에 꺼져 있었다. 12-22 새벽 04:44부터 시험 하나가 깨진 채 여섯 시간 넘게 남았다.
 *
 * 쓰기(Windows 예약 「SYNK 클로드예약 synk-ci-repair」가 세 시간마다 부른다):
 *   node tools/ci고침감시.js [--json]                 지금 판정만 보인다(상태를 쓰지 않는다).
 *   node tools/ci고침감시.js --작업 <id> --저장소 <폴더> --json
 *                                                     L0 판정. 맡길 것이 없으면 끝 코드 0(l0_completed), 있으면 4(escalate → AI 회차).
 *   node tools/ci고침감시.js --볼것 [--시작]          맡은 시험과 오류 글을 JSON으로 낸다. --시작은 이 회차가 맡았다고 적는다.
 *   node tools/ci고침감시.js --고쳐도되나 [--저장소 <폴더>]   지금 선 작업본의 변경을 사람 없이 올려도 되는지. 되면 끝 코드 0, 막히면 3과 까닭.
 *   node tools/ci고침감시.js --기록 <결과.json>       { "사건": [{ "id", "결과": "고침"|"이미 풀림"|"못 고침"|"맡은 곳 있음"|"공개 남음"(걷기만), "커밋"?, "글" }] }
 *
 * 맡기는 조건: 워크플로마다 취소 · 건너뜀을 뺀 끝난 실행의 최신 둘(만든 때 차례)이 모두 빨강이고, 그 둘에서 같은 시험(파일과 이름)이 깨졌다.
 *   시험 이름이 없는 실패는 깨진 단계 이름으로 견준다. 한 번만 깨진 시험은 그새 고쳐졌거나 우연일 수 있어 다음 실행을 기다린다.
 *   작업의 시간 한도에 걸려 끊긴 실행은 GitHub가 취소로 적어도 빨강이다(12-23, tools/ci빨간불.js 끊김까지판정). 이어 끊긴 것을 한 사건으로 맡기고,
 *   끊기기 전에 깨진 시험은 따로 견준다. 뒤의 시험이 돌지 않은 실행이라 거기 안 보이는 시험을 풀렸다고 닫지 않는다.
 * 가끔 깨지는 시험도 맡긴다(12-26): 사흘 안에 통과했다가 다시 깨진 것이 세 번이면 이어 깨지지 않아도 한 사건이다.
 *   12-25에 시험 하나가 하루에 일곱 번 깨졌는데 사이마다 초록이 있어 아무도 맡지 않았다.
 *   끝난 실행의 성패를 실행 번호마다 마지막 시도로 사흘 치 남겨 센다(성패). 모르는 빨강의 로그는 최신 빨강의 것까지 합쳐 한 번에 넷이 될 때까지만 더 받는다.
 *   스무 개 넘게 깨진 실행은 환경이 통째로 깨진 것이라 세지 않고, 이번에 목록을 못 읽은 워크플로는 판정하지 않는다.
 *   이어 깨진 사건과 섞이지 않게 id를 「가끔:」으로 따로 연다. 함께 보는 것은 그 시험을 마지막으로 맡기거나 적은 때뿐이고, 그 뒤에 만들어진 실행만 새로 센다.
 *   한 시험을 둘이 함께 맡기지 않는다 — 이어 깨진 사건이 열려 있으면 가끔 사건을 열지 않고, 나중에 이어 깨지기 시작하면 그쪽이 넘겨받는다.
 *   결과를 적으면 닫고, 「못 고침」은 사흘 동안 한 번도 안 깨졌을 때 닫는다.
 * 손님 걷기가 찾은 흠(12-26): 걷기의 영수증(%LOCALAPPDATA%\synk\nightly-qa\latest.json의 「흠」)을 읽는다. 걷기가 두 번 걸어 또 나온 것만 적으니 한 번에 맡긴다.
 *   아침 글에 실어 왔지만 실을 일이 하루 60~90건이라 12-24부터 12-26까지 한 번도 보이지 않았고, 아무도 고치지 않았다.
 *   여러 쪽에 같은 글로 나온 흠은 한 사건이다(이름 짓는 법은 lib/걷기흠.cjs). 한 회차에 넷까지 맡기고, 영수증에서 사라지면 닫는다. 두 주 안에 다시 보이면 같은 사건을 이어 연다.
 *   결과를 적은 뒤에는 그 뒤에 다시 걸어 또 본 것(본때)만 다시 맡긴다. 걷지 못한 밤은 셈에 넣지 않는다.
 *   고쳐 올렸지만 공개나 앱 배포를 해야 손님에게 나가는 것은 「공개 남음」이다. 이레 동안 다시 맡기지 않고, 「맡은 곳 있음」은 사흘 동안 다시 맡기지 않는다.
 * 되풀이를 막는 규칙:
 *   - 「고침」 · 「이미 풀림」 · 「맡은 곳 있음」 뒤에는 그 기록보다 나중에 만들어진 실행 둘이 또 깨져야 다시 맡긴다(고치기 전 판의 결과로 다시 부르지 않게).
 *   - 맡은 회차가 결과를 적지 못하면 네 시간 뒤 다시 맡긴다. 한 사건에 세 번까지만 맡기고 그다음은 「못 고침」이다.
 *   - 회차를 불렀는데 시작조차 못 한 것도 여덟 번이면 「못 고침」이다(슬롯이나 구독 한도).
 *   - 실행이 시작도 못 한 것(미기동 — 결제나 사용 한도)은 코드로 못 고쳐 바로 「못 고침」이다.
 *   - 사건은 워크플로마다 따로 센다(같은 시험이 두 워크플로에서 깨지면 둘이고, 한 회차가 함께 맡는다).
 *   - 사건은 그 워크플로가 초록이거나 지난번에 본 뒤 초록이 한 번 있었거나, 시험 이름이 읽힌 최신 빨강 둘에 그 시험이 없을 때 닫는다. 앞 단계에서 멈춰 시험이 안 돈 실행으로는 닫지 않는다.
 * 사람 없이 올리지 않는 변경(--고쳐도되나): 결제 · 로그인 · 보안 · 개인정보 · 백업 코드(lib/핵심경로.cjs), 배포 · 검수 · 올리기 관문과
 *   워크플로와 알려진 실패 목록(올리기전좁히기.cjs 관문인가), 시험 약화(시험약화점검.js), 파일 여섯 개나 400줄을 넘는 것. 원인만 찾아 「못 고침」에 적는다.
 * 알림: 스스로 보내지 않는다. 아침 9시 점검(tools/아침점검.js)이 점검()을 불러 「못 고침」인데 지금도 깨진 것과, 열두 시간 넘게 GitHub를 못 읽은 것만 싣는다.
 *   손님 걷기의 흠은 걷기점검()으로 못 고친 것, 내보내기만 남은 것, 하루 안에 고친 것을 싣는다.
 * 못 읽으면 AI를 부르지 않고 상태의 못읽음만 센다. 워크플로 하나의 목록이나 로그만 못 읽었으면 못읽음을 세고 그 워크플로만 건너뛰며, 읽은 워크플로는 그대로 판정한다. 실행 하나의 로그는 한 번만 받고 깨진 시험을 상태에 남긴다(로그 한 벌이 10MB쯤 된다).
 * 안 보는 것: conditional-qa-local(쌓인 옛 커밋을 이 PC에서 돌리는 판이라 같은 실패가 커밋마다 되풀이된다)과 PC 판 빌드, 백업 점검.
 * 상태: %LOCALAPPDATA%\synk\ci-repair\상태.json(SYNK_CI고침_상태로 바꾼다). 저장소에는 아무것도 쓰지 않는다.
 * 시험: node --test tests/ci고침감시.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 빨간불 = require('./ci빨간불.js');
const { 흠이름, 영수증흠들 } = require('./lib/걷기흠.cjs');

const 작업이름 = 'synk-ci-repair';
const 흐름파일들 = Object.freeze(['syntax-check.yml', 'wide-tests.yml', 'conditional-qa.yml', 'records-check.yml', 'windows-stage.yml']);
const 시간 = 3600e3;
const 맡음한도 = 3;
const 부름한도 = 8;
const 회차한도ms = 4 * 시간;      // 예약 한도 150분 + 실행기 여유 60분보다 길게
const 못읽음알림ms = 12 * 시간;
const 닫은것보관ms = 14 * 24 * 시간;
const 한회차사건 = 12;
const 가끔 = Object.freeze({ 머리: '가끔:', 창ms: 72 * 시간, 번: 3, 지금ms: 24 * 시간, 로그: 4, 많음: 20, 실행: 8, 발췌: 1200 });
const 걷기 = Object.freeze({ 머리: '걷기:', 이름: '손님 걷기', 못고친말: '못 고친 것', 남은말: '내보내기만 남은 것', 고친말: '고친 것', 낡음ms: 48 * 시간, 한회차: 4, 쉬기: { '맡은 곳 있음': 72 * 시간, '공개 남음': 7 * 24 * 시간 } });
const 고침한도 = Object.freeze({ 파일: 6, 줄: 400, 바이트: 200e3 });
const 발췌줄 = 30;
const 발췌글자 = 2500;
// L0는 실행기가 120초에 끊고, 끊기면 AI 회차를 부른다(tools/클로드예약/실행.js runL0Gate). 바쁜 PC에서도 그 안에 스스로 끝내고 못 읽었다고 적는다
const 읽기한도ms = 100e3;
const 목록한도ms = 40e3;
const 다시볼결과 = new Set(['고침', '이미 풀림', '맡은 곳 있음', '공개 남음']);
const 결과들 = new Set([...다시볼결과, '못 고침']);

const 상태경로 = (환경 = process.env) => 환경.SYNK_CI고침_상태
  || path.join(환경.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'ci-repair', '상태.json');

/** 상태 파일 — 없으면 빈 상태, 깨졌으면 던진다(깨진 파일을 빈 것으로 읽으면 맡긴 횟수를 잊고 같은 일을 끝없이 다시 맡긴다). */
function 상태읽기(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { 판: 1, 사건: {}, 실행: {} }; throw e; }
  const s = JSON.parse(글.replace(/^\uFEFF/, ''));
  const 묶음 = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
  if (!묶음(s) || !묶음(s.사건) || (s.실행 !== undefined && !묶음(s.실행)) || (s.맡길 !== undefined && !Array.isArray(s.맡길))
    || (s.성패 !== undefined && (!묶음(s.성패) || Object.values(s.성패).some((x) => !Array.isArray(x))))
    || Object.values(s.사건).some((e) => !묶음(e) || !Array.isArray(e.맡음))) throw new Error(`상태 파일 꼴이 다르다: ${파일}`);
  return { ...s, 실행: s.실행 || {} };
}
function 상태쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, JSON.stringify(값, null, 1));
  fs.renameSync(임시, 파일);
}

/** 손님 걷기의 영수증에 지금 남아 있는 흠들. 없거나 깨졌거나 이틀이 지났으면 null이다(그때는 사건을 열지도 닫지도 않고, 아침 점검의 야간QA점검이 말한다). */
function 걷기읽기(상태파일, 지금) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(path.dirname(상태파일), '..', 'nightly-qa', 'latest.json'), 'utf8'));
    return 지금.getTime() - Date.parse(v.ranAt) < 걷기.낡음ms ? 영수증흠들(v) : null;
  } catch { return null; }
}

// ── GitHub 읽기 ────────────────────────────────────────────────────────────────

/** 로그에서 시험이 깨진 자리의 앞 몇 줄을 뽑는 함수를 낸다. 회차가 GitHub에 다시 묻지 않고 원인을 짚게 한다. 로그는 한 번만 훑는다(한 벌이 10MB쯤이다). */
function 발췌기(로그) {
  const 줄들 = String(로그 || '').replace(/\r/g, '').split('\n').map((l) => {
    const 칸 = l.split('\t');
    return (칸.length >= 3 ? 칸.slice(2).join('\t') : l).replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, '');
  });
  const 머리들 = [];
  줄들.forEach((l, i) => {
    // 이름을 자르는 자리는 줄 꼴마다 다르다 — 실패읽기가 읽은 이름과 글자 그대로 같아야 찾는다
    const m = /^\s*not ok \d+ - (.+?)\s*(?:# (?:TODO|SKIP)\b.*)?$/i.exec(l) || /^\s*✖ (.+?)\s*(?:\([\d.]+ms\))?\s*$/.exec(l) || /^\s*✗ 새 실패: .+? — (.+?)\s*$/.exec(l);
    if (m) 머리들.push({ i, 이름: m[1].replace(/\\+/g, '/') });
  });
  return (이름, 위치 = null) => {
    const 길 = String(이름).replace(/\\+/g, '/'), 잎 = 길.split(' › ').pop(), 잘림 = String(이름).length >= 200; // 실패읽기가 이름을 200자에서 자른다
    const 같은 = 머리들.filter((h) => h.이름 === 잎 || h.이름 === 길 || h.이름.endsWith(`/${길}`) || 잘림 && h.이름.startsWith(잎));
    if (!같은.length) return '';
    const 파일 = 위치 ? 빨간불.줄번호빼기(위치) : null;
    const 조각들 = 같은.map(({ i }) => {
      const 조각 = [줄들[i]];
      for (let k = i + 1; k < 줄들.length && 조각.length < 발췌줄; k++) {
        if (/^\s*(?:not ok \d+ - |ok \d+ - |✖ |✔ |✗ 새 실패: |# Subtest: )/.test(줄들[k])) break;
        조각.push(줄들[k]);
      }
      const 글 = 조각.join('\n').trim();
      return { 글, 맞음: 파일 && 글.replace(/\\+/g, '/').includes(파일) ? 1 : 0 };
    });
    // 이름이 같은 시험이 여럿이면 그 파일의 것을, 같은 시험이 요약에 한 번 더 찍혔으면 오류 글이 긴 것을 고른다
    return 조각들.sort((a, b) => b.맞음 - a.맞음 || b.글.length - a.글.length)[0].글.slice(0, 발췌글자);
  };
}

/** 같은 실행을 다시 돌리면 번호는 그대로이고 결과와 로그만 바뀐다. */
const 실행열쇠 = (run, 시도) => (시도 > 1 ? `${run}.${시도}` : String(run));

/** 마지막 오류 줄까지의 끝 몇 줄. 통째로 받은 로그의 맨 끝은 뒷정리라 거기서 자르면 멈춘 자리가 안 보인다. */
function 꼬리글(로그) {
  const 줄들 = String(로그 || '').replace(/\r/g, '').split('\n');
  const 끝 = 줄들.findLastIndex((l) => l.includes('##[error]'));
  return 줄들.slice(0, 끝 < 0 ? undefined : 끝 + 1).slice(-발췌줄).join('\n').slice(-발췌글자);
}

/** 빨강 실행 하나에서 깨진 것들 — { 실패: [{ id, 이름, 위치, 발췌 }], 시험수, 미기동 } 또는 { 못읽음 }. 끊김 = 시간 한도에 걸린 자리(빨간불.끊긴자리). */
function 실행실패(로그결과, 단계읽기, 끊김 = null) {
  if (!로그결과 || !로그결과.ok) return { 못읽음: (로그결과 && 로그결과.사유) || '로그를 못 받았다' };
  const 읽음 = 빨간불.실패읽기(로그결과.out, { 상한: Infinity });
  const 발췌 = 읽음.시험.length ? 발췌기(로그결과.out) : null;
  const 시험들 = 읽음.시험.map((t) => ({ id: 빨간불.시험식별자(t), 이름: t.이름, 위치: t.위치 || null, 발췌: 발췌(t.이름, t.위치) }));
  if (끊김) {
    // 다 돌지 못한 실행이다 — 시험수를 0으로 두어 여기 없는 시험을 풀린 것으로 보지 않는다
    const 이름 = `GitHub 실행이 시간 한도 ${끊김.시간한도}분에 걸려 끊김${끊김.단계.length ? `(단계 「${끊김.단계.join(' · ')}」)` : ''}`;
    return { 시험수: 0, 실패: [{ id: 빨간불.시간한도식별자, 이름, 위치: null,
      발췌: `끊긴 실행이라 --log-failed는 빈 글이다. gh run view <번호> --log로 본다.\n${꼬리글(로그결과.out)}` }, ...시험들] };
  }
  if (시험들.length) return { 시험수: 시험들.length, 실패: 시험들 };
  const 단계 = 단계읽기();
  if (단계.못읽음) return 단계;
  if (단계.미기동) return { 시험수: 0, 미기동: true, 실패: [{ id: 빨간불.미기동식별자, 이름: 'GitHub 실행이 시작하지 못함', 위치: null, 발췌: '' }] };
  if (!단계.단계.length) return { 못읽음: '깨진 시험도 단계도 보이지 않는다' };
  const 꼬리 = 꼬리글(로그결과.out);
  return { 시험수: 0, 실패: 단계.단계.map((이름) => ({ id: 빨간불.단계식별자(이름), 이름: `단계 「${이름}」`, 위치: null, 발췌: 꼬리 })) };
}

/**
 * GitHub를 읽어 워크플로마다 { 워크플로, 색, 실행들: [{ run, sha, 시각, url, 제목, 읽음 }] }를 낸다(빨강이면 최신 빨강 둘까지).
 * 이미 읽은 실행(앞실행)은 로그를 다시 받지 않는다. 목록을 하나도 못 읽으면 { 못읽음 }.
 * 지금을 주면 사흘 치 성패(성패읽기)와 이번에 목록을 읽은 워크플로 이름(읽은흐름)도 낸다.
 */
function 깃허브읽기({ sh: 원래sh, 앞실행 = {}, 앞성패 = {}, 지금 = null, 파일들 = 흐름파일들, 시계 = Date.now }) {
  const 끝낼때 = 시계() + 읽기한도ms;
  const 줄인 = (ms) => Math.max(1000, Math.min(ms, 끝낼때 - 시계()));
  const sh = (cmd, args, 옵션 = {}) => (시계() >= 끝낼때 ? { ok: false, 사유: '시간 한도' } : 원래sh(cmd, args, { ...옵션, timeout: 줄인(옵션.timeout || 30e3) }));
  if (원래sh.여럿) {
    sh.여럿 = (명령들, 옵션 = {}) => (시계() >= 끝낼때 ? 명령들.map(() => ({ ok: false, 사유: '시간 한도' }))
      : 원래sh.여럿(명령들, { ...옵션, timeout: 줄인(옵션.timeout || 30e3), 전체ms: 줄인(옵션.전체ms || 읽기한도ms) }));
  }
  const repo = 빨간불.저장소이름(sh);
  if (!repo) return { 못읽음: 'origin이 GitHub 저장소가 아니다' };
  const gh = 빨간불.gh실행(sh);
  const 여럿 = (목록, 옵션) => (gh.여럿 ? gh.여럿(목록, 옵션) : 목록.map((a) => gh(a, 옵션)));
  const 목록들 = 여럿(파일들.map((f) => ['run', 'list', '--repo', repo, '--branch', 'master', '--limit', '100', '--workflow', f,
    '--json', 'databaseId,attempt,workflowName,status,conclusion,createdAt,startedAt,updatedAt,headSha,displayTitle,event,url']), { timeout: 30e3, 전체ms: 목록한도ms });
  const 못본 = [], 흐름들 = [], 모든실행 = [], 캐시 = 빨간불.새캐시();
  const 재시도 = new Map(); // 같은 실행을 다시 돌리면 번호는 그대로이고 로그만 바뀐다
  목록들.forEach((r, i) => {
    let runs = null;
    try { runs = r.ok ? JSON.parse(r.out) : null; } catch { runs = null; }
    if (!Array.isArray(runs)) { 못본.push(`${파일들[i]}: ${r.사유 || '출력이 JSON이 아니다'}`); return; }
    for (const r of runs) if (r.attempt > 1) 재시도.set(r.databaseId, r.attempt);
    모든실행.push(...runs);
  });
  if (못본.length === 파일들.length) return { 못읽음: 못본[0] };
  for (const w of 빨간불.끊김까지판정(gh, repo, 모든실행, 캐시, { 마감: Math.min(끝낼때, 시계() + 빨간불.끊김읽기한도ms), 시계 })) {
    // 견줄 두 실행 사이나 뒤에 한도에 끊긴 것인지 모르는 취소가 있으면 이번에 판정하지 않는다 — 이어 깨졌다고 맡기거나, 초록으로 보고 사건을 닫지 않게
    const 못 = (w.못읽은취소 || []).find((x) => !w.빨강들?.[1] || x.시각 > w.빨강들[1].시각);
    if (못) 못본.push(`${w.워크플로}: ${못.이유}`);
    else if (w.상태 === '빨강') 흐름들.push({ 워크플로: w.워크플로, 색: '빨강', 첫빨강: w.첫빨강, 첫빨강확실: w.첫빨강확실, 실행들: w.빨강들.slice(0, 2) });
    else if (w.상태 === '초록') 흐름들.push({ 워크플로: w.워크플로, 색: '초록', 실행들: [w.최신] });
  }
  for (const w of 흐름들) for (const r of w.실행들) r.열쇠 = 실행열쇠(r.run, 재시도.get(r.run));
  const 아는 = { ...앞실행 }; // 가끔 깨지는 것을 세느라 이미 읽은 실행도 다시 받지 않는다
  for (const r of Object.values(앞성패).flat()) if (Array.isArray(r.실패) && r.실패.length) 아는[실행열쇠(r.run, r.시도)] ||= { 시험수: r.실패.length, 실패: r.실패 };
  const 받을 = 흐름들.filter((w) => w.색 === '빨강').flatMap((w) => w.실행들).filter((r) => !아는[r.열쇠]);
  const 로그들 = 여럿(받을.map((r) => ['run', 'view', String(r.run), '--repo', repo, 빨간불.로그종류(r.run, 캐시)]), { timeout: 읽기한도ms, 전체ms: 읽기한도ms });
  const 새실행 = {};
  받을.forEach(({ run: id, 열쇠 }, i) => {
    const 읽음 = 실행실패(로그들[i], () => {
      const j = gh(['run', 'view', String(id), '--repo', repo, '--json', 'jobs'], { timeout: 10e3 });
      if (!j.ok) return { 못읽음: j.사유 };
      try {
        const jobs = JSON.parse(j.out).jobs || [];
        return { 미기동: 빨간불.미기동인가(jobs), 단계: 빨간불.깨진단계들(jobs) };
      } catch { return { 못읽음: '작업 목록이 JSON이 아니다' }; }
    }, 빨간불.끊긴자리(캐시.jobs.get(id)));
    if (읽음.못읽음) 못본.push(`run ${id}: ${읽음.못읽음}`);
    else 새실행[열쇠] = 읽음;
  });
  for (const w of 흐름들) for (const r of w.실행들) r.읽음 = w.색 === '빨강' ? 아는[r.열쇠] || 새실행[r.열쇠] || null : null;
  if (!지금) return { 흐름들, 못본 };
  // 더 받는 로그는 위에서 받은 것까지 합쳐 넷이고, 시간이 얼마 안 남았으면 다음 회차로 미룬다. 위에서 받아 본 실행은 못 읽었어도 이번에 또 받지 않는다
  const 받아본 = new Set(받을.map((r) => r.run)), 몇까지 = 끝낼때 - 시계() > 20e3 ? Math.max(0, 가끔.로그 - 받을.length) : 0;
  const { 성패, 모르는 } = 성패읽기({ 모든실행, 앞성패, 읽은: { ...아는, ...새실행 }, 지금ms: 지금.getTime() });
  const 더받을 = 모르는.filter((x) => !받아본.has(x.run)).slice(0, 몇까지);
  여럿(더받을.map((x) => ['run', 'view', String(x.run), '--repo', repo, 빨간불.로그종류(x.run, 캐시)]), { timeout: 읽기한도ms, 전체ms: 읽기한도ms }).forEach((로그, i) => {
    if (!로그 || !로그.ok) { 더받을[i].못받음 += 1; 못본.push(`run ${더받을[i].run}: ${(로그 && 로그.사유) || '로그를 못 받았다'}`); return; }
    더받을[i].실패 = 줄인실패(실행실패(로그, () => ({ 못읽음: '시험 이름이 없다' }))); // 시험 이름이 없으면 준비 단계에서 멈춘 것이라 다시 받지 않는다
  });
  return { 흐름들, 못본, 성패, 읽은흐름: [...new Set(모든실행.map((r) => r.workflowName))] };
}

/** 실행 하나에서 깨진 시험들을 줄여 남긴다 — 세지 않을 실행은 까닭만('많음' 통째로 깨짐, '시험없음' 시험이 돌기 전에 멈춤). */
const 줄인실패 = ({ 실패 = [], 시험수 = 0 }) => (실패.length > 가끔.많음 ? '많음' : !시험수 ? '시험없음'
  : 실패.map(({ id, 이름, 위치, 발췌 }) => ({ id, 이름, 위치, 발췌: String(발췌 || '').slice(0, 가끔.발췌) })));

/**
 * 사흘 치 성패 = { 워크플로: [{ run, 시도, 시각, 실패, 못받음, sha, url, 제목 }] }. 실행 번호마다 마지막 시도 하나만 만든 때 차례로 둔다.
 * 실패 = [] 통과, 목록 = 깨진 시험들, 글 = 세지 않을 까닭, null = 아직 로그를 못 읽음. 모르는 = 못 읽은 것들(덜 헛걸음한 것부터, 새것부터).
 * 앞서 모은 것에 이번 목록을 먼저 얹고 고른다 — 목록 밖으로 밀려난 실행도 잊지 않고, 다시 돌린 실행의 옛 결과는 남기지 않는다.
 */
function 성패읽기({ 모든실행, 앞성패, 읽은, 지금ms }) {
  const 합 = new Map(Object.entries(앞성패).map(([이름, 줄들]) => [이름, new Map(줄들.map((x) => [x.run, x]))]));
  for (const r of 모든실행) {
    if (!합.has(r.workflowName)) 합.set(r.workflowName, new Map());
    const 칸 = 합.get(r.workflowName), run = r.databaseId, 시도 = r.attempt || 1, 앞 = 칸.get(run);
    if (r.status !== 'completed' || !['success', 'failure'].includes(r.conclusion)) { 칸.delete(run); continue; } // 취소됐거나 다시 도는 중이다
    if (앞 && 앞.시도 === 시도 && 앞.실패) continue;
    const 본것 = 읽은[실행열쇠(run, 시도)];
    칸.set(run, { run, 시도, 시각: r.createdAt, 실패: r.conclusion === 'success' ? [] : 본것 ? 줄인실패(본것) : null, 못받음: 앞 && 앞.시도 === 시도 ? 앞.못받음 : 0,
      ...(r.conclusion === 'success' ? {} : { sha: String(r.headSha || ''), url: r.url, 제목: String(r.displayTitle || '').split('\n')[0] }) });
  }
  const 성패 = {}, 때 = (x) => Date.parse(x.시각);
  for (const [이름, 칸] of 합) {
    const 줄들 = [...칸.values()].filter((x) => 지금ms - 때(x) < 가끔.창ms).sort((a, b) => 때(a) - 때(b));
    if (줄들.length) 성패[이름] = 줄들;
  }
  return { 성패, 모르는: Object.values(성패).flat().filter((x) => !x.실패).sort((a, b) => a.못받음 - b.못받음 || 때(b) - 때(a)) };
}

// ── 판정(순수) ─────────────────────────────────────────────────────────────────

const 마지막 = (사건) => 사건.맡음[사건.맡음.length - 1] || null;

/** 통과했다가 다시 깨진 실행들(이어 깨진 것은 한 번). 실행들은 만든 때 차례이고, 뒤ms보다 나중에 만들어진 것만 센다. */
function 다시깨짐(실행들, 시험id, 뒤ms = 0) {
  let 통과 = false;
  return 실행들.filter((r) => {
    if (!Array.isArray(r.실패)) return false;
    const 깨짐 = r.실패.some((x) => x.id === 시험id), 다시 = 깨짐 && 통과 && Date.parse(r.시각) > 뒤ms;
    통과 = !깨짐;
    return 다시;
  });
}

/** 이 사건을 마지막으로 부르거나 맡거나 적은 때(ms). */
const 손댄때 = (e) => Math.max(0, ...[e.부른때, ...e.맡음.flatMap((m) => [m.시작, m.끝])].filter(Boolean).map((x) => Date.parse(x)));

/** 같은 시험의 다른 쪽 사건 id — 이어 깨진 것이면 가끔 깨진 것, 가끔 깨진 것이면 이어 깨진 것. */
const 짝id = (id) => (id.startsWith(가끔.머리) ? id.slice(가끔.머리.length) : `${가끔.머리}${id}`);

/** 사건들에 적힌 결과를 때 차례로. */
const 적힌결과 = (...사건들) => 사건들.filter(Boolean).flatMap((e) => [...(e.지난 || []), ...e.맡음.filter((m) => m.결과)]).sort((a, b) => Date.parse(a.끝) - Date.parse(b.끝));

/** 이 사건을 지금 맡길 수 있나 → null(맡긴다) 또는 기다리는 까닭. 둘째 = 두 빨강 실행 가운데 먼저 만들어진 것의 시각. 걷기의 흠이면 마지막으로 본 밤이다. */
function 기다릴까닭(사건, 둘째시각, 지금ms) {
  const m = 마지막(사건);
  if (사건.못고침) return '못 고침으로 남겼다';
  if (!m) return null;
  if (m.결과 === null) return 지금ms - Date.parse(m.시작) < 회차한도ms ? '맡은 회차가 도는 중이다' : null;
  if (사건.걷기) return Date.parse(둘째시각) > Date.parse(m.끝) + (걷기.쉬기[m.결과] || 0) ? null : `「${m.결과}」 뒤에 다시 걸은 밤을 기다린다`;
  if (다시볼결과.has(m.결과)) return Date.parse(둘째시각) > Date.parse(m.끝) ? null : `「${m.결과}」 뒤에 만들어진 실행 둘을 기다린다`;
  return null;
}

/** 걷기의 흠들을 같은 이름끼리 사건 하나로 묶는다. 고칠 사람이 다시 만들어 볼 수 있게 자리와 글은 가장 나중에 본 것부터 적는다. */
function 걷기묶기(흠들) {
  const 먼저 = (칸) => (a, b) => Date.parse(a[칸]) - Date.parse(b[칸]);
  return [...Map.groupBy([...흠들].sort(먼저('처음')).sort((a, b) => 먼저('본때')(b, a)), (x) => `${걷기.머리}${흠이름(x)}`)].map(([id, 들]) => {
    const 자리 = 들.map(({ 열쇠, 폭들 }) => { const [쪽, 언어] = 열쇠.split('|'); return { 주소: /^https?:/.test(쪽) ? 쪽 : `https://${쪽}`, ...(/^(ko|en|mn)$/.test(언어) ? { 언어 } : {}), 폭들 }; });
    const 글들 = [...new Set(들.flatMap((x) => (x.글들?.length ? x.글들 : [x.글])))];
    return { id, 이름: `[${들[0].종류}] ${자리[0].주소}${들.length > 1 ? ` 외 ${들.length - 1}곳` : ''}: ${글들[0]}`, 처음: [...들].sort(먼저('처음'))[0].처음, 본때: 들[0].본때, 자리: 자리.slice(0, 12), 글들: 글들.slice(0, 12) };
  });
}

/**
 * 앞 상태와 읽은 것으로 새 상태와 맡길 사건을 정한다. 아무것도 쓰지 않는다. 밤흠 = 걷기읽기()가 낸 흠들(null이면 걷기의 사건은 그대로 둔다).
 * @returns {{ 새상태, 맡길: string[], 기다림: { id, 까닭 }[], 첫깨짐: string[] }}
 */
function 판정({ 앞, 읽음, 밤흠 = null, 지금 = new Date() }) {
  const 지금ms = 지금.getTime(), 때 = 지금.toISOString();
  const 새 = JSON.parse(JSON.stringify(앞));
  새.판 = 1;
  새.본때 = 때;
  const 맡길 = [], 기다림 = [], 첫깨짐 = [], 남길실행 = {};
  const 맡기기 = (id, e, 까닭) => {
    if (까닭) { 기다림.push({ id, 까닭 }); return; }
    if (e.맡음.length >= 맡음한도) e.못고침 = { 때, 글: `${맡음한도}번 맡겼지만 다시 깨집니다` };
    else if (e.부름 >= 부름한도) e.못고침 = { 때, 글: `${부름한도}번 불렀지만 고칠 회차가 시작하지 못했습니다` };
    if (e.못고침) 기다림.push({ id, 까닭: '못 고침으로 남겼다' }); else 맡길.push(id);
  };
  // 걷기의 흠은 GitHub를 못 읽은 회차에도 맡긴다. 시험 뒤에 넷까지만 붙인다
  const 마무리 = () => {
    const 이번 = 맡길.slice(0, 한회차사건), 본것 = new Set(); // 넘친 것은 세지 않고 두어 다음 회차가 맡는다
    맡길.length = 0;
    for (const { id, 이름, ...본대로 } of 밤흠 ? 걷기묶기(밤흠) : []) {
      // 사라졌다 돌아온 흠도 같은 사건이다. 맡긴 횟수와 「공개 남음」 뒤에 기다릴 날을 이어 세야 같은 것을 날마다 다시 맡기지 않는다
      let e = 새.사건[id];
      if (!e || e.닫힘) e = 새.사건[id] = { 워크플로: 걷기.이름, 처음: 때, 맡음: [], ...e, 부름: 0, 못고침: null, 닫힘: null };
      Object.assign(e, { 이름, 위치: 본대로.자리[0].주소, 지금깨짐: true, 걷기: 본대로 });
      본것.add(id);
      맡기기(id, e, 기다릴까닭(e, 본대로.본때, 지금ms) || (맡길.length >= 걷기.한회차 ? '다음 회차가 맡는다' : null));
    }
    if (밤흠) for (const [id, e] of Object.entries(새.사건)) if (e.걷기 && !e.닫힘 && !본것.has(id)) Object.assign(e, { 닫힘: 때, 지금깨짐: false });
    이번.push(...맡길);
    for (const id of 이번) Object.assign(새.사건[id], { 부름: 새.사건[id].부름 + 1, 부른때: 때 });
    새.맡길 = 이번;
    for (const [id, e] of Object.entries(새.사건)) if (e.닫힘 && 지금ms - Date.parse(e.닫힘) > 닫은것보관ms) delete 새.사건[id];
    return { 새상태: 새, 맡길: 이번, 기다림, 첫깨짐 };
  };
  const 못읽은까닭 = 읽음.못읽음 || (읽음.못본 || [])[0];
  if (못읽은까닭) 새.못읽음 = { 처음: 앞.못읽음?.처음 || 때, 회수: (앞.못읽음?.회수 || 0) + 1, 까닭: String(못읽은까닭).slice(0, 200) };
  else delete 새.못읽음;
  if (읽음.못읽음) return 마무리();
  for (const w of 읽음.흐름들) {
    const 내사건 = Object.entries(새.사건).filter(([, e]) => e.워크플로 === w.워크플로 && !e.닫힘 && !e.가끔); // 가끔 깨지는 것은 초록 한 번으로 닫지 않는다
    if (w.색 === '초록') {
      for (const [, e] of 내사건) { e.닫힘 = 때; e.지금깨짐 = false; }
      continue;
    }
    for (const r of w.실행들) if (r.읽음) 남길실행[r.열쇠] = r.읽음;
    const [새것, 앞것] = w.실행들;
    if (!새것 || !새것.읽음) continue; // 최신 빨강을 못 읽었으면 이 워크플로는 이번에 판정하지 않는다
    const 사건id = (x) => `${w.워크플로}:${x.id}`;
    const 새실패 = new Map(새것.읽음.실패.map((x) => [사건id(x), x]));
    const 앞실패 = new Set(앞것 && 앞것.읽음 ? 앞것.읽음.실패.map(사건id) : []);
    for (const [id, e] of 내사건) {
      // 지난번에 본 실행과 지금 빨간 줄 사이에 초록이 있었으면 그때 풀린 것이다. 다시 깨졌으면 아래에서 새 사건으로 연다
      const 본것 = e.실행 && e.실행[0];
      if (w.첫빨강확실 && w.첫빨강 && 본것 && Date.parse(w.첫빨강.시각) > Date.parse(본것.시각)) { e.닫힘 = 때; e.지금깨짐 = false; continue; }
      // 시험이 하나도 안 돈 실행에서는 그 시험이 어떤지 모른다 — 앞서 본 대로 둔다(못 고친 것이 아침 알림에서 빠지지 않게)
      if (새실패.has(id)) e.지금깨짐 = true; else if (새것.읽음.시험수 > 0) e.지금깨짐 = false;
      if (e.미기동 && !새것.읽음.미기동) { e.닫힘 = 때; e.지금깨짐 = false; continue; } // 다음 실행이 시작했으면 미기동은 끝났다
      // 시험이 실제로 돈 빨강 둘에 모두 없어야 닫는다 — 앞 단계에서 멈춘 실행에는 그 시험이 안 보일 뿐이다
      if (!새실패.has(id) && 새것.읽음.시험수 > 0 && 앞것 && 앞것.읽음 && 앞것.읽음.시험수 > 0 && !앞실패.has(id)) e.닫힘 = 때;
    }
    for (const [id, x] of 새실패) {
      if (!앞실패.has(id)) { if (!새.사건[id] || 새.사건[id].닫힘) 첫깨짐.push(x.이름); continue; }
      let e = 새.사건[id];
      const 짝 = 새.사건[짝id(id)];
      if (!e || e.닫힘) {
        // 닫혔다가 다시 깨진 시험은 앞 회차들의 결과를 이어 보인다 — 흔들리는 시험이 「이미 풀림」만 되풀이하지 않게
        e = 새.사건[id] = { 워크플로: w.워크플로, 이름: x.이름, 위치: x.위치, 처음: 때, 부름: 0, 맡음: [], 지난: 적힌결과(e).slice(-5), 못고침: null, 닫힘: null };
      }
      Object.assign(e, { 이름: x.이름, 위치: x.위치, 발췌: x.발췌, 지금깨짐: true, 미기동: Boolean(새것.읽음.미기동),
        실행: [새것, 앞것].map((r) => ({ run: r.run, sha: r.sha, 시각: r.시각, url: r.url, 제목: r.제목 })),
        첫빨강: w.첫빨강 ? { sha: w.첫빨강.sha, 시각: w.첫빨강.시각, 제목: w.첫빨강.제목 } : null });
      if (새것.읽음.미기동 && !e.못고침) e.못고침 = { 때, 글: 'GitHub 실행이 시작하지 못했습니다. 코드가 아니라 결제나 사용 한도 쪽입니다' };
      // 가끔 깨지는 것으로 이미 맡겼거나 적은 시험이면 그 회차와 그 고침도 기다리고, 기다릴 것이 없으면 이쪽이 넘겨받는다
      const 까닭 = 기다릴까닭(e, 앞것.시각, 지금ms) || (짝 && !(짝.닫힘 && 짝.못고침) ? 기다릴까닭(짝, 앞것.시각, 지금ms) : null);
      if (!까닭 && 짝 && !짝.닫힘) Object.assign(짝, { 닫힘: 때, 지금깨짐: false });
      맡기기(id, e, 까닭);
    }
  }
  if (읽음.성패) 새.성패 = 읽음.성패;
  for (const 워크플로 of 읽음.읽은흐름 || []) {
    const 실행들 = (새.성패 || {})[워크플로] || [];
    const 시험들 = new Map(실행들.flatMap((r) => (Array.isArray(r.실패) ? r.실패.map((x) => [x.id, x]) : []))); // 같은 시험은 나중 실행의 글이 남는다
    for (const [시험id, x] of 시험들) {
      const id = `${가끔.머리}${워크플로}:${시험id}`, 이어 = 새.사건[짝id(id)];
      let e = 새.사건[id];
      if (!e || e.닫힘) {
        if (이어 && !이어.닫힘) continue; // 이어 깨진 사건으로 이미 보고 있다
        const 뒤ms = Math.max(...[이어, e].map((y) => (y ? 손댄때(y) : 0)));
        if (다시깨짐(실행들, 시험id, 뒤ms).length < 가끔.번) continue;
        e = 새.사건[id] = { 워크플로, 처음: 때, 부름: 0, 맡음: [], 지난: 적힌결과(e).slice(-5), 못고침: null, 닫힘: null };
      }
      const 깨진것 = 실행들.filter((r) => Array.isArray(r.실패) && r.실패.some((y) => y.id === 시험id));
      Object.assign(e, { 이름: x.이름, 위치: x.위치, 발췌: x.발췌, 지금깨짐: true, 첫빨강: null,
        가끔: { 끝난실행: 실행들.length, 깨짐: 깨진것.length, 다시: 다시깨짐(실행들, 시험id).length },
        실행: 깨진것.slice(-가끔.실행).reverse().map(({ run, sha, 시각, url, 제목 }) => ({ run, sha, 시각, url, 제목 })) });
      맡기기(id, e, 기다릴까닭(e, null, 지금ms));
    }
    for (const [id, e] of Object.entries(새.사건)) {
      if (!e.가끔 || e.닫힘 || e.워크플로 !== 워크플로) continue;
      const 이어 = 새.사건[짝id(id)]; // 새 실행이 없어 아직 빨간 채인 것은 닫지 않는다
      if (!시험들.has(짝id(id).slice(워크플로.length + 1)) && !(이어 && !이어.닫힘)) Object.assign(e, { 닫힘: 때, 지금깨짐: false });
    }
  }
  새.실행 = 남길실행; // 지금 보는 실행의 것만 남긴다
  return 마무리();
}

// ── 회차가 쓰는 명령 ───────────────────────────────────────────────────────────

/** 맡은 사건을 보이고, 시작이면 이 회차가 맡았다고 적는다(파일에 쓰는 것은 부르는 쪽). */
function 볼것(상태, { 시작 = false, 지금 = new Date() } = {}) {
  const ids = (상태.맡길 || []).filter((id) => 상태.사건[id] && !상태.사건[id].닫힘 && !상태.사건[id].못고침);
  if (시작) {
    for (const id of ids) {
      const e = 상태.사건[id], m = 마지막(e);
      if (m && m.결과 === null && 지금.getTime() - Date.parse(m.시작) < 회차한도ms) continue; // 같은 회차가 두 번 부른 것
      e.맡음.push({ 시작: 지금.toISOString(), 끝: null, 결과: null });
    }
  }
  return ids.map((id) => {
    const e = 상태.사건[id];
    if (e.걷기) return { id, 워크플로: e.워크플로, 흠: e.이름, 걷기: e.걷기, 맡은횟수: e.맡음.length, 앞결과: 적힌결과(e).map((m) => ({ 때: m.끝, 결과: m.결과, 커밋: m.커밋 || null, 글: m.글 })) };
    return { id, 워크플로: e.워크플로, 시험: e.이름, 위치: e.위치, 맡은횟수: e.맡음.length, 앞결과: 적힌결과(e, 상태.사건[짝id(id)]).map((m) => ({ 때: m.끝, 결과: m.결과, 커밋: m.커밋 || null, 글: m.글 })),
      실행: e.실행, 첫빨강: e.첫빨강, 오류: e.발췌, ...(e.가끔 ? { 가끔: `사흘 동안 끝난 실행 ${e.가끔.끝난실행}개 가운데 ${e.가끔.깨짐}개에서 깨졌고, 통과했다가 다시 깨진 것이 ${e.가끔.다시}번이다` } : {}) };
  });
}

/** 회차가 낸 결과를 상태에 적는다. 하나라도 틀리면 아무것도 적지 않고 던진다. 원격에있나(커밋) = 그 커밋이 origin/master에 있나. */
function 기록하기(상태, 입력, { 지금 = new Date(), 원격에있나 }) {
  if (!입력 || !Array.isArray(입력.사건) || !입력.사건.length) throw new Error('「사건」 배열이 비었다');
  const 새 = JSON.parse(JSON.stringify(상태));
  const 본 = new Set();
  for (const x of 입력.사건) {
    const e = x && 새.사건[x.id];
    if (!e) throw new Error(`모르는 사건 id: ${x && x.id}`);
    if (본.has(x.id)) throw new Error(`같은 id를 두 번 적었다: ${x.id}`);
    본.add(x.id);
    if (!결과들.has(x.결과)) throw new Error(`결과는 ${[...결과들].join(' · ')} 가운데 하나다: ${x.결과}`);
    if (typeof x.글 !== 'string' || !x.글.trim()) throw new Error(`${x.id}: 글이 비었다`);
    if (x.결과 === '공개 남음' && !e.걷기) throw new Error(`${x.id}: 「공개 남음」은 손님 걷기가 찾은 흠에만 적는다`);
    if (x.결과 === '고침' || x.결과 === '공개 남음') {
      if (!/^[0-9a-f]{7,40}$/.test(String(x.커밋 || ''))) throw new Error(`${x.id}: ${x.결과}에는 커밋이 있어야 한다`);
      if (!원격에있나(x.커밋)) throw new Error(`${x.id}: 커밋 ${x.커밋}이 origin/master에 없다 — 올라간 것을 확인한 뒤 적는다`);
    }
    const 끝 = 지금.toISOString(), 글 = x.글.trim().slice(0, 300);
    let m = 마지막(e);
    const 도는중 = Boolean(m) && m.결과 === null;
    if (!도는중 && !(새.맡길 || []).includes(x.id)) throw new Error(`${x.id}: 지금 맡은 사건이 아니다(이미 적었거나 닫혔다)`);
    if (!도는중) { m = { 시작: 끝, 끝: null, 결과: null }; e.맡음.push(m); }
    Object.assign(m, { 끝, 결과: x.결과, 글, ...(x.커밋 ? { 커밋: String(x.커밋) } : {}) });
    e.부름 = 0;
    if (x.결과 === '못 고침') e.못고침 = { 때: 끝, 글 };
    else if (e.가끔) Object.assign(e, { 닫힘: 끝, 지금깨짐: false }); // 그 뒤에 다시 세 번 깨지면 새로 연다
    새.맡길 = (새.맡길 || []).filter((id) => id !== x.id); // 적은 것은 다음 --볼것에 다시 나오지 않는다
  }
  return 새;
}

function 글인가(속) {
  try { new TextDecoder('utf-8', { fatal: true }).decode(속); return true; } catch { return false; }
}

/**
 * 새로 더한 시험만, 그 파일의 다른 시험이 이미 쓰는 건너뜀 줄(브라우저가 없는 PC에서 건너뛰는 것 같은)을 그대로 썼나.
 * 새 시험을 덩어리째 뺀 나머지에 앞 판의 줄이 차례대로 다 남아 있고 건너뜀 줄이 늘지 않았을 때만 그렇다. 불러오는 줄만은 새 시험에 쓸 것을 더하느라 바뀌어도 된다.
 */
function 새시험의건너뜀(앞글, 새글, 줄) {
  const 줄들 = (글) => 글.split('\n').map((x) => x.trimEnd()).filter((x) => x && !/^(?:import\b|const\b.*\brequire\()/.test(x));
  const 셈 = (들) => 들.filter((x) => x.trim().slice(0, 200) === 줄).length;
  const 앞 = 줄들(앞글), 있던 = new Set(앞), 남은 = [];
  let 닫는줄 = null;
  for (const x of 줄들(새글)) {
    if (닫는줄 !== null) { if (x === 닫는줄) 닫는줄 = null; continue; }
    if (/^\s*(?:test|it)(?:\.\w+)?\s*\(.*\{$/.test(x) && !있던.has(x)) 닫는줄 = `${/^\s*/.exec(x)[0]}});`;
    else 남은.push(x);
  }
  return 셈(앞) > 0 && 셈(남은) <= 셈(앞) && 남은.reduce((i, x) => i + (x === 앞[i] ? 1 : 0), 0) === 앞.length;
}

/** 작업본의 변경(커밋하지 않은 것과 origin/master에 없는 커밋)을 사람 없이 올려도 되나 → { 되나, 막힘: [까닭], 파일들, 줄 }. 못 읽으면 막는다. */
async function 고쳐도되나({ 뿌리, sh, 약화점검 = require('./lib/시험약화점검.js').inspectTestWeakening }) {
  const 막힘 = [];
  const git = (...args) => { const r = sh('git', ['-c', 'core.quotepath=off', ...args], { timeout: 60e3 }); if (!r.ok) throw new Error(`git ${args[0]}: ${r.사유}`); return r.out; };
  const 이름들 = (...args) => git('diff', '--name-only', '--no-renames', '-z', ...args).split('\0').filter(Boolean);
  const 바탕 = git('merge-base', 'HEAD', 'origin/master').trim();
  // 아래 판정은 작업본을 본다. 이미 커밋했거나 스테이징한 내용이 작업본과 다르면 본 것과 다른 것이 올라가므로 막는다
  const 커밋뒤 = new Set(이름들('HEAD')), 스테이징뒤 = new Set(이름들());
  const 어긋남 = [...이름들(바탕, 'HEAD').filter((f) => 커밋뒤.has(f)), ...이름들('--cached', 'HEAD').filter((f) => 스테이징뒤.has(f))];
  if (어긋남.length) 막힘.push(`커밋하거나 스테이징한 내용이 작업본과 다르다: ${[...new Set(어긋남)].slice(0, 3).join(', ')}`);
  let 줄 = 0;
  const 파일들 = [];
  for (const 칸 of git('diff', '--numstat', '--no-renames', '-z', 바탕).split('\0').filter(Boolean)) {
    const [더함, 뺌, ...이름] = 칸.split('\t');
    파일들.push(이름.join('\t'));
    if (더함 === '-') 막힘.push(`글이 아닌 파일을 바꿨다: ${이름.join('\t')}`);
    else 줄 += Number(더함) + Number(뺌);
  }
  const 새것들 = git('ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean);
  // .gitattributes가 글이 아니라고 한 파일(binary, -diff)은 git numstat가 「-」로 세는 것과 같게 막는다. 출력은 경로, diff, 값이 되풀이된다
  const 속성 = 새것들.length && 새것들.length <= 고침한도.파일 ? git('check-attr', '-z', 'diff', '--', ...새것들).split('\0') : [];
  const 글아님 = new Set(속성.filter((_, i) => i % 3 === 0 && 속성[i + 2] === 'unset'));
  for (const 이름 of 새것들) {
    파일들.push(이름);
    const 자리 = path.join(뿌리, 이름), 정보 = fs.lstatSync(자리);
    const 속 = 정보.isFile() && 정보.size <= 고침한도.바이트 ? fs.readFileSync(자리) : null;
    if (!속 || 글아님.has(이름) || 속.includes(0) || !글인가(속)) { 막힘.push(`글이 아니거나 너무 큰 새 파일이다: ${이름}`); continue; }
    줄 += 속.filter((b) => b === 10).length + (속.length && 속[속.length - 1] !== 10 ? 1 : 0); // git numstat와 같은 셈
  }
  if (!파일들.length) 막힘.push('바꾼 파일이 없다');
  if (파일들.length > 고침한도.파일) 막힘.push(`파일 ${파일들.length}개를 바꿨다(한도 ${고침한도.파일})`);
  if (줄 > 고침한도.줄) 막힘.push(`${줄}줄을 바꿨다(한도 ${고침한도.줄})`);
  const { 핵심승격경로인가 } = require('./lib/핵심경로.cjs');
  const { 관문인가 } = require('./lib/올리기전좁히기.cjs');
  for (const f of 파일들) if (핵심승격경로인가(f) || 관문인가(f)) 막힘.push(`사람 없이 고치지 않는 파일이다: ${f}`);
  const 약화 = 약화점검({ workDir: 뿌리, baseRef: 바탕, timeoutMs: 60_000 });
  const 괜찮나 = ({ file, kind, detail }) => {
    const 앞판 = kind === 'skip_added' && detail && sh('git', ['-c', 'core.quotepath=off', 'show', `${바탕}:${file}`], { timeout: 60e3 });
    return Boolean(앞판?.ok && 새시험의건너뜀(앞판.out, fs.readFileSync(path.join(뿌리, file), 'utf8'), detail));
  };
  const 찾은것 = 약화.findings || [], 약해짐 = 찾은것.filter((x) => !괜찮나(x));
  if (약화.ran !== true || 약해짐.length || (약화.weakened !== false && !찾은것.length) || 약화.truncated) { // 이 점검은 못 돌면 ran: false로 통과시킨다 — 여기서는 막는다
    막힘.push(`시험을 약하게 바꿨거나 다 못 봤다: ${약해짐.slice(0, 3).map((x) => `${x.file} ${x.kind}`).join(', ') || (약화.ran ? '일부만 봤다' : '점검이 돌지 못했다')}`);
  }
  return { 되나: 막힘.length === 0, 막힘, 파일들, 줄 };
}

/** 아침 점검이 부른다 — 알릴 것이 없으면 빈 배열. 상태 파일이 없으면(예약 전) 조용하다. */
function 점검({ 상태파일 = 상태경로(), 지금 = new Date() } = {}) {
  let s;
  try { if (!fs.existsSync(상태파일)) return []; s = 상태읽기(상태파일); } catch { return ['GitHub 시험 고침 감시의 상태 파일을 읽지 못했습니다']; }
  const 문제 = [], 지금ms = new Date(지금).getTime();
  // 가끔 깨지는 것은 마지막으로 깨진 지 하루가 안 됐을 때만 싣는다
  const 남은 = Object.values(s.사건).filter((e) => e.못고침 && !e.닫힘 && !e.걷기 && (e.가끔 ? 지금ms - Date.parse(e.실행[0].시각) < 가끔.지금ms : e.지금깨짐));
  for (const e of 남은.slice(0, 3)) 문제.push(`GitHub에서 깨지는 시험을 AI가 고치지 못했습니다: ${String(e.이름).slice(0, 80)} (${String(e.못고침.글).slice(0, 120)})`);
  if (남은.length > 3) 문제.push(`AI가 고치지 못한 GitHub 시험이 그 밖에 ${남은.length - 3}개 더 있습니다`);
  if (s.못읽음 && 지금ms - Date.parse(s.못읽음.처음) > 못읽음알림ms) {
    문제.push(`GitHub 시험 결과를 ${Math.floor((지금ms - Date.parse(s.못읽음.처음)) / 시간)}시간째 읽지 못했습니다(${s.못읽음.까닭})`);
  }
  return 문제;
}

/** 아침 점검이 부른다 — 손님 걷기가 찾은 흠 가운데 못 고친 것, 고쳐 두고 내보내기만 남은 것, 하루 안에 고친 것. */
function 걷기점검({ 상태파일 = 상태경로(), 지금 = new Date() } = {}) {
  let 사건들;
  try { 사건들 = Object.values(상태읽기(상태파일).사건).filter((e) => e.걷기); } catch { return []; } // 못 읽는 파일은 점검()이 말한다
  const 지금ms = new Date(지금).getTime(), 적은것 = (e) => e.맡음.findLast((m) => m.결과); // 다시 맡아 고치는 동안에는 앞 결과가 아직 맞는 말이다
  const 줄 = (들, 머리, 글) => 들.map((e) => `${머리}: ${String(글(e)).slice(0, 160)}`);
  return [
    ...줄(사건들.filter((e) => e.못고침 && !e.닫힘), 걷기.못고친말, (e) => `${e.이름.slice(0, 90)} (${e.못고침.글})`),
    ...줄(사건들.filter((e) => 적은것(e)?.결과 === '공개 남음' && !e.닫힘), 걷기.남은말, (e) => 적은것(e).글),
    ...줄(사건들.filter((e) => 적은것(e)?.결과 === '고침' && 지금ms - Date.parse(적은것(e).끝) < 24 * 시간), 걷기.고친말, (e) => 적은것(e).글),
  ];
}

// ── 명령 ───────────────────────────────────────────────────────────────────────

function 원격확인(sh) {
  let 받음 = false;
  return (커밋) => {
    if (!받음) {
      const r = sh('git', ['fetch', '-q', 'origin', 'master'], { timeout: 60e3 });
      if (!r.ok) throw new Error(`origin을 받지 못해 커밋이 올라갔는지 확인하지 못했다: ${r.사유}`);
      받음 = true;
    }
    return sh('git', ['merge-base', '--is-ancestor', 커밋, 'origin/master'], { timeout: 30e3 }).ok;
  };
}

function 실행(argv, { 환경 = process.env, 지금 = new Date(), sh: 준sh = null, 읽기 = 깃허브읽기 } = {}) {
  const 값 = (이름) => { const i = argv.indexOf(이름); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : null; };
  const 파일 = 상태경로(환경);
  const 저장소 = 값('--저장소');
  const sh = 준sh || 빨간불.실행기(저장소 ? path.resolve(저장소) : undefined);
  if (argv.includes('--볼것')) {
    const s = 상태읽기(파일), 시작 = argv.includes('--시작');
    const 목록 = 볼것(s, { 시작, 지금 });
    if (시작 && 목록.length) 상태쓰기(파일, s);
    return { code: 0, out: { 볼: 목록 } };
  }
  if (argv.includes('--기록')) {
    const 입력파일 = 값('--기록');
    if (!입력파일) throw new Error('--기록 뒤에 결과 파일을 준다');
    const 새 = 기록하기(상태읽기(파일), JSON.parse(fs.readFileSync(입력파일, 'utf8').replace(/^\uFEFF/, '')), { 지금, 원격에있나: 원격확인(sh) });
    상태쓰기(파일, 새);
    return { code: 0, out: { 기록: '적었다', 상태파일: 파일 } };
  }
  const 앞 = 상태읽기(파일);
  const 읽음 = 읽기({ sh, 앞실행: 앞.실행, 앞성패: 앞.성패 || {}, 지금 });
  const r = 판정({ 앞, 읽음, 밤흠: 걷기읽기(파일, 지금), 지금 });
  const 작업 = 값('--작업');
  if (작업) 상태쓰기(파일, r.새상태);
  const 화면 = r.맡길.filter((id) => r.새상태.사건[id].걷기).length, 시험 = r.맡길.length - 화면;
  const 까닭 = [읽음.못읽음 && `GitHub를 못 읽었다: ${읽음.못읽음}`, 시험 && `두 번 이어 깨졌거나 깨졌다 말았다 하는 시험 ${시험}개`, 화면 && `손님 걷기가 찾은 흠 ${화면}개`].filter(Boolean).join(', ')
    || `맡길 것 없음(한 번 깨짐 ${r.첫깨짐.length} · 기다림 ${r.기다림.length})`;
  const 공통 = { 작업: 작업 || 작업이름, 까닭, 맡길: r.맡길.map((id) => r.새상태.사건[id].이름), 기다림: r.기다림.map((x) => ({ 시험: r.새상태.사건[x.id].이름, 까닭: x.까닭 })),
    첫깨짐: r.첫깨짐, 못본: 읽음.못본 || [] };
  return r.맡길.length ? { code: 4, out: { 판정: 'escalate', 완결: false, ...공통 } } : { code: 0, out: { 판정: 'l0_completed', 완결: true, ...공통 } };
}

async function main(argv) {
  if (argv.includes('--고쳐도되나')) {
    // 스크립트가 있는 곳이 아니라 지금 선 작업본을 본다 — 공용 작업본의 스크립트를 회차 사본에서 불러도 사본의 변경을 본다
    const i = argv.indexOf('--저장소'), 선곳 = i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : process.cwd();
    const 위 = 빨간불.실행기(선곳)('git', ['rev-parse', '--show-toplevel'], { timeout: 30e3 });
    if (!위.ok) throw new Error(`git 작업본이 아니다: ${선곳}`);
    const 뿌리 = path.resolve(위.out.trim());
    const r = await 고쳐도되나({ 뿌리, sh: 빨간불.실행기(뿌리) });
    return { code: r.되나 ? 0 : 3, out: { 작업본: 뿌리, ...r } };
  }
  return 실행(argv);
}

if (require.main === module) {
  main(process.argv.slice(2)).then(({ code, out }) => {
    console.log(JSON.stringify(out, null, process.argv.includes('--작업') ? 0 : 2));
    process.exitCode = code;
  }, (e) => {
    console.error(`[ci고침감시] ${e.message}`);
    process.exitCode = 2;
  });
}

module.exports = { 판정, 볼것, 기록하기, 고쳐도되나, 점검, 걷기점검, 실행, 깃허브읽기, 실행실패, 발췌기, 상태읽기, 상태경로, 작업이름, 흐름파일들, 맡음한도, 부름한도, 회차한도ms, 한회차사건 };
