#!/usr/bin/env node
'use strict';
/* 링크드인공개확인 — 시각이 지난 링크드인 개인 프로필 판을 실제 글 주소로 닫는다 (2026-11-29).
 *
 *   node tools/링크드인공개확인.js                 미리 보기 — 닫을 판과 이을 글을 보인다(쓰지 않는다)
 *   node tools/링크드인공개확인.js --실행          게시결과.json의 그 줄을 「게시됨」 · 실제 글 주소 · 활동 번호로 고친다
 *   … --편 <편 폴더>      그 편만 본다(여럿이면 되풀이)
 *   … --저장소 <경로>     그 작업본의 docs/마케팅을 본다(기본: 이 도구가 든 작업본)
 *   … --읽기파일 <json>   브라우저를 열지 않고 저장된 읽기({계정: [{id, urns, text}]})로 대조한다(시험용)
 *
 * 14시 게시 회차 1단계 「어제 슬롯 판 공개 확인」이 링크드인 판에 쓴다. 판정은 tools/lib/링크드인공개.js 머리말에 있다
 * (계정 · 원고 조각 전부 · 양방향 하나 · 예약 번호). 시각만으로는 잇지 않는다.
 *
 * 읽기: sns-계정.json의 egoProfile로 ego 새 공간을 열어 /in/<핸들>/의 「소개 편집」 링크로 주인을 확인하고, 최근 활동(recent-activity/all)의
 *   글 칸마다 「분석 보기」 링크의 활동 번호, 칸 안의 예약 번호(urn:li:ugcPost), 칸 글을 모은다. 아무것도 누르지 않는다.
 *   칸 글에는 프로필 이름 칸이 들어 있어 파일로 남기지 않는다 — 읽은 파일은 대조 뒤 지운다. 출력에는 번호 · 시각 · 조각 수만 적는다.
 *   공간은 끝에 닫는다(유호님께 넘어간 공간은 두고 멈춘다).
 * 공개 글 쪽(12-19): 최근 활동을 읽었는데 맞는 글이 없는 판(분석 보기 링크가 아직 없거나 읽은 범위 밖)은 게시결과 줄의 예약 번호로
 *   로그인 없는 공개 글 쪽을 받아(쿠키 없음 · 한 회차 PUBLIC_MAX곳) 그 글의 JSON-LD 하나만 읽고 대조를 다시 돈다(판정은 lib 공개글풀기).
 *   받은 쪽은 메모리에서만 쓴다. --읽기파일이나 시험의 읽기함수로 돌 때는 공개글함수를 따로 줄 때만 받는다(네트워크를 타지 않게).
 * 끝 코드: 0 = 닫을 판을 다 봤다(놓침 의심은 보고 줄로만) · 1 = 손으로 가릴 판이 있다(같은 글이 여럿 · 번호 다름 · 쓰기 충돌) · 2 = 못 읽었다(로그인 · 주인 확인).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const L = require('./lib/링크드인공개.js');
const { loadAccounts } = require('./lib/게시묶음.js');

const REPO = path.resolve(__dirname, '..');
const READ_TIMEOUT_MS = 6 * 60000;
const ROUNDS = 8;
const PUBLIC_MAX = 10;
const PUBLIC_TIMEOUT_MS = 20000;

function args(argv) {
  const o = { 실행: false, 편: [], 저장소: REPO, 읽기파일: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--실행') o.실행 = true;
    else if (a === '--편') o.편.push(argv[++i]);
    else if (a === '--저장소') o.저장소 = path.resolve(argv[++i]);
    else if (a === '--읽기파일') o.읽기파일 = path.resolve(argv[++i]);
    else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

// ego 안에서 도는 읽기 — toString으로 넘기므로 바깥 이름을 쓰지 않는다(taskSpace · listTaskSpaces는 ego 전역).
async function 최근활동읽기(a) {
  const fs = await import('node:fs/promises');
  const task = await taskSpace(a.space, { profileId: a.profileId });
  await fs.writeFile(a.spaceFile, JSON.stringify(task.spaceId), { flag: 'wx' });
  const meta = (await listTaskSpaces()).find((s) => s.id === task.spaceId);
  if (meta?.profileId !== a.profileId) return { reason: 'profile' };
  const p = task.page('p1');
  const q = '/in/' + a.handle;
  await p.goto('https://www.linkedin.com' + q + '/', { waitUntil: 'domcontentloaded', timeout: 25000 });
  await p.waitForFunction((q) => [...document.links].some((x) => decodeURI(x.pathname) === q + '/edit/intro/'), q, { timeout: 15000 }).catch(() => {});
  const who = await p.evaluate((q) => ({
    owner: decodeURI(location.pathname).replace(/\/$/, '') === q && [...document.links].some((x) => decodeURI(x.pathname) === q + '/edit/intro/'),
    where: location.hostname !== 'www.linkedin.com' ? 'other' : /^\/(login|authwall|checkpoint|uas)/.test(location.pathname) ? 'login' : 'same',
  }), q);
  if (!who.owner) return { reason: 'need_owner', where: who.where };
  await p.goto('https://www.linkedin.com' + q + '/recent-activity/all/', { waitUntil: 'domcontentloaded', timeout: 25000 });
  const posts = {};
  for (let i = 0; i < a.rounds; i += 1) {
    await p.waitForFunction(() => document.querySelector('a[href*="/analytics/post-summary/urn:li:activity:"]'), undefined, { timeout: 10000 }).catch(() => {});
    const found = await p.evaluate(() => {
      const sel = 'a[href*="/analytics/post-summary/urn:li:activity:"]';
      const idOf = (x) => (/urn:li:activity:([0-9]{15,25})/.exec(x.getAttribute('href') || '') || [])[1];
      const out = [];
      for (const link of document.querySelectorAll(sel)) {
        const id = idOf(link);
        if (!id) continue;
        // 글 칸 = 이 글의 「분석 보기」 링크만 품은 가장 큰 조상(다음 조상은 다른 글의 링크도 품는다)
        let box = link;
        while (box.parentElement && box.parentElement !== document.body) {
          const ids = new Set([...box.parentElement.querySelectorAll(sel)].map(idOf).filter(Boolean));
          if (ids.size > 1) break;
          box = box.parentElement;
        }
        const html = box.outerHTML;
        const urns = [...new Set((html.match(/urn:li:(?:activity|ugcPost|share):[0-9]{15,25}/g) || [])
          .concat((html.match(/urn%3Ali%3A(?:activity|ugcPost|share)%3A[0-9]{15,25}/g) || []).map(decodeURIComponent)))];
        out.push({ id, urns, text: box.innerText });
      }
      return out;
    });
    for (const f of found) if (!posts[f.id]) posts[f.id] = f;
    const ids = Object.keys(posts);
    if (ids.length && Math.min(...ids.map((id) => Number(BigInt(id) >> 22n))) < a.until) break;
    await p.evaluate(() => window.scrollBy(0, Math.round(document.documentElement.clientHeight * 1.5)));
    await p.waitForTimeout(1500);
  }
  return { posts: Object.values(posts) };
}

function ego(file, timeout) {
  require('./lib/브라우저시작.cjs').prepareEgoSync();
  const r = spawnSync('ego-browser', ['nodejs', '-e', `await import(${JSON.stringify(pathToFileURL(file).href)})`], { encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
  const said = `${r.stdout || ''}\n${r.stderr || ''}\n${r.error ? r.error.message : ''}`;
  return { ok: r.status === 0 && !r.error, said };
}

/** 한 계정의 최근 활동 글 — { posts } 또는 { reason, where? } */
function 읽기(account, until, dir) {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const space = `synk-링크드인공개-${account.handle}-${stamp}`;
  const out = path.join(dir, `${account.key}.json`), spaceFile = path.join(dir, `${account.key}-space.json`);
  const call = { space, spaceFile, profileId: account.egoProfile, handle: account.handle, until, rounds: ROUNDS };
  const script = path.join(dir, `${account.key}-read.mjs`);
  fs.writeFileSync(script, `const fs=await import("node:fs/promises");const value=await (${최근활동읽기.toString()})(${JSON.stringify(call)});await fs.writeFile(${JSON.stringify(out)},JSON.stringify(value),{flag:"wx"});\n`);
  const run = ego(script, READ_TIMEOUT_MS);
  const handed = /user control|handed.off|delegated.to.user|requires human/i.test(run.said);
  let value = null;
  try { value = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* 아래에서 까닭으로 */ }
  try { fs.rmSync(out, { force: true }); } catch { /* 칸 글이 든 파일 — 못 지우면 임시 폴더째 아래에서 지운다 */ }
  if (!handed && fs.existsSync(spaceFile)) {
    const id = JSON.parse(fs.readFileSync(spaceFile, 'utf8'));
    const fin = path.join(dir, `${account.key}-finish.mjs`);
    fs.writeFileSync(fin, `const s=(await listTaskSpaces()).find(x=>x.id===${JSON.stringify(id)}&&x.name===${JSON.stringify(space)});if(s?.ownership==="agent")await (await taskSpace(s.id)).finish({keep:[]});\n`);
    ego(fin, 60000);
  }
  if (handed) return { reason: 'user_control' };
  if (!value) return { reason: run.ok ? 'no_result' : 'ego_failed', detail: run.said.replace(/\s+/g, ' ').slice(-200) };
  return value;
}

/** 로그인 없는 공개 글 쪽 받기 — 쿠키 없는 노드 fetch를 자식 과정으로 돌려 { status, url, redirected, tooBig, body }를 받는다(파일로 남기지 않는다).
 *  400만 자가 넘는 쪽은 자르지 않고 tooBig으로 낸다(잘린 쪽으로 유일성을 검사하지 않게, GPT GA5) */
function 공개글받기(url) {
  const code = `const r=await fetch(process.argv[1],{headers:{'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36','accept-language':'ko-KR,ko;q=0.9'},redirect:'follow',signal:AbortSignal.timeout(${PUBLIC_TIMEOUT_MS})});const t=await r.text();const tooBig=t.length>4e6;process.stdout.write(JSON.stringify({status:r.status,url:r.url,redirected:r.redirected,tooBig,body:tooBig?'':t}));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code, url], { encoding: 'utf8', timeout: PUBLIC_TIMEOUT_MS + 10000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0 || r.error) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

/**
 * 공개 글 쪽으로 더 읽기 — 첫 대조가 「맞는 글이 없음」으로 낸 판 가운데 계정을 읽었고 쓸 수 있는 예약 번호가 있는 판만 받는다.
 * 받은 쪽은 계정 핸들 · 예약 번호마다 따로 푼다(계정이 다르면 작성자 검사를 다시 한다, GPT GA2). 읽은 글은 그 판에만 이어지게
 * 대상(후보키)을 붙여 그 계정 목록에 더한다. 어느 계정 목록에든 같은 활동 번호가 이미 있으면 더하지 않는다(Fable 설계 검토 1).
 * → { 받음, 읽음, 메모: Map(후보 → 한 줄) } — 메모가 있는 판은 놓침 안내 대신 공개 글 쪽을 손으로 먼저 본다(검토 6).
 */
function 공개글더하기(못이음, 글들, 받기) {
  const 메모 = new Map(), 받은 = new Map();
  let 받음 = 0, 읽음 = 0;
  for (const x of 못이음) {
    const c = x.후보, list = 글들[c.account], urn = L.예약번호(c);
    if (!x.없음 || !Array.isArray(list) || !urn) continue;
    const ugc = urn.slice('urn:li:ugcPost:'.length), url = L.공개글주소(ugc), key = `${String(c.handle).toLowerCase()}|${ugc}`;
    if (!받은.has(key)) {
      if (받음 >= PUBLIC_MAX) 받은.set(key, { 까닭: `한 회차 ${PUBLIC_MAX}곳을 넘어 받지 않았다` });
      else { 받음 += 1; let page = null; try { page = 받기(url); } catch { page = null; } 받은.set(key, page ? L.공개글풀기(page, { handle: c.handle, ugc }) : { 까닭: '받지 못했다' }); }
    }
    const r = 받은.get(key);
    if (!r.글) { 메모.set(c, `공개 글 쪽(${url})을 못 읽었다(${r.까닭}) — 나간 글을 다시 예약하지 않게 그 쪽을 손으로 먼저 본다`); continue; }
    if (Object.values(글들).some((l) => Array.isArray(l) && l.some((p) => p.id === r.글.id))) {
      메모.set(c, `공개 글 쪽의 글(${r.글.id})이 이미 읽은 글이다 — 손으로 가린다`);
      continue;
    }
    list.push({ ...r.글, 대상: L.후보키(c) });
    읽음 += 1;
    메모.set(c, `공개 글 쪽(${url})의 글(${r.글.id})로도 닫지 못했다 — 나간 글을 다시 예약하지 않게 그 쪽을 손으로 먼저 본다`);
  }
  return { 받음, 읽음, 메모 };
}

function main(argv, { now = Date.now(), 읽기함수 = 읽기, 공개글함수, log = console.log } = {}) {
  const o = args(argv);
  const accounts = loadAccounts(o.저장소);
  const { 후보, 이미, 못읽음, 옮김 } = L.후보들(o.저장소, { now, accounts, 편: o.편.length ? o.편 : null });
  log(`링크드인 판 닫기 — ${o.실행 ? '실행' : '미리 보기(쓰려면 --실행)'}`);
  for (const x of 못읽음) log(`· ${x.folder} ${x.account} — ${x.까닭}`);
  // 옮긴 판 — 준비.json 시각이 게시결과 줄보다 늦다. 새 예약을 건 회차가 게시결과 줄을 아직 안 고친 것이다(닫기는 준비.json 시각으로 한다)
  for (const x of 옮김) log(`· ${x.folder} ${x.account} — 준비.json 판 시각 ${L.kst(x.판시각)}으로 옮긴 판이다. 게시결과 줄은 아직 ${L.kst(x.줄시각)}이다(새 예약의 시각 · 예약 번호를 그 줄에 적는다)`);
  if (!후보.length) { log('닫을 판 없음(시각이 지났는데 실제 글 주소가 없는 링크드인 판이 없다)'); return 0; }

  const 글들 = {};
  let code = 0;
  if (o.읽기파일) Object.assign(글들, JSON.parse(fs.readFileSync(o.읽기파일, 'utf8')));
  else {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-li-close-'));
    try {
      for (const key of new Set(후보.map((c) => c.account))) {
        const c0 = 후보.find((c) => c.account === key);
        const until = Math.min(...후보.filter((c) => c.account === key).map((c) => c.at)) - 12 * 3600000;
        const got = 읽기함수({ key, handle: c0.handle, egoProfile: c0.egoProfile }, until, dir);
        if (got && Array.isArray(got.posts)) 글들[key] = got.posts;
        else { code = 2; log(`! ${key} 최근 활동을 읽지 못함(${got?.reason || '까닭 없음'}${got?.where ? ` · ${got.where}` : ''}${got?.detail ? ` · ${got.detail}` : ''}) — 이 계정 판은 닫지 않는다. 로그인이 풀렸으면 ego ${c0.egoProfile}에서 다시 들어간 뒤 돌린다`); }
      }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  for (const [key, posts] of Object.entries(글들)) {
    const times = posts.map((p) => L.활동시각(p.id));
    log(`읽은 글 ${key} ${posts.length}편${times.length ? `(${L.kst(Math.min(...times))} ~ ${L.kst(Math.max(...times))})` : ''}`);
  }

  let { 이음, 못이음 } = L.대조(후보, 글들, 이미, { now });
  // 공개 글 쪽 — 시험과 --읽기파일은 공개글함수를 줄 때만 받는다
  const 받기 = 공개글함수 !== undefined ? 공개글함수 : (!o.읽기파일 && 읽기함수 === 읽기 ? 공개글받기 : null);
  let 메모 = new Map();
  if (받기 && 못이음.some((x) => x.없음 && L.예약번호(x.후보))) {
    const r = 공개글더하기(못이음, 글들, 받기);
    메모 = r.메모;
    log(`공개 글 쪽 — 예약 번호로 ${r.받음}곳을 받아 ${r.읽음}편을 읽었다`);
    if (r.읽음) ({ 이음, 못이음 } = L.대조(후보, 글들, 이미, { now }));
    for (const m of 이음) 메모.delete(m.후보);
  }
  for (const m of 이음) {
    const c = m.후보;
    log(`✓ ${c.folder} ${c.account} 판 ${L.kst(c.at)} → ${L.글주소(m.글.id)} (${L.kst(L.활동시각(m.글.id))} · 조각 ${m.조각수}/${m.조각수} · ${c.길이}자${m.글.via === 'public' ? ' · 공개 글 쪽' : m.같은예약번호 ? ' · 예약 번호 같음' : ''})`);
  }
  for (const x of 못이음) {
    const 덧 = 메모.get(x.후보), 까닭 = 덧 ? `${x.까닭} · ${덧}` : x.까닭;
    const 가림 = /손으로 가린다|번호가 다르다|이미 .* 줄에 적혀/.test(까닭);
    if (가림 && code === 0) code = 1;
    log(`${x.놓침 || 가림 || 덧 ? '!' : '·'} ${x.후보.folder} ${x.후보.account} 판 ${L.kst(x.후보.at)} — ${까닭}${x.놓침 && !덧 ? ' — 1단계 「놓친 판」대로 그 계정 예약함에서 이 판을 읽고 다음 빈 날로 옮긴다' : ''}`);
  }
  if (o.실행 && 이음.length) {
    try {
      const files = L.쓰기(이음, { now });
      log(`쓴 파일: ${files.map((f) => path.relative(o.저장소, f).replace(/\\/g, '/')).join(' · ')}`);
    } catch (e) { log(`! 쓰지 않음: ${e.message}`); return 1; }
  }
  return code;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 2; }
}
module.exports = { main, args, 최근활동읽기, 공개글받기, PUBLIC_MAX };
