#!/usr/bin/env node
'use strict';
/* 계정 건강 진단 — 우리 계정의 숫자를 이미 쌓인 두 장부에서 읽어 건강 상태와 처방을 낸다(2026-11-19, AI 없음, 읽기만 한다).
 *
 *   node tools/계정건강.js                 계정마다 상태, 유형, 결론, 신호, 처방을 글로 보인다
 *   node tools/계정건강.js --json          솔리오 방의 꼴({ say, then, when, scope, rows })로 낸다
 *   node tools/계정건강.js --계정 <키>      한 계정만
 *   node tools/계정건강.js --요약쓰기        PC 앱 솔리오가 읽는 요약 한 장을 쓴다(--자리 <파일>로 자리를 바꾼다).
 *                                          장부를 덜 읽었거나 계정 줄이 절반 아래로 줄었으면 앞 요약을 그대로 둔다(--줄어도 로 넘긴다)
 *                                          앞 요약의 숫자가 더 새것이어도 그대로 둔다(--강제 로 넘긴다). 장부를 읽기 전부터 쓰기까지 `<자리>.lock`을 잡는다.
 *                                          예약(run-hidden.py)과 PC 앱 원클릭이 모두 이 한 작성기로만 요약을 쓴다
 *   공통: --저장소 <폴더>(기본: 이 도구가 든 저장소) · --지금 <ISO 시각>(다시 보기 · 시험)
 *
 * 읽는 것: docs/_ops/게시성과.jsonl(게시물마다 24시간 · 72시간 · 7일 숫자와 화면에서 읽은 값) · docs/_ops/채널성과.jsonl(팔로워) · docs/마케팅/sns-계정.json(이름)
 * 판정 규칙과 기준 숫자는 lib/계정건강.js, 설계와 출처는 docs/디자인/솔리오_계정건강_20261119/README.md.
 * 네트워크를 쓰지 않는다. --요약쓰기일 때만 파일 하나를 쓴다: %LOCALAPPDATA%\synk\sns-health\summary.json(저장소 밖,
 * desktop/src/sns-health.cjs가 같은 자리를 읽는다. 꼴은 같은 폴더 문서 PC앱_구현설계.md 5절). 게시 성과 예약이 판정 뒤에 부른다.
 * 숫자를 새로 재려면 `node tools/채널성과.js --재기`와 게시 성과 예약이 먼저 돈다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 진단, 방 } = require('./lib/계정건강.js');

/** 요약의 판. 읽는 쪽(PC 앱)이 깨지게 꼴을 바꿀 때만 올린다. 줄 꼴을 더하는 것은 올리지 않는다 */
const 요약판 = 1;
function 요약자리(env = process.env) {
  if (env.SYNK_SNS_HEALTH_SUMMARY) return env.SYNK_SNS_HEALTH_SUMMARY;
  return path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'sns-health', 'summary.json');
}
/** 요약이 이보다 크면 쓰지 않는다. 앱은 512KB를 넘는 요약을 읽지 않는다(desktop/src/sns-health.cjs) */
const 요약한도 = 400 * 1024;
/**
 * 방 → 요약. 「모은 때」 글은 싣지 않는다(앱이 만든다).
 * 숫자: 진단에 쓴 숫자를 마지막으로 잰 때다. 만든때는 요약을 쓴 때라 숫자가 새것인지는 말하지 못한다(11-19 설계 검토 P2-1).
 *   게시 = 게시 성과 장부의 마지막 판정 시각(ISO), 팔로워 = 채널 성과 장부의 마지막 잰 날(YYYY-MM-DD). 없으면 null
 *   게시줄 · 팔로워줄 = 두 장부의 줄 수. 장부는 뒤에 더하기만 하므로 같은 날 새로 잰 줄도 이 수로 가린다
 */
function 요약(room, now, 숫자 = {}) {
  const { when, ...rest } = room;
  const 줄 = n => (Number.isInteger(n) && n >= 0 ? n : null);
  return { 판: 요약판, 만든때: new Date(now).toISOString(), 숫자: { 게시: 숫자.게시 || null, 팔로워: 숫자.팔로워 || null, 게시줄: 줄(숫자.게시줄), 팔로워줄: 줄(숫자.팔로워줄) }, 방: rest };
}
/** 장부 한 장을 엄하게 읽는다: 줄들과 깨진 줄 수. 파일이 없으면 null */
function 장부(file) {
  if (!fs.existsSync(file)) return null;
  let 깨짐 = 0;
  const rows = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(l => l.trim()).map(l => { try { return JSON.parse(l); } catch { 깨짐 += 1; return null; } }).filter(Boolean);
  return { rows, 깨짐 };
}
/**
 * 요약을 써도 되는가. 덜 읽은 장부로 지은 요약이 좋은 요약을 덮지 않게 한다(11-19 설계 검토 P2-2) —
 * 운영 사본이 origin을 따라가는 중이거나 합치다 만 자국이 남으면 장부의 일부만 읽힌다.
 * @returns {{ 까닭: string|null, 숫자: { 게시, 팔로워, 게시줄, 팔로워줄 } }}
 */
function 쓸수있나(repo) {
  const 게시 = 장부(path.join(repo, 'docs', '_ops', '게시성과.jsonl')), 채널 = 장부(path.join(repo, 'docs', '_ops', '채널성과.jsonl'));
  const 숫자 = { 게시: null, 팔로워: null, 게시줄: null, 팔로워줄: null };
  if (!게시 || !게시.rows.some(r => r.kind === '판정')) return { 까닭: '게시 성과 장부(docs/_ops/게시성과.jsonl)에 판정 줄이 없습니다.', 숫자 };
  if (!채널 || !채널.rows.some(r => r.kind === 'account')) return { 까닭: '채널 성과 장부(docs/_ops/채널성과.jsonl)에 계정 줄이 없습니다.', 숫자 };
  if (게시.깨짐 || 채널.깨짐) return { 까닭: `장부에 읽지 못한 줄이 있습니다(게시 성과 ${게시.깨짐}줄, 채널 성과 ${채널.깨짐}줄).`, 숫자 };
  try { JSON.parse(fs.readFileSync(path.join(repo, 'docs', '마케팅', 'sns-계정.json'), 'utf8')); } catch { return { 까닭: '계정 목록(docs/마케팅/sns-계정.json)을 읽지 못했습니다.', 숫자 }; }
  const 끝 = list => list.filter(Boolean).sort().at(-1) || null;
  숫자.게시 = 끝(게시.rows.filter(r => r.kind === '판정' && typeof r.at === 'string' && Number.isFinite(Date.parse(r.at))).map(r => new Date(Date.parse(r.at)).toISOString()));
  숫자.게시줄 = 게시.rows.length;
  숫자.팔로워줄 = 채널.rows.length;
  숫자.팔로워 = 끝(채널.rows.filter(r => r.kind === 'account' && typeof r.followers === 'number' && /^\d{4}-\d{2}-\d{2}$/.test(r.date || '')).map(r => r.date));
  return { 까닭: null, 숫자 };
}
/** 앞 요약의 계정 줄 수. 없거나 못 읽으면 0 */
function 앞줄수(자리) {
  try { const n = JSON.parse(fs.readFileSync(자리, 'utf8'))?.방?.rows?.length; return Number.isInteger(n) ? n : 0; } catch { return 0; }
}
/** 앞 요약의 「숫자」. 없거나 못 읽으면 null */
function 앞숫자(자리) {
  try {
    const n = JSON.parse(fs.readFileSync(자리, 'utf8'))?.숫자;
    if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
    const 글 = x => (typeof x === 'string' ? x : null), 줄 = x => (Number.isInteger(x) && x >= 0 ? x : null);
    return { 게시: 글(n.게시), 팔로워: 글(n.팔로워), 게시줄: 줄(n.게시줄), 팔로워줄: 줄(n.팔로워줄) };
  } catch { return null; }
}
/**
 * a가 b보다 새 숫자를 하나라도 가졌나. 시각과 날은 ISO · YYYY-MM-DD 글이라 글자 비교가 시간 순서다.
 * 같은 날 팔로워를 다시 쟀거나 게시 행이 더해졌으면 날은 같아도 장부 줄 수가 늘었으니 그것도 앞섬으로 본다
 */
function 숫자앞섬(a, b) {
  const 앞섬 = (x, y) => typeof x === 'string' && (typeof y !== 'string' || x > y);
  const 줄앞섬 = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x > y;
  return !!a && (앞섬(a.게시, b?.게시) || 앞섬(a.팔로워, b?.팔로워) || 줄앞섬(a.게시줄, b?.게시줄) || 줄앞섬(a.팔로워줄, b?.팔로워줄));
}
/**
 * 잠금 규약: 요약을 쓰는 쪽은 모두 이 도구 하나라 `${자리}.lock`을 배타 생성으로 잡는다.
 * 120초 넘게 묵은 잠금은 `${자리}.lock.reap`(회수 잠금)을 먼저 잡은 안에서 다시 낡았는지 보고서야 지운다.
 * 둘이 같은 낡은 잠금을 동시에 보고, 한쪽이 지우고 새로 잡은 잠금을 다른 쪽이 늦게 지워 버리는 일을 막는다
 */
const 잠금낡음 = 120 * 1000, 잠금대기 = 5000, 회수낡음 = 30 * 1000;
function 쉬기(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
const 낡았나 = (file, ms) => { try { return Date.now() - fs.statSync(file).mtimeMs > ms; } catch { return false; } };
/** 낡은 잠금을 회수 잠금 안에서 치운다. 치웠거나 이미 없으면 true, 못 했으면 false(호출하는 쪽이 기다린다) */
function 낡은잠금치우기(잠금) {
  const 회수 = `${잠금}.reap`;
  let rfd = null;
  try { rfd = fs.openSync(회수, 'wx'); } catch (e) {
    // 다른 쪽이 회수 중이다. 회수 잠금마저 30초 넘게 묵었으면(회수하다 죽었다) 치워 두고 다음 차례에 다시 본다
    if (e.code === 'EEXIST' && 낡았나(회수, 회수낡음)) { try { fs.unlinkSync(회수); } catch { /* 다음 차례 */ } }
    return false;
  }
  try {
    try { fs.statSync(잠금); } catch (se) { return se.code === 'ENOENT'; }
    if (!낡았나(잠금, 잠금낡음)) return false; // 그 사이 누가 새로 잡았다. 남의 잠금은 지우지 않는다
    fs.unlinkSync(잠금);
    return true;
  } catch { return false; } finally {
    try { fs.closeSync(rfd); } catch { /* 이미 닫혔다 */ }
    try { fs.unlinkSync(회수); } catch { /* 이미 없다 */ }
  }
}
function 잠그고(자리, 일) {
  const 잠금 = `${자리}.lock`;
  fs.mkdirSync(path.dirname(자리), { recursive: true });
  const 끝 = Date.now() + 잠금대기;
  let fd = null;
  for (;;) {
    let 바로 = false;
    try { fd = fs.openSync(잠금, 'wx'); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let 있음 = true;
      try { fs.statSync(잠금); } catch (se) { if (se.code === 'ENOENT') 있음 = false; }
      if (!있음) 바로 = true; // 그 사이 풀렸다
      else if (낡았나(잠금, 잠금낡음)) 바로 = 낡은잠금치우기(잠금);
      // 지우기 거절(EPERM 등)이나 회수 대기는 바로 다시 돌지 않고 아래 시간 제한과 대기로 넘긴다
    }
    if (Date.now() >= 끝) { const busy = new Error(`요약 잠금(${잠금})을 ${잠금대기 / 1000}초 안에 얻지 못했습니다.`); busy.code = 'BUSY'; throw busy; }
    if (!바로) 쉬기(50);
  }
  try {
    fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }));
    return 일();
  } finally {
    try { fs.closeSync(fd); } catch { /* 이미 닫혔다 */ }
    try { fs.unlinkSync(잠금); } catch { /* 이미 없다 */ }
  }
}
/** 임시 파일에 쓰고 이름을 바꿔 덮는다. 쓰다 멈춰도 앞 요약이 남는다 */
function 요약쓰기(자리, body) {
  fs.mkdirSync(path.dirname(자리), { recursive: true });
  const 임시 = `${자리}.${process.pid}.tmp`;
  try { fs.writeFileSync(임시, JSON.stringify(body, null, 1)); fs.renameSync(임시, 자리); } catch (e) { try { fs.unlinkSync(임시); } catch { /* 없으면 둔다 */ } throw e; }
}

const LABEL = { youtube: '유튜브', instagram: '인스타그램', tiktok: '틱톡', facebook: '페이스북', threads: '스레드', telegram: '텔레그램', xiaohongshu: '샤오훙수', douyin: '더우인', linkedin: '링크드인', rutube: 'RUTUBE', vk: 'VK' };
const lines = file => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [])
  .map(l => { try { return l.trim() ? JSON.parse(l) : null; } catch { return null; } }).filter(Boolean);

/** 편 폴더 이름에서 사람이 읽는 제목만 남긴다: LAB_생신_mn_20261114 → 생신 */
function 제목(folder) {
  if (!folder) return null;
  const parts = String(folder).split('_').filter(p => !/^\d{8}$/.test(p) && !/^[a-z]{2}$/.test(p));
  return (parts.length > 1 ? parts.slice(1) : parts).join(' ') || null;
}

/** 두 장부에서 진단이 받는 꼴의 계정 목록을 만든다 */
function 계정들(repo) {
  const names = {};
  try {
    const { accounts } = JSON.parse(fs.readFileSync(path.join(repo, 'docs', '마케팅', 'sns-계정.json'), 'utf8'));
    for (const [key, a] of Object.entries(accounts || {})) names[key] = { platform: a.platform || '', name: `${LABEL[a.platform] || a.platform || ''} ${a.handle || ''}`.trim() || key };
  } catch { /* 이름이 없으면 키로 보인다 */ }
  const by = new Map();
  const get = (key, platform) => {
    if (!by.has(key)) by.set(key, { key, name: names[key]?.name || key, platform: names[key]?.platform || platform || '', followers: [], posts: new Map() });
    return by.get(key);
  };
  const post = (acc, id) => { if (!acc.posts.has(id)) acc.posts.set(id, { id, title: null, publishedAt: null, points: {}, screen: {} }); return acc.posts.get(id); };
  const owner = new Map(); // 게시물 → 계정(화면 줄에는 계정이 없다)
  const ledger = lines(path.join(repo, 'docs', '_ops', '게시성과.jsonl'));
  for (const r of ledger) {
    if (r.kind !== '판정' || !r.account || !r.post) continue;
    const acc = get(r.account, r.platform), p = post(acc, r.post);
    owner.set(r.post, acc);
    p.title = 제목(r.folder) || p.title; p.publishedAt = r.publishedAt || p.publishedAt;
    if (r.role) p.group = r.role; // 우리 편의 갈래는 기획 장부의 구실(유입 · 권위 · 육성 · 전환)이다
    if (r.format) p.format = r.format; // 쇼츠와 긴 영상, 릴스와 사진은 따로 본다
    // 같은 점의 뒤 줄이 앞 줄을 덮는다. 유튜브의 「구독 늘어남」은 진단의 팔로우 칸으로 옮긴다
    if (r.point) p.points[r.point] = { ...p.points[r.point], ...r.metrics, ...(typeof r.metrics?.subscribersGained === 'number' ? { follows: r.metrics.subscribersGained } : {}) };
  }
  for (const r of ledger) if (r.kind === '화면' && owner.has(r.post)) Object.assign(post(owner.get(r.post), r.post).screen, r.metrics);
  for (const r of lines(path.join(repo, 'docs', '_ops', '채널성과.jsonl'))) {
    if (r.kind !== 'account' || !r.account || typeof r.followers !== 'number') continue;
    const acc = get(r.account), views = r.postViews ?? r.views;
    acc.followers.push({ date: r.date, n: r.followers, ...(typeof views === 'number' ? { views } : {}) });
    const c = r.followersChange; // 서버가 준 7일 전과 14일 전의 값도 한 점씩으로 넣는다
    if (c && typeof c.delta === 'number' && c.since) {
      acc.followers.push({ date: c.since, n: r.followers - c.delta });
      if (typeof c.previous === 'number' && c.previousSince) acc.followers.push({ date: c.previousSince, n: r.followers - c.delta - c.previous });
    }
  }
  return [...by.values()].map(a => ({ ...a, posts: [...a.posts.values()].filter(p => p.publishedAt) }));
}

function 글(d) {
  const out = [`■ ${d.name} — ${d.상태} · ${d.유형}`, `  ${d.결론}`];
  const x = d.세부;
  if (x?.강점) out.push(`  잘하고 있는 것: ${x.강점}`);
  if (x?.길.length) out.push(`  조회 1,000번이 가는 길: ${x.길.map(s => `${s.이름}[${s.판정}] ${s.글}`).join(' → ')}`, `    ${[x.새는곳.글, x.고름].filter(Boolean).join(' ')}`);
  if (x?.대조) out.push(`  잘된 편과 안 된 편: ${[x.대조.글, x.갈래].filter(Boolean).join(' ')}`);
  for (const s of d.신호) out.push(`  [${s.판정}] ${s.이름}${s.값 ? ` (${s.값})` : ''}: ${s.글}`);
  d.처방.forEach((p, i) => out.push(`  할 일 ${i + 1}. ${p}`));
  if (x?.목표) out.push(`  ${x.목표}`);
  return out.join('\n');
}

function main(argv) {
  const arg = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
  const repo = path.resolve(arg('--저장소') || path.join(__dirname, '..'));
  const now = arg('--지금') ? Date.parse(arg('--지금')) : Date.now();
  if (!Number.isFinite(now)) { console.error('--지금 값이 시각이 아닙니다.'); return 2; }
  const only = arg('--계정');
  const write = argv.includes('--요약쓰기');
  const when = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  const 진단들 = () => 계정들(repo).filter(a => !only || a.key === only).map(a => 진단(a, now));
  const 짓기 = (list = 진단들()) => 방(list, { now, 모은때: `${when}에 장부에서 읽었습니다.` });
  if (write) {
    // 한 계정만 든 요약이나 덜 읽은 장부로 지은 요약이 앞 요약을 덮지 않게 한다
    if (only) { console.error('--요약쓰기는 --계정과 함께 쓰지 않습니다.'); return 2; }
    const 자리 = path.resolve(arg('--자리') || 요약자리());
    // 장부를 읽기 전부터 쓰기까지 한 잠금 안에서 한다. 옛 장부로 읽은 쪽이 새 요약을 덮는 순서가 생기지 않는다
    try {
      return 잠그고(자리, () => {
        const ok = 쓸수있나(repo);
        if (ok.까닭) { console.error(`${ok.까닭} 요약은 그대로 둡니다.`); return 1; }
        const 숫자 = ok.숫자, room = 짓기(), body = 요약(room, now, 숫자);
        const 크기 = Buffer.byteLength(JSON.stringify(body, null, 1));
        if (크기 > 요약한도) { console.error(`요약이 ${Math.round(크기 / 1024)}KB라 앱이 읽는 한도에 가깝습니다. 요약은 그대로 둡니다.`); return 1; }
        const 앞 = 앞줄수(자리);
        // 계정 줄이 앞 요약의 절반 아래로 줄었으면 장부를 덜 읽은 것일 수 있다. 정말 줄었으면 --줄어도 를 붙여 쓴다
        if (room.rows.length * 2 < 앞 && !argv.includes('--줄어도')) { console.error(`계정 줄이 ${앞}개에서 ${room.rows.length}개로 줄었습니다. 요약은 그대로 둡니다(맞으면 --줄어도).`); return 1; }
        // 앞 요약이 더 새 숫자(더 늦은 때나 더 많은 장부 줄)로 지어졌으면 덮지 않는다(맞으면 --강제)
        const 앞수 = 앞숫자(자리);
        if (숫자앞섬(앞수, body.숫자) && !argv.includes('--강제')) {
          console.log(`앞 요약의 숫자가 더 새것이라 그대로 둡니다: ${자리} (앞 게시 ${앞수.게시 || '없음'} · 팔로워 ${앞수.팔로워 || '없음'} · 장부 ${앞수.게시줄 ?? '?'}/${앞수.팔로워줄 ?? '?'}줄, 이번 게시 ${숫자.게시 || '없음'} · 팔로워 ${숫자.팔로워 || '없음'} · 장부 ${숫자.게시줄}/${숫자.팔로워줄}줄)`);
          return 0;
        }
        요약쓰기(자리, body);
        console.log(`요약을 썼습니다: ${자리} (계정 줄 ${room.rows.length}개, ${room.say} 게시 숫자 ${숫자.게시 || '없음'} · 팔로워 ${숫자.팔로워 || '없음'})`);
        return 0;
      });
    } catch (e) {
      if (e && e.code === 'BUSY') { console.error(`${e.message} 요약은 그대로 둡니다.`); return 1; }
      throw e;
    }
  }
  const list = 진단들(), room = 짓기(list);
  if (argv.includes('--json')) { console.log(JSON.stringify(room, null, 1)); return 0; }
  console.log(`${room.say} ${room.then}\n(${room.scope})\n`);
  const order = new Map(room.rows.map((r, i) => [r.key, i]));
  for (const d of [...list].sort((a, b) => order.get(a.key) - order.get(b.key))) if (d.상태 !== '판단 이름' || only) console.log(글(d) + '\n');
  const early = list.filter(d => d.상태 === '판단 이름');
  if (early.length && !only) console.log(`아직 이른 계정 ${early.length}개: ${early.map(d => d.name).join(', ')}`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { 계정들, 제목, 요약, 요약쓰기, 요약자리, 요약판, 요약한도, 쓸수있나, main };
