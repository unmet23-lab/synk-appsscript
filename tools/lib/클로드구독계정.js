#!/usr/bin/env node
'use strict';
/**
 * Claude 검수가 도는 구독 계정 목록과, 구독이 모두 한도일 때 쓰는 무료 Claude API 크레딧 길.
 * tools/오푸스워커.js와 tools/페이블다른계정.mjs가 부르고, tools/지시문검수판.py는 아래 CLI로 쓴다.
 *
 * 계정: 솔리오 AI 구독 보드(AiSubscriptions/board.json)의 Claude 자동 계정 폴더를 CLAUDE_CONFIG_DIR로 돌린다.
 *   이름에는 전체 이메일을 넣지 않고 @ 앞 별칭이나 폴더 이름만 쓴다. 폴더는 정션을 실제 경로로 풀어 쓴다(OPS-CLI-03).
 *   기본 로그인(~/.claude)을 맨 앞에 두고, 그 뒤에 주간 사용률이 낮은(남은 몫이 많은) 계정부터 놓는다.
 * 무료 API: tools/lib/클로드키.js의 보내기를 한도키제외로 불러 카드가 붙은 「한도키」는 절대 쓰지 않는다.
 *
 *   node tools/lib/클로드구독계정.js 목록      계정 목록(JSON 배열)
 *   node tools/lib/클로드구독계정.js 목록상세  { 계정들, 끝난들, 전체확인됨, 사유 }(JSON) — 전체확인됨이 거짓이면 무료 API로 넘기지 않는다
 *   node tools/lib/클로드구독계정.js api-검수  stdin JSON { prompt, images, model, timeoutMs, 용도, schema } → stdout JSON
 *                                              (성공 0 · 무료 키 모두 소진 3 · 그 밖의 실패 4)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const 막은API모델 = ['claude-fable-5-1', 'claude-fable-5-2'];

function 기본구독폴더(env) {
  if (env.SYNK_CLAUDE_SUBS_DIR) return env.SYNK_CLAUDE_SUBS_DIR;
  // node --test 안에서는 실제 사용자 AppData를 읽지 않는다.
  if (env.NODE_TEST_CONTEXT) return null;
  const 꼬리 = ['SYNK Desktop', 'im.synk.platform.preview', 'AiSubscriptions'];
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', ...꼬리);
  if (process.platform === 'win32') return env.APPDATA ? path.join(env.APPDATA, ...꼬리) : null;
  return null;
}

function 실제자리(p) {
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}

function 폴더인가(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function 별칭(email, folder) {
  const s = typeof email === 'string' ? email.trim() : '';
  const 앞 = s.includes('@') ? s.slice(0, s.indexOf('@')) : '';
  return 앞 || folder;
}

function 실효사용률(row, now) {
  const w = row?.live?.weekly;
  if (w?.resetsAt && w.resetsAt <= now) return 0;
  const u = w?.usedPercent;
  return typeof u === 'number' && Number.isFinite(u) ? u : 50;
}

/**
 * 「끝남」으로 적힌 계정을 워커가 불러 봤지만 쓰지 못한 때를 남기는 파일(계정 폴더 안). 워커는 계정 폴더의 사본에서 돌고 사본을 지우므로
 * CLI가 새로 받은 정보가 원래 폴더에 남지 않는다. 정보가 새로 적히기만 기다리면 끝난 계정을 회차마다 부른다(12-25 실측).
 */
const 확인표 = '.synk-ended-check';

/**
 * .claude.json들 가운데 가장 새로 적힌 구독 정보 — { 종류, 때 } 또는 null. Claude CLI가 토큰을 새로 받을 때(8시간마다) 정보가 하루를 넘겼으면 oauthAccount에
 * billingType(구독 중 'stripe_subscription', 끝남 'none')과 profileFetchedAt을 적는다. `claude auth status`의 요금제 값은 끝난 뒤에도 그대로라 쓰지 못한다(12-19).
 * 신원({ email, orgId }, 소문자)을 주면 다른 계정이 적힌 파일은 건너뛴다(기본 로그인은 파일이 둘이라 옛 계정의 정보가 섞일 수 있다).
 */
function 구독정보(파일들, 신원 = null) {
  const 다름 = (값, 기준) => typeof 값 === 'string' && 값.trim() && 기준 && 값.trim().toLowerCase() !== 기준;
  let 새것 = null;
  for (const f of 파일들) {
    let o = null;
    try { o = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''))?.oauthAccount; } catch { /* 못 읽으면 모르는 것 */ }
    if (typeof o?.billingType !== 'string' || 다름(o.emailAddress, 신원?.email) || 다름(o.organizationUuid, 신원?.orgId)) continue;
    const 정보 = { 종류: o.billingType, 때: new Date(o.profileFetchedAt).getTime() || 0 };
    if (!새것 || 정보.때 > 새것.때) 새것 = 정보;
  }
  // 끝난 계정은 워커가 그 뒤에 불러 보고도 쓰지 못한 때까지를 「끝난 것을 안 때」로 친다
  if (새것?.종류 === 'none') 새것.때 = Math.max(새것.때, ...파일들.map(f => { try { return fs.statSync(path.join(path.dirname(f), 확인표)).mtimeMs; } catch { return 0; } }));
  return 새것;
}
/** 「끝남」은 적힌 지 이틀 안일 때만 믿는다(앞선 때는 잘못 적힌 것이라 시계 차이 1분까지만) — 더 낡았으면 그사이 다시 구독했을 수 있으니 한 번 부르게 두고, 그 부름에서 CLI가 정보를 새로 적는다. */
const 끝남믿는ms = 2 * 24 * 3600e3;
const 끝난정보인가 = (정보, now = Date.now(), 믿는ms = 끝남믿는ms) => 정보?.종류 === 'none' && now - 정보.때 < 믿는ms && now - 정보.때 > -60e3;

/**
 * 그 계정의 Claude 구독이 끝났나 — 정보가 없거나 낡았으면 모르는 것이라 거짓.
 * configDir null은 기본 로그인(~/.claude.json과 ~/.claude/.claude.json 가운데 새것)이고, node --test 안에서는 홈을 주지 않으면 실제 파일을 읽지 않는다.
 */
function 구독끝났나(configDir, { 홈 = process.env.NODE_TEST_CONTEXT ? null : os.homedir(), now = Date.now(), 믿는ms } = {}) {
  const 자리들 = configDir ? [configDir] : 홈 ? [홈, path.join(홈, '.claude')] : [];
  return 끝난정보인가(구독정보(자리들.map(d => path.join(d, '.claude.json'))), now, 믿는ms);
}

/** 지시문을 보내기 전에 막힌 계정이 「끝남」으로 적혀 있으면 불러 본 때를 남긴다. 못 적으면 다음 회차가 한 번 더 부를 뿐이다. */
function 끝남확인적기(configDir, { 홈 = process.env.NODE_TEST_CONTEXT ? null : os.homedir(), now = Date.now() } = {}) {
  const 자리 = configDir || (홈 && path.join(홈, '.claude'));
  if (!자리 || !구독끝났나(configDir, { 홈, now, 믿는ms: Infinity })) return;
  try { fs.writeFileSync(path.join(자리, 확인표), new Date().toISOString()); } catch { /* 다음 회차가 다시 부른다 */ }
}

/** 보드 파일을 읽는다 — { 줄들, 됨 }. 파일이 없거나 깨졌으면 됨: false(계정 전체를 확인했다고 말하지 않는다). */
function 보드읽기(subsDir) {
  try {
    const b = JSON.parse(fs.readFileSync(path.join(subsDir, 'board.json'), 'utf8').replace(/^﻿/, ''));
    const rows = Array.isArray(b) ? b : Array.isArray(b?.rows) ? b.rows : null;
    if (!rows) return { 줄들: [], 됨: false };
    return { 줄들: rows.filter(r => r && typeof r === 'object'), 됨: true };
  } catch { return { 줄들: [], 됨: false }; }
}

/**
 * Claude 검수를 차례로 돌 구독 계정 조회 — { 계정들, 전체확인됨, 사유 }.
 * 전체확인됨은 돌림을 끄지 않았고(SYNK_CLAUDE_NO_ROTATE≠1) 구독 폴더의 board.json과 accounts/를 실제로 읽었을 때만 참이다.
 * 거짓이면 다른 계정에 몫이 남았는지 모르는 것이라, 부르는 쪽은 무료 API 크레딧으로 넘기거나 한도 생략을 적지 않는다.
 * 구독이 끝난 계정(구독끝났나)은 기본 로그인이라도 뺀다 — 보드에 남은 옛 사용률이 초기화 시각을 지나 0%로 읽혀 검수가 맨 앞에서 멈추는 것을 막는다(12-19).
 * 다시 구독하면 늦어도 이틀 안에 저절로 돌아온다(끝남믿는ms). 오푸스 워커는 하루만 믿는다 — 하루가 지난 계정은
 * 0토큰 점검으로 한 번 불러 보고, 여전히 못 쓰면 그때를 남긴다(끝남확인적기 · 12-25). 0을 주면 끝난 계정도 모두 돌려준다. 뺀 계정 이름은 끝난들에 담는다.
 */
function 클로드구독계정조회({ subsDir, env = process.env, now = Date.now(), 끝남믿는, 홈 } = {}) {
  const 폴더 = subsDir === undefined ? 기본구독폴더(env) : subsDir;
  const 지정 = env.CLAUDE_CONFIG_DIR ? { 이름: path.basename(env.CLAUDE_CONFIG_DIR) || '지정', configDir: 실제자리(env.CLAUDE_CONFIG_DIR), 사용률: null } : null;
  const 기본 = { 이름: '기본', configDir: env.CLAUDE_CONFIG_DIR || null, 사용률: null };
  if (env.SYNK_CLAUDE_NO_ROTATE === '1') return { 계정들: [지정 || { 이름: '기본', configDir: null, 사용률: null }], 전체확인됨: false, 사유: 'SYNK_CLAUDE_NO_ROTATE=1 — 계정 돌림을 껐다' };
  if (!폴더) return { 계정들: [기본], 전체확인됨: false, 사유: '구독 폴더 자리를 모른다(SYNK_CLAUDE_SUBS_DIR · APPDATA 없음)' };
  if (!폴더인가(폴더)) return { 계정들: [기본], 전체확인됨: false, 사유: `구독 폴더가 없다: ${폴더}` };

  const 계정폴더 = path.join(폴더, 'accounts');
  const 보드 = 보드읽기(폴더);
  let 이름들 = null;
  try { 이름들 = fs.readdirSync(계정폴더); } catch { /* 아래에서 사유 */ }
  const 읽기사유 = [!보드.됨 ? 'board.json을 읽지 못했다' : null, !이름들 ? 'accounts/ 폴더를 읽지 못했다' : null].filter(Boolean);
  const { 계정들, 끝난들 } = 계정모으기({ 계정폴더, 지정, 기본, 줄들모두: 보드.줄들, 이름들: 이름들 || [], now, 끝났나: dir => 구독끝났나(dir, { now, 믿는ms: 끝남믿는, ...(홈 === undefined ? {} : { 홈 }) }) });
  return 읽기사유.length ? { 계정들, 끝난들, 전체확인됨: false, 사유: 읽기사유.join(' · ') } : { 계정들, 끝난들, 전체확인됨: true, 사유: null };
}

/** Claude 검수를 차례로 돌 구독 계정들 — [{ 이름, configDir, 사용률 }]. configDir null은 기본 로그인. (호환: 클로드구독계정조회().계정들) */
function 클로드구독계정들(옵션 = {}) {
  return 클로드구독계정조회(옵션).계정들;
}

function 계정모으기({ 계정폴더, 지정, 기본, 줄들모두, 이름들, now, 끝났나 = () => false }) {
  const 모음 = [];
  const 본자리 = new Set();
  if (지정) 본자리.add(지정.configDir.toLowerCase());
  // 기본 로그인이 계정 폴더와 같은 자리(정션)면 두 번 돌지 않는다.
  if (!지정) {
    const 홈 = path.join(os.homedir(), '.claude');
    if (폴더인가(홈)) 본자리.add(실제자리(홈).toLowerCase());
  }
  const 넣기 = (folder, 이름, 사용률) => {
    const p = path.join(계정폴더, folder);
    if (!폴더인가(p)) return;
    const 실제 = 실제자리(p);
    const 열쇠 = 실제.toLowerCase();
    if (본자리.has(열쇠)) return;
    본자리.add(열쇠);
    모음.push({ 이름, configDir: 실제, 사용률, folder });
  };
  const 줄들 = 줄들모두.filter(r => r.service === 'claude' && r.source === 'auto' && typeof r.folder === 'string' && r.folder && !/[\\/]/.test(r.folder));
  // 보드에 어떤 줄로든 올라간 폴더(만료 · 수동 줄 포함)는 「보드에 없는 폴더」로 다시 줍지 않는다
  const 보드폴더 = new Set(줄들모두.filter(r => typeof r.folder === 'string').map(r => r.folder.toLowerCase()));
  for (const r of 줄들) {
    if (r.state === 'needs-login') continue;
    if (r.loginUntil && r.loginUntil <= now) continue;
    넣기(r.folder, 별칭(r.email, r.folder), 실효사용률(r, now));
  }
  for (const n of [...이름들].sort()) {
    if (!/^claude-[a-z0-9_-]+$/i.test(n) || 보드폴더.has(n.toLowerCase())) continue;
    넣기(n, n, 50);
  }
  모음.sort((a, b) => a.사용률 - b.사용률);
  const 앞 = 지정 || { 이름: '기본', configDir: null, 사용률: null };
  const 끝난 = new Set([앞, ...모음].filter(a => 끝났나(a.configDir)));
  const 결과 = [앞, ...모음].filter(a => !끝난.has(a));
  // 모두 끝났으면 빈 목록 대신 맨 앞 하나를 돌려준다 — 부르는 쪽이 실제 오류를 그대로 보게 한다
  if (!결과.length) { 결과.push(지정 || 기본); 끝난.delete(앞); }
  return { 계정들: 결과, 끝난들: [...끝난].map(a => a.이름) };
}

/**
 * 보드에서 email이 같은 Claude 줄의 주간 사용률(초기화가 지났으면 0) — 찾지 못하면 null.
 * 기본 로그인(~/.claude)은 보드 폴더와 따로라 사용률을 모르므로, 부르는 쪽이 `claude auth status`의 email로 채울 때 쓴다.
 */
function 보드사용률찾기(email, { subsDir, env = process.env, now = Date.now() } = {}) {
  const 찾을 = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!찾을) return null;
  const 폴더 = subsDir === undefined ? 기본구독폴더(env) : subsDir;
  if (!폴더) return null;
  const 줄 = 보드읽기(폴더).줄들.find(r => r.service === 'claude' && typeof r.email === 'string' && r.email.trim().toLowerCase() === 찾을);
  if (!줄 || typeof 줄?.live?.weekly?.usedPercent !== 'number') return null;
  return 실효사용률(줄, now);
}

const 소문자 = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/** 보드 창(live.weekly · live.session)의 실효 사용률 — 초기화가 지났으면 0, 값을 모르면 null. */
function 창사용률(창, now) {
  if (!창 || typeof 창 !== 'object') return null;
  if (창.resetsAt && 창.resetsAt <= now) return 0;
  return typeof 창.usedPercent === 'number' && Number.isFinite(창.usedPercent) ? 창.usedPercent : null;
}

/**
 * 계정 하나의 보드 줄 — { folder, 폴더일치, 사용률(주간), 세션사용률(5시간) } 또는 null(미확인).
 * folder가 있으면 그 폴더 줄을 먼저 보되, 줄의 email이 지금 로그인한 email과 같을 때만 쓴다(폴더를 다른 계정으로 다시 로그인했으면
 * 옛 사용률은 버린다). 아니면 같은 email의 줄을 찾는다. 거르기(줄 → 참/거짓)로 다른 후보 폴더의 줄 · 다른 조직의 줄을 뺄 수 있고,
 * 남은 줄이 정확히 하나일 때만 쓴다(여럿이면 어느 구독인지 모르니 미확인).
 */
function 보드줄찾기({ folder = null, email, subsDir, env = process.env, now = Date.now(), 거르기 = null } = {}) {
  const 찾을 = 소문자(email);
  if (!찾을) return null;
  const 폴더 = subsDir === undefined ? 기본구독폴더(env) : subsDir;
  if (!폴더) return null;
  const 줄들 = 보드읽기(폴더).줄들.filter(r => r.service === 'claude');
  const 결과 = (r, 폴더일치) => ({ folder: typeof r.folder === 'string' ? r.folder : null, 폴더일치,
    사용률: 창사용률(r.live?.weekly, now), 세션사용률: 창사용률(r.live?.session, now) });
  if (folder) {
    const 폴더줄 = 줄들.find(r => 소문자(r.folder) === 소문자(folder));
    if (폴더줄 && 소문자(폴더줄.email) === 찾을) return 결과(폴더줄, true);
  }
  const 후보 = 줄들.filter(r => 소문자(r.email) === 찾을 && 소문자(r.folder) !== 소문자(folder || '') && (!거르기 || 거르기(r)));
  return 후보.length === 1 ? 결과(후보[0], false) : null;
}

// ── 무료 API 크레딧 ─────────────────────────────────────────────────
const 그림최대수 = 20;
const 그림최대바이트 = 10 * 1024 * 1024;
function 그림꼴(buf, 파일) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  const 확장 = path.extname(파일).toLowerCase();
  return { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[확장] || null;
}
function 그림블록들(images) {
  const 목록 = Array.isArray(images) ? images : [];
  if (목록.length > 그림최대수) throw new Error(`그림은 ${그림최대수}장까지 보낸다(받음 ${목록.length}장)`);
  return 목록.map(파일 => {
    const buf = fs.readFileSync(파일);
    if (buf.length > 그림최대바이트) throw new Error(`${path.basename(파일)}: 그림이 10MiB를 넘는다`);
    const media_type = 그림꼴(buf, 파일);
    if (!media_type) throw new Error(`${path.basename(파일)}: PNG · JPEG · WEBP만 보낸다`);
    return { type: 'image', source: { type: 'base64', media_type, data: buf.toString('base64') } };
  });
}

function 검수기본경로() {
  const 폴더 = path.join(os.homedir(), 'SYNK_보안');
  const e = process.env;
  return {
    목록경로: e.SYNK_CLAUDE_REVIEW_KEYS || e.SYNK_CLAUDE_KEYS || path.join(폴더, '클로드_키목록_검수.json'),
    상태경로: e.SYNK_CLAUDE_REVIEW_KEY_STATE || e.SYNK_CLAUDE_KEY_STATE || path.join(폴더, '클로드_키상태_검수.json'),
    기록경로: e.SYNK_CLAUDE_REVIEW_KEY_LEDGER || e.SYNK_CLAUDE_KEY_LEDGER || path.join(폴더, '클로드_사용기록_검수.jsonl'),
  };
}

// 무료 키가 「모두 바닥났다」고 말할 수 있는 까닭 — 크레딧 소진 · 만료 · 한도만. 키오류(401) · 키파일없음 · 확인실패 · HTTP 오류는
// 키가 고장 난 것이지 몫이 바닥난 것이 아니라 한도 생략의 근거가 되지 않는다.
const 바닥까닭 = new Set(['크레딧소진', '소진', '만료', '한도']);
/** 클로드키_모두소진 오류가 정말 「무료 키가 1개 이상 있고 모두 크레딧이 바닥났다」인가 — 빈 목록이나 고장 난 키가 섞이면 false. */
function 무료키모두바닥(e) {
  if (e?.code !== '클로드키_모두소진') return false;
  const 까닭들 = [...(Array.isArray(e.건너뛴키) ? e.건너뛴키 : []), ...(Array.isArray(e.뺀키) ? e.뺀키 : [])];
  return 까닭들.length > 0 && 까닭들.every(k => 바닥까닭.has(String(k?.이유 ?? '')));
}

/** 구독이 모두 한도일 때 결제 수단 없는 무료 키(「키」 배열)만으로 같은 검수를 보낸다.
 *  추론(thinking · effort)은 요청 본문에 싣지 않는다 — 그래서 돌려주는 수준은 'API 기본'이고 요청추론은 부른 쪽이 바란 값을 그대로 남긴다. */
async function 클로드무료API검수({ prompt, schema = null, images = [], model = 'claude-opus-5-6', maxTokens = 16384, timeoutMs = 600000, 추론 = null,
  용도 = 'claude-review-fallback', 알림 = () => {}, 목록경로, 상태경로, 기록경로, fetchImpl } = {}) {
  if (typeof prompt !== 'string' || !prompt) throw new Error('prompt가 비었다');
  if (typeof model !== 'string' || !model.trim()) throw new Error('model이 비었거나 문자열이 아니다');
  const 정규모델 = model.trim() === 'claude-opus-5-5' ? 'claude-opus-5-6' : model.trim();
  if (막은API모델.includes(정규모델)) throw new Error(`${정규모델}은 API 크레딧으로 열리지 않는다 — claude-opus-5-6를 쓴다`);
  const 클로드 = require('./클로드키.js');
  const 기본 = 검수기본경로();
  const content = [...그림블록들(images), { type: 'text', text: prompt }];
  const 본문 = {
    model: 정규모델, max_tokens: maxTokens, messages: [{ role: 'user', content }],
    ...(schema ? { system: `답은 아래 JSON 스키마를 지키는 JSON 객체 하나만 출력한다. 코드 울타리 · 설명 · 앞뒤 글을 붙이지 않는다.\n${JSON.stringify(schema)}` } : {}),
  };
  let r;
  try {
    r = await 클로드.보내기(본문, {
      용도, 한도키제외: true, 시간제한: timeoutMs,
      목록경로: 목록경로 || 기본.목록경로, 상태경로: 상태경로 || 기본.상태경로, 기록경로: 기록경로 || 기본.기록경로,
      ...(fetchImpl ? { fetch: fetchImpl } : {}),
    });
  } catch (e) {
    if (e && typeof e === 'object') e.모두소진 = 무료키모두바닥(e);
    throw e;
  }
  const 응답 = r.응답 || {};
  const text = (Array.isArray(응답.content) ? 응답.content : []).filter(b => b?.type === 'text').map(b => b.text).join('');
  const usage = 응답.usage ?? null;
  const 추정USD = 클로드.추정USD(정규모델, usage);
  if (r.건너뛴키?.length) 알림(`무료 API 키 건너뜀: ${r.건너뛴키.map(k => `${k.이름}:${k.이유}`).join(', ')}`);
  return { text, selectedModel: `${정규모델} (무료 API 크레딧 · ${r.키이름})`, usage, 키이름: r.키이름, 추정USD, 건너뛴키: r.건너뛴키 || [], invocationStarted: true,
    수준: 'API 기본', 추론미지정: true, 요청추론: 추론 ?? null };
}

module.exports = { 클로드구독계정들, 클로드구독계정조회, 클로드무료API검수, 무료키모두바닥, 기본구독폴더, 구독정보, 끝난정보인가, 구독끝났나, 끝남확인적기, 보드사용률찾기, 보드줄찾기 };

if (require.main === module) {
  const 명령 = process.argv[2];
  const 출력 = v => process.stdout.write(`${JSON.stringify(v)}\n`);
  const 겉 = ({ 이름, configDir, 사용률 }) => ({ 이름, configDir, 사용률 });
  if (명령 === '목록') {
    출력(클로드구독계정들().map(겉));
  } else if (명령 === '목록상세') {
    const r = 클로드구독계정조회();
    출력({ 계정들: r.계정들.map(겉), 전체확인됨: r.전체확인됨, 사유: r.사유 });
  } else if (명령 === 'api-검수') {
    let 글 = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', d => { 글 += d; });
    process.stdin.on('end', async () => {
      try {
        const 입력 = JSON.parse(글.replace(/^﻿/, '') || '{}');
        const r = await 클로드무료API검수({ ...입력, 알림: m => process.stderr.write(`${m}\n`) });
        출력(r);
        process.exitCode = 0;
      } catch (e) {
        출력({ 오류: String(e?.message || e), code: e?.code ?? null, 모두소진: Boolean(e?.모두소진) });
        process.exitCode = e?.모두소진 ? 3 : 4;
      }
    });
  } else {
    process.stderr.write('사용: node tools/lib/클로드구독계정.js 목록 | 목록상세 | api-검수 (stdin JSON)\n');
    process.exitCode = 2;
  }
}
