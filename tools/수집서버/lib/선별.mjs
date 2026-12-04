// 선별 한 바퀴(설계 6-5 ~ 6-8, 코드만): 받은 편지함 → 가리기 → 원문 보관(raw/) → 맞추기 → 사람 판단 반영 → 근거 확인 →
// 1단계 거르기 → 판정 묶음 · 판정 답 반영 → 판 만들기(outbox/) → 내보내기(exports/). 카드 파일은 이 서비스 하나만 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import {
  코드자리, 기본뿌리, 설정읽기, 줄들, 칸들, 누가들, 판단들, 원자쓰기, 읽기JSON, 너그럽게읽기, 폴더, iso, 서울날, 서울때, 하루, 시간, 한줄,
} from './바탕.mjs';
import { 목록읽기 } from './목록.mjs';
import { 모두가리기, 가리기 } from './가리기.mjs';
import { 카드맞추기 } from './카드검사.mjs';
import { 합치기, 따라가기 } from './맞추기.mjs';
import { 근거확인기, 카드들확인, 확인끝났나 } from './근거확인.mjs';
import { 일단계 } from './거르기.mjs';
import * as 판정 from './판정.mjs';
import { 판만들기 } from './판만들기.mjs';
import { 내보내기, 내보내기정리 } from './내보내기.mjs';
import { 원문꼴 } from './줄.mjs';
import { 선별상태읽기 } from './상태.mjs';
import { 오리진벤치마크내보내기 } from './오리진연계.mjs';

export { 판단들 };
const 원문한도 = 2 * 1024 * 1024;
const 원문전체한도 = 500 * 1024 * 1024;
const 원문보관일 = 90;
const 묶음최대 = 10;

const 자리 = (뿌리) => ({
  cards: (칸) => path.join(뿌리, 'cards', `${칸}.json`),
  aliases: path.join(뿌리, 'aliases.json'),
  cases: (칸) => path.join(뿌리, 'cases', `${칸}.jsonl`),
  decisions: (칸) => path.join(뿌리, 'state', `decisions-${칸}.json`),
  outbox: (칸) => path.join(뿌리, 'outbox', `${칸}.json`),
  screen: path.join(뿌리, 'state', 'screen.json'),
});

function 알림(선별, code, detail, now) {
  선별.alerts = (선별.alerts || []).filter((a) => now - Date.parse(a.at) < 2 * 하루);
  if (선별.alerts.some((a) => a.code === code && a.detail === detail && now - Date.parse(a.at) < 6 * 시간)) return;
  선별.alerts.push({ code, at: iso(now), detail: String(detail).slice(0, 200) });
  if (선별.alerts.length > 20) 선별.alerts.splice(0, 선별.alerts.length - 20);
}

/** 원문을 raw/<날짜>/<누가>/<일>-<HHMM>.json에 둔다(2MB, 고치지 않는다 — 같은 이름이 있으면 -2, -3). */
function 원문보관(뿌리, rec) {
  const slot = Date.parse(rec.slot);
  const dir = 폴더(path.join(뿌리, 'raw', 서울날(slot), rec.who));
  let body = JSON.stringify(rec, null, 1);
  if (Buffer.byteLength(body) > 원문한도) {
    const 줄임 = { ...rec, text: (rec.text || '').slice(0, 200000), truncated: true };
    while (Buffer.byteLength(body = JSON.stringify(줄임, null, 1)) > 원문한도 && 줄임.cards.length) 줄임.cards = 줄임.cards.slice(0, -1);
  }
  const 이름 = `${rec.job}-${서울때(slot).replace(':', '')}`;
  let file = path.join(dir, 이름 + '.json');
  for (let n = 2; fs.existsSync(file); n += 1) file = path.join(dir, `${이름}-${n}.json`);
  fs.writeFileSync(file, body + '\n', { flag: 'wx' });
  return file;
}

/** raw/를 90일 · 500MB 안으로(오래된 날부터 지운다). */
function 원문정리(뿌리, now) {
  const 뿌리raw = path.join(뿌리, 'raw');
  let 날들 = [];
  try { 날들 = fs.readdirSync(뿌리raw).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort(); } catch { return; }
  const 기준 = 서울날(now - 원문보관일 * 하루);
  const 크기 = (dir) => { let n = 0; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); n += e.isDirectory() ? 크기(p) : fs.statSync(p).size; } return n; };
  const 남은 = [];
  for (const d of 날들) {
    if (d < 기준) fs.rmSync(path.join(뿌리raw, d), { recursive: true, force: true });
    else 남은.push({ d, n: 크기(path.join(뿌리raw, d)) });
  }
  let 합 = 남은.reduce((a, b) => a + b.n, 0);
  while (합 > 원문전체한도 && 남은.length > 1) { const x = 남은.shift(); fs.rmSync(path.join(뿌리raw, x.d), { recursive: true, force: true }); 합 -= x.n; }
}

/** 받은 편지함의 원문 하나를 검사 · 가리기 → 보관할 꼴. 쓸 수 없으면 null. */
function 원문다듬기(raw, 일들) {
  if (!raw || raw.schema !== 원문꼴) return null;
  const job = 일들.get(raw.job);
  if (!job || raw.section !== job.section || !누가들.includes(raw.who) || raw.who !== job.who || !Number.isFinite(Date.parse(raw.slot))) return null;
  const status = ['ok', 'empty', 'failed'].includes(raw.status) ? raw.status : 'failed';
  const cards = (Array.isArray(raw.cards) ? raw.cards : []).map((c) => 카드맞추기(c, job.section)).filter(Boolean).slice(0, 60);
  const 글 = 가리기(typeof raw.text === 'string' ? raw.text : '');
  const 카드 = 모두가리기(cards);
  return {
    job, rec: {
      schema: 원문꼴, job: job.id, section: job.section, who: raw.who, model: 한줄(raw.model, 80), slot: new Date(Date.parse(raw.slot)).toISOString(),
      startedAt: raw.startedAt || null, finishedAt: raw.finishedAt || null, promptSha: typeof raw.promptSha === 'string' ? raw.promptSha.slice(0, 64) : null,
      status: status === 'ok' && !cards.length ? 'empty' : status, code: 한줄(raw.code, 80), text: 글.글 || null, cards: 카드.값,
      redacted: (Number.isInteger(raw.redacted) ? raw.redacted : 0) + 글.수 + 카드.수, usage: raw.usage && typeof raw.usage === 'object' ? raw.usage : null,
    },
  };
}

/** 사람 판단 사본을 카드에 붙인다. 걸러진 카드를 「써 볼 것 · 보류」로 고르면 살림이고, 그 사례를 cases/<칸>.jsonl에 쌓는다. */
function 판단반영(뿌리, 칸, cards, aliases, now) {
  const 사본 = 너그럽게읽기(자리(뿌리).decisions(칸), null);
  if (!사본 || !Array.isArray(사본.decisions)) return new Set();
  const 최신 = new Map(), 원id = new Set();
  for (const d of 사본.decisions) {
    if (!d || typeof d.id !== 'string' || !판단들.includes(d.status)) continue;
    const id = 따라가기(aliases, d.id);
    원id.add(id);
    const 앞 = 최신.get(id);
    if (!앞 || String(d.decidedAt || '') >= String(앞.decidedAt || '')) 최신.set(id, d);
  }
  const 살림 = [];
  for (const card of Object.values(cards)) {
    const d = 최신.get(card.id);
    // id는 워크스페이스가 이 판단을 저장한 줄 id다(합쳐서 사라진 카드의 id일 수 있다) — 판이 그 id로 줄을 내야 화면이 판단을 찾는다.
    card.decision = d ? { id: d.id, status: d.status, note: 한줄(d.note, 300) || '', decidedAt: d.decidedAt || null } : null;
    if (d && ['써 볼 것', '보류'].includes(d.status) && card.screen?.status === 'filtered' && card.revivedAt !== (d.decidedAt || 'x')) {
      살림.push({ at: iso(now), section: 칸, id: card.id, title: card.title, reason: card.screen.reason, by: card.screen.by, status: d.status, note: card.decision.note, decidedAt: d.decidedAt || null });
      card.screen = { status: 'pass', reason: '사람이 살렸어요.', by: '사람', at: iso(now) };
      card.judgedSha = card.contentSha;
      card.revivedAt = d.decidedAt || 'x';
    }
  }
  if (살림.length) { 폴더(path.join(뿌리, 'cases')); fs.appendFileSync(자리(뿌리).cases(칸), 살림.map((x) => JSON.stringify(x)).join('\n') + '\n'); }
  return 원id;
}

/** cases/<칸>.jsonl의 마지막 n개(판정 묶음에 싣는다). */
function 잘못거른예(뿌리, 칸, n = 10) {
  let text = '';
  try { text = fs.readFileSync(자리(뿌리).cases(칸), 'utf8'); } catch { return []; }
  return text.split('\n').filter(Boolean).slice(-n).map((l) => { try { const x = JSON.parse(l); return { title: x.title, reason: x.reason, status: x.status, note: x.note }; } catch { return null; } }).filter(Boolean);
}

function 조건표(칸) {
  try { return fs.readFileSync(path.join(코드자리, '조건표', `${칸}.md`), 'utf8'); } catch { return ''; }
}

/** 판정 답 하나를 카드에 반영한다 → 지울 묶음 id. batchId가 묶음 id 꼴이 아니면 아무것도 하지 않는다. */
function 판정받기(뿌리, ans, stores, aliases, now) {
  if (!ans || ans.schema !== 판정.답꼴 || !판정.묶음id인가(ans.batchId) || !stores[ans.section]) return null;
  const cards = stores[ans.section];
  let batch = null;
  try { batch = 판정.묶음읽기(뿌리, ans.batchId); } catch { batch = null; }
  if (ans.status === 'ok' && batch) {
    const 제목 = new Map([...(batch.live || []), ...batch.cards].map((c) => [c.id, c.title]));
    for (const r of 판정.판정답맞추기(ans, batch)) {
      const card = cards[따라가기(aliases, r.id)];
      if (!card || card.batch !== ans.batchId) continue;
      // 묶음을 보낸 뒤 카드 내용이 바뀌었으면 이 답을 받지 않는다(아래에서 묶음을 풀어 지금 내용으로 다시 묶는다).
      if (!batch.contentSha || batch.contentSha[r.id] !== card.contentSha) continue;
      const 같은 = r.dupOf ? ` (같은 공고로 보이는 카드: ${제목.get(r.dupOf) || r.dupOf})` : '';
      card.screen = { status: r.verdict === 'pass' ? 'pass' : 'filtered', reason: 한줄((r.reason || (r.verdict === 'pass' ? '조건에 맞아요.' : '조건에 맞지 않아요.')) + 같은, 200), by: 'GPT', at: iso(now) };
      card.judgedSha = card.contentSha;
      card.batch = null;
    }
  }
  // 답이 없거나 실패한 카드는 묶음에서 풀어 다음 바퀴에 다시 묶는다.
  for (const card of Object.values(cards)) if (card.batch === ans.batchId) { card.batch = null; card.batchAt = null; }
  return ans.batchId;
}

/**
 * 선별 한 바퀴 → { 받음, 새카드, 묶음, 판 }. 옵션은 시험이 갈아 끼우는 자리(뿌리 · 지금 · 목록 · 설정 · 근거선택 · 근거읽기 · 근거한도).
 */
export async function 선별돌리기(옵션 = {}) {
  const 뿌리 = 옵션.뿌리 || 기본뿌리();
  const now = (옵션.지금 || Date.now)();
  const 설정 = 옵션.설정 ?? 설정읽기();
  const 목록 = 옵션.목록 || 목록읽기();
  const 일들 = new Map(목록.map((j) => [j.id, j]));
  const 칸목록 = Array.isArray(설정.sections) && 설정.sections.length ? 칸들.filter((c) => 설정.sections.includes(c)) : [...칸들];
  const 곳 = 자리(뿌리);
  for (const d of ['cards', 'state', 'outbox', 'raw', 'exports']) 폴더(path.join(뿌리, d));

  const aliasFile = 너그럽게읽기(곳.aliases, { version: 1, map: {} });
  const aliases = aliasFile.map && typeof aliasFile.map === 'object' ? aliasFile.map : {};
  const stores = {}, 처음받은때 = {};
  for (const 칸 of 칸들) {
    const 파일 = 읽기JSON(곳.cards(칸), null);
    stores[칸] = 파일?.cards || {};
    // 이 칸이 카드를 처음 받은 때. 아직 없으면(새 노드 · 카드 파일을 잃은 복구) 판을 쓰지 않는다 — 빈 판이 워크스페이스의 판을 덮지 않게.
    처음받은때[칸] = typeof 파일?.firstCardAt === 'string' ? 파일.firstCardAt : Object.keys(stores[칸]).length ? 파일.updatedAt || iso(now) : null;
  }
  const 선별 = 선별상태읽기(뿌리);
  선별.runs = Array.isArray(선별.runs) ? 선별.runs : [];
  선별.processed = Array.isArray(선별.processed) ? 선별.processed : [];
  // 내보내기에 실패해 편지함에 남겨 둔 원문(표 → 실패 횟수). 다음 바퀴에 내보내기만 다시 한다.
  const 앞다시 = 선별.exportRetry && typeof 선별.exportRetry === 'object' && !Array.isArray(선별.exportRetry) ? 선별.exportRetry : {};

  // 1. 사람 판단(올리기가 받아 둔 사본)
  const 판단id = {};
  for (const 칸 of 칸들) 판단id[칸] = 판단반영(뿌리, 칸, stores[칸], aliases, now);

  // 2. 받은 편지함
  const 지울파일 = [], 지울묶음 = [], 내보낼것 = [];
  let 받음 = 0, 새카드 = 0;
  for (const 줄 of 줄들) {
    const dir = path.join(뿌리, 'inbox', 줄);
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort(); } catch { continue; }
    for (const name of names) {
      const file = path.join(dir, name);
      const 표 = `${줄}/${name}`;
      if (선별.processed.includes(표)) { 지울파일.push(file); continue; }
      let raw = null;
      try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { raw = null; }
      if (raw?.schema === 판정.답꼴) {
        if (줄 === 'gpt') { const b = 판정받기(뿌리, raw, stores, aliases, now); if (b) 지울묶음.push(b); }
      } else {
        const 다듬 = 원문다듬기(raw, 일들);
        if (!다듬) 알림(선별, 'INBOX_BAD', `${표}를 읽지 못해 건너뛰었다`, now);
        else if (Number.isInteger(앞다시[표])) 내보낼것.push({ ...다듬, 표, 실패: 앞다시[표] }); // 보관 · 맞추기는 앞 바퀴에 했다
        else {
          const { job, rec } = 다듬;
          원문보관(뿌리, rec);
          let 새 = 0;
          if (stores[job.section]) {
            const 판단있음 = (id) => Boolean(stores[job.section][id]?.decision) || 판단id[job.section].has(id);
            for (const card of rec.cards) if (합치기({ cards: stores[job.section], aliases }, card, { who: rec.who, now, 판단있음 }).새카드) 새 += 1;
          }
          새카드 += 새;
          선별.runs.push({ job: job.id, slot: rec.slot, who: rec.who, status: rec.status, code: rec.code, cards: rec.cards.length, newCards: 새, at: iso(now) });
          내보낼것.push({ rec, job, 표, 실패: 0 });
        }
      }
      받음 += 1;
      선별.processed.push(표);
      지울파일.push(file);
    }
  }
  선별.runs = 선별.runs.filter((r) => now - Date.parse(r.at) < 3 * 하루).slice(-200);

  // 3. 근거 확인(한 바퀴 80주소까지, 남은 것은 다음 바퀴)
  const 확인기 = 근거확인기({ 한도: 옵션.근거한도 ?? 80, ...(옵션.근거읽기 ? { 읽기: 옵션.근거읽기 } : {}), 선택: 옵션.근거선택 || {} });
  const 볼카드 = 칸목록.flatMap((칸) => Object.values(stores[칸]).filter((c) => !c.decision || c.decision.status !== '안 씀'));
  await 카드들확인(볼카드, 확인기, { 지금: now });

  // 4. 1단계 거르기와 판정 묶음
  const 오늘 = 서울날(now);
  const 기다림 = new Set(판정.기다리는묶음(뿌리));
  for (const b of 지울묶음) 기다림.delete(b);
  let 남은묶음자리 = Math.max(0, 묶음최대 - 기다림.size);
  const 만든묶음 = [];
  let 판정대기수 = 0;
  for (const 칸 of 칸목록) {
    const cards = stores[칸];
    const 보낼 = [];
    for (const card of Object.values(cards)) {
      // 묶음 파일이 사라졌는데 답이 오지 않은 카드는 3시간 뒤 풀어 다시 묶는다.
      if (card.batch && !기다림.has(card.batch) && !지울묶음.includes(card.batch) && now - Date.parse(card.batchAt || 0) > 3 * 시간) { card.batch = null; card.batchAt = null; }
      if (card.decision || !확인끝났나(card)) { if (!card.decision && card.screen?.status !== 'filtered' && card.screen?.status !== 'expired') 판정대기수 += 1; continue; }
      const r = 일단계(card, { 오늘 });
      if (r.status === null) continue;
      card.labels = r.labels;
      if (r.status !== 'pending') {
        if (card.screen?.status !== r.status || card.screen?.by !== '코드') card.screen = { status: r.status, reason: r.reason, by: '코드', at: iso(now) };
        card.judgedSha = card.contentSha;
        card.batch = null;
        continue;
      }
      if (card.judgedSha === card.contentSha && ['pass', 'filtered'].includes(card.screen?.status) && card.screen.by !== '코드') continue;
      if (card.screen?.status !== 'pending') card.screen = { status: 'pending', reason: '', by: '', at: iso(now) };
      판정대기수 += 1;
      if (!card.batch) 보낼.push(card);
    }
    if (!보낼.length || !남은묶음자리) continue;
    const 예 = 잘못거른예(뿌리, 칸);
    const 기준 = 조건표(칸);
    보낼.sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt));
    for (let i = 0; i < 보낼.length && 남은묶음자리 > 0; i += 판정.묶음크기, 남은묶음자리 -= 1) {
      const 이번 = 보낼.slice(i, i + 판정.묶음크기);
      const 이번id = new Set(이번.map((c) => c.id));
      const live = Object.values(cards).filter((c) => !이번id.has(c.id) && !['filtered', 'expired'].includes(c.screen?.status) && c.decision?.status !== '안 씀')
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt)).slice(0, 150)
        .map((c) => ({ id: c.id, title: c.title, organizer: c.organizer, deadline: c.deadline }));
      const batchId = 판정.묶음쓰기(뿌리, { section: 칸, cards: 이번, criteria: 기준, cases: 예, live, now });
      for (const c of 이번) { c.batch = batchId; c.batchAt = iso(now); }
      만든묶음.push(batchId);
    }
  }

  // 5. 오래된 카드 정리(판단 없이 120일 못 본 것) — 별칭은 남겨 같은 것이 다시 오면 알아본다.
  for (const 칸 of 칸들) for (const [id, c] of Object.entries(stores[칸])) {
    if (!c.decision && !c.batch && now - Date.parse(c.lastSeenAt) > 120 * 하루) delete stores[칸][id];
  }

  // 6. 저장(카드 → 별칭). 받은 편지함 파일은 판과 내보내기를 끝낸 뒤에 지운다(9).
  for (const 칸 of 칸들) {
    if (!처음받은때[칸] && Object.keys(stores[칸]).length) 처음받은때[칸] = iso(now);
    원자쓰기(곳.cards(칸), { version: 1, section: 칸, updatedAt: iso(now), firstCardAt: 처음받은때[칸], cards: stores[칸] });
  }
  // 오리진 기획이 읽는 벤치마킹 스냅샷(바뀐 때만). 실패해도 선별은 이어 간다.
  try { 오리진벤치마크내보내기(뿌리, stores.benchmark, now); } catch (e) { 알림(선별, 'ORIGIN_EXPORT_FAILED', `오리진 벤치마크 스냅샷 내보내기 실패: ${e.code || e.message}`, now); }
  원자쓰기(곳.aliases, { version: 1, updatedAt: iso(now), map: aliases });

  // 7. 판(바뀐 칸만 새 판으로). 카드를 한 번도 받지 않은 칸은 판을 쓰지 않는다('none').
  const 판 = {};
  for (const 칸 of 칸목록) {
    if (!처음받은때[칸]) { 판[칸] = 'none'; continue; }
    const { rows, contentHash } = 판만들기(Object.values(stores[칸]), { now });
    const 앞 = 너그럽게읽기(곳.outbox(칸), null);
    if (앞?.contentHash === contentHash) { 판[칸] = 'same'; continue; }
    원자쓰기(곳.outbox(칸), { version: 2, generatedAt: iso(now), rows, contentHash });
    판[칸] = rows.length;
  }

  // 8. 내보내기. 실패한 원문은 편지함에 남겨 다음 바퀴에 내보내기만 다시 한다(세 번째 실패에서 그만둔다).
  const 내보냄 = [], 다시 = {};
  for (const { rec, job, 표, 실패 } of 내보낼것) {
    try { const f = 내보내기(뿌리, rec, job); if (f) 내보냄.push(f); } catch (e) {
      const n = 실패 + 1;
      if (n < 3) 다시[표] = n;
      알림(선별, 'EXPORT_FAILED', `${job.id} 내보내기 실패(${n < 3 ? '다음 바퀴에 다시 한다' : '세 번 실패해 그만둔다'}): ${e.code || e.message}`, now);
    }
  }
  선별.exportRetry = 다시;

  // 9. 판과 내보내기를 끝낸 뒤에 선별 상태를 적고 받은 편지함 파일과 다 쓴 묶음을 지운다.
  const 표로 = (f) => `${path.basename(path.dirname(f))}/${path.basename(f)}`;
  const 지울것 = 지울파일.filter((f) => !다시[표로(f)]);
  선별.processed = 선별.processed.filter((x) => !다시[x]);
  선별.lastRunAt = iso(now);
  선별.pendingJudge = 판정대기수;
  원자쓰기(곳.screen, 선별);
  for (const f of 지울것) { try { fs.rmSync(f, { force: true }); } catch { /* 지우지 못하면 processed 표로 다시 읽지 않는다 */ } }
  for (const b of 지울묶음) 판정.묶음지우기(뿌리, b);
  const 남은파일 = new Set(지울것.filter((f) => fs.existsSync(f)).map(표로));
  선별.processed = 선별.processed.filter((x) => 남은파일.has(x)).slice(-2000);
  if (!선별.lastCleanAt || now - Date.parse(선별.lastCleanAt) > 시간) {
    원문정리(뿌리, now);
    내보내기정리(뿌리, now);
    선별.lastCleanAt = iso(now);
  }
  원자쓰기(곳.screen, 선별);
  return { 받음, 새카드, 묶음: 만든묶음, 판, 내보냄 };
}
