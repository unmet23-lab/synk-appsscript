'use strict';
/**
 * 링크드인공개 — 시각이 지난 링크드인 개인 프로필 판을 그 프로필 최근 활동의 실제 글에 잇는다(2026-11-29).
 *
 * 까닭: 링크드인 예약은 예약 관리 화면(share/management)에서만 보인다. 14시 게시 회차가 「어제 슬롯 판 공개 확인」에서 그 판을
 * 「게시됨」으로 닫을 때 예약 때 적은 주소를 그대로 두어, 11-23 · 26 · 27 · 28 편의 주소가 share/management로 남았다(11-20 편은 「예약됨」 그대로).
 * 게시 성과 판정(tools/게시성과.js)은 링크드인 글을 게시결과 주소(feed/update/urn:li:activity:<번호>/)로만 편에 잇는다. 그래서 서버에
 * 글별 값이 들어와도 그 편에는 판정이 쌓이지 않았다(docs/_ops/qa/게시성과빈계정_20261119/링크드인본문대조_20261129.md).
 *
 * 수집기(tools/계정통계예약/post-lifetime.cjs)가 본문 지문을 서버에 넘겨 캡션 연결로 잇는 길은 쓰지 않는다. 회사 서버 판을 새로 올려야 하고,
 * 링크드인은 원고의 링크를 lnkd.in 주소로 바꿔 보여 통째 지문이 맞지 않으며, 게시결과에는 여전히 예약 화면 주소가 남는다.
 *
 * 확실한 것만 잇는다. 넷이 모두 맞을 때만 쓴다.
 *  ① 계정: sns-계정.json의 링크드인 개인 프로필(publicUrl /in/<핸들>/, egoProfile 있음, dailyOff 없음)이고, 읽은 화면이 그 프로필의
 *     주인 화면(「소개 편집」 링크가 있다 — 수집기와 같은 확인)이다.
 *  ② 글이 같다: 그 판 원고 caption을 링크(https?://…)에서 끊은 조각이 공백을 모두 뺀 꼴로 하나도 빠짐없이 그 글 칸 글에 있다.
 *     조각을 합친 길이가 MIN자보다 짧으면 잇지 않는다.
 *  ③ 양방향으로 하나다: 그 판에 맞는 글이 하나이고, 그 글에 맞는 판도 하나이며, 그 글이 다른 편 게시결과에 이미 적혀 있지 않다.
 *  ④ 번호가 어긋나지 않는다: 게시결과에 예약 번호(urn:li:ugcPost:…)가 있으면 글 칸의 예약 번호와 같아야 한다.
 * 시각은 거르기에만 쓴다(그 글의 활동 번호 시각이 판 시각 12시간 전 ~ 14일 뒤). 시각만으로는 잇지 않는다.
 *
 * 공개 글 쪽(12-19): 최근 활동에 분석 보기 링크가 아직 없거나 읽은 범위 밖이라 맞는 글이 없는 판은, 그 판의 예약 번호 X로 로그인 없는
 * 공개 글 쪽(feed/update/urn:li:ugcPost:X/)을 받아 그 글 자신의 JSON-LD 덩이 하나만 읽는다(공개글풀기). 그 글을 읽은 글에 더하고 대조를
 * 다시 돈다 — 위 네 조건은 그대로다. 12-10 · 12-14 · 12-16 판을 손으로 닫던 길을 도구로 옮긴 것이다. 남의 댓글 칸은 읽지 않는다.
 *
 * 읽기와 쓰기는 tools/링크드인공개확인.js가 한다. 이 파일은 판단만 한다(브라우저 · 쓰기 없음).
 */
const fs = require('node:fs');
const path = require('node:path');
const { rowOf } = require('../게시장부.js');
// 판 글은 쓸 때만 읽는다 — 예약큐가 이 파일의 계정 고르기만 쓸 때 게시 성과 모듈을 불러오지 않게
const 판글 = (dir, account) => require('./게시성과캡션.js').판글(dir, account);

const MIN = 40;
const BEFORE_MS = 12 * 3600000;
const AFTER_MS = 14 * 86400000;
const SETTLE_MS = 5 * 60000; // 21:00 판은 21:00 ~ 21:04에 나간다(활동 번호 시각 실측). 그 전에는 후보로 보지 않는다
const MISSED_MS = 2 * 3600000; // 시각 뒤 두 시간이 지나도 최근 활동에 없으면 놓침 의심이다(예약큐 GRACE_MS와 같다)
const LOOKBACK_DAYS = 14;
const DONE = new Set(['예약됨', '게시됨']);
const ACTIVITY_URL = /^https:\/\/www\.linkedin\.com\/feed\/update\/urn:li:activity:(\d{15,25})\/?$/;
const ACTIVITY_ID = /^urn:li:activity:(\d{15,25})$/;
const UGC = /^urn:li:ugcPost:\d{15,25}$/;
const PUBLIC_SKEW_MS = 60000; // 공개 글 쪽 datePublished와 활동 번호 시각의 허용 차이(실측 1초 안)

const squash = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, '');
const 조각들 = (caption) => String(caption ?? '').split(/https?:\/\/\S+/).map(squash).filter(Boolean);
const 링크수 = (caption) => (String(caption ?? '').match(/https?:\/\/\S+/g) || []).length;
const 활동시각 = (id) => Number(BigInt(id) >> 22n);
const 글주소 = (id) => `https://www.linkedin.com/feed/update/urn:li:activity:${id}/`;
const 공개글주소 = (ugc) => `https://www.linkedin.com/feed/update/urn:li:ugcPost:${ugc}/`;
const kst = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(5, 16).replace('T', ' ');

/** 줄이 이미 실제 글에 이어졌나 — 주소나 게시물ID에 활동 번호가 있으면 그 번호 */
function 활동번호(row) {
  const a = ACTIVITY_URL.exec(String(row?.주소 || ''));
  if (a) return a[1];
  const b = ACTIVITY_ID.exec(String(row?.게시물ID || ''));
  return b ? b[1] : null;
}

/** 이 도구가 보는 계정 — 링크드인 개인 프로필 가운데 ego 프로필이 있고 쉬지 않는 것 */
function 대상계정(accounts) {
  const out = [];
  for (const [key, a] of Object.entries(accounts || {})) {
    if (!a || a.platform !== 'linkedin' || !a.egoProfile || a.dailyOff || a.dailyBlocked) continue;
    const m = /^https:\/\/www\.linkedin\.com\/in\/([A-Za-z0-9_-]{3,100})\/?$/.exec(String(a.publicUrl || ''));
    if (m) out.push({ key, handle: m[1], egoProfile: String(a.egoProfile) });
  }
  return out;
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));

/**
 * 닫을 판 — 대상 계정의 현재 줄(rowOf)이 예약됨 · 게시됨인데 실제 글 주소가 없고, 시각이 지났고, LOOKBACK_DAYS 안인 판.
 * 판 시각은 게시결과 줄과 준비.json 판 가운데 늦은 쪽이다. 놓친 판을 옮기면 14시 회차가 준비.json 「시각」을 먼저 고치고 게시결과 줄은
 * 새 예약을 건 뒤에 쓴다(11-30 결제40만원 · 방문1039 — 그 사이 회차가 멈춰 줄이 옛 시각 「예약됨」으로 남았다). 옛 시각으로 보면 옮긴 판을
 * 다시 「놓침 의심」으로 내고, 옮긴 날 글이 나가도 옛 시각에서 14일이 지나 닫지 못한다.
 * { 후보: [{ folder, dir, file, account, handle, egoProfile, row, at, caption, 조각, 길이, 링크 }], 이미: Map(활동번호 → '편 계정'),
 *   못읽음: [{folder, account, 까닭}], 옮김: [{folder, account, 줄시각, 판시각}] }
 */
function 후보들(repo, { now = Date.now(), accounts, 편 = null, 일수 = LOOKBACK_DAYS, 판글읽기 = 판글 } = {}) {
  const root = path.join(repo, 'docs', '마케팅');
  const targets = 대상계정(accounts);
  const 후보 = [], 못읽음 = [], 옮김 = [], 이미 = new Map();
  const only = 편 ? new Set([].concat(편).map((f) => path.basename(path.resolve(String(f))))) : null;
  for (const d of fs.readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const dir = path.join(root, d.name), file = path.join(dir, '게시', '게시결과.json');
    if (!fs.existsSync(file)) continue;
    let rows;
    try { rows = readJson(file).판; } catch { continue; }
    if (!Array.isArray(rows)) continue;
    // 이미 이어진 글 — 계정을 가리지 않고 모든 편에서 모은다(③ 다른 편에 적힌 글로는 잇지 않는다)
    for (const r of rows) { const id = r && 활동번호(r); if (id && !이미.has(id)) 이미.set(id, `${d.name} ${r.계정}`); }
    if (only && !only.has(d.name)) continue;
    let prep = null;
    try { prep = readJson(path.join(dir, '게시', '준비.json')); } catch { /* 준비.json이 없거나 못 읽으면 게시결과 시각만 본다 */ }
    for (const t of targets) {
      const row = rowOf(rows, t.key);
      if (!row || !DONE.has(row.상태) || 활동번호(row)) continue;
      const rowAt = Date.parse(row.시각 || '');
      const plateText = (Array.isArray(prep?.판) ? prep.판 : []).find((p) => p && p.계정 === t.key)?.시각 || '';
      const plateAt = Date.parse(plateText);
      const moved = Number.isFinite(plateAt) && !(plateAt <= rowAt);
      const at = moved ? plateAt : rowAt;
      if (!Number.isFinite(at) || at < now - 일수 * 86400000) continue;
      if (moved && Number.isFinite(rowAt)) 옮김.push({ folder: d.name, account: t.key, 줄시각: rowAt, 판시각: at });
      if (at + SETTLE_MS > now) continue;
      let plate = null;
      try { plate = 판글읽기(dir, t.key); } catch (e) { 못읽음.push({ folder: d.name, account: t.key, 까닭: `원고를 읽지 못함(${e.message.slice(0, 80)})` }); continue; }
      const caption = plate?.texts?.caption || '';
      const 조각 = 조각들(caption), 길이 = 조각.reduce((n, x) => n + [...x].length, 0);
      if (길이 < MIN) { 못읽음.push({ folder: d.name, account: t.key, 까닭: caption ? `원고 caption이 ${MIN}자보다 짧다` : '그 판 원고 caption이 없다' }); continue; }
      후보.push({ folder: d.name, dir, file, account: t.key, handle: t.handle, egoProfile: t.egoProfile, row, at, ...(moved ? { 판시각: plateText } : {}),
        caption, 조각, 길이, 링크: 링크수(caption) });
    }
  }
  return { 후보, 이미, 못읽음, 옮김 };
}

/** 판 열쇠 — 공개 글 쪽에서 읽은 글은 그 쪽을 받은 판(대상)에만 이어진다(GPT GA3) */
const 후보키 = (c) => `${c?.folder}|${c?.account}`;

/** 판의 쓸 수 있는 예약 번호(urn:li:ugcPost:…) — 옮긴 판의 줄에 남은 번호는 나가지 않은 옛 예약의 것이라 쓰지 않는다 */
function 예약번호(c) {
  return c?.판시각 ? null : [c?.row?.게시물ID, c?.row?.처음게시물ID].find((v) => UGC.test(String(v || ''))) || null;
}

/**
 * 대조 — 후보와 읽은 글을 잇는다. 글 = { id, urns: [...], text }(text는 그 글 칸 글 그대로 — 공백은 여기서 뺀다).
 * 읽은 글은 후보의 계정마다 따로 받는다(글들[계정]).
 * → { 이음: [{ 후보, 글, 조각수, 예약번호, 같은예약번호 }], 못이음: [{ 후보, 까닭, 놓침, 없음 }] }
 * 없음 = 읽은 글 가운데 그 원고 글이 하나도 없다(읽은 범위 밖 · 놓침 의심 · 아직 안 보임) — 공개 글 쪽으로 더 볼 수 있는 판이다.
 * 공개 글 쪽 글(via 'public', 대상 = 그 쪽을 받은 판의 후보키)은 그 판에만 이을 수 있고, 읽은 범위(가장 옛 글)를 넓히지 않는다(GPT GA3 · GA4).
 * 다른 판의 공개 글이 이 판 원고와 맞으면 이 판은 손으로 가린다. ③의 「그 글에 맞는 판」은 공개 글도 모든 판으로 센다.
 */
function 대조(후보, 글들, 이미, { now = Date.now() } = {}) {
  const 이음 = [], 못이음 = [];
  const squashed = new Map();
  const textOf = (p) => { if (!squashed.has(p)) squashed.set(p, squash(p.text)); return squashed.get(p); };
  const 맞는가 = (c, p) => c.조각.every((x) => textOf(p).includes(x));
  const 창안 = (c, p) => { const t = 활동시각(p.id); return t >= c.at - BEFORE_MS && t <= c.at + AFTER_MS; };
  // 글마다 맞는 후보(창 밖도 센다 — 같은 글이 다른 판으로도 읽히면 그 글로는 잇지 않는다)
  const 임자 = new Map();
  for (const c of 후보) for (const p of 글들[c.account] || []) if (맞는가(c, p)) { if (!임자.has(p)) 임자.set(p, []); 임자.get(p).push(c); }
  for (const c of 후보) {
    const all = 글들[c.account];
    if (!Array.isArray(all)) { 못이음.push({ 후보: c, 까닭: '그 계정 최근 활동을 읽지 못함' }); continue; }
    const list = all.filter((p) => p.via !== 'public' || p.대상 === 후보키(c));
    const hits = list.filter((p) => 맞는가(c, p));
    const inWindow = hits.filter((p) => 창안(c, p));
    if (!inWindow.length) {
      const 남의공개 = all.filter((p) => p.via === 'public' && p.대상 !== 후보키(c) && 맞는가(c, p));
      if (남의공개.length) { 못이음.push({ 후보: c, 까닭: `다른 판 예약 번호의 공개 글 쪽 글(${남의공개.map((p) => p.id).join(' · ')})이 이 원고와 맞는다 — 손으로 가린다` }); continue; }
      const times = list.filter((p) => p.via !== 'public').map((p) => 활동시각(p.id)).filter(Number.isFinite);
      const oldest = times.length ? Math.min(...times) : null;
      // 원고 절반 넘게 맞는 글이 있으면 알린다 — 올린 뒤 글을 고친 판일 수 있다. 끝 인사처럼 편마다 같은 짧은 조각만 맞는 것은 세지 않는다
      const best = list.reduce((m, p) => { const hit = c.조각.filter((x) => textOf(p).includes(x)); const n = hit.reduce((s, x) => s + [...x].length, 0); return n > m.n ? { n, k: hit.length } : m; }, { n: 0, k: 0 });
      const 부분 = best.n * 2 >= c.길이 ? ` · 원고 조각 ${best.k}/${c.조각.length}개(${best.n}/${c.길이}자)만 맞는 글이 있다(올린 뒤 글을 고쳤는지 본다)` : '';
      if (hits.length) 못이음.push({ 후보: c, 까닭: `같은 글이 판 시각 창 밖에만 있다(${hits.map((p) => kst(활동시각(p.id))).join(' · ')})` });
      else if (oldest == null || oldest > c.at) 못이음.push({ 후보: c, 없음: true, 까닭: `읽은 범위 밖이다(읽은 가장 옛 글 ${oldest == null ? '없음' : kst(oldest)})${부분}` });
      else if (c.at + MISSED_MS < now) 못이음.push({ 후보: c, 없음: true, 놓침: true, 까닭: `놓침 의심 — 판 시각 뒤 최근 활동에 이 원고 글이 없다${부분}` });
      else 못이음.push({ 후보: c, 없음: true, 까닭: `아직 안 보인다(판 시각 뒤 두 시간 안)${부분}` });
      continue;
    }
    if (inWindow.length > 1) { 못이음.push({ 후보: c, 까닭: `같은 원고 글이 ${inWindow.length}개다(${inWindow.map((p) => p.id).join(' · ')}) — 손으로 가린다` }); continue; }
    const p = inWindow[0];
    const others = (임자.get(p) || []).filter((o) => o !== c);
    if (others.length) { 못이음.push({ 후보: c, 까닭: `그 글(${p.id})이 다른 판 원고로도 읽힌다(${others.map((o) => o.folder).join(' · ')}) — 손으로 가린다` }); continue; }
    if (이미.has(p.id)) { 못이음.push({ 후보: c, 까닭: `그 글(${p.id})이 이미 ${이미.get(p.id)} 줄에 적혀 있다` }); continue; }
    const 글예약 = (p.urns || []).filter((u) => UGC.test(u));
    // 옮긴 판의 줄에 남은 예약 번호는 나가지 않은 옛 예약의 것이라 견주지 않는다
    const 줄예약 = 예약번호(c);
    if (줄예약 && 글예약.length && !글예약.includes(줄예약)) { 못이음.push({ 후보: c, 까닭: `예약 번호가 다르다(게시결과 ${줄예약} · 글 칸 ${글예약.join(' · ')})` }); continue; }
    이음.push({ 후보: c, 글: p, 조각수: c.조각.length, 예약번호: 줄예약 || (글예약.length === 1 ? 글예약[0] : null), 같은예약번호: Boolean(줄예약 && 글예약.includes(줄예약)) });
  }
  return { 이음, 못이음 };
}

/**
 * 공개 글 쪽 풀기 — 예약 번호 ugc로 받은 로그인 없는 공개 글 쪽({ status, url, redirected, body })에서 그 글 하나를 꺼낸다(Fable 설계 검토 12-19).
 *  · 받기는 200이고 돌려보내지 않았고(redirected 아님 · 받은 주소 = 요청 주소) JSON-LD 덩이가 모두 읽혀야 한다(하나라도 깨지면 잇지 않는다).
 *  · 최상위 배열과 @graph만 편다(comment · sharedContent 같은 중첩 칸으로는 내려가지 않는다). 편 객체 가운데 글 꼴(@id나 url이
 *    linkedin.com/posts/…이거나 articleBody · description이 있는 것)이 꼭 하나이고, 그 하나의 @id(또는 url) 경로가 /posts/<핸들>_로
 *    시작하며 -activity-<N>- 가 꼭 한 번 있고, creator(또는 author) 주소가 linkedin.com의 /in/<핸들>이어야 한다(핸들은 대소문자 무시).
 *  · 쪽 전체의 활동 번호가 N 하나이고, 쪽에 urn:li:ugcPost:<ugc>가 있고, datePublished가 N의 시각과 1분 안이다.
 *    X와 N의 묶음은 링크드인이 그 주소에 그 글을 내준다는 데 기댄다 — 원고 조각 전부(②)와 계정 검사가 받친다.
 * 본문은 그 덩이의 articleBody, 없으면 description이다. 맞으면 { 글: { id, urns, text, via: 'public' } }, 아니면 { 까닭 }(잇지 않는다).
 */
function 공개글풀기(page, { handle, ugc }) {
  const want = 공개글주소(ugc), slash = (u) => String(u || '').replace(/\/?$/, '/');
  if (page?.tooBig) return { 까닭: '쪽이 너무 커서 다 받지 않았다' };
  if (!page || page.status !== 200) return { 까닭: `응답 ${page?.status ?? '없음'}` };
  if (page.redirected || slash(page.url) !== want) return { 까닭: '다른 주소로 돌려보냈다' };
  const body = String(page.body || '');
  const h = String(handle || '').toLowerCase();
  if (!/^[a-z0-9_-]{3,100}$/.test(h) || !/^\d{15,25}$/.test(String(ugc))) return { 까닭: '핸들이나 예약 번호 꼴이 아니다' };
  const objs = [];
  const take = (v) => {
    if (Array.isArray(v)) { for (const x of v) take(x); return; }
    if (!v || typeof v !== 'object') return;
    objs.push(v);
    if (Array.isArray(v['@graph'])) take(v['@graph']);
  };
  for (const m of body.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { take(JSON.parse(m[1])); } catch { return { 까닭: 'JSON-LD 덩이가 깨졌다' }; }
  }
  const 주소 = (v) => { try { return typeof v === 'string' ? new URL(v) : null; } catch { return null; } };
  const 링크드인 = (u) => u && u.protocol === 'https:' && /^(?:[a-z]{2,3}\.|www\.)?linkedin\.com$/i.test(u.hostname);
  const 경로 = (u) => { try { return decodeURIComponent(u.pathname); } catch { return u.pathname; } };
  const 글주소꼴 = (o) => { const u = 주소(typeof o['@id'] === 'string' ? o['@id'] : o.url); return 링크드인(u) && /^\/posts\//i.test(경로(u)) ? u : null; };
  const 글꼴 = objs.filter((o) => 글주소꼴(o) || typeof o.articleBody === 'string' || typeof o.description === 'string');
  if (!글꼴.length) return { 까닭: '글 JSON-LD가 없다(로그인 벽이거나 꼴이 바뀌었다)' };
  if (글꼴.length > 1) return { 까닭: `글 JSON-LD가 ${글꼴.length}개다` };
  const o = 글꼴[0], u = 글주소꼴(o);
  if (!u) return { 까닭: '글 JSON-LD에 글 주소가 없다' };
  const path = 경로(u);
  if (!path.toLowerCase().startsWith(`/posts/${h}_`)) return { 까닭: '글 주소가 그 계정 것이 아니다' };
  const 번호들 = [...path.matchAll(/-activity-(\d{15,25})-/g)].map((m) => m[1]);
  if (번호들.length !== 1) return { 까닭: `글 주소의 활동 번호가 ${번호들.length}개다` };
  const id = 번호들[0];
  const 쓴이 = [].concat(o.creator ?? o.author ?? []);
  const 우리 = (a) => { const v = 주소(a && typeof a === 'object' ? (a.url ?? a['@id']) : a); return 링크드인(v) && 경로(v).toLowerCase().replace(/\/$/, '') === `/in/${h}`; };
  if (쓴이.length !== 1 || !우리(쓴이[0])) return { 까닭: '작성자가 그 계정이 아니다' };
  const 쪽번호 = new Set([...body.matchAll(/urn(?::|%3A)li(?::|%3A)activity(?::|%3A)(\d{15,25})/gi)].map((m) => m[1]));
  if (쪽번호.size !== 1 || !쪽번호.has(id)) return { 까닭: `쪽의 활동 번호가 ${쪽번호.size}개다` };
  if (!new RegExp(`urn(?::|%3A)li(?::|%3A)ugcPost(?::|%3A)${ugc}(?!\\d)`, 'i').test(body)) return { 까닭: '쪽에 그 예약 번호가 없다' };
  const at = Date.parse(String(o.datePublished || ''));
  if (!Number.isFinite(at) || Math.abs(at - 활동시각(id)) > PUBLIC_SKEW_MS) return { 까닭: '게시 시각이 활동 번호 시각과 다르다' };
  const text = [o.articleBody, o.description].find((v) => typeof v === 'string' && v.trim());
  if (!text) return { 까닭: '본문이 없다' };
  return { 글: { id, urns: [`urn:li:activity:${id}`, `urn:li:ugcPost:${ugc}`], text, via: 'public' } };
}

/** 고친 줄 — 상태 · 주소 · 게시물ID · 게시관측시각 · 주소확인. 예약 번호는 「처음게시물ID」로 남긴다 */
function 고친줄(이음, { now = Date.now(), 도구 = 'tools/링크드인공개확인.js' } = {}) {
  const { 후보: c, 글: p } = 이음;
  const next = { ...c.row, 상태: '게시됨', 주소: 글주소(p.id), 게시물ID: `urn:li:activity:${p.id}`, 게시관측시각: new Date(활동시각(p.id)).toISOString() };
  // 옮긴 판이면 줄의 옛 시각 · 옛 예약 번호는 나가지 않은 예약의 것이다 — 시각은 준비.json 판 시각으로, 처음게시물ID는 글 칸의 예약 번호로 적는다
  if (c.판시각) next.시각 = c.판시각;
  const 처음 = c.판시각 ? null : [c.row.처음게시물ID, c.row.게시물ID].find((v) => v != null && v !== '' && !ACTIVITY_ID.test(String(v)));
  if (처음 != null) next.처음게시물ID = 처음;
  else if (이음.예약번호) next.처음게시물ID = 이음.예약번호;
  next.주소확인 = [
    p.via === 'public'
      ? `${kst(now)} ${도구} — 예약 번호 ${예약번호(c)}의 로그인 없는 공개 글 쪽 JSON-LD(작성자 /in/${c.handle})에서 읽은 본문에 원고 caption 조각 ${이음.조각수}/${이음.조각수}개(공백 뺀 ${c.길이}자)가 그대로 있다`
      : `${kst(now)} ${도구} — /in/${c.handle} 최근 활동 글 칸에 원고 caption 조각 ${이음.조각수}/${이음.조각수}개(공백 뺀 ${c.길이}자)가 그대로 있다`,
    ...(c.판시각 ? [`옮긴 판이라 시각을 준비.json 판 시각으로 적었다(게시결과 줄은 ${c.row.시각 || '시각 없음'}이었다)`] : []),
    ...(c.링크 ? [`원고 링크 ${c.링크}개는 링크드인이 줄인 주소로 바꿔 보여 빼고 견줬다`] : []),
    '다른 판 원고와 겹치지 않는다',
    // 공개 글 쪽은 그 예약 번호로 연 쪽이라 「번호 같음」은 확인이 아니다(Fable 설계 검토 5) — 적지 않는다
    ...(이음.같은예약번호 && p.via !== 'public' ? [`예약 번호(${이음.예약번호})가 글 칸의 번호와 같다`] : []),
    `활동 번호 시각 ${kst(활동시각(p.id))}`,
  ].join(' · ');
  return next;
}

/** 쓰기 — 파일마다 읽은 줄이 그새 바뀌지 않았을 때만 그 줄을 바꾼다. 줄끝(CRLF · LF)은 원래 파일을 따른다. 쓴 파일 목록 */
function 쓰기(이음들, opts = {}) {
  const byFile = new Map();
  for (const m of 이음들) { if (!byFile.has(m.후보.file)) byFile.set(m.후보.file, []); byFile.get(m.후보.file).push(m); }
  const written = [];
  for (const [file, list] of byFile) {
    const raw = fs.readFileSync(file, 'utf8');
    const result = JSON.parse(raw.replace(/^﻿/, ''));
    for (const m of list) {
      const i = result.판.indexOf(rowOf(result.판, m.후보.account));
      if (i < 0 || JSON.stringify(result.판[i]) !== JSON.stringify(m.후보.row)) throw new Error(`${m.후보.folder} ${m.후보.account} 줄이 읽은 뒤 바뀌어 쓰지 않았다 — 다시 돌린다`);
      result.판[i] = 고친줄(m, opts);
    }
    if (fs.readFileSync(file, 'utf8') !== raw) throw new Error(`${path.basename(path.dirname(path.dirname(file)))} 게시결과가 그새 바뀌어 쓰지 않았다 — 다시 돌린다`);
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(result, null, 2).replace(/\n/g, eol) + eol);
    fs.renameSync(tmp, file);
    written.push(file);
  }
  return written;
}

module.exports = { MIN, LOOKBACK_DAYS, MISSED_MS, squash, 조각들, 활동번호, 활동시각, 글주소, 공개글주소, 대상계정, 후보들, 후보키, 예약번호, 대조, 공개글풀기, 고친줄, 쓰기, kst };
