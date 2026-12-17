#!/usr/bin/env node
'use strict';
/**
 * 팁 장부 동기(2026-11-16) — Workspace 「공유한 게시물」(workspace.synk.im/?tab=tips)과 팁 장부(구글 시트 「팁」 탭)를 잇는 AI 없는 도구.
 * 계약: docs/마케팅/온라인마케팅지도/engagement/company/TIP-SHARES.md
 *
 *   node tools/팁장부동기.js                       미리 보기 — 장부와 카드로 줄을 만들어 진행별 수만 보인다(로그인 · 쓰기 없음)
 *   node tools/팁장부동기.js --실행                 한 회차: 요청 가져가기 → 장부 상태 쓰기 → 줄 올리기 → 로그아웃
 *   node tools/팁장부동기.js --실행 --카드뿌리 <작업본>   그 작업본의 카드로 줄을 만든다(시안을 막 만든 회차 작업본). 거기서 본 시안을 2시간 기억한다
 *   node tools/팁장부동기.js 적용중 [--json]         장부에서 상태가 「적용 중」인 줄 전부(synk-card-apply 「고르기」용, 로그인 없음)
 *   공통: --json(결과를 JSON 한 줄로) · --조용히(정상이면 한 줄만)
 *
 * 장부 주소와 토큰은 %LOCALAPPDATA%/hermes/synk-tip-ledger.json에서, 상태 칸을 쓰는 상태열쇠는 Windows 자격 보관소 SYNK/SNS/tip-ledger-status에서 읽는다.
 * 어느 값도 출력하거나 파일에 쓰지 않는다(저장소는 공개다). 작업실은 tools/작업실예약.js connect(작업실 자동화 계정)로 들어가고 끝에 늘 로그아웃한다.
 * 상태 칸은 Workspace에서 누른 요청만 「새로」 → 「적용 중」 · 「버림」으로 쓴다. 장부의 다른 칸과 카드는 바꾸지 않는다.
 * 끝 코드: 0 정상 · 1 실패 · 2 인자 오류 · 3 작업실 자격 없음 · 4 다른 동기가 도는 중 · 5 상태열쇠 없음(줄은 올렸고 요청은 남김)
 * Windows 예약 「SYNK tip ledger sync」(5분마다, tools/팁장부동기예약/)가 운영 사본에서 --실행 --조용히로 부른다.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const 루트 = path.resolve(__dirname, '..');
const 로컬앱 = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
/** systemd LoadCredential 파일 경로($CREDENTIALS_DIRECTORY/이름). 없으면 빈 글. */
const 자격파일 = (이름) => {
  const 파일 = process.env.CREDENTIALS_DIRECTORY && path.join(process.env.CREDENTIALS_DIRECTORY, 이름);
  return 파일 && fs.existsSync(파일) ? 파일 : '';
};
function 설정파일() {
  const 준 = process.env.SYNK_TIP_LEDGER_CONFIG || 자격파일('tip-ledger.json');
  if (준) return 준;
  const 기본 = path.join(로컬앱, 'synk', 'tip-ledger.json');
  return fs.existsSync(기본) ? 기본 : path.join(로컬앱, 'hermes', 'synk-tip-ledger.json');
}
const 상태자리 = process.env.SYNK_TIP_SYNC_STATE || path.join(로컬앱, 'synk', '팁장부동기');
const 상태열쇠이름 = 'SYNK/SNS/tip-ledger-status';
const 기억시간 = 2 * 3600 * 1000;
const 잠금낡음 = 10 * 60 * 1000;
// 회사 서버 tip-shares.mjs의 TIP_SHARE_LIMITS와 같은 값. 서버가 넘으면 거절하므로 여기서 자른다.
const 한도 = Object.freeze({ 줄: 300, 바이트: 900000, 요약: 400, 사유: 800, 대상: 120, 진행글: 200, 시안글: 300, 주소: 1000, 게시물ID: 80 });
const 종류값 = ['디자인 참고', 'AI 작업 팁', '도구·서비스', '기타'];
const 상태값 = ['새로', '적용 중', '적용함', '버림'];
const 제어 = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const 제어검사 = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const 접수인스타호스트 = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);
const 접수유튜브호스트 = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const 수집제한시간 = 135_000; // run-hidden.py 240초 회차 제한 안에서 안전하게 정산 · 즉시판단까지 끝낸다(GPT TIP-02)
const 기본회차예산 = 185_000;
const 접수기록보관 = 48 * 3600 * 1000;

const 문제 = (code, message, 끝코드 = 1) => Object.assign(new Error(message), { code, 끝코드 });

/** 구글 시트 수식 실행 방지: 앞 공백/탭 뒤 =, +, -, @ 또는 선두 탭/CR이면 작은따옴표를 붙인다. */
function 수식방지(값) {
  const 글 = String(값 ?? '').replace(제어, '');
  return /^[\t\r ]*[=+\-@]|^[\t\r]/.test(글) ? `'${글}` : 글;
}

const 인스타예약어 = new Set(['audio', 'reel', 'reels', 'p', 'tv', 'share']);
function 유튜브시각인자(u) {
  const raw = String(u.searchParams.get('t') || u.searchParams.get('start') || '').trim();
  if (!raw || raw.length > 16) return '';
  return /^(?:\d+s?|\d+h(?:\d+m)?(?:\d+s)?|\d+m(?:\d+s)?)$/i.test(raw) ? raw : '';
}

/** PC 수집기 실행 전 2차 주소 허용 검사 및 식별자 분리: https · 포트 없음 · 인증 없음 · Instagram/YouTube 게시물·영상만. */
function 접수주소해석(값, { allowHttp = false } = {}) {
  const 글 = String(값 ?? '').trim();
  if (!글 || 글.length > 한도.주소 || 제어검사.test(글) || /[\r\n]/.test(글)) return null;
  let u; try { u = new URL(글); } catch { return null; }
  const protocols = allowHttp ? ['https:', 'http:'] : ['https:'];
  if (!protocols.includes(u.protocol) || !u.hostname || u.port || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (접수인스타호스트.has(host)) {
    const share = /^\/share\/(?:(p|reel|reels|tv)\/)?([A-Za-z0-9_-]{1,80})\/?$/i.exec(u.pathname);
    if (share) {
      if (인스타예약어.has(share[2].toLowerCase())) return null;
      const sub = share[1] ? `${share[1].toLowerCase() === 'reels' ? 'reel' : share[1].toLowerCase()}/` : '';
      const idx = u.searchParams.get('img_index');
      const qs = idx && /^\d{1,3}$/.test(idx) ? `?img_index=${idx}` : '';
      return { url: `https://www.instagram.com/share/${sub}${share[2]}/${qs}`, postId: '', key: `ig-share:${share[2]}`, isShare: true };
    }
    const m = /^\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{1,80})\/?$/i.exec(u.pathname);
    if (!m || 인스타예약어.has(m[2].toLowerCase())) return null;
    const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
    const idx = u.searchParams.get('img_index');
    const qs = idx && /^\d{1,3}$/.test(idx) ? `?img_index=${idx}` : '';
    return { url: `https://www.instagram.com/${kind}/${m[2]}/${qs}`, postId: m[2], key: `ig:${m[2]}`, isShare: false };
  }
  if (접수유튜브호스트.has(host)) {
    const tParam = 유튜브시각인자(u);
    if (host === 'youtu.be') {
      const m = /^\/([A-Za-z0-9_-]{1,80})\/?$/.exec(u.pathname);
      return m ? { url: `https://www.youtube.com/watch?v=${m[1]}${tParam ? `&t=${tParam}` : ''}`, postId: m[1], key: `yt:${m[1]}`, isShare: false } : null;
    }
    if (/^\/watch\/?$/.test(u.pathname)) {
      const v = u.searchParams.get('v') || '';
      return /^[A-Za-z0-9_-]{1,80}$/.test(v) ? { url: `https://www.youtube.com/watch?v=${v}${tParam ? `&t=${tParam}` : ''}`, postId: v, key: `yt:${v}`, isShare: false } : null;
    }
    const m = /^\/(shorts|live|embed)\/([A-Za-z0-9_-]{1,80})\/?$/i.exec(u.pathname);
    if (!m) return null;
    const kind = m[1].toLowerCase();
    if (!allowHttp && kind === 'embed' && String(u.searchParams.get('end') || '').trim()) return null;
    const url = kind === 'shorts'
      ? `https://www.youtube.com/shorts/${m[2]}${tParam ? `?t=${tParam}` : ''}`
      : `https://www.youtube.com/watch?v=${m[2]}${tParam ? `&t=${tParam}` : ''}`;
    return { url, postId: m[2], key: `yt:${m[2]}`, isShare: false };
  }
  return null;
}

function 접수주소검사(값) {
  return 접수주소해석(값)?.url || '';
}

/**
 * 대상 경로가 뿌리 폴더 안쪽에 엄격히 들어있는지 검사한다(GPT TIP-01).
 * 문자열 비교뿐 아니라 모든 구성요소의 lstat(심볼릭 링크 · Windows NTFS 정션)과 실제 경로(realpath)까지 검사한다.
 */
function 안쪽경로(뿌리, 대상) {
  if (!대상) return null;
  const 기준 = path.resolve(String(뿌리));
  const 풀림 = path.resolve(String(대상));
  const 상대 = path.relative(기준, 풀림);
  if (!상대 || 상대.startsWith('..') || path.isAbsolute(상대)) return null;
  let 기준실제 = 기준;
  try {
    const 기준상태 = fs.lstatSync(기준);
    if (기준상태.isSymbolicLink()) return null;
    기준실제 = fs.realpathSync.native(기준);
  } catch (e) {
    if (e.code !== 'ENOENT') return null;
  }
  const 조각들 = 상대.split(path.sep).filter(Boolean);
  let 현재 = 기준;
  let 존재끝 = null;
  for (const 조각 of 조각들) {
    현재 = path.join(현재, 조각);
    try {
      const st = fs.lstatSync(현재);
      if (st.isSymbolicLink()) return null;
      존재끝 = 현재;
    } catch (e) {
      if (e.code === 'ENOENT') break;
      return null;
    }
  }
  if (존재끝) {
    try {
      const 실제 = fs.realpathSync.native(존재끝);
      const 실제상대 = path.relative(기준실제, 실제);
      if (!실제상대 || 실제상대.startsWith('..') || path.isAbsolute(실제상대)) return null;
    } catch { return null; }
  }
  return 풀림;
}

// ── 글 다듬기 ──
function 자르기(값, 최대, { 한줄 = false } = {}) {
  let 글 = String(값 ?? '').replace(/\r\n?/g, '\n').replace(제어, '').trim();
  if (한줄) 글 = 글.replace(/\s*\n\s*/g, ' ');
  return 글.length > 최대 ? 글.slice(0, 최대 - 1).trimEnd() + '…' : 글;
}
/** http · https만. 추적 꼬리(utm_* · igsh · igshid · fbclid)는 뗀다. 아니면 빈 글. */
function 주소(값) {
  const 글 = String(값 ?? '').trim();
  if (!글) return '';
  let u; try { u = new URL(글); } catch { return ''; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|igsh|igshid$|fbclid$)/i.test(k)) u.searchParams.delete(k);
  const 끝 = u.href;
  return 끝.length <= 한도.주소 ? 끝 : '';
}
function 공유일(값) {
  const 글 = String(값 ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}(?: \d{1,2}:\d{2})?$/.test(글) ? 글 : '';
}

// ── 판단과 진행 ──
const 언제판단 = { 지금: '시안', '그 작업 때': '기록', '안 맞음': '기각' };
function 머리판단(적용안) { const m = /^\s*\[(시안|기록|기각)\]/.exec(String(적용안 || '')); return m ? m[1] : ''; }
function 카드링크(카드) {
  if (!카드) return '';
  if (String(카드.시안 || '').trim()) return String(카드.시안).trim();
  // 「시안 대기 — <링크>」(11-16부터) 또는 옛 「시안 대기 — <자리 설명>」(11-12 판). 링크가 있으면 링크, 없으면 설명 전체.
  const m = /^시안 대기\s*[—–-]\s*(.+)$/.exec(String(카드.상태 || '').trim());
  if (!m) return '';
  const 링크 = /(https?:\/\/[^\s)」>]+)/.exec(m[1]);
  return 링크 ? 링크[1] : m[1].trim();
}

/**
 * 장부 줄 하나(웹앱 list의 칸) + 그 줄의 카드 머리(없으면 null) → 회사 서버 줄.
 * 카드가 이긴다: 카드의 기각 · 판단 > 적용안 머리 > 카드 언제 > 장부 언제. 진행은 장부의 버림 · 적용함 · 적용 중이 먼저다.
 */
function 줄만들기(장부줄, 카드) {
  const 카드상태 = String(카드?.상태 || '').trim();
  const 판단됨 = Boolean(String(장부줄['Claude 날짜'] || '').trim()) || Boolean(카드);
  let 판단 = '';
  if (판단됨) {
    if (카드 && /^기각/.test(카드상태)) 판단 = '기각';
    else if (카드 && ['시안', '기록'].includes(String(카드.판단 || '').trim())) 판단 = String(카드.판단).trim();
    else 판단 = 머리판단(장부줄.적용안) || 언제판단[String(카드?.언제 || '').trim()] || 언제판단[String(장부줄.언제 || '').trim()] || '';
  }
  const 링크 = 판단 === '시안' ? 카드링크(카드) : '';
  const 시안주소 = 주소(링크);
  const draft = !링크 ? null : 시안주소 ? { url: 시안주소 } : { text: 자르기(링크, 한도.시안글, { 한줄: true }) };
  let 사유 = 장부줄['가져올 것'];
  if (판단 === '기각') {
    const 카드사유 = /^기각/.test(카드상태) ? 카드상태.replace(/^기각\s*[—–-]?\s*/, '') : '';
    사유 = 카드사유 || String(장부줄.적용안 || '').replace(/^\s*\[기각\]\s*/, '').replace(/^사유\s*:\s*/, '');
  }
  const 원상태 = String(장부줄.상태 || '').trim();
  const 장부상태 = 상태값.includes(원상태) ? 원상태 : '새로';
  let stage, stageNote = '';
  // 사람이 상태 칸에 네 값 밖의 글을 적었으면 고를 수 없게 보류로 보이고 그 글을 그대로 알린다. 빈 칸은 새 줄이다.
  if (원상태 && !상태값.includes(원상태)) { stage = '보류'; stageNote = 자르기(`장부 상태 칸: ${원상태}`, 한도.진행글, { 한줄: true }); }
  else if (장부상태 === '버림') stage = '버림';
  else if (장부상태 === '적용함' || /^적용함/.test(카드상태)) stage = '적용함';
  else if (장부상태 === '적용 중' || /^적용 중/.test(카드상태)) stage = '적용 중';
  else if (/^보류/.test(카드상태)) { stage = '보류'; stageNote = 자르기(카드상태.replace(/^보류\s*[—–-]?\s*/, ''), 한도.진행글, { 한줄: true }); }
  else if (!판단) stage = '판단 전';
  else if (판단 !== '시안') stage = 판단;
  else if (draft) stage = '시안 나옴';
  else if (/^시안 만드는 중/.test(카드상태)) stage = '시안 만드는 중';
  else stage = '시안 차례';
  const 게시물ID = String(장부줄.게시물ID || '').trim();
  return {
    row: Number(장부줄.row),
    postId: /^[A-Za-z0-9_-]{0,80}$/.test(게시물ID) ? 게시물ID : '',
    sharedAt: 공유일(장부줄.날짜),
    url: 주소(장부줄.링크),
    summary: 자르기(장부줄.요약, 한도.요약),
    kind: 종류값.includes(String(장부줄.종류 || '').trim()) ? String(장부줄.종류).trim() : (String(장부줄.종류 || '').trim() ? '기타' : ''),
    target: 자르기(장부줄.어디에, 한도.대상, { 한줄: true }),
    verdict: 판단,
    note: 자르기(사유, 한도.사유),
    status: 장부상태,
    stage,
    stageNote,
    draft,
  };
}

/** 카드 목록(파일 이름 → 머리)에서 장부 카드 칸(docs/참고카드/카드/x.md)의 카드를 찾는다. */
function 카드찾기(카드표, 카드칸) {
  const 이름 = path.basename(String(카드칸 || '').trim().replace(/\\/g, '/'));
  return 이름 && 카드표.get(이름) || null;
}

/** 장부 줄들 + 카드표 → 올릴 줄 묶음(새것부터, 300줄 · 900KB 안). */
function 묶음만들기(장부줄들, 카드표) {
  const 줄들 = 장부줄들
    .filter((r) => Number.isSafeInteger(Number(r.row)) && Number(r.row) >= 2)
    .map((r) => 줄만들기(r, 카드찾기(카드표, r.카드)))
    .sort((a, b) => b.row - a.row)
    .slice(0, 한도.줄);
  while (줄들.length && Buffer.byteLength(JSON.stringify(줄들)) > 한도.바이트) 줄들.pop();
  return 줄들;
}

// ── 카드 ──
function 카드읽기(뿌리) {
  const r = spawnSync(process.execPath, [path.join(뿌리, 'tools', '참고카드_목록.js'), '--json'], { cwd: 뿌리, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  if (r.status !== 0) throw 문제('CARDS', `카드 목록을 읽지 못했다(${뿌리}): ${String(r.stderr || '').trim().slice(-200)}`);
  const 목록 = JSON.parse(r.stdout);
  return new Map(목록.filter((c) => !c.오류).map((c) => [c.파일, c]));
}

/** 카드뿌리에서 본 시안을 기억하고(2시간), 기억과 지금 카드를 합친다. 운영 사본이 아직 그 커밋을 못 받았을 때 단추가 사라지지 않게. */
function 기억합치기(카드표, 뿌리카드표, 기억, 지금) {
  const 남김 = {};
  for (const [파일, 값] of Object.entries(기억 || {})) if (지금 - Date.parse(값.at) < 기억시간) 남김[파일] = 값;
  if (뿌리카드표) for (const [파일, 카드] of 뿌리카드표) if (카드링크(카드)) 남김[파일] = { at: new Date(지금).toISOString(), 판단: 카드.판단 || '', 상태: 카드.상태 || '', 시안: 카드링크(카드) };
  const 합친 = new Map(카드표);
  // 뿌리 작업본은 갈라진 뒤라 다른 카드의 상태가 운영 사본보다 낡았을 수 있다. 운영 사본에 없는 새 카드(막 만든 판단)만 바로 쓴다.
  if (뿌리카드표) for (const [파일, 카드] of 뿌리카드표) if (!카드표.has(파일)) 합친.set(파일, 카드);
  for (const [파일, 값] of Object.entries(남김)) {
    const 내카드 = 카드표.get(파일);
    // 이 작업본(운영 사본)이 따라왔거나 그 뒤 카드가 닫혔으면(적용 · 기각 · 보류) 기억은 할 일을 다 했다.
    if (내카드 && (카드링크(내카드) || /^(적용|기각|보류)/.test(String(내카드.상태 || '')))) { delete 남김[파일]; continue; }
    const 바탕 = 내카드 || 합친.get(파일) || { 파일 };
    합친.set(파일, { ...바탕, 판단: 값.판단 || 바탕.판단 || '시안', 상태: 값.상태, 시안: 값.시안 });
  }
  return { 합친, 기억: 남김 };
}

// ── 장부 웹앱 ──
function 장부설정() {
  let cfg; try { cfg = JSON.parse(fs.readFileSync(설정파일(), 'utf8')); } catch { throw 문제('LEDGER_CONFIG', '장부 설정 파일을 읽지 못했다'); }
  if (!cfg.url || !cfg.token) throw 문제('LEDGER_CONFIG', '장부 설정에 주소나 토큰이 없다');
  return cfg;
}
async function 장부부르기(cfg, 몸, { fetchImpl = fetch, 회차마감 = null, 최소여유ms = 0 } = {}) {
  let 제한 = 60000;
  if (Number.isFinite(회차마감)) {
    const 남은 = 회차마감 - Date.now();
    // 마감 이후에는 5초를 억지로 연장하지 않고 즉시 중단한다(GPT TIP-02).
    if (남은 <= 최소여유ms) throw 문제('RUN_BUDGET', '회차 시간 예산을 넘겨 장부 호출을 중단했다', 1);
    제한 = Math.min(60000, 남은);
  }
  const r = await fetchImpl(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...몸, token: cfg.token }), redirect: 'follow', signal: AbortSignal.timeout(제한) });
  const 글 = await r.text();
  let j; try { j = JSON.parse(글); } catch { throw 문제('LEDGER_RESPONSE', `장부가 JSON 대신 다른 응답을 줬다(HTTP ${r.status})`); }
  return j;
}
async function 장부목록(cfg, 옵션) {
  const j = await 장부부르기(cfg, { action: 'list' }, 옵션);
  if (!j.ok || !Array.isArray(j.rows)) throw 문제('LEDGER_LIST', `장부 목록을 읽지 못했다: ${j.error || '모양이 다름'}`);
  return j.rows;
}
function 상태열쇠읽기() {
  // 서버: JSON { token } 또는 토큰 한 줄. 파일을 정해 줬는데 못 읽거나 꼴이 틀리면 값을 찍지 않고 멈춘다.
  const 파일 = process.env.SYNK_TIP_LEDGER_STATUS_FILE || 자격파일('tip-ledger-status.json');
  if (파일) {
    let 글;
    try { 글 = fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '').trim(); } catch { throw 문제('STATUS_KEY', '상태열쇠 파일을 읽지 못했다'); }
    let 값 = 글;
    if (/^[{["]/.test(글)) { try { 값 = JSON.parse(글)?.token; } catch { throw 문제('STATUS_KEY', '상태열쇠 파일의 JSON이 깨졌다'); } }
    if (typeof 값 !== 'string' || !값.trim() || /\s/.test(값.trim())) throw 문제('STATUS_KEY', '상태열쇠 파일에 토큰이 없거나 꼴이 틀리다');
    return 값.trim();
  }
  if (process.platform !== 'win32') return null;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'sns-자격.ps1'), 'get', 상태열쇠이름], { encoding: 'utf8', windowsHide: true });
  if (r.status === 3) return null;
  if (r.status !== 0) throw 문제('STATUS_KEY', 'Windows 자격 보관소에서 상태열쇠를 읽지 못했다');
  try { return JSON.parse(r.stdout).token || null; } catch { return null; }
}

/** 요청 하나를 장부에 쓴다. 이미 그 상태면 옮김, 다른 상태면 어긋남. 장부가 쓰지 못했으면 { 남김: 까닭 }(결과를 보내지 않아 다음 회차가 다시 받는다). */
async function 요청쓰기(cfg, 열쇠, 요청, 옵션) {
  // 게시물ID가 빈 줄은 쓰지 않는다. 빈 ID끼리는 줄이 밀려도 같아 보여 다른 줄을 바꿀 수 있다(서버도 이런 줄은 고르지 못하게 한다).
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(String(요청.postId || ''))) return { id: 요청.id, outcome: 'conflict' };
  const j = await 장부부르기(cfg, { action: 'status', statusKey: 열쇠, row: 요청.row, 게시물ID: 요청.postId, 상태: 요청.to, 전상태: 요청.from }, 옵션);
  if (j.ok) return { id: 요청.id, outcome: 'applied', current: 요청.to };
  if (j.error === '상태가 바뀜' && typeof j.현재 === 'string') {
    const 답 = { id: 요청.id, outcome: j.현재 === 요청.to ? 'applied' : 'conflict' };
    if (상태값.includes(j.현재)) 답.current = j.현재;
    return 답;
  }
  if (['row와 게시물ID가 맞지 않음', 'row가 범위 밖', '게시물ID가 빈 줄은 바꾸지 않음'].includes(j.error)) return { id: 요청.id, outcome: 'conflict' };
  // 결과를 보내지 않아 다음 회차가 다시 받는다. 까닭은 기록과 끝 코드로 남긴다.
  return { 남김: String(j.error || '알 수 없는 응답').slice(0, 80) };
}

// ── 워크스페이스 링크 접수 처리 (2026-12-01) ──
function 수집프로세스실행(args, { 캐시뿌리, 제한ms = 수집제한시간, spawnImpl = spawn } = {}) {
  const py = process.env.SYNK_TIP_PYTHON || (process.platform === 'win32' ? path.join(os.homedir(), '.local', 'bin', 'python3.12.exe') : 'python3');
  const script = path.join(루트, 'tools', '팁수집', 'ig_fetch.py');
  const env = { ...process.env, ...(캐시뿌리 ? { SYNK_TIP_CACHE: 캐시뿌리 } : {}) };
  return new Promise((resolve) => {
    let stdout = '';
    let timedOut = false;
    let settled = false;
    let timer = null;
    let killGrace = null;
    const finish = (val) => {
      if (!settled) {
        settled = true;
        if (timer) clearTimeout(timer);
        if (killGrace) clearTimeout(killGrace);
        resolve(val);
      }
    };
    let child;
    try {
      child = spawnImpl(py, ['-X', 'utf8', script, ...args], {
        cwd: 루트, windowsHide: true, env, stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      return finish({ __오류: e?.code === 'ENOENT' ? 'PC에 수집용 파이썬 실행 파일이 없어요' : 'PC 수집기 실행에 실패했어요' });
    }
    // 시간 초과 시 Windows 프로세스 트리 전체를 정리하고, taskkill 실패·손자 파이프 잔류 때도 반드시 해제한다(Fable P2-2 · CB2 · GPT GB6).
    timer = setTimeout(() => {
      timedOut = true;
      const fallbackKill = () => { try { child.kill('SIGKILL'); } catch {} };
      if (process.platform === 'win32' && child.pid) {
        try {
          const killer = spawnImpl('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          killer.on('error', fallbackKill);
          killer.on('close', (code) => { if (code !== 0) fallbackKill(); });
        } catch {
          fallbackKill();
        }
      } else {
        fallbackKill();
      }
      killGrace = setTimeout(() => {
        finish({ __오류: '게시물 내려받기 시간이 초과됐어요', __시간초과: true });
      }, 3_000);
    }, Math.max(50, 제한ms));
    child.stdout?.setEncoding?.('utf8');
    child.stdout?.on('data', (chunk) => { stdout = (stdout + chunk).slice(-1 << 20); });
    child.stderr?.on('data', () => {});
    child.on('error', (err) => {
      if (err?.code === 'ENOENT') return finish({ __오류: 'PC에 수집용 파이썬 실행 파일이 없어요' });
      finish({ __오류: 'PC 수집기 실행에 실패했어요' });
    });
    child.on('close', () => {
      if (timedOut) return finish({ __오류: '게시물 내려받기 시간이 초과됐어요', __시간초과: true });
      const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i--) {
        try { return finish(JSON.parse(lines[i])); } catch { /* 다음 줄 */ }
      }
      finish(null);
    });
  });
}

function 기본수집실행(url, { 캐시뿌리, 제한ms = 수집제한시간 } = {}) {
  return 수집프로세스실행([url, '--keep-video'], { 캐시뿌리, 제한ms });
}

function 기본주소풀기(url, { 캐시뿌리, 제한ms = 20_000 } = {}) {
  return 수집프로세스실행([url, '--resolve-only'], { 캐시뿌리, 제한ms });
}

function 즉시판단실행({ 제한ms = 15_000, spawnImpl = spawn } = {}) {
  // 서버: systemd .path 단위가 보는 파일에 지금 시각을 원자적으로 쓴다(못 쓰면 false — Windows 예약이 실패한 것과 같다).
  const 깨움 = process.env.SYNK_TIP_TRIGGER_FILE;
  if (깨움) {
    const 임시 = `${깨움}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(깨움), { recursive: true });
      fs.writeFileSync(임시, new Date().toISOString() + '\n', 'utf8');
      fs.renameSync(임시, 깨움);
      return Promise.resolve(true);
    } catch {
      try { fs.rmSync(임시, { force: true }); } catch { /* 이미 없음 */ }
      return Promise.resolve(false);
    }
  }
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let timer = null;
    const finish = (ok) => { if (!settled) { settled = true; if (timer) clearTimeout(timer); resolve(ok); } };
    let child;
    try {
      // -ErrorAction Stop으로 예약 작업 비활성화·누락·권한 오류 시 0이 아닌 코드로 끝나게 한다(GPT TIP-05).
      const cmd = "Start-ScheduledTask -TaskName 'SYNK 팁 적용안' -ErrorAction Stop";
      child = spawnImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true,
      });
    } catch {
      return finish(false);
    }
    timer = setTimeout(() => {
      timedOut = true;
      const fallbackKill = () => { try { child.kill('SIGKILL'); } catch {} };
      if (process.platform === 'win32' && child.pid) {
        try {
          const killer = spawnImpl('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          killer.on('error', fallbackKill);
          killer.on('close', (code) => { if (code !== 0) fallbackKill(); });
        } catch {
          fallbackKill();
        }
      } else {
        fallbackKill();
      }
      finish(false);
    }, Math.max(10, 제한ms));
    child.stderr?.on('data', () => {});
    child.on('error', () => finish(false));
    child.on('close', (code) => finish(!timedOut && code === 0));
  });
}

function 접수기록읽기(자리 = 상태자리) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(자리, '접수기록.json'), 'utf8'));
    const 지금 = Date.now(), 남김 = {};
    for (const [id, v] of Object.entries(raw || {})) {
      if (v && 지금 - Date.parse(v.at || '') < 접수기록보관) 남김[id] = v;
    }
    return 남김;
  } catch { return {}; }
}

function 접수기록쓰기(값, 자리 = 상태자리) {
  try {
    fs.mkdirSync(자리, { recursive: true });
    const 대상 = path.join(자리, '접수기록.json');
    const 임시 = path.join(자리, `접수기록.${process.pid}.tmp`);
    fs.writeFileSync(임시, JSON.stringify(값, null, 1) + '\n', 'utf8');
    fs.renameSync(임시, 대상);
  } catch { /* ignore */ }
}

function 요약및링크뽑기(caption, transcriptPath, 캐시뿌리) {
  let transcript = '';
  const 안전자막 = transcriptPath && 캐시뿌리 ? 안쪽경로(캐시뿌리, transcriptPath) : null;
  if (안전자막) {
    try { transcript = fs.readFileSync(안전자막, 'utf8').slice(0, 2000); } catch { /* ignore */ }
  }
  const combined = [String(caption || '').trim(), transcript.trim()].filter(Boolean).join('\n');
  const urls = [...new Set((combined.match(/https?:\/\/[^\s<>"')]+/gi) || []).slice(0, 5))];
  const rawSummary = combined.replace(/\s+/g, ' ').trim();
  const 요약 = rawSummary ? 자르기(rawSummary, 160, { 한줄: true }) : '워크스페이스 공유 게시물';
  return { 요약, 담긴것: urls.join(' ') };
}

function 접수결과꾸미기(item, body) {
  return { id: item.id, ...body, ...(item.claimToken ? { claimToken: item.claimToken } : {}) };
}

function 접수시도읽기(자리 = 상태자리) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(자리, '접수실패시도.json'), 'utf8'));
    const 지금 = Date.now(), 남김 = {};
    for (const [id, v] of Object.entries(raw || {})) {
      if (v && 지금 - Date.parse(v.at || '') < 24 * 3600 * 1000) 남김[id] = v;
    }
    return 남김;
  } catch { return {}; }
}

function 접수시도쓰기(값, 자리 = 상태자리) {
  try {
    fs.mkdirSync(자리, { recursive: true });
    const 대상 = path.join(자리, '접수실패시도.json');
    const 임시 = path.join(자리, `접수실패시도.${process.pid}.tmp`);
    fs.writeFileSync(임시, JSON.stringify(값, null, 1) + '\n', 'utf8');
    fs.renameSync(임시, 대상);
  } catch { /* ignore */ }
}

function 플랫폼꺼내기(해석) {
  if (!해석?.key) return '';
  if (해석.key.startsWith('ig')) return 'ig';
  if (해석.key.startsWith('yt')) return 'yt';
  return '';
}

function 게시물ID같음(rowPid, postId, wantPlat = '') {
  if (!rowPid || !postId) return false;
  if (rowPid === postId) return true;
  if (wantPlat === 'yt') return rowPid === `yt_${postId}` || `yt_${rowPid}` === postId;
  return false;
}

function 목록중복찾기(장부줄들, 해석, postId) {
  if (!Array.isArray(장부줄들) || !장부줄들.length) return null;
  const wantPlat = 플랫폼꺼내기(해석);
  for (const r of 장부줄들) {
    const 줄해석 = r.링크 ? 접수주소해석(r.링크, { allowHttp: true }) : null;
    const rowPlat = 플랫폼꺼내기(줄해석);
    if (wantPlat && rowPlat && wantPlat !== rowPlat) continue;
    if (해석?.key && 줄해석?.key && 해석.key === 줄해석.key) return r;
    if (postId && 게시물ID같음(String(r.게시물ID || '').trim(), postId, wantPlat)) return r;
  }
  return null;
}

/** 장부 find 응답에서 플랫폼(ig(/share/ 포함) vs yt)까지 일치하는 행만 중복으로 가린다(GPT GB3 · GA9). */
function 조회중복찾기(rows, 해석, postId) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const wantPlat = 플랫폼꺼내기(해석);
  for (const r of rows) {
    const 줄해석 = r.링크 ? 접수주소해석(r.링크, { allowHttp: true }) : null;
    const rowPlat = 플랫폼꺼내기(줄해석);
    if (wantPlat && rowPlat && wantPlat !== rowPlat) continue;
    if (해석?.key && 줄해석?.key && 해석.key === 줄해석.key) return r;
    const rowPid = String(r.게시물ID || '').trim();
    if (rowPid && postId && !게시물ID같음(rowPid, postId, wantPlat)) continue;
    return r;
  }
  return null;
}

function 캐시접수ID일치(캐시뿌리, 원본ID, itemId, wantPlat = '') {
  if (!원본ID || !/^[A-Za-z0-9_-]{1,80}$/.test(원본ID)) return false;
  // 유튜브 원본 ID가 자체적으로 yt_로 시작하는 경우까지 놓치지 않도록 yt_<원본ID>와 원본ID를 모두 조회한다(GPT GA3).
  const 후보들 = wantPlat === 'yt' ? [...new Set([`yt_${원본ID}`, 원본ID])] : [원본ID];
  for (const pid of 후보들) {
    const 파일 = 안쪽경로(캐시뿌리, path.join(캐시뿌리, pid, 'intake.json'));
    if (!파일) continue;
    try { if (JSON.parse(fs.readFileSync(파일, 'utf8'))?.접수ID === itemId) return true; } catch {}
  }
  return false;
}

/**
 * 워크스페이스 `syncIntakes`가 돌려준 `intakes`를 AI 없이 내려받아 장부에 올리고 결과를 반환한다.
 * 수집실행 · 주소풀기 · fetchImpl · 캐시뿌리 · 잠금유지 · 회차마감 · 건별정산은 시험에서 대역으로 넘긴다.
 */
async function 접수처리(cfg, intakes, 옵션 = {}) {
  const 수집 = 옵션.수집실행 || 기본수집실행;
  const 주소풀기 = 옵션.주소풀기 || (옵션.수집실행 ? null : 기본주소풀기);
  const 캐시뿌리 = 옵션.캐시뿌리 || process.env.SYNK_TIP_CACHE || path.join(로컬앱, 'synk', 'tip-cache');
  const 자리 = 옵션.자리 || 상태자리;
  const 기록 = 접수기록읽기(자리);
  const 실패시도 = 접수시도읽기(자리);
  const intakeResults = [];
  let addedCount = 0;
  let 신규판단필요 = false;
  let retryCount = 0;
  let deferredCount = 0;

  const 남은예산ms = () => (Number.isFinite(옵션.회차마감) ? 옵션.회차마감 - Date.now() : Infinity);

  const 복구판단표시 = (itemId, postId, row) => {
    if (!기록[itemId]) {
      기록[itemId] = { postId, row: Number.isSafeInteger(row) ? row : null, at: new Date().toISOString(), 판단필요: true };
      접수기록쓰기(기록, 자리);
    }
  };

  const 내보내기 = async (item, body, didAdd, 남은건수, { 이미판단됨 = false } = {}) => {
    const res = 접수결과꾸미기(item, body);
    if (didAdd) {
      addedCount++;
      if (!이미판단됨) 신규판단필요 = true;
    }
    if (옵션.건별정산 && 남은건수 > 0) {
      const 전송됨 = await 옵션.건별정산(res, didAdd);
      if (전송됨) return;
    }
    intakeResults.push(res);
  };

  for (let i = 0; i < intakes.length; i++) {
    const item = intakes[i];
    const 남은건수 = intakes.length - 1 - i;
    옵션.잠금유지?.();
    // 1) 앞 회차에서 장부 add까지 성공하고 스냅숏만 실패한 접수라면 현재 장부 실존·최신 행 번호를 확인한 뒤에만 added 정산한다(GPT TIP-05 · GB2 · GA8).
    if (기록[item.id]) {
      const rec = 기록[item.id];
      // 앞 회차에서 삭제 확인 뒤 실패 스냅숏 전송이 실패해 재배정된 경우, 다시 수집해 삭제된 행을 되살리지 않고 failed를 재전송한다(GPT GA1 · GA7).
      if (rec.삭제됨) {
        await 내보내기(item, { outcome: 'failed', note: '장부에서 해당 게시물을 찾지 못했어요' }, false, 남은건수);
        continue;
      }
      const 원해석 = 접수주소해석(item.url);
      let 확인행 = null;
      let 조회확인됨 = false;
      const 목록일치 = rec.postId ? 목록중복찾기(옵션.장부줄들, 원해석, rec.postId) : null;
      if (목록일치 && Number.isSafeInteger(목록일치.row)) {
        확인행 = 목록일치.row;
        조회확인됨 = true;
      } else if (rec.postId) {
        try {
          const q = String(rec.postId).replace(/^yt_/, '');
          const res = await 장부부르기(cfg, { action: 'find', q }, 옵션);
          if (res?.ok && Array.isArray(res.rows)) {
            조회확인됨 = true;
            const 찾음 = 조회중복찾기(res.rows, 원해석, rec.postId);
            if (찾음 && Number.isSafeInteger(찾음.row)) 확인행 = 찾음.row;
          }
        } catch (e) {
          if (e.code === 'LOCK_LOST') throw e;
          if (e.code === 'RUN_BUDGET') { deferredCount += intakes.length - i; break; }
        }
      }
      if (확인행 !== null) {
        if (확인행 !== rec.row) {
          기록[item.id] = { ...rec, row: 확인행 };
          접수기록쓰기(기록, 자리);
        }
        await 내보내기(item, { outcome: 'added', row: 확인행 }, true, 남은건수, { 이미판단됨: rec.판단필요 === false });
        continue;
      }
      // 장부 조회가 정상 응답했는데도 게시물이 없으면(삭제됨) 거짓 added를 보내지 않고 삭제됨 표시를 보존해 실패 스냅숏 재전송을 보장한다(GPT GA1 · GA7 · GA8).
      if (조회확인됨) {
        기록[item.id] = { ...rec, 삭제됨: true, 판단필요: false };
        접수기록쓰기(기록, 자리);
        await 내보내기(item, { outcome: 'failed', note: '장부에서 해당 게시물을 찾지 못했어요' }, false, 남은건수);
        continue;
      }
      // 장부 조회 자체에 실패해 실존 여부를 확인하지 못했으면 다음 회차에 다시 확인한다.
      retryCount++;
      continue;
    }
    // 2) 예약 회차 전체 시간 예산(240초)에 여유가 부족하면 남은 건은 다음 회차에 넘긴다(GPT TIP-02).
    if (남은예산ms() < 45_000) {
      deferredCount += intakes.length - i;
      break;
    }
    let 해석 = 접수주소해석(item.url);
    if (!해석) {
      await 내보내기(item, { outcome: 'failed', note: '허용되지 않은 주소 형식이에요' }, false, 남은건수);
      continue;
    }
    let 원본장번호 = '';
    try {
      const idx = new URL(해석.url).searchParams.get('img_index');
      if (idx && /^\d{1,3}$/.test(idx)) 원본장번호 = idx;
    } catch { /* ignore */ }
    let 수집주소 = 해석.url;
    // 3) /share/ 링크는 캐시를 건드리기 전에 반드시 실제 게시물 ID로 풀어 중복을 먼저 확인하고, 영구·연속 실패는 failed로 종결한다(GPT TIP-06 · TIP-14 · GB1).
    if (해석.isShare) {
      if (!주소풀기) { retryCount++; continue; }
      let resolved = null;
      try {
        const 풀이시간 = Math.min(20_000, Math.max(5_000, 남은예산ms() - 30_000));
        resolved = await 주소풀기(해석.url, { 캐시뿌리, 제한ms: 풀이시간 });
      } catch { resolved = null; }
      const 풀린해석 = resolved?.url ? 접수주소해석(resolved.url) : null;
      if (!풀린해석 || 풀린해석.isShare) {
        if (resolved?.permanent === true) {
          if (실패시도[item.id]) { delete 실패시도[item.id]; 접수시도쓰기(실패시도, 자리); }
          await 내보내기(item, { outcome: 'failed', note: '삭제됐거나 비공개 공유 링크예요' }, false, 남은건수);
          continue;
        }
        const 횟수 = (실패시도[item.id]?.count || 0) + 1;
        if (횟수 >= 2) {
          delete 실패시도[item.id];
          접수시도쓰기(실패시도, 자리);
          await 내보내기(item, { outcome: 'failed', note: '공유 링크를 열지 못했어요(삭제됐거나 비공개일 수 있어요)' }, false, 남은건수);
          continue;
        }
        실패시도[item.id] = { count: 횟수, at: new Date().toISOString() };
        접수시도쓰기(실패시도, 자리);
        retryCount++;
        continue;
      }
      if (실패시도[item.id]) { delete 실패시도[item.id]; 접수시도쓰기(실패시도, 자리); }
      해석 = 풀린해석;
      수집주소 = 풀린해석.url;
      // 원본 공유 주소에 img_index가 있었으면 리다이렉트 결과보다 우선 보존한다(GPT TIP-14).
      if (원본장번호) {
        try {
          const u = new URL(수집주소);
          u.searchParams.set('img_index', 원본장번호);
          수집주소 = u.href;
        } catch { /* ignore */ }
      }
    }
    // 4) 게시물 ID를 이미 알면 내려받기 전에 장부 목록 + find(플랫폼 대조 포함)로 중복을 먼저 확인한다(GPT TIP-06 · TIP-07 · GB3 · GA9).
    const 요청플랫폼 = 플랫폼꺼내기(해석);
    let 사전조회완료ID = '';
    if (해석.postId) {
      const 목록중복 = 목록중복찾기(옵션.장부줄들, 해석, 해석.postId);
      if (목록중복) {
        const 내접수 = 캐시접수ID일치(캐시뿌리, 해석.postId, item.id, 요청플랫폼);
        if (내접수) 복구판단표시(item.id, 목록중복.게시물ID || 해석.postId, 목록중복.row);
        await 내보내기(item, 내접수
          ? { outcome: 'added', ...(Number.isSafeInteger(목록중복.row) ? { row: 목록중복.row } : {}) }
          : { outcome: 'duplicate', ...(Number.isSafeInteger(목록중복.row) ? { row: 목록중복.row } : {}), note: '이미 장부에 있음' },
          내접수, 남은건수);
        continue;
      }
      let 사전조회;
      // 사전 조회 자체도 수집 최소 예산(45초)을 침범하지 않도록 상한을 둔다(GPT GA8).
      const 조회마감 = Number.isFinite(옵션.회차마감) ? 옵션.회차마감 - 45_000 : null;
      try { 사전조회 = await 장부부르기(cfg, { action: 'find', q: 해석.postId }, { ...옵션, ...(조회마감 !== null ? { 회차마감: 조회마감 } : {}) }); } catch (e) {
        if (e.code === 'LOCK_LOST') throw e;
        if (e.code === 'RUN_BUDGET') { deferredCount += intakes.length - i; break; }
        retryCount++; continue;
      }
      if (!사전조회?.ok || !Array.isArray(사전조회.rows)) { retryCount++; continue; }
      사전조회완료ID = 해석.postId;
      const 사전중복 = 조회중복찾기(사전조회.rows, 해석, 해석.postId);
      if (사전중복) {
        const 내접수 = 캐시접수ID일치(캐시뿌리, 해석.postId, item.id, 요청플랫폼);
        if (내접수) 복구판단표시(item.id, 사전중복.게시물ID || 해석.postId, 사전중복.row);
        await 내보내기(item, 내접수
          ? { outcome: 'added', ...(Number.isSafeInteger(사전중복.row) ? { row: 사전중복.row } : {}) }
          : { outcome: 'duplicate', ...(Number.isSafeInteger(사전중복.row) ? { row: 사전중복.row } : {}), note: '이미 장부에 있음' },
          내접수, 남은건수);
        continue;
      }
    }
    // 주소 풀이 · find 뒤 남은 예산을 다시 확인해, 빠듯하면 수집을 시작하지 않고 다음 회차로 이월한다(GPT TIP-02).
    const 수집전남은 = 남은예산ms();
    if (수집전남은 < 45_000) {
      deferredCount += intakes.length - i;
      break;
    }
    const 예산잘림 = Number.isFinite(수집전남은) && (수집전남은 - 15_000) < 수집제한시간;
    const 할당시간 = Math.min(수집제한시간, Math.max(30_000, 수집전남은 - 15_000));
    let fetched = null;
    try { fetched = await 수집(수집주소, { 캐시뿌리, 제한ms: 할당시간 }); } catch { fetched = { __오류: 'PC 수집기 실행에 실패했어요' }; }
    옵션.잠금유지?.();
    // 회차 예산 때문에 짧게 잘린 시간 초과는 실패로 확정하지 않고 다음 회차로 이월한다(GPT TIP-02).
    if (fetched?.__시간초과 && 예산잘림) {
      deferredCount += intakes.length - i;
      break;
    }
    if (fetched?.__오류) {
      await 내보내기(item, { outcome: 'failed', note: fetched.__오류 }, false, 남은건수);
      continue;
    }
    if (!fetched) {
      await 내보내기(item, { outcome: 'failed', note: 'PC 수집기가 결과를 내지 못했어요' }, false, 남은건수);
      continue;
    }
    const 안전폴더 = fetched?.dir ? 안쪽경로(캐시뿌리, fetched.dir) : null;
    const 게시물ID = 안전폴더 ? path.basename(안전폴더) : '';
    if (!안전폴더 || !/^[A-Za-z0-9_-]{1,80}$/.test(게시물ID)) {
      await 내보내기(item, { outcome: 'failed', note: '비공개이거나 막힌 게시물이에요' }, false, 남은건수);
      continue;
    }
    // 5) 수집 뒤 게시물 ID가 달라졌으면 find(플랫폼 대조 포함)로 한 번 더 확인한다(fail-closed · GPT GB3 · GA2).
    const 순수ID = 게시물ID.replace(/^yt_/, '');
    if (사전조회완료ID !== 게시물ID && 사전조회완료ID !== 순수ID) {
      let found;
      try { found = await 장부부르기(cfg, { action: 'find', q: 순수ID }, 옵션); } catch (e) {
        if (e.code === 'LOCK_LOST') throw e;
        if (e.code === 'RUN_BUDGET') { deferredCount += intakes.length - i; break; }
        retryCount++; continue;
      }
      if (!found?.ok || !Array.isArray(found.rows)) { retryCount++; continue; }
      const 후중복 = 조회중복찾기(found.rows, 해석, 게시물ID);
      if (후중복) {
        const 내접수 = 캐시접수ID일치(캐시뿌리, 게시물ID, item.id, 요청플랫폼);
        if (내접수) 복구판단표시(item.id, 게시물ID, 후중복.row);
        await 내보내기(item, 내접수
          ? { outcome: 'added', ...(Number.isSafeInteger(후중복.row) ? { row: 후중복.row } : {}) }
          : { outcome: 'duplicate', ...(Number.isSafeInteger(후중복.row) ? { row: 후중복.row } : {}), note: '이미 장부에 있음' },
          내접수, 남은건수);
        continue;
      }
    }
    const hasFrames = Array.isArray(fetched.frames) && fetched.frames.length > 0;
    const hasImages = Array.isArray(fetched.images) && fetched.images.length > 0;
    const hasText = Boolean(String(fetched.caption || '').trim()) || Boolean(fetched.transcript && 안쪽경로(캐시뿌리, fetched.transcript));
    if (!hasFrames && !hasImages && !hasText) {
      await 내보내기(item, { outcome: 'failed', note: '비공개이거나 막힌 게시물이에요' }, false, 남은건수);
      continue;
    }
    if (남은예산ms() < 15_000) {
      deferredCount += intakes.length - i;
      break;
    }
    const { 요약, 담긴것 } = 요약및링크뽑기(fetched.caption, fetched.transcript, 캐시뿌리);
    const 최종링크 = 접수주소검사(fetched.url) || 수집주소;
    const 가리킨장 = 원본장번호 || (fetched.pointed ? String(fetched.pointed) : '');
    const entry = {
      출처: 'workspace',
      링크: 최종링크,
      게시물ID,
      작성자: 수식방지(자르기(fetched.uploader || '', 120, { 한줄: true })),
      종류: '기타',
      요약: 수식방지(요약),
      '담긴 것': 수식방지(담긴것),
      '유호님 메모': 수식방지(자르기(item.memo || '', 200, { 한줄: true })),
      '가리킨 장': 가리킨장,
      '댓글 뒤': '',
      '확인 못 한 것': 수식방지(Array.isArray(fetched.errors) ? 자르기(fetched.errors.join(' / '), 300, { 한줄: true }) : ''),
    };
    const intakeJson = { ...entry, 접수ID: item.id };
    try {
      const 안전접수파일 = 안쪽경로(캐시뿌리, path.join(안전폴더, 'intake.json'));
      if (안전접수파일) {
        fs.mkdirSync(안전폴더, { recursive: true });
        fs.writeFileSync(안전접수파일, JSON.stringify(intakeJson, null, 2) + '\n', 'utf8');
      }
    } catch { /* 캐시 기록 실패가 장부 추가를 막지 않게 둔다 */ }
    // 장부 쓰기 직전 잠금 소유권을 한 번 더 확인한다(GPT TIP-04).
    옵션.잠금유지?.();
    // 장부 쓰기 실패(일시적 오류 · 바쁨)는 결과를 보내지 않고 남겨 다음 회차가 재시도하게 둔다.
    let addRes = null;
    try {
      addRes = await 장부부르기(cfg, { action: 'add', entry }, 옵션);
    } catch (e) {
      if (e.code === 'LOCK_LOST') throw e;
      addRes = null;
    }
    if (addRes?.ok) {
      const addedRow = Number.isSafeInteger(addRes.row) ? addRes.row : null;
      // 판단필요: true를 먼저 남겨 마지막 스냅숏 오류 시에도 즉시 판단이 유실되지 않게 한다(GPT TIP-05).
      기록[item.id] = { postId: 게시물ID, row: addedRow, at: new Date().toISOString(), 판단필요: true };
      접수기록쓰기(기록, 자리);
      await 내보내기(item, { outcome: 'added', ...(addedRow !== null ? { row: addedRow } : {}) }, true, 남은건수);
    } else {
      retryCount++;
    }
  }
  return { intakeResults, addedCount, 신규판단필요, retryCount, deferredCount };
}

// ── 잠금 · 기억 · 기록 ──
function 살아있나(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
function 잠그기(자리 = 상태자리) {
  fs.mkdirSync(자리, { recursive: true });
  // 이름이 고정된 OS 배타적 파일 잠금(SQLite BEGIN EXCLUSIVE → Windows LockFileEx / POSIX fcntl)을 회차 전체에서 유지한다(GPT TIP-04).
  const 잠금DB = path.join(자리, '.sync.lock.sqlite');
  let db = null;
  const db닫기 = (커밋 = false) => {
    if (!db) return;
    try { db.exec(커밋 ? 'COMMIT;' : 'ROLLBACK;'); } catch { try { db.exec('ROLLBACK;'); } catch {} }
    try { db.close(); } catch {}
    db = null;
  };
  const 표 = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const 지금시각 = new Date().toISOString();
  try {
    db = new DatabaseSync(잠금DB);
    db.exec('PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE;');
    db.exec('CREATE TABLE IF NOT EXISTS lock_meta (id INTEGER PRIMARY KEY CHECK (id = 1), pid INTEGER, at TEXT, token TEXT);');
    db.prepare('INSERT OR REPLACE INTO lock_meta (id, pid, at, token) VALUES (1, ?, ?, ?)').run(process.pid, 지금시각, 표);
  } catch (e) {
    db닫기(false);
    if (e?.errcode === 5 || e?.errcode === 6 || /locked|busy/i.test(String(e?.message || ''))) {
      throw 문제('LOCKED', '다른 팁 장부 동기가 도는 중이다', 4);
    }
    throw e;
  }
  const 잠금 = path.join(자리, '.잠금'), 주인 = path.join(잠금, 'owner.json');
  try {
    if (fs.existsSync(잠금)) {
      let 앞 = null; try { 앞 = JSON.parse(fs.readFileSync(주인, 'utf8')); } catch {}
      let 나이 = Infinity; try { 나이 = Date.now() - fs.statSync(잠금).mtimeMs; } catch {}
      // 주인 파일이 아직 없는 잠금은 다른 실행이 막 잡은 것일 수 있어 1분 안이면 넘겨받지 않는다.
      const 낡음 = 앞 ? Date.now() - Date.parse(앞.at) > 잠금낡음 || !살아있나(앞.pid) : 나이 > 60000;
      if (!낡음) { db닫기(false); throw 문제('LOCKED', '다른 팁 장부 동기가 도는 중이다', 4); }
      fs.rmSync(잠금, { recursive: true, force: true });
    }
    fs.mkdirSync(잠금);
    fs.writeFileSync(주인, JSON.stringify({ pid: process.pid, at: 지금시각, 표 }));
  } catch (e) {
    db닫기(false);
    if (e.code === 'EEXIST') throw 문제('LOCKED', '다른 팁 장부 동기가 도는 중이다', 4);
    throw e;
  }
  const 풀기 = () => {
    const owned = (() => { try { return JSON.parse(fs.readFileSync(주인, 'utf8')).표 === 표; } catch { return false; } })();
    if (owned) { try { fs.rmSync(잠금, { recursive: true, force: true }); } catch {} }
    db닫기(true);
  };
  풀기.갱신 = () => {
    if (!db) return false;
    try {
      const now = new Date().toISOString();
      const upd = db.prepare('UPDATE lock_meta SET at = ? WHERE id = 1 AND token = ?').run(now, 표);
      if (upd.changes !== 1) return false;
      if (JSON.parse(fs.readFileSync(주인, 'utf8')).표 !== 표) return false;
      const 임시 = path.join(잠금, `owner.${process.pid}.tmp`);
      fs.writeFileSync(임시, JSON.stringify({ pid: process.pid, at: now, 표 }));
      if (JSON.parse(fs.readFileSync(주인, 'utf8')).표 !== 표) { try { fs.rmSync(임시, { force: true }); } catch {} return false; }
      for (let tries = 0; tries < 3; tries++) {
        try { fs.renameSync(임시, 주인); return JSON.parse(fs.readFileSync(주인, 'utf8')).표 === 표; } catch (e) {
          if (!['EPERM', 'EBUSY', 'EACCES'].includes(e?.code) || tries === 2) {
            try { fs.rmSync(임시, { force: true }); } catch {}
            // OS 배타 락(SQLite)이 살아 있고 owner.json 표도 여전히 내 것이면 백신의 일시적 파일 잠금으로 중단하지 않는다(Fable CB4).
            if (['EPERM', 'EBUSY', 'EACCES'].includes(e?.code)) {
              try { return JSON.parse(fs.readFileSync(주인, 'utf8')).표 === 표; } catch { return false; }
            }
            return false;
          }
        }
      }
      return false;
    } catch { return false; }
  };
  return 풀기;
}
function 기억읽기(자리 = 상태자리) { try { return JSON.parse(fs.readFileSync(path.join(자리, '시안기억.json'), 'utf8')); } catch { return {}; } }
function 기억쓰기(값, 자리 = 상태자리) { fs.mkdirSync(자리, { recursive: true }); fs.writeFileSync(path.join(자리, '시안기억.json'), JSON.stringify(값, null, 1)); }
function 기록남기기(줄, 자리 = 상태자리) {
  try {
    fs.mkdirSync(자리, { recursive: true });
    const 파일 = path.join(자리, '기록.jsonl');
    try { if (fs.statSync(파일).size > 1024 * 1024) { const 글 = fs.readFileSync(파일, 'utf8').split('\n'); fs.writeFileSync(파일, 글.slice(Math.floor(글.length / 2)).join('\n')); } } catch {}
    fs.appendFileSync(파일, JSON.stringify(줄) + '\n');
  } catch {}
}

function 진행수(줄들) { const 수 = {}; for (const r of 줄들) 수[r.stage] = (수[r.stage] || 0) + 1; return 수; }

/**
 * 한 회차. 옵션: 카드뿌리(시안을 막 만든 작업본), 사유(기록용), 연결(시험용 connect), fetchImpl, 열쇠(시험용), 자리(상태 폴더).
 * 돌려주는 값: { 줄, 시안나옴, 요청, 옮김, 어긋남, 남김, 저장, 끝코드 }.
 */
async function 한번(옵션 = {}) {
  const 자리 = 옵션.자리 || 상태자리;
  let 풀기;
  try { 풀기 = 잠그기(자리); } catch (e) { return { 사유: 옵션.사유 || '예약', 끝코드: e.끝코드 || 1, 오류: String(e.message || e).slice(0, 300) }; }
  const 시작 = Date.now();
  const 회차예산 = Number.isFinite(옵션.회차예산ms) ? 옵션.회차예산ms : 기본회차예산;
  const 회차마감 = 시작 + 회차예산;
  const 예산옵션 = { ...옵션, 회차마감 };
  // 시안 결정 쓰기 반복문이 정산(장부 재조회 + 스냅숏)에 쓸 여유를 반드시 남기도록 전용 마감을 둔다(GPT TIP-02).
  const 결정정산여유 = Math.min(30_000, Math.max(100, Math.floor(회차예산 * 0.2)));
  const 결정쓰기마감 = 회차마감 - 결정정산여유;
  let ws = null, 직접 = false;
  const 결과 = { 사유: 옵션.사유 || '예약', 줄: 0, 시안나옴: 0, 요청: 0, 옮김: 0, 어긋남: 0, 남김: 0, 저장: false, 끝코드: 0 };
  try {
    const cfg = 옵션.장부 || 장부설정();
    const 뿌리카드 = 옵션.카드뿌리 ? 카드읽기(path.resolve(옵션.카드뿌리)) : null;
    const 내카드 = 옵션.카드표 || 카드읽기(루트);
    const { 합친, 기억 } = 기억합치기(내카드, 뿌리카드, 기억읽기(자리), Date.now());
    기억쓰기(기억, 자리);
    let 장부줄들 = await 장부목록(cfg, 예산옵션);
    let 읽은때 = new Date().toISOString();

    const connect = 옵션.연결 || require('./작업실예약.js').connect;
    try { ws = await connect({}); 직접 = !process.env.SYNK_WORKSPACE_SESSION && !옵션.연결; }
    catch (e) { if (e.code === 'NO_CREDENTIAL') throw 문제('NO_CREDENTIAL', e.message, 3); throw e; }

    const 잠금유지 = () => {
      if (!풀기.갱신()) throw 문제('LOCK_LOST', '다른 실행이 잠금을 넘겨받아 이 회차를 중단한다', 4);
    };
    // 남은 회차 시간에 맞춘 AbortSignal을 Workspace HTTP 호출까지 직접 전달해 실제 요청을 취소한다(GPT TIP-02).
    const 작업실호출 = (p, body, 최대ms = 60_000) => {
      const 남은 = 회차마감 - Date.now();
      if (남은 <= 0) return Promise.reject(문제('RUN_BUDGET', '회차 시간 예산을 넘겨 작업실 호출을 중단했다', 1));
      const 제한 = Math.min(최대ms, 남은);
      const ac = new AbortController();
      let t;
      const reqPromise = Promise.resolve().then(() => ws.post(p, body, { signal: ac.signal }));
      reqPromise.catch(() => {});
      const timeoutPromise = new Promise((_, reject) => {
        t = setTimeout(() => {
          const err = 문제('RUN_BUDGET', '회차 시간 예산을 넘겨 작업실 호출을 중단했다', 1);
          ac.abort(err);
          reject(err);
        }, 제한);
      });
      return Promise.race([reqPromise, timeoutPromise]).finally(() => clearTimeout(t));
    };

    const syncRes = await 작업실호출('/api/tip-shares/sync', { version: 1 });
    const requests = Array.isArray(syncRes?.requests) ? syncRes.requests : [];
    결과.요청 = requests.length;
    const results = [];
    let 선정리 = 0;
    let 마지막스냅숏 = null;
    const 결정정산하기 = async () => {
      if (!results.length) return;
      잠금유지();
      장부줄들 = await 장부목록(cfg, 예산옵션);
      읽은때 = new Date().toISOString();
      const 현재줄들 = 묶음만들기(장부줄들, 합친);
      const 앞답 = await 작업실호출('/api/tip-shares/snapshot', { version: 1, generatedAt: 읽은때, rows: 현재줄들, results: [...results] });
      선정리 += 앞답.settled || 0;
      마지막스냅숏 = { 줄들: 현재줄들, 답: 앞답 };
      results.length = 0;
    };

    // 시안 결정 쓰기를 링크 수거(/sync/intakes)보다 먼저 끝내고, 10건마다 나눠 정산하며 정산 여유가 남았을 때 새 쓰기를 멈춘다(GPT TIP-02 · TIP-15).
    if (requests.length) {
      잠금유지();
      const 열쇠 = 옵션.열쇠 !== undefined ? 옵션.열쇠 : 상태열쇠읽기();
      if (!열쇠) { 결과.남김 = requests.length; 결과.끝코드 = 5; }
      else {
        const 결정쓰기옵션 = { ...옵션, 회차마감: 결정쓰기마감 };
        for (let i = 0; i < requests.length; i++) {
          const 요청 = requests[i];
          잠금유지();
          if (결정쓰기마감 - Date.now() <= 0) {
            결과.남김 += requests.length - i;
            결과.요청이월 = (결과.요청이월 || 0) + (requests.length - i);
            break;
          }
          let 답;
          try {
            답 = await 요청쓰기(cfg, 열쇠, 요청, 결정쓰기옵션);
          } catch (e) {
            if (e.code === 'LOCK_LOST') throw e;
            const 예산초과 = e.code === 'RUN_BUDGET' || ((e.name === 'TimeoutError' || e.name === 'AbortError') && 결정쓰기마감 - Date.now() <= 2_000);
            if (예산초과) {
              결과.남김 += requests.length - i;
              결과.요청이월 = (결과.요청이월 || 0) + (requests.length - i);
              break;
            }
            if (e.name === 'TimeoutError' || e.name === 'AbortError') {
              결과.남김 += requests.length - i;
              결과.장부오류 = 'timeout';
              break;
            }
            throw e;
          }
          if (답.남김) { 결과.남김++; 결과.장부오류 = 답.남김; continue; }
          results.push(답);
          if (답.outcome === 'applied') {
            결과.옮김++;
            try {
              const 장부줄 = 장부줄들.find(r => Number(r.row) === Number(요청.row) && r.게시물ID === 요청.postId);
              if (장부줄) {
                try {
                  await require('./크레딧작업/팁적용안.js').포집팁사람확정({
                    게시물ID: 요청.postId, 장부줄, 카드: 카드찾기(합친, 장부줄.카드), 사람상태: 요청.to, spoolDir: 옵션.spoolDir,
                  });
                } finally { await require('./lib/고유학습포집.js').flushLearningCaptures(); }
              }
            } catch { /* 포집 오류와 장부 정산은 분리한다. */ }
          } else 결과.어긋남++;
          if (results.length >= 10 && i < requests.length - 1) await 결정정산하기();
        }
        // 열쇠가 틀렸으면 5(열쇠 문제), 그 밖에 장부가 쓰지 못했으면 1. 줄은 그대로 올린다.
        if (결과.장부오류) 결과.끝코드 = 결과.장부오류 === 'unauthorized status' ? 5 : 1;
        // 시안 상태를 쓴 직후 링크 수거(/sync/intakes) 호출 전에 결정 결과 스냅숏을 먼저 보낸다(GPT TIP-15).
        if (results.length) await 결정정산하기();
      }
    }

    // 별도 경로(/sync/intakes)로 신형 PC만 링크 접수를 수거한다.
    // 산술 불변식(GPT GB4 · GA10 · r3 GA8): 수거(최대 15초) + 사전 find/주소풀이(최대 15초) + 수집 최소(45초) = 75초 여유가 있을 때만 수거하고,
    // 수거 타임아웃을 (남은 예산 - 60초) 이하로 제한해 배정 직후 사전 조회로 이월되는 일이 없게 한다.
    let intakes = [];
    const 기본수거제한 = Math.max(50, 옵션.수거제한ms || 15_000);
    const 사전여유 = 옵션.수거제한ms ? 0 : 15_000;
    const 수거여유 = 45_000 + 사전여유 + 기본수거제한;
    const 수거전남은 = 회차마감 - Date.now();
    if (수거전남은 >= 수거여유) {
      const 수거제한 = Math.min(기본수거제한, Math.max(50, 수거전남은 - 45_000 - 사전여유));
      try {
        const intakeRes = await 작업실호출('/api/tip-shares/sync/intakes', { version: 1 }, 수거제한);
        if (Array.isArray(intakeRes?.intakes)) intakes = intakeRes.intakes;
      } catch (e) {
        if (e.status !== 404) {
          결과.접수동기오류 = String(e.message || e).slice(0, 120);
          if (!결과.끝코드) 결과.끝코드 = 1;
        }
      }
    }
    결과.접수 = intakes.length;

    let 추가후갱신필요 = false;
    // 여러 링크를 받는 회차에서는 각 건을 끝내는 대로 다음 수집 전에 먼저 정산해, 뒤 건에서 회차 시간이 끝나도 앞 건이 유실되지 않게 한다(GPT TIP-02).
    const 건별정산 = async (oneResult, didAdd) => {
      잠금유지();
      if (didAdd) { 장부줄들 = await 장부목록(cfg, 예산옵션); 읽은때 = new Date().toISOString(); 추가후갱신필요 = false; }
      const 중간줄들 = 묶음만들기(장부줄들, 합친);
      const 중간답 = await 작업실호출('/api/tip-shares/snapshot', { version: 1, generatedAt: 읽은때, rows: 중간줄들, results: [], intakeResults: [oneResult] });
      마지막스냅숏 = { 줄들: 중간줄들, 답: 중간답 };
      return true;
    };
    const { intakeResults, addedCount, 신규판단필요, retryCount, deferredCount } = intakes.length
      ? await 접수처리(cfg, intakes, { ...예산옵션, 자리, 장부줄들, 잠금유지, 건별정산 })
      : { intakeResults: [], addedCount: 0, 신규판단필요: false, retryCount: 0, deferredCount: 0 };
    결과.접수추가 = addedCount;
    결과.__신규판단필요 = 신규판단필요;
    if (deferredCount > 0) 결과.접수이월 = deferredCount;
    if (retryCount > 0) { 결과.접수남김 = retryCount; if (!결과.끝코드) 결과.끝코드 = 1; }
    if (intakeResults.some((r) => r.outcome === 'added')) 추가후갱신필요 = true;

    let 줄들, 답;
    if (!마지막스냅숏 || results.length || 추가후갱신필요 || intakeResults.length) {
      잠금유지();
      if (results.length || 추가후갱신필요) { 장부줄들 = await 장부목록(cfg, 예산옵션); 읽은때 = new Date().toISOString(); }
      줄들 = 묶음만들기(장부줄들, 합친);
      // 라이브 서버(exactKeys) 하위 호환을 위해 intakeResults가 1건 이상일 때만 키를 싣는다.
      const snapshotBody = {
        version: 1,
        generatedAt: 읽은때,
        rows: 줄들,
        results,
        ...(intakeResults.length ? { intakeResults } : {}),
      };
      답 = await 작업실호출('/api/tip-shares/snapshot', snapshotBody);
      선정리 += 답.settled || 0;
    } else {
      줄들 = 마지막스냅숏.줄들;
      답 = 마지막스냅숏.답;
    }
    결과.줄 = 줄들.length;
    결과.시안나옴 = 줄들.filter((r) => r.stage === '시안 나옴' && r.status === '새로').length;
    결과.진행 = 진행수(줄들);
    결과.저장 = 답.stored; 결과.바뀜 = 답.changed; 결과.정리 = 선정리; 결과.열린요청 = 답.open;
    return 결과;
  } catch (e) {
    결과.끝코드 = e.끝코드 || 1; 결과.오류 = String(e.message || e).slice(0, 300);
    return 결과;
  } finally {
    // 장부 add가 끝난 접수(이미 시작을 확인한 판단필요: false 재정산 제외)는 예약 시작 성공이 확인된 뒤에만 판단필요를 지운다(GPT TIP-05 · GB5 · GA5).
    const 신규판단 = Boolean(결과.__신규판단필요);
    delete 결과.__신규판단필요;
    try {
      const 현재기록 = 접수기록읽기(자리);
      const 미판단 = Object.values(현재기록).some((v) => v && v.판단필요 !== false);
      if (미판단 || 신규판단) {
        const res = await (옵션.즉시판단 || 즉시판단실행)();
        const 성공 = 옵션.즉시판단 ? res !== false : res === true;
        if (성공) {
          let 변경 = false;
          for (const k of Object.keys(현재기록)) if (현재기록[k] && 현재기록[k].판단필요 !== false) { 현재기록[k].판단필요 = false; 변경 = true; }
          if (변경) 접수기록쓰기(현재기록, 자리);
        }
      }
    } catch { /* 다음 회차가 판단필요: true를 보고 다시 깨운다 */ }
    if (ws && 직접) { try { await ws.post('/api/logout', {}, { signal: AbortSignal.timeout(5_000) }); } catch { 결과.로그아웃 = '실패'; if (!결과.끝코드) 결과.끝코드 = 1; } }
    결과.걸린초 = Math.round((Date.now() - 시작) / 100) / 10;
    풀기();
    기록남기기({ at: new Date().toISOString(), ...결과, 진행: undefined }, 자리);
  }
}

async function 적용중목록(옵션 = {}) {
  const 줄들 = await 장부목록(옵션.장부 || 장부설정(), 옵션);
  return 줄들.filter((r) => String(r.상태 || '').trim() === '적용 중').map((r) => ({ row: r.row, 게시물ID: r.게시물ID, 카드: r.카드, 요약: 자르기(r.요약, 120, { 한줄: true }) }));
}

async function main(argv = process.argv.slice(2)) {
  const 알아 = new Set(['--실행', '--json', '--조용히', '--카드뿌리', '적용중']);
  const 값 = {}; const 남은 = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--카드뿌리') { 값.카드뿌리 = argv[++i]; if (!값.카드뿌리) { console.error('--카드뿌리 뒤에 작업본 폴더를 주세요'); return 2; } continue; }
    if (!알아.has(a)) 남은.push(a); else 값[a] = true;
  }
  if (남은.length) { console.error(`모르는 인자: ${남은.join(' ')} (아는 것: --실행 --카드뿌리 <작업본> --json --조용히 적용중)`); return 2; }
  const 출력 = (j, 글) => console.log(값['--json'] ? JSON.stringify(j) : 글);
  try {
    if (값.적용중) {
      const 줄 = await 적용중목록();
      출력(줄, 줄.length ? 줄.map((r) => `${r.row}행 ${r.게시물ID} · ${r.카드 || '카드 없음'} · ${r.요약}`).join('\n') : '「적용 중」인 줄 없음');
      return 0;
    }
    if (!값['--실행']) {
      const cfg = 장부설정();
      const 뿌리카드 = 값.카드뿌리 ? 카드읽기(path.resolve(값.카드뿌리)) : null;
      const { 합친 } = 기억합치기(카드읽기(루트), 뿌리카드, 기억읽기(), Date.now());
      const 줄들 = 묶음만들기(await 장부목록(cfg), 합친);
      const 수 = 진행수(줄들);
      출력({ 줄: 줄들.length, 진행: 수 }, `미리 보기 — 줄 ${줄들.length}개, 진행: ${Object.entries(수).map(([k, v]) => `${k} ${v}`).join(' · ')}\n(로그인과 쓰기는 하지 않았다. 올리려면 --실행)`);
      return 0;
    }
    const 결과 = await 한번({ 카드뿌리: 값.카드뿌리, 사유: 값.카드뿌리 ? '카드뿌리' : '예약' });
    const 한줄 = 결과.오류 ? `팁 장부 동기 실패(${결과.끝코드}): ${결과.오류}`
      : `팁 장부 동기 — 줄 ${결과.줄} · 고르실 시안 ${결과.시안나옴} · 요청 ${결과.요청}(옮김 ${결과.옮김} · 어긋남 ${결과.어긋남} · 남김 ${결과.남김})${결과.저장 ? (결과.바뀜 ? ' · 새 판' : ' · 같은 판') : ' · 더 새 판이 있어 줄은 그대로'} · ${결과.걸린초}초${결과.장부오류 ? ` · 장부가 쓰지 못함(${결과.장부오류})` : 결과.끝코드 === 5 ? ' · 상태열쇠가 없어 요청을 장부에 못 옮김' : ''}`;
    if (!값['--조용히'] || 결과.끝코드) 출력(결과, 한줄);
    return 결과.끝코드;
  } catch (e) {
    console.error(`팁 장부 동기 실패: ${String(e.message || e).slice(0, 300)}`);
    return e.끝코드 || 1;
  }
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { 줄만들기, 묶음만들기, 카드찾기, 기억합치기, 요청쓰기, 접수처리, 접수주소해석, 접수주소검사, 수식방지, 안쪽경로, 수집프로세스실행, 즉시판단실행, 설정파일, 상태열쇠읽기, 한번, 적용중목록, 잠그기, 주소, 자르기, 한도, main };
