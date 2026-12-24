#!/usr/bin/env node
'use strict';
/**
 * 메타 댓글 자동화 — 등록된 릴스 자료 DM을 Meta Business Suite의 「메시지에 댓글 달기」에도 걸어 둔다(12-15).
 *
 *   node tools/메타댓글자동화.js                 미리보기(걸 것 · 보류 · 이미 건 것)
 *   node tools/메타댓글자동화.js --실행          아직 안 건 것을 ego(Profile 7)로 한 회차 최대 --최대 건(기본 2) 건다
 *   node tools/메타댓글자동화.js --실행 --D D0021 [--D …]   고른 번호만
 *   node tools/메타댓글자동화.js [--실행] --L L0001 [--L …]  계정 낱말 줄(docs/마케팅/댓글DM_계정낱말.json)만. 손으로 고른 실행에서만 건다
 *   [--json]
 *
 * 왜: 우리 앱(SYNK Guide)은 Standard Access라 앱 역할이 없는 댓글러에게 보낸 비공개 답장이 모두 403이다
 *   (docs/현장노트/브라우저_게시.md#ig-private-reply-standard-access-20261214). 비즈니스 인증 · 앱 검수 전까지는
 *   메타가 직접 보내는 받은 메시지함 자동화로 일반 시청자에게 자료를 보낸다(유호님 12-15 「동의할게 니가 알아서 해」).
 * 자료: Talk 운영 DB의 켜진 @yuhobuilds 캠페인(읽기 전용 SQL). 문구는 캠페인의 첫 메시지 그대로 쓰되,
 *   메타 자동화는 대화를 이어받지 못하므로 「그만 받으려면 “중단”」 줄을 빼고, 링크가 없으면 link_url을 붙인다.
 * 보류: 메타 자동화는 게시물을 고를 수 없고 계정 전체 댓글에서 키워드가 「들어 있기만」 하면 반응한다.
 *   한 글자 키워드(팔 · 눈 · 폰)와 다른 키워드를 품거나 그 안에 들어가는 키워드는 엉뚱한 댓글에도 걸리므로 걸지 않는다.
 * 장부: ~/SYNK_보안/메타댓글자동화/장부.json — 번호마다 이름 · 키워드 · 문구 지문 · 건 시각. 문구가 바뀐 번호는 다시 걸지 않고 「문구 바뀜」으로 알린다.
 *   메타 키워드는 대소문자를 가린다. 건 뒤 수정 화면에서 꼴을 더한 번호(12-19 D0010 PDF · pdf · Pdf)는 장부의 keywords에 그 꼴들을 적고,
 *   그 번호의 지문은 L 줄처럼 꼴 목록을 담는다. 꼴을 적지 않은 번호의 지문은 고치기 전과 같다.
 * 계정 낱말(L 줄, 12-18): 계정 전체 댓글에 거는 낱말 하나(장 261214-MARKETING-mn-comment-dm-doors). --L이 있을 때만 낱말 파일을 읽고,
 *   그때는 Talk를 읽지 않는다. --L이 없는 실행(예약 회차 포함)은 낱말 파일을 아예 읽지 않는다. 승인한 날이 없는 줄,
 *   자동화를 끈 줄, 한 글자 낱말, 같은 페이지에 걸린 다른 낱말과 서로 품는 낱말은 보류다. 대응표에 없는 계정열쇠는 실패(종료 2)다.
 *   걸린 뒤 「자동화 건 날」은 사람이 낱말 파일에 적는다(장부와 달리 공개 저장소의 상태라 커밋으로 남긴다).
 * 종료: 0 할 일 없음 또는 다 걸음 · 2 사람이 볼 것(실패 · 문구 바뀜) · 3 자료를 못 읽음(자격 · 네트워크 · 낱말 파일).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
// --L이 없는 실행은 낱말 파일을 읽지 않는다 — 부를 때만 불러온다.
const 계정낱말 = () => require('./lib/댓글DM계정낱말.js');

const 유호빌드계정 = '17841431575383549';
const 포트폴리오 = '1057004986835568';
const 페이지 = '1534270013112464'; // Yuhobuilds 페이스북 페이지(12-15 만듦, @yuhobuilds 연결)
const 이름머리 = /^D\d{4} /;
// 계정 낱말 파일의 계정열쇠 → Business Suite 포트폴리오 · 페이지. 낱말 파일에는 id를 적지 않는다.
const 계정대응 = Object.freeze({
  'lab-instagram': Object.freeze({ 포트폴리오: '1057004986835568', 페이지: '1140051542527584' }), // SYNK 페이지(@synk.mn 연결)
  'lab-facebook': Object.freeze({ 포트폴리오: '1057004986835568', 페이지: '1140051542527584' }),
});

function 문구만들기(r) {
  const 원문 = r.opening_mode === 'resource' ? (r.opening_message || r.message || '') : (r.message || '');
  let m;
  // 답장을 받아야 보내는 옛 두 단계 문구(D0003)는 한 번에 받는 글로 바꾼다
  if (/답장해 주세요/.test(원문)) m = `「${r.keyword}」 남겨 주셔서 고마워요! 질문 다섯 개에 답하시면 맡기실 일과 확인 기준에 맞는 AI 직원 매뉴얼이 나와요.`;
  else m = 원문;
  m = m.split('\n').filter((l) => !/그만 받으려면/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!/https:\/\//.test(m) && r.link_url) m += `\n\n${r.link_url}`;
  return `${m}\n\n자동으로 보낸 메시지예요.`;
}

function 지문(글) { return crypto.createHash('sha256').update(String(글)).digest('hex').slice(0, 16); }

/** 장부에 적힌 꼴 목록이 키워드 그대로로 시작하고 그 키워드의 대소문자 꼴로만 된 둘 이상이면 돌려준다. 아니면 null(12-19 D0010). */
function 적힌꼴들(keyword, 있던) {
  const 꼴들 = 있던 && 있던.keywords;
  if (!Array.isArray(꼴들) || 꼴들.length < 2 || 꼴들[0] !== keyword || new Set(꼴들).size !== 꼴들.length) return null;
  const 낮춤 = (w) => String(w).normalize('NFKC').toLowerCase();
  return 꼴들.every((w) => typeof w === 'string' && 낮춤(w) === 낮춤(keyword)) ? [...꼴들] : null;
}

/** 켜진 @yuhobuilds 캠페인 줄 → 걸 안(번호 · 이름 · 키워드 · 문구 · 공개 답글)과 보류. 장부는 꼴을 더한 번호를 알 때만 준다. */
function 안만들기(rows, 장부 = null) {
  const 켜짐 = rows.filter((r) => r && r.enabled && String(r.account_id) === 유호빌드계정 && String(r.keyword || '').trim());
  const 번호 = (r) => `D${String(r.routing_id).padStart(4, '0')}`;
  // 겹침은 메타에 실제로 걸린 꼴 모두로 본다 — 장부에 pdf · Pdf를 더한 D0010은 「pdf자료」 같은 새 키워드와도 겹친다(12-19 아스트라 GA1).
  const 키꼴들 = 켜짐.map((r) => {
    const k = String(r.keyword).trim();
    return { k, 꼴들: 적힌꼴들(k, 장부 && 장부.items && 장부.items[번호(r)]) || [k] };
  });
  return 켜짐.map((r, i) => {
    const D = 번호(r);
    const keyword = String(r.keyword).trim();
    const message = 문구만들기(r);
    const 안 = {
      D, keyword, post: r.post_url || null,
      name: `${D} ${keyword} · ${String(r.title || '').trim()}`.slice(0, 100),
      message, public_reply: r.public_reply_text || 'DM으로 자료 보내 드렸어요 🙌 안 보이면 메시지 요청함을 확인해 주세요!',
      hash: null,
    };
    const 꼴들 = 키꼴들[i].꼴들.length > 1 ? 키꼴들[i].꼴들 : null;
    if (꼴들) 안.keywords = 꼴들;
    안.hash = 지문(JSON.stringify([꼴들 || 안.keyword, 안.message, 안.public_reply]));
    if ([...keyword].length < 2) 안.hold = '한 글자 키워드라 다른 댓글(예: 팔로우 · 눈물 · 아이폰)에도 걸린다';
    else {
      const 품음 = (a, b) => (a.includes(b) || b.includes(a)) && [...a].length >= 2 && [...b].length >= 2;
      // 자기 자신은 번호(자리)로만 뺀다 — 대표 키워드가 같은 두 번호도 한 댓글에 두 자료가 나가므로 겹침이다(12-19 아스트라 r2 GA1).
      const 겹침 = [...new Set(키꼴들.filter((o, j) => j !== i && o.꼴들.some((g) => 키꼴들[i].꼴들.some((f) => 품음(f, g)))).map((o) => o.k))];
      if (겹침.length) 안.hold = `다른 키워드(${겹침.join(', ')})와 겹쳐 한 댓글에 두 자료가 나간다`;
    }
    if (message.length > 1000) 안.hold = `메시지가 ${message.length}자라 메타 상한 1,000자를 넘는다`;
    return 안;
  });
}

/** 계정 낱말 줄 → 걸 안. 고른 번호만 만든다. 파일에 없는 번호는 실패로 돌려준다. */
function L안만들기(rows, 고른 = []) {
  const 대응 = (r) => r.accountKeys.map((k) => ({ k, 곳: Object.hasOwn(계정대응, k) ? 계정대응[k] : null }));
  const 페이지들 = (r) => new Set(대응(r).filter((x) => x.곳).map((x) => x.곳.페이지));
  const 안들 = [];
  for (const L of [...new Set(고른)]) { // 같은 번호를 두 번 주어도 한 번만 건다(12-18 카본 핵심 A5)
    const r = rows.find((x) => x.id === L);
    if (!r) { 안들.push({ D: L, keyword: '', 실패: '계정 낱말 파일에 없는 번호다' }); continue; }
    const 안 = { D: r.id, keyword: r.word, keywords: 계정낱말().메타낱말들(r.word), name: `${r.id} ${r.word} · 계정 낱말`.slice(0, 100), message: r.dmText, public_reply: r.publicReply, hash: 계정낱말().등록지문(r) };
    const 모름 = 대응(r).filter((x) => !x.곳).map((x) => x.k);
    const 곳들 = 페이지들(r);
    if (모름.length) 안.실패 = `대응표에 없는 계정열쇠(${모름.join(', ')})`;
    else if (곳들.size !== 1) 안.hold = '서로 다른 페이지의 계정열쇠가 한 줄에 있다';
    else {
      // 메타 자동화는 페이지에 이어진 채널 모두(메신저와 인스타그램)에 걸린다. 같은 페이지의 계정열쇠가 빠지면 그 채널 댓글에 공개 답글이 겹치므로 막는다(12-18 카본 A5).
      const 페이지 = [...곳들][0];
      const 빠진 = Object.keys(계정대응).filter((k) => 계정대응[k].페이지 === 페이지 && !r.accountKeys.includes(k));
      if (빠진.length) 안.실패 = `같은 페이지의 계정열쇠(${빠진.join(', ')})가 빠졌다 — 자동화는 페이지의 모든 채널에 걸린다`;
      else Object.assign(안, 계정대응[r.accountKeys[0]]);
    }
    if (안.실패) { 안들.push(안); continue; }
    const 낮춤 = (w) => String(w).normalize('NFKC').toLowerCase();
    const 겹침 = rows.filter((x) => x.id !== r.id && !x.automationOff && (x.approvedOn || x.automationOn)
      && [...페이지들(x)].some((p) => 곳들.has(p)) && (낮춤(x.word).includes(낮춤(r.word)) || 낮춤(r.word).includes(낮춤(x.word))));
    if (!r.approvedOn) 안.hold = '승인한 날이 없다(유호님 승인을 장 기록에 적은 뒤 적는다)';
    else if (r.automationOff) 안.hold = '자동화를 끈 줄이다';
    else if ([...r.word].length < 2) 안.hold = '한 글자 낱말이라 다른 댓글에도 걸린다';
    else if (겹침.length) 안.hold = `같은 페이지의 다른 낱말(${겹침.map((x) => x.id).join(', ')})과 서로 품는다`;
    else if (안.message.length > 1000) 안.hold = `메시지가 ${안.message.length}자라 메타 상한 1,000자를 넘는다`;
    else if (r.automationOn) 안.이미 = true;
    // 건 뒤에 낱말을 고쳤으면 메타에는 옛 낱말이 걸려 있다. 다시 걸 때까지 바뀜으로 알린다(12-18 아스트라 GA1).
    if (r.automationOn && r.liveWord !== r.word) 안.바뀜 = `메타에 등록한 낱말(${r.liveWord})과 지금 낱말(${r.word})이 다르다`;
    else if (r.automationOn && r.liveHash !== 안.hash) 안.바뀜 = '메타에 등록한 문구의 지문(liveHash)과 지금 문구가 다르다(낱말의 대소문자 꼴을 함께 거는지도 지문에 든다)';
    안들.push(안);
  }
  return 안들;
}

function 장부경로(env = process.env) {
  return env.SYNK_META_CTM_LEDGER || path.join(os.homedir(), 'SYNK_보안', '메타댓글자동화', '장부.json');
}
function 장부읽기(파일) { try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return { items: {} }; } }
function 장부쓰기(파일, 장부) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, `${JSON.stringify(장부, null, 1)}\n`);
  fs.renameSync(임시, 파일);
}

/** 안 + 장부 → 걸 것 · 이미 · 문구 바뀜 · 보류 */
function 나누기(안들, 장부, 고른 = []) {
  const 판 = { 걸것: [], 이미: [], 바뀜: [], 보류: [] };
  for (const a of 안들) {
    if (고른.length && !고른.includes(a.D)) continue;
    const 있던 = 장부.items && 장부.items[a.D];
    if (a.실패) { (판.실패 = 판.실패 || []).push(a); continue; }
    // 건 뒤에 문구를 고쳤으면 건 날이 적혀 있어도 바뀜으로 알린다(12-18 카본 A6). 보류 사유와 따로 본다(12-18 아스트라 GA4).
    const 다름 = Boolean(a.바뀜) || Boolean(있던 && 있던.hash !== a.hash);
    if (다름) 판.바뀜.push(a);
    if (a.hold) 판.보류.push(a);
    else if (다름) continue;
    else if (a.이미 || 있던) 판.이미.push(a);
    else 판.걸것.push(a);
  }
  return 판;
}

async function 캠페인읽기({ env = process.env, fetchImpl = fetch } = {}) {
  const talkRoot = env.SYNK_TALK_ROOT || path.join(os.homedir(), 'Documents', 'SYNK-talk');
  const 자격증명 = require(path.join(talkRoot, 'lib', '자격증명.js'));
  const e = 자격증명.읽기('synkbrief-publication', { args: ['--운영'], 읽기: true });
  if (!e || !e.SUPABASE_PROJECT_REF || !e.SUPABASE_ACCESS_TOKEN) throw new Error('Talk 운영 자격을 읽지 못했다');
  const sql = `select routing_id, enabled, account_id, keyword, title, post_url, opening_mode, opening_message, message, link_url, public_reply_text
    from marketing.synkbrief_campaigns where enabled and account_id = '${유호빌드계정}' order by routing_id`;
  const r = await fetchImpl(`https://api.supabase.com/v1/projects/${e.SUPABASE_PROJECT_REF}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${e.SUPABASE_ACCESS_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query: sql, read_only: true }),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`캠페인 읽기 HTTP ${r.status}`);
  return JSON.parse(t);
}

function 이고스크립트(안) {
  // 화면 조작은 tools/lib/메타댓글자동화_화면.mjs가 맡는다. 안은 JSON으로 넘긴다.
  const 화면 = path.join(__dirname, 'lib', '메타댓글자동화_화면.mjs').replace(/\\/g, '/');
  return `const { 걸기 } = await import('file:///${화면}');\nawait 걸기(${JSON.stringify({ ...안, 포트폴리오: 안.포트폴리오 || 포트폴리오, 페이지: 안.페이지 || 페이지 })});\n`;
}

function 마지막json(글) {
  const 줄들 = String(글 || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  for (let i = 줄들.length - 1; i >= 0; i--) {
    const 시작 = 줄들[i].indexOf('{');
    if (시작 < 0) continue;
    try { return JSON.parse(줄들[i].slice(시작)); } catch { /* 다음 줄 */ }
  }
  return null;
}

function 이고로걸기(안, { spawn = spawnSync, env = process.env } = {}) {
  const EGO = env.SYNK_EGO_EXE || path.join(os.homedir(), '.local', 'share', 'ego', 'active_version_dir', 'ego-browser.exe');
  if (!fs.existsSync(EGO)) return { ok: false, reason: `ego 실행 파일 없음(${EGO})` };
  if (spawn === spawnSync && !env.SYNK_EGO_EXE) require('./lib/브라우저시작.cjs').prepareEgoSync();
  const r = spawn(EGO, ['nodejs'], { input: 이고스크립트(안), encoding: 'utf8', timeout: 4 * 60 * 1000, windowsHide: true });
  const j = 마지막json(r.stdout) || 마지막json(r.stderr);
  if (j) return j;
  return { ok: false, reason: `ego 종료 ${r.status}: ${String(r.stderr || r.stdout || (r.error && r.error.message) || '').slice(-200)}` };
}

async function 실행(opts = {}) {
  const env = opts.env || process.env;
  const 파일 = opts.장부 || 장부경로(env);
  const 장부 = 장부읽기(파일);
  let 판;
  if (opts.L고른 && opts.L고른.length) {
    if (opts.고른 && opts.고른.length) throw new Error('--D와 --L은 한 실행에 같이 쓰지 않는다');
    const 낱말 = (opts.낱말읽기 || (() => 계정낱말().읽기(opts.낱말파일 || env.SYNK_ACCOUNT_WORDS_FILE)))();
    if (!낱말.ok) throw new Error(`계정 낱말 파일을 읽지 못했다(${낱말.까닭})`);
    판 = 나누기(L안만들기(낱말.rows, opts.L고른), 장부, opts.L고른);
  } else {
    const rows = opts.rows || await 캠페인읽기({ env });
    판 = 나누기(안만들기(rows, 장부), 장부, opts.고른 || []);
  }
  const 보고 = { mode: opts.write ? '실행' : '미리보기', 걸음: [], 실패: (판.실패 || []).map((a) => ({ D: a.D, keyword: a.keyword, reason: a.실패 })), 미룸: [], 이미: 판.이미.map((a) => a.D), 바뀜: 판.바뀜.map((a) => a.D), 확인필요: [], 보류: 판.보류.map((a) => ({ D: a.D, keyword: a.keyword, 까닭: a.hold })), 걸것: 판.걸것.map((a) => a.D) };
  if (!opts.write || 보고.실패.length) return 보고;
  const 최대 = opts.최대 || 2;
  const 걸기 = opts.걸기 || ((a) => 이고로걸기(a, { env }));
  for (const a of 판.걸것) {
    if (보고.걸음.length + 보고.실패.length >= 최대) { 보고.미룸.push(a.D); continue; }
    const r = await 걸기(a);
    if (r && (r.ok || r.already)) {
      장부.items = 장부.items || {};
      // 화면이 이미 있다고 한 자동화는 이름만 같을 수 있다. 낱말과 문구를 대조하지 못했으니 지문을 적지 않고 확인 필요로 둔다(12-18 아스트라 GA3).
      장부.items[a.D] = { name: a.name, keyword: a.keyword, hash: r.already ? null : a.hash, at: new Date().toISOString(), already: Boolean(r.already),
        ...(r.already ? { 확인필요: '이미 있던 자동화라 낱말과 문구를 대조하지 못했다' } : {}), ...(a.페이지 ? { 페이지: a.페이지 } : {}) };
      장부쓰기(파일, 장부);
      보고.걸음.push({ D: a.D, keyword: a.keyword, already: Boolean(r.already), ...(/^L/.test(a.D) && !r.already ? { liveHash: a.hash } : {}) });
      if (r.already) 보고.확인필요.push(a.D);
    } else {
      보고.실패.push({ D: a.D, keyword: a.keyword, reason: (r && r.reason) || '알 수 없음' });
      break; // 화면이 바뀌었을 수 있어 같은 회차에 더 누르지 않는다
    }
  }
  return 보고;
}

function 사람글(b) {
  const 줄 = [`메타 댓글 자동화(${b.mode}) — 이미 ${b.이미.length}건`];
  for (const x of b.걸음) 줄.push(`  걸음 ${x.D} 「${x.keyword}」${x.already ? ' (이미 있던 자동화를 장부에 적음)' : ''}${x.liveHash ? ` — 수신 시험 뒤 계정 낱말 파일에 automationOn · liveWord ${x.keyword} · liveHash ${x.liveHash}를 적는다` : ''}`);
  if (b.mode === '미리보기' && b.걸것.length) 줄.push(`  걸 것 ${b.걸것.join(', ')}`);
  if (b.미룸.length) 줄.push(`  다음 회차로 ${b.미룸.join(', ')}`);
  for (const x of b.실패) 줄.push(`  ⚠ 실패 ${x.D} 「${x.keyword}」 — ${x.reason}`);
  for (const d of b.확인필요 || []) 줄.push(`  ⚠ 확인 필요 ${d} — 이미 있던 자동화라 낱말과 문구를 대조하지 못했다. Business Suite에서 확인한 뒤 장부의 hash를 맞춘다`);
  for (const d of b.바뀜) 줄.push(`  ⚠ 문구 바뀜 ${d} — Business Suite 자동화를 손으로 고친 뒤 장부를 맞춘다`);
  for (const x of b.보류) 줄.push(`  보류 ${x.D} 「${x.keyword}」 — ${x.까닭}`);
  return 줄.join('\n');
}

function 인자(argv) {
  const o = { write: false, 고른: [], 최대: 2, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--실행') o.write = true;
    else if (a === '--미리보기') o.write = false;
    else if (a === '--json') o.json = true;
    else if (a === '--D') { const v = argv[++i]; if (!/^D\d{4}$/.test(v || '')) throw new Error(`--D는 D0021 꼴이어야 한다: ${v}`); o.고른.push(v); }
    else if (a === '--L') { const v = argv[++i]; if (!/^L\d{4}$/.test(v || '')) throw new Error(`--L은 L0001 꼴이어야 한다: ${v}`); (o.L고른 = o.L고른 || []).push(v); }
    else if (a === '--최대') { const n = Number(argv[++i]); if (!(n >= 1 && n <= 20)) throw new Error('--최대는 1~20'); o.최대 = n; }
    else throw new Error(`모르는 옵션: ${a}\n사용법: node tools/메타댓글자동화.js [--실행] [--D D0021… | --L L0001…] [--최대 <1~20>] [--json]`);
  }
  return o;
}

async function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자(argv); } catch (e) { console.error(e.message); return 1; }
  if (process.env.SYNK_META_CTM === 'off') { console.log('메타 댓글 자동화: 꺼짐(SYNK_META_CTM=off)'); return 0; }
  let b;
  try { b = await 실행(o); } catch (e) { console.error(`메타 댓글 자동화: 자료를 읽지 못했다 — ${e.message}`); return 3; }
  console.log(o.json ? JSON.stringify(b) : 사람글(b));
  return b.실패.length || b.바뀜.length || (b.확인필요 || []).length ? 2 : 0;
}

module.exports = { 안만들기, L안만들기, 계정대응, 나누기, 문구만들기, 실행, 사람글, 인자, 마지막json, 이고스크립트, 유호빌드계정, 이름머리 };
if (require.main === module) main().then((c) => { process.exitCode = c; });
