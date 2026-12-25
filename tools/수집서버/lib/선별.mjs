// 선별 한 바퀴(설계 6-5 ~ 6-8, 코드만): 받은 편지함 → 가리기 → 원문 보관(raw/) → 맞추기 → 사람 판단 반영 → 근거 확인 →
// 1단계 거르기 → 판정 묶음 · 판정 답 반영 → 판 만들기(outbox/) → 내보내기(exports/). 카드 파일은 이 서비스 하나만 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import {
  코드자리, 기본뿌리, 설정읽기, 줄들, 칸들, 마감칸들, 누가들, 판단들, 원자쓰기, 읽기JSON, 너그럽게읽기, 폴더, iso, 서울날, 서울때, 하루, 시간, 한줄,
} from './바탕.mjs';
import { 목록읽기, 회차담당 } from './목록.mjs';
import { 모두가리기, 가리기 } from './가리기.mjs';
import { 카드맞추기 } from './카드검사.mjs';
import { 합치기, 따라가기, 내용해시, 자리색인, 이웃찾기, 앞판정정채우기 } from './맞추기.mjs';
import { 대표찾기, 겹침까닭인가, 겹침처리, 앞겹침잇기, 묶음살리기, 닮은카드, 견줄줄, 재심사설정, 재심사기다림, 재심사감 } from './같은공고.mjs';
import { 근거확인기, 카드들확인, 확인끝났나 } from './근거확인.mjs';
import { 일단계 } from './거르기.mjs';
import { 전달자료, 조각크기 } from './예비판정.mjs';
import { 대조반영, 기록정리 } from './자료대조.mjs';
import { 남은판정 } from './부분판정.mjs';
import { 분류, 분류지문, 공개분류켜짐, 운영모델, 기준기록, 기회검사 } from './공개분류.mjs';
import { 일반소재비교, 비교판, 이력읽기, 대조갱신, 비교상태 } from './일반소재비교.mjs';
import { GPT모델 } from './부르기gpt.mjs';
import { 사용집계, 검증필요 } from './분류실적.mjs';
import * as 판정 from './판정.mjs';
import { 판만들기, 못냄읽기 } from './판만들기.mjs';
import { 내보내기, 내보내기정리, 같은글로쓰기 } from './내보내기.mjs';
import { 원문꼴 } from './줄.mjs';
import { 선별상태읽기 } from './상태.mjs';
import { 오리진벤치마크내보내기 } from './오리진연계.mjs';

export { 판단들 };
const 원문한도 = 2 * 1024 * 1024;
const 원문전체한도 = 500 * 1024 * 1024;
const 원문보관일 = 90;
const 묶음최대 = 10;
const 적용한도 = 500;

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

// 대기 총수가 줄지 않아도 개별 카드의 실제 대기 시간을 본다. 재묶음 때도 pending 시각은 유지된다.
export function 판정지연확인(선별, now, cards) {
  let delayed = false, urgent = false;
  for (const c of cards) {
    if (c.decision || c.screen?.status !== 'pending') continue;
    const waited = now - Date.parse(c.screen.at);
    if (waited >= 시간 / 2) delayed = true;
    if (waited >= 시간 / 4 && c.section === 'contest' && 판정.임박일(c, now)) urgent = true;
  }
  // 감시는 같은 코드와 시각을 한 번만 보낸다. 대기가 풀려야 다음 장애를 새로 잡는다.
  const code = 'JUDGE_DELAYED';
  const last = 선별.alerts?.find(a => a.code === code);
  if (!delayed && !urgent) {
    if (last) 선별.alerts = 선별.alerts.filter(a => a.code !== code);
    return;
  }
  if (!last) 알림(선별, code, urgent ? '마감 임박 공고가 15분 이상 선별을 기다리고 있어요.' : '30분 이상 선별을 기다린 자료가 있어요.', now);
}

/**
 * 원문을 raw/<날짜>/<누가>/<일>-<HHMM>.json에 둔다(2MB, 고치지 않는다 — 같은 이름에 다른 원문이 있으면 -2, -3).
 * 같은 원문이 이미 있으면 그 파일을 그대로 둔다(처리 표를 적기 전에 멈춘 뒤 다시 처리해도 -2가 생기지 않게).
 */
function 원문보관(뿌리, rec) {
  const slot = Date.parse(rec.slot);
  const dir = 폴더(path.join(뿌리, 'raw', 서울날(slot), rec.who));
  let body = JSON.stringify(rec, null, 1);
  if (Buffer.byteLength(body) > 원문한도) {
    const 줄임 = { ...rec, text: (rec.text || '').slice(0, 200000), truncated: true };
    while (Buffer.byteLength(body = JSON.stringify(줄임, null, 1)) > 원문한도 && 줄임.cards.length) 줄임.cards = 줄임.cards.slice(0, -1);
  }
  return 같은글로쓰기(dir, `${rec.job}-${서울때(slot).replace(':', '')}`, '.json', body + '\n');
}

/**
 * 읽었지만 꼴이 틀린 편지를 지우기 전에 가려서 raw/<오늘>/bad/<줄>/<이름>에 둔다 → 둔 자리(raw/와 함께 90일 보관).
 * 같은 편지를 다시 옮기면 그 파일을 그대로 둔다.
 */
function 격리(뿌리, 줄, name, text, now) {
  const dir = 폴더(path.join(뿌리, 'raw', 서울날(now), 'bad', 줄));
  const 끝 = path.extname(name);
  return 같은글로쓰기(dir, path.basename(name, 끝), 끝, 가리기(text.slice(0, 원문한도)).글);
}

/**
 * 원문의 카드를 본 때(맞추기가 늦게 본 값을 남기는 데 쓴다): 회차가 끝난 때, 없으면 회차 시각.
 * Gemini 문서 줄은 끝난 때 칸에 서버가 문서를 읽은 때를 적으므로 회차 시각을 쓴다. 지금보다 늦을 수는 없다.
 */
function 관측때(rec, now) {
  // 문서 태스크(gemini-app-task)는 서버가 읽은 때라 회차 시각을 쓰고, docs 줄이 직접 부른 agy(usage.runner: 'agy', 12-11)는 실제 끝난 때(finishedAt)를 쓴다
  const 문서태스크 = rec.who === 'gemini' && rec.usage?.runner !== 'agy';
  const 끝 = 문서태스크 ? NaN : Date.parse(rec.finishedAt || '');
  const t = Number.isFinite(끝) ? 끝 : Date.parse(rec.slot);
  return new Date(Math.min(Number.isFinite(t) ? t : now, now)).toISOString();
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
  if (!job || raw.section !== job.section || !누가들.includes(raw.who) || raw.who !== 회차담당(job, Date.parse(raw.slot)).who || !Number.isFinite(Date.parse(raw.slot))) return null;
  const status = ['ok', 'empty', 'failed'].includes(raw.status) ? raw.status : 'failed';
  // 토론 · 화면 자료 칸은 라디오 일(radio-md로 내보내는 일)의 카드에만 남는다(그 밖의 일은 카드맞추기가 비운다).
  const cards = (Array.isArray(raw.cards) ? raw.cards : []).map((c) => 카드맞추기(c, job.section, { 라디오: job.export === 'radio-md' })).filter(Boolean).slice(0, 60);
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

/** 사람이 쓴 메모 · 글을 남기거나 넘기기 전에 개인정보 꼴을 가린다(300자 한 줄). */
const 메모 = (v) => 한줄(가리기(typeof v === 'string' ? v : '').글, 300) || '';
const 가린글 = (v, n = 300) => (typeof v === 'string' ? 한줄(가리기(v).글, n) : null);

/**
 * 합친 카드에 서로 다른 줄 id의 판단이 엇갈려 모이면(워크스페이스에서 두 줄을 따로 고른 뒤, 수집 서버가 그 판단을 받기 전에 두 카드를 합친 경우)
 * 늦은 판단을 카드 판단으로 두고, 다른 줄의 판단을 decisionConflict에 함께 남긴다. 판은 이 줄에 「확인 필요」를 띄우고,
 * 알아챈 뒤(at)에 사람이 이 줄에서 다시 고르면 그 판단을 따른다(판만들기 판단엇갈림글).
 */
function 판단엇갈림(card, 판단, d, now) {
  const 줄마다 = new Map();
  for (const x of 판단) { const 앞 = 줄마다.get(x.id); if (!앞 || String(x.decidedAt || '') >= String(앞.decidedAt || '')) 줄마다.set(x.id, x); }
  const 다른 = d ? [...줄마다.values()].filter((x) => x.id !== d.id && x.status !== d.status) : [];
  if (!다른.length) { delete card.decisionConflict; return; }
  다른.sort((a, b) => a.id.localeCompare(b.id));
  const 표 = 다른.map((x) => `${x.id}|${x.status}`).join('\n');
  card.decisionConflict = {
    key: 표, at: card.decisionConflict?.key === 표 && card.decisionConflict.at ? card.decisionConflict.at : iso(now),
    others: 다른.map((x) => ({ id: x.id, status: x.status, note: 메모(x.note), decidedAt: x.decidedAt || null })),
  };
}

/** 사람 판단 사본을 카드에 붙인다. 걸러진 카드를 「써 볼 것 · 보류」로 고르면 살림이고, 그 사례를 cases/<칸>.jsonl에 쌓는다. 메모는 가려서 남긴다. */
function 판단반영(뿌리, 칸, cards, aliases, now) {
  const 사본 = 너그럽게읽기(자리(뿌리).decisions(칸), null);
  if (!사본 || !Array.isArray(사본.decisions)) return new Set();
  const 모음 = new Map(), 원id = new Set();
  for (const d of 사본.decisions) {
    if (!d || typeof d.id !== 'string' || !판단들.includes(d.status)) continue;
    const id = 따라가기(aliases, d.id);
    원id.add(id);
    if (!모음.has(id)) 모음.set(id, []);
    모음.get(id).push(d);
  }
  const 살림 = [];
  for (const card of Object.values(cards)) {
    const 판단 = 모음.get(card.id) || [];
    const d = 판단.reduce((앞, x) => (!앞 || String(x.decidedAt || '') >= String(앞.decidedAt || '') ? x : 앞), null);
    // id는 워크스페이스가 이 판단을 저장한 줄 id다(합쳐서 사라진 카드의 id일 수 있다) — 판이 그 id로 줄을 내야 화면이 판단을 찾는다.
    card.decision = d ? { id: d.id, status: d.status, note: 메모(d.note), decidedAt: d.decidedAt || null } : null;
    판단엇갈림(card, 판단, d, now);
    if (d && ['써 볼 것', '보류'].includes(d.status) && card.screen?.status === 'filtered' && card.revivedAt !== (d.decidedAt || 'x')) {
      살림.push({ at: iso(now), section: 칸, id: card.id, title: 가린글(card.title, 200), reason: 가린글(card.screen.reason, 200), by: card.screen.by, status: d.status, note: card.decision.note, decidedAt: d.decidedAt || null });
      card.screen = { status: 'pass', reason: '사람이 살렸어요.', by: '사람', at: iso(now) };
      card.judgedSha = card.contentSha;
      card.revivedAt = d.decidedAt || 'x';
    }
  }
  if (살림.length) {
    // 카드를 저장하기 전에 멈췄다 다시 돌면 같은 살림이 또 나온다 — 이미 쌓인 사례(같은 카드 · 같은 판단 때 · 같은 판단)는 다시 쌓지 않는다.
    // 파일에 덧붙이지 않고 새 사례까지 담은 파일로 통째로 갈아 끼운다(원자쓰기). 앞 바퀴가 쓰다 끊긴 마지막 줄(줄바꿈 없이 끝나 읽히지 않는 꼬리)은
    // 버리고 온전한 줄은 그대로 남긴다 — 반쪽 줄 뒤에 새 줄을 이어 붙여 둘 다 읽히지 않게 되는 일을 막는다.
    // 파일이 없을 때만 처음으로 본다. 읽지 못하면(권한 · 디스크) 쌓인 사례를 덮지 않게 이번 바퀴를 멈춘다(카드를 저장하기 전이라 다음 바퀴가 다시 한다).
    let 있던 = '';
    try { 있던 = fs.readFileSync(자리(뿌리).cases(칸), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const 줄 = 있던.split('\n');
    const 꼬리 = 줄.pop(); // 줄바꿈으로 끝난 파일이면 ''
    const 읽음 = (l) => { try { return JSON.parse(l); } catch { return null; } };
    const 온전 = 줄.filter(Boolean);
    if (꼬리 && 읽음(꼬리)) 온전.push(꼬리); // 줄바꿈만 빠진 온전한 줄은 남긴다
    const 쌓인 = new Set(온전.map((l) => { const x = 읽음(l); return x ? `${x.id}|${x.decidedAt}|${x.status}` : ''; }));
    const 새것 = 살림.filter((x) => !쌓인.has(`${x.id}|${x.decidedAt}|${x.status}`));
    if (새것.length) { 폴더(path.join(뿌리, 'cases')); 원자쓰기(자리(뿌리).cases(칸), [...온전, ...새것.map((x) => JSON.stringify(x))].join('\n') + '\n'); }
  }
  return 원id;
}

/** cases/<칸>.jsonl의 마지막 n개(판정 묶음에 싣는다). 앞 판이 가리지 않고 쌓은 메모도 있어 싣기 전에 다시 가린다. */
function 잘못거른예(뿌리, 칸, n = 10) {
  let text = '';
  try { text = fs.readFileSync(자리(뿌리).cases(칸), 'utf8'); } catch { return []; }
  return text.split('\n').filter(Boolean).slice(-n).map((l) => {
    try { const x = JSON.parse(l); return { title: 가린글(x.title, 200), reason: 가린글(x.reason, 200), status: x.status, note: 메모(x.note) }; } catch { return null; }
  }).filter(Boolean);
}

function 조건표(칸) {
  try { return fs.readFileSync(path.join(코드자리, '조건표', `${칸}.md`), 'utf8'); } catch { return ''; }
}

/**
 * 판정이 같은 공고로 본 카드(id)에서 사람이 「안 씀」으로 고른 카드를 찾는다: 그 카드이거나, 앞서 「안 씀」 카드와 같아 보여 거른 카드(rejectedLike)면 그 「안 씀」 카드.
 * 그 판단을 뒤에 바꾸셨거나 걸러진 카드를 사람이 살렸으면 잇지 않는다.
 */
function 안쓴카드(cards, aliases, id) {
  const r = 대표찾기(cards, aliases, id);
  return r.끝 === '안 씀' ? r.카드 : null;
}

// 예비 담당은 자료를 가린 뒤 작은 묶음으로 검토한다. 원래 한 묶음에서 절약이 나도
// 개별 요청이 짧아지지 않으면 그 요청에는 분야가 들어가지 않는다.
export function 부분사용(batch, 출처, 담당) {
  const cards=batch.cards.filter(c=>!출처.has(c.id));
  const 쓴분야=new Map();
  let 절약=0;
  if(cards.some(c=>c.part)||batch.checks){
    const 예비=담당==='Muse'||담당==='Grok';
    const rows=예비?전달자료({...batch,cards}).input.cards:cards;
    const size=예비?조각크기(rows.length):rows.length;
    for(let i=0;i<rows.length;i+=size){
      const chunk=rows.slice(i,i+size);
      const r=남은판정(chunk,예비?null:batch.checks);
      if(!r.수&&!r.안내수)continue;
      // 분야 압축에 해당하는 감소량까지만 귀속하고 대조 안내 비용도 차감한다.
      절약+=r.안내수?Math.min(r.절약,남은판정(chunk).절약):r.절약;
      chunk.forEach((c,j)=>{if(c.part)쓴분야.set(cards[i+j].id,c.part);});
    }
  }
  return {쓴분야,절약};
}

/** 판정 답 하나를 카드에 반영한다 → 지울 묶음 id. batchId가 묶음 id 꼴이 아니면 아무것도 하지 않는다. */
export function 판정받기(뿌리, ans, stores, aliases, now, 기록들={}) {
  if (!ans || ans.schema !== 판정.답꼴 || !판정.묶음id인가(ans.batchId) || !stores[ans.section]) return null;
  const cards = stores[ans.section];
  let batch = null;
  try { batch = 판정.묶음읽기(뿌리, ans.batchId); } catch { batch = null; }
  if (ans.status === 'ok' && batch) {
    const 제목 = new Map([...(batch.live || []), ...batch.cards].map((c) => [c.id, c.title]));
    const 답들 = 판정.판정답맞추기(ans, batch);
    const 담당 = ['Grok', 'Muse'].includes(ans.model) ? ans.model : 'GPT';
    const 출처 = new Map((Array.isArray(ans.results) ? ans.results : []).filter(r => r?.by === 'L0' || r?.by === 'L1').map(r => [r.id, r.by]));
    const original=ans.section==='content'&&ans.section===batch.section&&ans.model===GPT모델&&
      ans.results?.length===batch.cards.length&&답들.length===batch.cards.length&&!출처.size;
    const measure=original&&Number.isSafeInteger(ans.measure?.ms)&&ans.measure.ms>0&&ans.measure.ms<=3*시간&&
      Number.isSafeInteger(ans.measure.input)&&ans.measure.input>0&&{ms:ans.measure.ms,input:ans.measure.input,
        ...(Number.isFinite(ans.measure.billedUsd)&&ans.measure.billedUsd>=0&&{billedUsd:ans.measure.billedUsd})};
    const {쓴분야,절약}=부분사용(batch,출처,담당);
    const 안내사용=담당==='GPT' && batch.checks && 남은판정(batch.cards.filter(c=>!출처.has(c.id)),batch.checks).안내수>0;
    const 가리킴 = new Map(답들.map((r) => [r.id, r.dupOf]));
    // 이번 묶음의 다른 카드를 가리킨 답은 그 카드의 답 뒤에 본다 — 그 카드가 「안 씀」 카드와 같아 걸러지면 함께 거른다(여럿이 이어져도 끝에서부터).
    const 깊이 = (r) => { let n = 0; for (let d = r.dupOf; 가리킴.has(d) && n <= 답들.length; d = 가리킴.get(d)) n += 1; return n; };
    for (const r of 답들.sort((a, b) => 깊이(a) - 깊이(b))) {
      const card = cards[따라가기(aliases, r.id)];
      if (!card || card.batch !== ans.batchId) continue;
      // 묶음을 보낸 뒤 카드 내용이 바뀌었으면 이 답을 받지 않는다(아래에서 묶음을 풀어 지금 내용으로 다시 묶는다).
      if (!batch.contentSha || batch.contentSha[r.id] !== card.contentSha) continue;
      // 같은 공고로 본 카드가 사람이 「안 씀」으로 고른 카드면 이 카드도 거른다 — 제목 표기만 달리 다시 들어온 공고를 또 추천하지 않는다.
      const 안쓴 = 안쓴카드(cards, aliases, r.dupOf);
      if (안쓴 && 안쓴 !== card) {
        card.screen = { status: 'filtered', reason: 한줄(`앞서 「안 씀」으로 고르신 공고와 같아 보여요: 「${안쓴.title}」`, 200), by: 출처.get(r.id) || 담당, at: iso(now) };
        card.rejectedLike = 안쓴.id;
        delete card.dupOf;
      } else {
        delete card.rejectedLike;
        delete card.dupOf;
        const 같은 = r.dupOf ? ` (같은 공고로 보이는 카드: ${제목.get(r.dupOf) || r.dupOf})` : '';
        let 이유 = 출처.has(r.id) ? r.reason.replace(/^L[01]:\s*/, '') : r.reason, 통과 = r.verdict === 'pass', 덧 = 같은;
        // 같은 공고라 거르라는 답은 남길 카드가 정말 화면에 있을 때만 따른다(같은공고.mjs). 다른 까닭이 함께 적힌 답은 그 까닭으로 거른다.
        if (!통과 && !r.dupOf && 겹침까닭인가(이유)) {
          통과 = true; 이유 = '같은 공고가 있다는 답에 어느 카드인지 적혀 있지 않아 이 카드를 남겼어요.';
        } else if (!통과 && r.dupOf && (출처.has(r.id) || 겹침까닭인가(이유, true))) {
          const 겹침 = 겹침처리(cards, aliases, card, r.dupOf, now);
          if (겹침.거름) { card.dupOf = 겹침.dupOf; 이유 = 겹침.이유 || 이유; }
          else { 통과 = true; 이유 = '같은 공고로 본 카드가 화면에 남아 있지 않아 이 카드를 남겼어요.'; 덧 = ''; }
        }
        card.screen = { status: 통과 ? 'pass' : 'filtered', reason: 한줄((이유 || (통과 ? '조건에 맞아요.' : '조건에 맞지 않아요.')) + 덧, 200), by: 출처.get(r.id) || 담당, at: iso(now) };
      }
      if (batch.rubric) card.criteria = batch.rubric; else delete card.criteria;
      if(card.triage?.run && card.triage.hash===분류지문(card)){
        const elapsed=Date.parse(ans.finishedAt)-card.triage.queuedAt;
        card.triage.upper={id:ans.batchId,ms:Number.isSafeInteger(elapsed)&&elapsed>=0&&elapsed<=3*시간?elapsed:null,by:담당,
          ...(original&&{original,size:답들.length,duplicate:!!r.dupOf,...(measure&&{measure})}),
          ...(쓴분야.has(r.id)&&쓴분야.get(r.id)===card.triage.part&&{usedPart:true,bytesSaved:절약})};
        if(card.triage.reason==='audit'&&!출처.has(r.id))card.triage.match=card.screen.status===card.triage.suggestion&&!(ans.section==='content'&&card.triage.contentTrial&&r.dupOf);
      }
      if(!출처.has(r.id))대조반영(card,r,batch,cards,안내사용,now,기록들[ans.section]);
      card.judgedSha = card.contentSha;
      card.batch = null;
    }
  }
  // 답이 없거나 실패한 카드는 묶음에서 풀어 다음 바퀴에 다시 묶는다.
  for (const card of Object.values(cards)) if (card.batch === ans.batchId) { card.batch = null; card.batchAt = null; }
  return ans.batchId;
}

/**
 * 이웃 딱지: 1단계 딱지 뒤에 같은 안내 주소를 함께 쓰는 카드의 딱지를 붙이고, 그 카드 id를 related에 둔다(판정 묶음의 견줄 카드로 싣는다).
 * 「안 씀」 카드와 같은 주소면 「앞서 안 쓴 카드와 …」, 한쪽 제목이 다른 쪽을 품으면 「같은 안내 쪽의 다른 항목일 수 있어요」,
 * 그 밖에 같은 안내 주소를 함께 쓰면 「같은 안내 쪽에서 나온 카드예요」다(한 안내 쪽의 다른 항목은 두 카드로 두고 딱지로 잇는다). 합치지는 않는다.
 */
function 이웃딱지(card, labels, { 안씀, 품음, 같은쪽 = [] }) {
  const 글 = (말, 줄) => `${말}: ${줄.slice(0, 3).map((x) => `「${한줄(x.title, 60) || x.id}」`).join(', ')}${줄.length > 3 ? ` 외 ${줄.length - 3}개` : ''}`;
  card.labels = [...labels, ...(안씀.length ? [글('앞서 안 쓴 카드와 같은 안내 주소예요', 안씀)] : []), ...(품음.length ? [글('같은 안내 쪽의 다른 항목일 수 있어요', 품음)] : []),
    ...(같은쪽.length ? [글('같은 안내 쪽에서 나온 카드예요', 같은쪽)] : [])];
  const 짝 = [...안씀, ...품음, ...같은쪽].slice(0, 10).map((x) => x.id);
  if (짝.length) card.related = 짝;
  else delete card.related;
}

/**
 * 마감이 지나지 않은 공모전 카드의 제목 · 주최 · 회차 · 공고번호 · 공식 주소 · 마감(최근 본 순 · 공백 정리 · 최대 120개)을 state/known-contest.json에 적는다.
 * 강사 모집 칸(12-18)도 같은 꼴로 state/known-lecturer.json에 적는다(칸을 넷째 인자로 준다).
 * 제목이 같아도 주최 · 회차 · 공고번호 · 공식 주소 가운데 하나라도 다르면 별개 공고로 둘 다 둔다(12-08 GA3: 동부 · 서부 지부의 같은 이름 공모,
 * GA5: 상시 접수 주소가 같은 다음 회차 공고). 공식 주소는 자르지 않는다(GA1: 공고번호가 160자 뒤에 붙는 긴 주소).
 * 줄 사용자(synk-collect-lanes)가 읽도록 0640으로 쓴다. 내용이 그대로면 다시 쓰지 않는다. → 쓴 항목 수 또는 'same'.
 */
// 이미 수집한 공고 열쇠의 주소는 스킴 · 호스트만 대소문자를 가리지 않는다. 경로 · 질의값은 대소문자로 다른 글을 가리킬 수 있다
// (/notice/Ab1 · /notice/ab1, 수집 서버 d 검수 GD4). 주소로 읽지 못하는 글은 그대로 쓴다.
const 주소열쇠 = (u) => { if (!u) return ''; try { return new URL(u).href; } catch { return u; } };

export function 이미수집공모쓰기(뿌리, cards, now, 칸 = 'contest') {
  const 오늘 = 서울날(now);
  const 때 = (c) => Date.parse(c.lastSeenAt || c.firstSeenAt) || 0;
  const 다듬기 = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n).trim() : '');
  const 열린 = Object.values(cards || {}).filter((c) => c && typeof c.title === 'string' && (!c.deadline || c.deadline >= 오늘));
  열린.sort((a, b) => 때(b) - 때(a));
  const items = [];
  const 본 = new Set();
  for (const c of 열린) {
    const title = 다듬기(c.title, 200);
    if (!title) continue;
    // 카드 칸 이름은 organizer · officialUrl(카드검사.mjs)이다. org · url만 있는 꼴도 읽는다. 공식 원문 주소를 먼저 쓴다.
    // 주소는 자르지 않는다(공고번호가 긴 주소 끝에 붙는 게시판이 있다). 회차 · 공고번호도 적어 다음 회차 공고를 가른다.
    const org = 다듬기(c.organizer, 120) || 다듬기(c.org, 120);
    const round = 다듬기(c.round, 80);
    const 공고번호사실 = Array.isArray(c.facts) ? c.facts.find((f) => f && f.name === '공고번호' && typeof f.value === 'string')?.value : '';
    const notice = 다듬기(공고번호사실, 80) || 다듬기(c.marks?.notice, 80) || 다듬기(c.noticeNo, 80);
    const url = 다듬기(c.officialUrl, 2048) || 다듬기(c.url, 2048);
    const deadline = 다듬기(c.deadline, 20);
    const 열쇠 = `${title.toLowerCase()}\0${org.toLowerCase()}\0${round.toLowerCase()}\0${notice.toLowerCase()}\0${주소열쇠(url)}`;
    if (본.has(열쇠)) continue;
    본.add(열쇠); items.push({ title, org, round, notice, url, deadline });
    if (items.length >= 120) break;
  }
  const file = path.join(뿌리, 'state', `known-${칸}.json`);
  const 앞 = 너그럽게읽기(file, null);
  if (Array.isArray(앞?.items) && JSON.stringify(앞.items) === JSON.stringify(items)) return 'same';
  원자쓰기(file, { version: 2, updatedAt: iso(now), items }, { 표: 'known', mode: 0o640 });
  return items.length;
}

/**
 * 판정에 함께 보일 견줄 카드: 살아 있는 카드와 사람이 「안 씀」으로 고른 카드(같은 공고가 제목만 달리 다시 들어와도 판정이 잇게) 최근 150장,
 * 그 밖에서 이번 카드와 제목이 닮은 것, 그리고 같은 안내 주소를 함께 쓰는 카드(related)는 걸러졌어도 싣는다.
 */
function 견줄카드(cards, aliases, 이번, now) {
  const 오늘 = 서울날(now);
  const 이번id = new Set(이번.map((c) => c.id));
  const 산것 = Object.values(cards).filter((c) => !이번id.has(c.id) && (c.decision?.status === '안 씀' || !['filtered', 'expired'].includes(c.screen?.status)))
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
  const 최근 = 산것.slice(0, 150), 견줄 = new Set([...최근, ...닮은카드(이번, 산것, 최근)]);
  for (const id of new Set(이번.flatMap((c) => c.related || []))) {
    if (이번id.has(id) || !cards[id]) continue;
    // 이번 카드와 같다며 빠진 카드는 보이지 않는다. 보이면 이번 카드가 거꾸로 그 카드와 같다는 답을 받는다.
    if (이번id.has(대표찾기(cards, aliases, id, 오늘).카드?.id)) continue;
    견줄.add(cards[id]);
  }
  return [...견줄].map((c) => 견줄줄(cards, aliases, c, 오늘));
}

/**
 * 선별 한 바퀴 → { 받음, 새카드, 묶음, 판 }. 옵션은 시험이 갈아 끼우는 자리(뿌리 · 지금 · 목록 · 설정 · 근거선택 · 근거읽기 · 근거한도 · 적용한도).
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
  let 소재이력=[],소재제어={};
  const stores = {}, 처음받은때 = {}, 적용 = {}, 기록들 = {};
  for (const 칸 of 칸들) {
    const 파일 = 읽기JSON(곳.cards(칸), null);
    stores[칸] = 파일?.cards || {};
    if(칸==='content'){
      소재이력=이력읽기(파일?.contentTrials,now);
      소재제어={...파일?.contentTrialControl};
    }
    기록들[칸]=기록정리(파일?.assistUsage,now);
    // 정정 표시(observed.deadlineFix)가 생기기 전 판이 쓴 파일(version 1)은 처음 읽을 때 한 번 표시를 채운다(12-18 수집 서버 검수 b GB5).
    // 이 바퀴 끝에 version 2로 다시 쓰므로 다음 바퀴부터는 표시가 없으면 정정이 아니다.
    if (파일 && !(Number(파일.version) >= 2)) for (const card of Object.values(stores[칸])) 앞판정정채우기(card);
    // 이 칸이 카드를 처음 받은 때. 아직 없으면(새 노드 · 카드 파일을 잃은 복구) 판을 쓰지 않는다 — 빈 판이 워크스페이스의 판을 덮지 않게.
    처음받은때[칸] = typeof 파일?.firstCardAt === 'string' ? 파일.firstCardAt : Object.keys(stores[칸]).length ? 파일.updatedAt || iso(now) : null;
    // 이 카드 파일에 이미 합친 편지(표 → 그 편지로 생긴 새 카드 수). 카드와 한 파일에 함께 적어, 처리 표를 적기 전에 멈춘 뒤
    // 같은 편지를 다시 읽어도 두 번 합치지 않는다(본 횟수 · 찾은 쪽이 부풀지 않게).
    적용[칸] = 파일?.applied && typeof 파일.applied === 'object' && !Array.isArray(파일.applied) ? { ...파일.applied } : {};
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
  const 편지함표 = new Set(); // 이번 바퀴 편지함에 있던 편지(처리 표를 적기 전에 멈추면 다음 바퀴가 다시 읽는다)
  let 받음 = 0, 새카드 = 0;
  for (const 줄 of 줄들) {
    const dir = path.join(뿌리, 'inbox', 줄);
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort(); } catch { continue; }
    for (const name of names) {
      const file = path.join(dir, name);
      const 표 = `${줄}/${name}`;
      편지함표.add(표);
      if (선별.processed.includes(표)) { 지울파일.push(file); continue; }
      // 읽지 못한 편지(권한 · 잠김 등)는 지우지 않고 남겨 다음 바퀴에 다시 읽는다. 그사이 사라진 편지는 그냥 넘어간다.
      let 글;
      try { 글 = fs.readFileSync(file, 'utf8'); } catch (e) {
        if (e.code !== 'ENOENT') 알림(선별, 'INBOX_UNREADABLE', `${표}를 읽지 못해 편지함에 남겨 두었다(${e.code || e.message})`, now);
        continue;
      }
      let raw = null;
      try { raw = JSON.parse(글.replace(/^\uFEFF/, '')); } catch { raw = null; }
      if (raw?.schema === 판정.답꼴) {
        if (줄 === 'gpt') { const b = 판정받기(뿌리, raw, stores, aliases, now, 기록들); if (b) 지울묶음.push(b); }
      } else {
        const 다듬 = 원문다듬기(raw, 일들);
        if (!다듬) {
          // 읽었지만 꼴이 틀린 편지는 가려서 raw/<오늘>/bad/<줄>/에 옮겨 둔 뒤에 지운다. 옮기지 못하면 남겨 둔다.
          let 둔곳;
          try { 둔곳 = 격리(뿌리, 줄, name, 글, now); } catch (e) {
            알림(선별, 'INBOX_UNREADABLE', `${표}의 꼴이 틀렸는데 옮겨 두지 못해 편지함에 남겨 두었다(${e.code || e.message})`, now);
            continue;
          }
          알림(선별, 'INBOX_BAD', `${표}의 꼴이 틀려 ${path.relative(뿌리, 둔곳).split(path.sep).join('/')}에 옮겨 두고 건너뛰었다`, now);
        } else if (Number.isInteger(앞다시[표])) 내보낼것.push({ ...다듬, 표, 실패: 앞다시[표] }); // 보관 · 맞추기는 앞 바퀴에 했다
        else {
          const { job, rec } = 다듬;
          원문보관(뿌리, rec);
          let 새 = 0;
          if (stores[job.section]) {
            const 이미 = 적용[job.section][표];
            if (Number.isInteger(이미)) 새 = 이미; // 앞 바퀴가 카드 파일에 합친 뒤 처리 표를 적기 전에 멈췄다
            else {
              const 판단있음 = (id) => Boolean(stores[job.section][id]?.decision) || 판단id[job.section].has(id);
              const 관측 = 관측때(rec, now);
              for (const card of rec.cards) if (합치기({ cards: stores[job.section], aliases }, card, { who: rec.who, now, 판단있음, 관측 }).새카드) 새 += 1;
              적용[job.section][표] = 새;
            }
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
  // 확인이 달라진 근거(공식 원문에서 확인됐나)는 판정에 보이므로 내용 해시를 다시 잰다 — 앞 근거로 받은 판정 · 보낸 묶음의 답을 받지 않게.
  for (const card of 볼카드) card.contentSha = 내용해시(card);

  // 4. 1단계 거르기와 판정 묶음
  const 오늘 = 서울날(now);
  const 기다림 = new Set(판정.기다리는묶음(뿌리));
  for (const b of 지울묶음) 기다림.delete(b);
  let 남은묶음자리 = Math.max(0, 묶음최대 - 기다림.size);
  대조갱신(소재이력,stores.content||{},now);
  const 만든묶음 = [];
  let 판정대기수 = 0;
  // 같은 것이라며 함께 걸러져 한 장도 남지 않은 묶음은 한 장을 되살려 다시 판정받는다. 공모가 아닌 칸은 이레 안에 다시 본 것만 살린다.
  const 되살림 = 칸목록.flatMap((칸) => { 앞겹침잇기(stores[칸]); return 묶음살리기(stores[칸], aliases, now, 칸 === 'contest' ? {} : { 최근: 7 * 하루 }); });
  if (되살림.length) 선별.revived = [...(Array.isArray(선별.revived) ? 선별.revived : []), ...되살림.map((c) => ({ id: c.id, at: iso(now) }))].slice(-100);
  for (const 칸 of 칸목록) {
    const cards = stores[칸];
    let 보낼 = [];
    const 색인 = 자리색인(Object.values(cards));
    for (const card of Object.values(cards)) {
      // 묶음 파일이 사라졌는데 답이 오지 않은 카드는 3시간 뒤 풀어 다시 묶는다.
      if (card.batch && !기다림.has(card.batch) && !지울묶음.includes(card.batch) && now - Date.parse(card.batchAt || 0) > 3 * 시간) { card.batch = null; card.batchAt = null; }
      if (card.decision || !확인끝났나(card)) { if (!card.decision && card.screen?.status !== 'filtered' && card.screen?.status !== 'expired') 판정대기수 += 1; continue; }
      const r = 일단계(card, { 오늘 });
      if (r.status === null) continue;
      이웃딱지(card, r.labels, 이웃찾기(색인, card));
      if (r.status !== 'pending') {
        if (card.screen?.status !== r.status || card.screen?.by !== '코드') card.screen = { status: r.status, reason: r.reason, by: '코드', at: iso(now) };
        card.judgedSha = card.contentSha;
        card.batch = null;
        continue;
      }
      if (card.judgedSha === card.contentSha && (!card.triage || card.screen?.by!=='L1' || card.triage.hash===분류지문(card)) && ['pass', 'filtered'].includes(card.screen?.status) && card.screen.by !== '코드') continue;
      if (card.screen?.status !== 'pending') card.screen = { status: 'pending', reason: '', by: '', at: iso(now) };
      판정대기수 += 1;
      if (!card.batch) 보낼.push(card);
    }
    if (!보낼.length || !남은묶음자리) continue;
    const 예 = 잘못거른예(뿌리, 칸);
    const 기준 = 조건표(칸);
    const env=옵션.공개분류?.env??process.env;
    const 검증중단=옵션.공개분류?.효율우선!==true||!공개분류켜짐(env)||검증필요(cards,now);
    // 주입한 비교기는 격리된 재현용이다. 실제 선별은 승인된 업무와 모델 조합만 사용한다.
    const provider=운영모델(칸,env);
    const 비교실행=Boolean(process.env.NODE_TEST_CONTEXT && 옵션.뿌리 &&
      path.resolve(뿌리)!==path.resolve(기본뿌리()) && typeof 옵션.공개분류?.decide==='function');
    const 기준경로=옵션.공개분류?.효율우선===true && !비교실행 && (!provider||검증중단);
    if (옵션.공개분류 && (비교실행 || (provider && !검증중단))) {
      const 전 = 보낼.length;
      try {
        보낼 = await 분류({ section:칸, cards:보낼, all:Object.values(cards), criteria:기준, cases:예, now,
          decide:비교실행?옵션.공개분류.decide:undefined, env:비교실행?env:{...env,SYNK_DECISION_PROVIDER:provider}, 묶음크기:판정.묶음크기,
          효율우선:옵션.공개분류.효율우선===true, 검증중:검증중단, 분야분류:비교실행 });
      } catch {
        // 이미 확정된 항목은 다시 묻지 않는다.
        보낼 = 보낼.filter(c => c.screen?.status==='pending');
        알림(선별,'TRIAGE_FAILED','공개 분류를 완료하지 못해 기존 판정으로 넘겼습니다.',now);
      }
      판정대기수 -= 전-보낼.length;
    }
    let 기회;
    if(기준경로 && 공개분류켜짐(env) && 보낼.length<=남은묶음자리*판정.묶음크기){
      try{기회=기회검사(칸,보낼,Object.values(cards),예,판정.묶음크기);}
      catch{ /* 통계가 없어도 정밀 검토를 계속한다. */ }
    }
    const 차례 = (c) => (마감칸들.includes(칸) && 판정.임박일(c, now)) || '9999-12-31';
    보낼.sort((a, b) => 차례(a).localeCompare(차례(b)) || a.firstSeenAt.localeCompare(b.firstSeenAt));
    if(기준경로&&칸==='content'&&옵션.공개분류.일반소재비교===true&&보낼.length<=남은묶음자리*판정.묶음크기){
      const 전=보낼.length;
      try{
        보낼=await 일반소재비교({cards:보낼,all:Object.values(cards),cases:예,기준,rows:소재이력,now,env,중단:검증중단,기회,제어:소재제어});
      }catch{
        보낼=보낼.filter(c=>c.screen?.status==='pending');
        알림(선별,'CONTENT_TRIAL_FAILED','일반 소재 비교에 실패해 정밀 판정으로 넘겼습니다.',now);
      }
      판정대기수-=전-보낼.length;
    }
    for (let i = 0; i < 보낼.length && 남은묶음자리 > 0; i += 판정.묶음크기, 남은묶음자리 -= 1) {
      const 이번 = 보낼.slice(i, i + 판정.묶음크기);
      const live = 견줄카드(cards, aliases, 이번, now);
      if(기준경로)기준기록(칸,이번,now,i===0?기회:null);
      if(기준경로&&칸==='content'&&옵션.공개분류.일반소재비교===true){
        for(const c of 이번)if(c.triage?.at===iso(now))c.triage.contentVersion=비교판(기준);
      }
      const queuedAt=Date.now();
      const 부분=new Map(이번.filter(c=>비교실행&&!검증중단&&c.triage?.reason==='part'&&
        c.triage.run&&c.triage.hash===분류지문(c)).map(c=>[c.id,c.triage.part]));
      const batchId = 판정.묶음쓰기(뿌리, { section: 칸, cards: 이번, criteria: 기준, cases: 예, live, now, 부분, rubric: 재심사설정[칸]?.판 });
      for (const c of 이번) {
        c.batch = batchId; c.batchAt = iso(now);
        if(c.triage?.run)c.triage.queuedAt??=queuedAt;
      }
      만든묶음.push(batchId);
    }
  }

  // 4-2. 조건표가 바뀐 칸의 통과 카드를 다시 심사한다. 새 카드의 묶음을 다 만든 뒤 자리가 남을 때만, 하루 정한 장수까지 낸다.
  for (const 칸 of 칸목록) {
    const 설정값 = 재심사설정[칸];
    if (!설정값) continue;
    const 감 = 재심사감(stores[칸], 설정값, now);
    const 앞 = 선별.recheck?.[칸];
    let 보냄 = 앞?.day === 오늘 && Number.isInteger(앞.sent) ? 앞.sent : 0;
    while (감.length && 보냄 < 설정값.perDay && 기다림.size + 만든묶음.length < 재심사기다림) {
      const 이번 = 감.splice(0, Math.min(판정.묶음크기, 설정값.perDay - 보냄));
      const batchId = 판정.묶음쓰기(뿌리, { section: 칸, cards: 이번, criteria: 조건표(칸), cases: 잘못거른예(뿌리, 칸),
        live: 견줄카드(stores[칸], aliases, 이번, now), now, rubric: 설정값.판 });
      for (const c of 이번) { c.batch = batchId; c.batchAt = iso(now); }
      만든묶음.push(batchId);
      보냄 += 이번.length;
    }
    선별.recheck = { ...선별.recheck, [칸]: { day: 오늘, sent: 보냄, left: 재심사감(stores[칸], 설정값, now).length } };
  }

  // 5. 오래된 카드 정리(판단 없이 120일 못 본 것) — 별칭은 남겨 같은 것이 다시 오면 알아본다.
  for (const 칸 of 칸들) for (const [id, c] of Object.entries(stores[칸])) {
    if (!c.decision && !c.batch && now - Date.parse(c.lastSeenAt) > 120 * 하루) delete stores[칸][id];
  }

  // 선별할 새 항목이 없어도 중단 시점을 갱신하고 비교 기록과 함께 원자적으로 저장한다.
  const 비교환경=옵션.공개분류?.일반소재비교&&옵션.공개분류.효율우선?(옵션.공개분류.env??process.env):{};
  // 검증용 과거 전수 대조는 끝났다. 유휴 회차에는 모델을 추가 호출하지 않는다.
  let 소재상태;
  try{
    소재상태=비교상태(소재이력,조건표('content'),now,비교환경,검증필요(stores.content||{},now),소재제어);
  }catch{
    알림(선별,'TRIAGE_REPORT_FAILED','일반 소재 비교 실적을 확인할 수 없어 카드와 정밀 판정만 저장합니다.',now);
  }
  // 6. 저장(별칭 → 카드). 별칭을 먼저 적는다 — 카드 파일(합친 편지 표 포함)만 적히고 별칭을 잃으면 다음 바퀴가 그 편지를 다시 합치지 않아
  // 별칭이 영영 빠진다. 별칭만 앞서 적힌 것은 다음 바퀴가 같은 편지를 다시 합치며 같은 id로 맞춘다.
  // 받은 편지함 파일은 판과 내보내기를 끝낸 뒤에 지운다(9).
  원자쓰기(곳.aliases, { version: 1, updatedAt: iso(now), map: aliases });
  // 합친 편지 표는 최근 적용한도 개를 남기되, 이번 바퀴 편지함에 있던 편지의 표는 한도와 상관없이 남긴다 —
  // 처리 표를 적기 전에 멈추면 다음 바퀴가 그 편지를 다시 읽는데, 표가 잘려 나갔으면 두 번 합친다.
  const 표한도 = 옵션.적용한도 ?? 적용한도;
  for (const 칸 of 칸들) {
    if (!처음받은때[칸] && Object.keys(stores[칸]).length) 처음받은때[칸] = iso(now);
    const 표들 = Object.entries(적용[칸]);
    const applied = Object.fromEntries(표들.filter(([표], i) => i >= 표들.length - 표한도 || 편지함표.has(표)));
    원자쓰기(곳.cards(칸), { version: 2, section: 칸, updatedAt: iso(now), firstCardAt: 처음받은때[칸], applied, assistUsage:기록들[칸], ...(칸==='content'&&{contentTrials:소재이력,contentTrialControl:소재제어}), cards: stores[칸] });
  }
  // 저장을 마친 현재 카드만 센다. 별칭과 재시도는 중복으로 세지 않는다.
  try {
    const 집계=사용집계(stores,now,기록들);
    집계.일반소재=소재상태;
    원자쓰기(path.join(뿌리,'decision-usage.json'),집계,{ mode:0o644 });
  } catch { 알림(선별,'TRIAGE_REPORT_FAILED','분류 실적 파일을 갱신하지 못했습니다.',now); }
  // 마감 칸 줄(gpt · grok · muse)이 요청문에 붙이는 「이미 수집한 공고」 목록. 실패해도 선별은 이어 간다.
  // 공모전은 예전처럼 늘 쓰고, 강사 모집은 설정 칸에 있을 때만 쓴다(칸을 켜기 전에는 파일을 만들지 않는다).
  for (const 칸 of 마감칸들.filter((c) => c === 'contest' || 칸목록.includes(c))) {
    try { 이미수집공모쓰기(뿌리, stores[칸], now, 칸); } catch (e) { 알림(선별, `KNOWN_${칸.toUpperCase()}_WRITE_FAILED`, `이미 수집한 공고 목록 쓰기 실패(${칸}): ${e.code || e.message}`, now); }
  }
  // 오리진 기획이 읽는 벤치마킹 스냅샷(바뀐 때만). 실패해도 선별은 이어 간다.
  try { 오리진벤치마크내보내기(뿌리, stores.benchmark, now); } catch (e) { 알림(선별, 'ORIGIN_EXPORT_FAILED', `오리진 벤치마크 스냅샷 내보내기 실패: ${e.code || e.message}`, now); }

  // 7. 판(바뀐 칸만 새 판으로). 카드를 한 번도 받지 않은 칸은 판을 쓰지 않는다('none').
  const 판 = {};
  for (const 칸 of 칸목록) {
    if (!처음받은때[칸]) { 판[칸] = 'none'; continue; }
    const { rows, contentHash } = 판만들기(Object.values(stores[칸]), { now, 못냄: 칸 === 'contest' ? 못냄읽기(옵션.못냄자리) : null });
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
  판정지연확인(선별, now, Object.values(stores).flatMap(cards => Object.values(cards)));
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
