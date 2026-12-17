#!/usr/bin/env node
// 울트라 관문 효율 분석(2026-12-07) — 검수자를 줄이기 전에 실측부터 한다(페이블 5.2 · 아스트라 공통 요구).
//
// 왜: 굽기 전 · 마감 관문은 검수자(관점)를 여럿 돌리는데, 몇 번째 검수자부터 새로 찾는 P0 · P1이 사라지는지, 누가 남과 겹치지 않는
//   유효 지적을 내는지 잰 적이 없다. 감축은 이 숫자를 보고 정한다. AI를 부르지 않고 이미 쌓인 결과.json만 읽는다.
//
// 쓰는 법:
//   node tools/관문효율분석.mjs [--뿌리 <폴더>] [--본보기 <판정.jsonl · 고르심기록.jsonl · 그 둘이 든 폴더>] [--비슷함 0.35] [--json]
//   기본 뿌리는 docs/마케팅. 그 아래 <편>/검수/(굽기전|마감)_*/결과.json을 찾는다(없으면 0건으로 보고하고 끝 코드 0).
//
// 잼:
//   검수자 = 지적의 「검수자」 · 「역할」 · 「관점」 칸(앞에 있는 것).
//   순번 = 투입 순서가 실제로 적힌 것만 쓴다 — 결과.json 「검수자」 목록(문자열 또는 { 이름|검수자|역할|관점, 순번 })의 차례 · 지적의 「순번」.
//     둘 다 없거나, 지적을 낸 검수자 가운데 순번을 모르는 이가 있으면 그 결과는 「투입 순번 미기록」이다. 지적 배열의 등장 순서는
//     컷순 정렬 따위의 부산물일 수 있어 투입 순서로 가정하지 않는다(12-07 페이블 P1 #4) — 순번별 표와 4번 이후 추가 발견율에서 뺀다.
//   「검수자」 목록에 있으나 지적이 0건인 검수자도 검수자별 표에 지적 0으로 넣는다(감축 후보가 빠지지 않게 — 페이블 P2).
//   유효 = 상태가 「기각」이 아닌 지적. 유지 = 상태가 「유지」(반박을 받고도 남은 지적).
//   겹침 = 같은 결과.json · 같은 컷에서 다른 검수자의 지적과 「무엇」 글의 두 글자 묶음 자카드가 --비슷함(기본 0.35) 이상이거나 「같음」 칸이 서로 가리킴.
//     「같음」도 두 지적의 컷이 같을 때만 잇는다(다른 컷 지적을 한 묶음으로 합치지 않는다 — 12-07 GPT 교차 검수 GD7).
//   고유 유효 P0 · P1 = 유효 P0 · P1 가운데 다른 검수자의 유효 지적과 겹치지 않는 것.
//   반박 기각률 = 반박을 받은 지적 가운데 반박이 받아들여지지 않아 남은(기각 아님) 비율. 지적 기각률 = 기각 / 지적.
//   4번 이후 추가 발견율 = 투입 순번이 적힌 결과에서, 유효 P0 · P1이 든 겹침 묶음 가운데 순번 1~3 검수자가 하나도 없는 묶음의 비율.
//     순번이 적힌 결과가 하나도 없으면 null(표에서는 「— (투입 순번 미기록)」), 순번은 적혔는데 유효 P0 · P1 묶음이 0건이어도 null
//     (표에서는 「— (유효 P0·P1 0건)」 — GD10).
//   유호님 일치율(본보기를 줄 때) — 판정.jsonl { 결과?, 편?, 경로?, 컷, 유호님: 다시|그대로 }: 검수자가 그 컷에 유효 P0 · P1을 냈으면 「다시」로 보고 견준다.
//     「결과」 · 「편」 · 「경로」 단서가 있으면 그 편의 결과끼리만 견준다(다른 편의 같은 컷 이름 C1과 섞이지 않게 — 페이블 P2).
//     「편」은 경로 마디 단위로만 맞춘다(편A가 새편A와 맞지 않게 — GD9). 「검수자」 목록에 있으나 지적이 0건인 검수자도 모든 컷을
//     「그대로」로 낸 것으로 견준다(GD8).
//     고르심기록.jsonl: 묶음마다 마지막 「고르심」의 고름과 「예측」 줄(누가)의 첫 고름이 맞은 비율. 두 줄에 모두 「편」이 있으면 같은 편끼리만 잇는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const 높음 = new Set(['P0', 'P1']);
const 관문꼴 = /^(굽기전|마감)_/;
const 건너뛸폴더 = new Set(['node_modules', '.git', '판', '받음', 'public']);

export function maskPath(글) {
  let s = String(글 ?? '');
  const 집 = os.homedir();
  if (집 && 집.length > 3) s = s.split(집).join('~').split(집.replace(/\\/g, '/')).join('~');
  // JSON 안의 두 겹 역슬래시(C:\\Users\\이름)도 가린다.
  return s.replace(/(?:[A-Za-z]:)?[\\/]+(?:Users|home)[\\/]+[^\\/\s"']+/gi, '~');
}

function 두글자(글) {
  const s = String(글 || '').replace(/\s+/g, '');
  const 모음 = new Set();
  for (let i = 0; i < s.length - 1; i++) 모음.add(s.slice(i, i + 2));
  return 모음;
}

export function similarity(a, b) {
  const x = 두글자(a), y = 두글자(b);
  if (!x.size || !y.size) return 0;
  let 같음 = 0;
  for (const k of x) if (y.has(k)) 같음++;
  return 같음 / (x.size + y.size - 같음);
}

const 검수자이름 = x => String(x?.검수자 || x?.역할 || x?.관점 || '이름 없음').trim();
const 유효 = x => x?.상태 !== '기각';
const 반박받음 = x => (Array.isArray(x?.반박) ? x.반박.length > 0 : !!x?.반박);

export function normalizePerspectiveGroup(이름) {
  const 말 = String(이름 ?? '').trim().replace(/\s+/g, ' ');
  return /^(컷 전수|컷 사이|얼굴|이야기|고친 컷|빠진 것)(?=$|[\s(·\d])/.exec(말)?.[1] ?? '기타';
}

function 빈칸() {
  return { 지적: 0, P0P1: 0, 유효P0P1: 0, 유지P0P1: 0, 고유유효P0P1: 0, 반박받음: 0, 반박기각: 0, 기각: 0, 결과수: 0 };
}

function 비율(a, b) { return b ? Math.round((a / b) * 1000) / 1000 : null; }

// 결과 하나({ 경로?, 내용 } 또는 결과.json 객체)를 잰다.
function 결과재기(결과, { 비슷함 = 0.35 } = {}) {
  const 내용 = 결과?.내용 ?? 결과;
  const 지적 = (Array.isArray(내용?.지적) ? 내용.지적 : []).filter(x => x && typeof x === 'object');
  // 투입 순번 — 「검수자」 목록의 차례(항목에 순번이 있으면 그 값)와 지적의 「순번」만 쓴다. 지적 배열 등장 순서로 채우지 않는다.
  const 목록 = (Array.isArray(내용?.검수자) ? 내용.검수자 : [])
    .map(x => (typeof x === 'string' ? { 이름: x.trim() } : x && typeof x === 'object' ? { 이름: String(x.이름 || x.검수자 || x.역할 || x.관점 || '').trim(), 순번: x.순번 } : null))
    .filter(x => x && x.이름);
  const 차례 = new Map();
  목록.forEach((x, i) => { if (!차례.has(x.이름)) 차례.set(x.이름, Number.isInteger(x.순번) && x.순번 > 0 ? x.순번 : i + 1); });
  for (const x of 지적) {
    const 이름 = 검수자이름(x);
    if (Number.isInteger(x.순번) && x.순번 > 0 && !차례.has(이름)) 차례.set(이름, x.순번);
  }
  const 순번기록 = 차례.size > 0 && 지적.every(x => 차례.has(검수자이름(x)));

  // 겹침 묶음 — 같은 컷 · 다른 검수자 · 글이 비슷하거나 「같음」이 서로 가리키면 한 묶음.
  const 부모 = 지적.map((_, i) => i);
  const 찾기 = i => (부모[i] === i ? i : (부모[i] = 찾기(부모[i])));
  const 잇기 = (a, b) => { const x = 찾기(a), y = 찾기(b); if (x !== y) 부모[x] = y; };
  const 번호자리 = new Map(지적.map((x, i) => [String(x.id ?? ''), i]));
  for (let i = 0; i < 지적.length; i++) {
    for (const id of [].concat(지적[i].같음 ?? [])) {
      const j = 번호자리.get(String(id));
      if (j !== undefined && String(지적[i].컷 ?? '') === String(지적[j].컷 ?? '')) 잇기(i, j);
    }
    if (!유효(지적[i])) continue;
    for (let j = i + 1; j < 지적.length; j++) {
      if (!유효(지적[j]) || 검수자이름(지적[i]) === 검수자이름(지적[j])) continue;
      if (String(지적[i].컷 ?? '') !== String(지적[j].컷 ?? '')) continue;
      if (similarity(지적[i].무엇, 지적[j].무엇) >= 비슷함) 잇기(i, j);
    }
  }
  const 묶음 = new Map();
  지적.forEach((x, i) => { const r = 찾기(i); if (!묶음.has(r)) 묶음.set(r, []); 묶음.get(r).push(i); });
  const 남과겹침 = i => {
    const 나 = 검수자이름(지적[i]);
    return 묶음.get(찾기(i)).some(j => j !== i && 유효(지적[j]) && 검수자이름(지적[j]) !== 나);
  };

  const 검수자 = new Map();
  const 순번of = 이름 => (순번기록 ? 차례.get(이름) : null);
  // 「검수자」 목록에 있으나 지적이 0건인 검수자도 지적 0으로 넣는다.
  for (const x of 목록) if (!검수자.has(x.이름)) 검수자.set(x.이름, { 이름: x.이름, 순번: 순번of(x.이름), ...빈칸(), 결과수: 1 });
  지적.forEach((x, i) => {
    const 이름 = 검수자이름(x);
    if (!검수자.has(이름)) 검수자.set(이름, { 이름, 순번: 순번of(이름), ...빈칸(), 결과수: 1 });
    const k = 검수자.get(이름);
    k.지적++;
    const 높은 = 높음.has(String(x.등급 || '').toUpperCase());
    if (높은) k.P0P1++;
    if (높은 && 유효(x)) { k.유효P0P1++; if (!남과겹침(i)) k.고유유효P0P1++; }
    if (높은 && x.상태 === '유지') k.유지P0P1++;
    if (반박받음(x)) { k.반박받음++; if (유효(x)) k.반박기각++; }
    if (!유효(x)) k.기각++;
  });

  let 겹친지적 = 0, 높은묶음 = 0, 뒤에서만 = 0;
  for (const 묶목 of 묶음.values()) {
    const 검수자들 = new Set(묶목.filter(i => 유효(지적[i])).map(i => 검수자이름(지적[i])));
    if (검수자들.size > 1) 겹친지적 += 묶목.length;
    if (묶목.some(i => 유효(지적[i]) && 높음.has(String(지적[i].등급 || '').toUpperCase()))) {
      높은묶음++;
      if (순번기록 && 묶목.filter(i => 유효(지적[i])).every(i => 차례.get(검수자이름(지적[i])) >= 4)) 뒤에서만++;
    }
  }
  return {
    경로: 결과?.경로 ? maskPath(결과.경로) : '', 관문: String(내용?.관문 || ''),
    지적: 지적.length, 검수자수: 검수자.size, 겹친지적, 높은묶음, 순번기록, 뒤에서만: 순번기록 ? 뒤에서만 : null,
    중복률: 비율(겹친지적, 지적.length), 넷째이후추가발견율: 순번기록 ? 비율(뒤에서만, 높은묶음) : null,
    검수자: [...검수자.values()].sort((a, b) => (a.순번 ?? Infinity) - (b.순번 ?? Infinity) || a.이름.localeCompare(b.이름)),
    컷판정: 컷판정(지적, 목록.map(x => x.이름)),
  };
}

// 검수자마다 컷별 「다시」(유효 P0 · P1이 있음) 모음 — 유호님 판정과 견줄 때 쓴다.
// 「검수자」 목록에 있으나 지적이 0건인 검수자도 빈 판(모든 컷 「그대로」)으로 넣는다(GD8).
function 컷판정(지적, 명단 = []) {
  const 판 = {};
  for (const 이름 of 명단) 판[이름] ??= {};
  for (const x of 지적) {
    const 이름 = 검수자이름(x);
    판[이름] ??= {};
    const 컷 = String(x.컷 ?? '');
    if (유효(x) && 높음.has(String(x.등급 || '').toUpperCase())) 판[이름][컷] = '다시';
  }
  return 판;
}

function 더하기(합, k) {
  for (const 칸 of Object.keys(빈칸())) 합[칸] += k[칸];
}

function 마무리(k) {
  return { ...k, 고유비율: 비율(k.고유유효P0P1, k.유효P0P1), 반박기각률: 비율(k.반박기각, k.반박받음), 지적기각률: 비율(k.기각, k.지적) };
}

// 순수 함수: 결과 목록 → 모은 숫자. results는 [{ 경로, 내용 }] 또는 결과.json 객체의 목록.
export function analyzeReviewResults(results, { 비슷함 = 0.35, 판정 = [], 고르심 = [] } = {}) {
  const 낱낱 = (Array.isArray(results) ? results : []).map(r => 결과재기(r, { 비슷함 }));
  const 이름별 = new Map(), 순번별 = new Map(), 관점군별 = new Map();
  let 지적 = 0, 겹친지적 = 0, 높은묶음 = 0, 순번높은묶음 = 0, 뒤에서만 = 0, 순번기록결과 = 0;
  for (const r of 낱낱) {
    지적 += r.지적; 겹친지적 += r.겹친지적; 높은묶음 += r.높은묶음;
    if (r.순번기록) { 순번기록결과++; 순번높은묶음 += r.높은묶음; 뒤에서만 += r.뒤에서만; }
    const 이번관점 = new Set();
    for (const k of r.검수자) {
      const 이름 = normalizePerspectiveGroup(k.이름);
      if (!관점군별.has(이름)) 관점군별.set(이름, { 이름, ...빈칸() });
      // 같은 결과의 컷 전수 1, 2는 지적을 합하되 표본은 한 번만 센다.
      더하기(관점군별.get(이름), { ...k, 결과수: 이번관점.has(이름) ? 0 : 1 });
      이번관점.add(이름);
      if (!이름별.has(k.이름)) 이름별.set(k.이름, { 이름: k.이름, ...빈칸() });
      더하기(이름별.get(k.이름), k);
      if (k.순번 == null) continue; // 투입 순번 미기록 결과는 순번별에 넣지 않는다
      if (!순번별.has(k.순번)) 순번별.set(k.순번, { 순번: k.순번, ...빈칸() });
      더하기(순번별.get(k.순번), k);
    }
  }
  const 일치 = 판정일치(낱낱, 판정);
  const 넷째이후추가발견율 = 순번기록결과 ? 비율(뒤에서만, 순번높은묶음) : null;
  const 부족표본 = Math.max(0, 10 - 순번기록결과);
  const 권고 = 부족표본 ? `순번 기록을 ${부족표본}건 더 모은 뒤 판단하세요.`
    : !순번높은묶음 ? '유효 P0·P1이 없어 감축 판단을 보류하세요.'
    : 뒤에서만 ? '넷째 이후에만 찾은 지적이 있습니다. 해당 관점군을 유지하고 중복이 많은 관점부터 비교하세요.'
    : '넷째 이후 추가 발견이 없습니다. 고유 지적이 적은 관점군부터 축소 시험을 권합니다.';
  return {
    결과수: 낱낱.length, 지적, 겹친지적, 중복률: 비율(겹친지적, 지적),
    높은묶음, 순번기록결과수: 순번기록결과, 순번높은묶음,
    넷째이후추가발견: 순번기록결과 ? 뒤에서만 : null, 넷째이후추가발견율,
    관점군별: [...관점군별.values()].map(마무리).sort((a, b) => b.고유유효P0P1 - a.고유유효P0P1 || a.이름.localeCompare(b.이름)),
    정예화진단: { 순번기록표본: 순번기록결과, 권장최소표본: 10, 판단가능: !부족표본, 부족표본, 넷째이후추가발견율, 권고 },
    검수자별: [...이름별.values()].map(k => ({ ...마무리(k), ...(일치[k.이름] ? { 유호님일치: 일치[k.이름] } : {}) }))
      .sort((a, b) => b.고유유효P0P1 - a.고유유효P0P1 || a.이름.localeCompare(b.이름)),
    순번별: [...순번별.values()].map(마무리).sort((a, b) => a.순번 - b.순번),
    ...(고르심.length ? { 예측일치: 고르심일치(고르심) } : {}),
    결과: 낱낱.map(({ 컷판정: _, ...r }) => r),
  };
}

// 편 단서 — 결과 경로(편A/검수/굽기전_…/결과.json)와 판정 줄의 「편」 · 「경로」 · 「결과」를 같은 꼴로 견준다.
const 경로꼴 = 글 => String(글 ?? '').replace(/\\/g, '/').replace(/^\.\/+|\/+$/g, '').trim();
function 편맞음(결과경로, p) {
  const 경로 = 경로꼴(결과경로);
  if (p.결과 && !경로.includes(경로꼴(p.결과))) return false;
  if (p.경로) {
    // 단서가 결과 경로의 일부이거나(편A/검수/…), 결과의 편 폴더를 품은 더 긴 경로(docs/마케팅/편A/컷표.json)면 같은 편이다.
    const 단서 = 경로꼴(p.경로), 편폴더 = 경로.replace(/\/?검수\/.*$/, '');
    const 품음 = 편폴더 && (단서 === 편폴더 || 단서.startsWith(편폴더 + '/') || 단서.endsWith('/' + 편폴더) || 단서.includes('/' + 편폴더 + '/'));
    if (단서 && !경로.includes(단서) && !품음) return false;
  }
  if (p.편) {
    const 편 = 경로꼴(p.편);
    const 마디 = 경로.split('/');
    const 검수자리 = 마디.indexOf('검수');
    const 편마디 = 검수자리 > 0 ? 마디.slice(0, 검수자리) : 마디;
    // 마디 단위로만 — 한 마디가 같거나(편A), 여러 마디 단서(편B/컷)가 편 폴더의 끝 마디들과 같아야 한다. 글자 꼬리 맞춤(새편A)은 아니다.
    const 단위수 = 편.split('/').length;
    if (!편 || (!편마디.includes(편) && 편마디.slice(-단위수).join('/') !== 편)) return false;
  }
  return true;
}

// 판정.jsonl 줄({ 결과?, 편?, 경로?, 컷, 유호님 }) ↔ 검수자의 컷 판정. 편 단서가 있으면 그 편의 결과만 견준다.
function 판정일치(낱낱, 판정) {
  const 표 = {};
  for (const p of 판정) {
    const 답 = String(p?.유호님 || '').trim();
    if (!['다시', '그대로'].includes(답) || p.컷 == null) continue;
    for (const r of 낱낱) {
      if (!편맞음(r.경로, p)) continue;
      for (const [이름, 컷들] of Object.entries(r.컷판정)) {
        const 내판 = 컷들[String(p.컷)] || '그대로';
        표[이름] ??= { 견줌: 0, 맞음: 0 };
        표[이름].견줌++;
        if (내판 === 답) 표[이름].맞음++;
      }
    }
  }
  for (const v of Object.values(표)) v.일치율 = 비율(v.맞음, v.견줌);
  return 표;
}

// 고르심기록 — 묶음마다 마지막 「고르심」과 「예측」 줄의 첫 고름을 견준다. 두 줄에 모두 편(편 · 경로)이 있으면 같은 편끼리만 잇는다.
const 편이름 = x => 경로꼴(x?.편 || x?.경로 || '');
function 고르심일치(줄들) {
  const 답 = new Map(); // 묶음 → 편 → 고름(편 없는 고르심은 '' 자리)
  for (const x of 줄들) {
    if (x?.종류 !== '고르심' || !x.묶음 || !Array.isArray(x.고름)) continue;
    if (!답.has(x.묶음)) 답.set(x.묶음, new Map());
    답.get(x.묶음).set(편이름(x), new Set(x.고름.map(String)));
  }
  const 짝 = x => {
    const 편들 = 답.get(x.묶음);
    if (!편들) return null;
    const 편 = 편이름(x);
    if (편) return 편들.get(편) || 편들.get('') || null;
    if (편들.has('')) return 편들.get('');
    return 편들.size === 1 ? [...편들.values()][0] : null; // 편 없는 예측은 그 묶음의 고르심이 한 편뿐일 때만
  };
  const 표 = {};
  for (const x of 줄들) {
    if (x?.종류 !== '예측' || !Array.isArray(x.고름) || !x.고름.length) continue;
    const 고름 = 짝(x);
    if (!고름) continue;
    const 누가 = String(x.누가 || '모름');
    표[누가] ??= { 견줌: 0, 맞음: 0 };
    표[누가].견줌++;
    if (고름.has(String(x.고름[0]))) 표[누가].맞음++;
  }
  for (const v of Object.values(표)) v.일치율 = 비율(v.맞음, v.견줌);
  return 표;
}

function 결과찾기(뿌리) {
  const 찾음 = [];
  const 걷기 = (폴더, 깊이) => {
    if (깊이 > 8) return;
    let 목록;
    try { 목록 = fs.readdirSync(폴더, { withFileTypes: true }); } catch { return; }
    for (const d of 목록) {
      if (!d.isDirectory() || 건너뛸폴더.has(d.name)) continue;
      const 안 = path.join(폴더, d.name);
      if (d.name === '검수') {
        let 관문들 = [];
        try { 관문들 = fs.readdirSync(안, { withFileTypes: true }); } catch { /* 못 읽으면 넘어간다 */ }
        for (const g of 관문들) {
          const 파일 = path.join(안, g.name, '결과.json');
          if (g.isDirectory() && 관문꼴.test(g.name) && fs.existsSync(파일)) 찾음.push(파일);
        }
        continue;
      }
      걷기(안, 깊이 + 1);
    }
  };
  걷기(뿌리, 0);
  return 찾음.sort();
}

function jsonl읽기(파일) {
  return fs.readFileSync(파일, 'utf8').split(/\r?\n/).filter(x => x.trim()).map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
}

function 본보기읽기(자리) {
  if (!자리) return { 판정: [], 고르심: [] };
  const 판정 = [], 고르심 = [];
  const 파일들 = fs.statSync(자리).isDirectory()
    ? ['판정.jsonl', '고르심기록.jsonl'].map(x => path.join(자리, x)).filter(x => fs.existsSync(x)) : [자리];
  for (const f of 파일들) {
    for (const x of jsonl읽기(f)) (x.종류 ? 고르심 : 판정).push(x);
  }
  return { 판정, 고르심 };
}

// 순수 함수에 가까운 입구: 폴더를 훑어 analyzeReviewResults로 잰다. 못 읽는 결과.json은 「못읽음」에 세고 넘어간다.
export function analyzeGateDir(뿌리, { 비슷함 = 0.35, 본보기 = '' } = {}) {
  const 파일들 = fs.existsSync(뿌리) ? 결과찾기(뿌리) : [];
  const 결과들 = [], 못읽음 = [];
  for (const f of 파일들) {
    try { 결과들.push({ 경로: path.relative(뿌리, f).split(path.sep).join('/'), 내용: JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')) }); } catch { 못읽음.push(maskPath(path.relative(뿌리, f))); }
  }
  const 본 = 본보기읽기(본보기);
  return { 뿌리: maskPath(뿌리), ...analyzeReviewResults(결과들, { 비슷함, ...본 }), 못읽음 };
}

const 퍼센트 = v => (v == null ? '—' : `${Math.round(v * 1000) / 10}%`);

export function 보고글(r) {
  const 넷째 = r.넷째이후추가발견율 == null
    ? (r.순번기록결과수 ? '— (유효 P0·P1 0건)' : '— (투입 순번 미기록)')
    : `${r.넷째이후추가발견}/${r.순번높은묶음} (${퍼센트(r.넷째이후추가발견율)}${r.순번기록결과수 < r.결과수 ? ` · 순번 기록 결과 ${r.순번기록결과수}/${r.결과수}` : ''})`;
  const 줄 = [`[관문 효율] ${r.뿌리} · 결과 ${r.결과수}건 · 지적 ${r.지적} · 중복률 ${퍼센트(r.중복률)} · 4번 이후 추가 발견 ${넷째}`];
  if (!r.결과수) 줄.push('  찾은 <편>/검수/(굽기전|마감)_*/결과.json이 없습니다(0건).');
  if (r.결과수 && !r.순번별.length) 줄.push('', '순번별 표 — 투입 순번 미기록(결과.json에 「검수자」 목록이나 지적 「순번」을 적으면 잰다).');
  if (r.순번별.length) {
    줄.push('', '순번  지적  유효P0·P1  고유  고유비율  반박기각률  지적기각률');
    for (const k of r.순번별) 줄.push(`${String(k.순번).padStart(3)}  ${String(k.지적).padStart(4)}  ${String(k.유효P0P1).padStart(9)}  ${String(k.고유유효P0P1).padStart(4)}  ${퍼센트(k.고유비율).padStart(8)}  ${퍼센트(k.반박기각률).padStart(10)}  ${퍼센트(k.지적기각률).padStart(10)}`);
  }
  if (r.검수자별.length) {
    줄.push('', '검수자(고유 유효 P0·P1 많은 차례)');
    for (const k of r.검수자별.slice(0, 20)) {
      줄.push(`  ${maskPath(k.이름).slice(0, 40)}  지적 ${k.지적} · 유효 P0·P1 ${k.유효P0P1} · 고유 ${k.고유유효P0P1} · 유지 ${k.유지P0P1} · 반박 ${k.반박받음}(기각률 ${퍼센트(k.반박기각률)})${k.유호님일치 ? ` · 유호님 일치 ${k.유호님일치.맞음}/${k.유호님일치.견줌}` : ''}`);
    }
  }
  if (r.예측일치) {
    줄.push('', '고르심 예측 일치(누가 · 맞음/견줌)');
    for (const [누가, v] of Object.entries(r.예측일치)) 줄.push(`  ${누가}  ${v.맞음}/${v.견줌} (${퍼센트(v.일치율)})`);
  }
  if (r.못읽음?.length) 줄.push('', `못 읽은 결과 ${r.못읽음.length}건: ${r.못읽음.slice(0, 5).join(', ')}`);
  if (r.결과수 && r.정예화진단) {
    const d = r.정예화진단;
    줄.push('', '관점군별(정예화 비교)', '관점군  결과수  지적  유효P0·P1  고유  고유비율  반박기각률  지적기각률');
    for (const k of r.관점군별) 줄.push([k.이름, k.결과수, k.지적, k.유효P0P1, k.고유유효P0P1,
      퍼센트(k.고유비율), 퍼센트(k.반박기각률), 퍼센트(k.지적기각률)].join('  '));
    줄.push(`정예화 진단  순번 기록 ${d.순번기록표본}/${d.권장최소표본}건  넷째 이후 추가 발견율 ${퍼센트(d.넷째이후추가발견율)}  ${d.권고}`);
  }
  return 줄.join('\n');
}

export function main(argv) {
  let 값;
  try {
    ({ values: 값 } = parseArgs({ args: argv, options: { 뿌리: { type: 'string' }, 본보기: { type: 'string' }, 비슷함: { type: 'string' }, json: { type: 'boolean' } } }));
    if (값.비슷함 !== undefined && !(Number(값.비슷함) > 0 && Number(값.비슷함) <= 1)) throw Error();
  } catch {
    console.error('사용: node tools/관문효율분석.mjs [--뿌리 <폴더>] [--본보기 <판정.jsonl|고르심기록.jsonl|폴더>] [--비슷함 0.35] [--json]'); return 2;
  }
  const 저장소 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const 뿌리 = path.resolve(값.뿌리 || path.join(저장소, 'docs', '마케팅'));
  try {
    if (값.본보기 && !fs.existsSync(값.본보기)) throw Error(`본보기 자리가 없습니다: ${maskPath(값.본보기)}`);
    const r = analyzeGateDir(뿌리, { 비슷함: 값.비슷함 ? Number(값.비슷함) : 0.35, 본보기: 값.본보기 || '' });
    console.log(값.json ? maskPath(JSON.stringify(r, null, 2)) : 보고글(r));
    return 0;
  } catch (e) { console.error(`관문 효율을 재지 못했습니다. ${maskPath(e.message)}`); return 1; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
