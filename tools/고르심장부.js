#!/usr/bin/env node
'use strict';
/* 고르심 장부 — 후보를 유호님께 보이기 전에 심사(눈)의 고름을 먼저 적어 두고, 유호님 고르심과 견준다(2026-11-11).
 *
 * 왜: 유호님 「결국 고퀄리티 영상은 내 미감을 제대로 학습하고 같이 발전시켜야 최종 완성」(11-11). 심사가 유호님 판정을 맞히는지는
 *   11-08 눈가림 한 번(기각 8장 · 채택 4장 — tools/lib/맹검눈_적중.json)으로만 쟀고, 고르실 때마다 쌓이는 기록은 없었다.
 *   맞히는 비율이 단계 · 장르마다 쌓여야 「이 자리는 표본만 보셔도 된다」를 숫자로 말할 수 있다(하루 10편 목표의 문턱).
 *
 *   node tools/고르심장부.js 예측 --묶음 <id> --편 "<편>" --단계 <기획|콘티|이미지|영상|글자|소리|모델|화면|기타> [--장르 "<장르>"]
 *        --후보 "<이름>=<중립 설명>" --후보 … --누가 <카본|gpt|opus|fable|claude|…> (--고름 <이름>[,<이름>] | --고름 없음)
 *        [--순위 <이름>,<이름>,…] [--까닭 "…"] [--근거 <경로 · 링크>]
 *     · --맹검 <견줌.json 또는 광고 맹검의 결과.json>을 주면 눈과 고름과 순위를 거기서 읽는다. 후보는 도구에 그림을 준 차례로 적는다.
 *   node tools/고르심장부.js 고르심 --묶음 <id> (--고름 <이름>[,<이름>] | --고름 없음) --말씀 "<유호님 말씀 그대로>"
 *        [--그림 "<후보 이름>=<그림이나 영상>" …] [--갈래 <화면|발표물|표지|컷|편>]
 *     · --그림을 주면 고르신 판과 돌려보내신 판이 다음 견줌(tools/미학맹검.js --견줌만)의 본보기로 저장소 밖에 담긴다. 한 장이라도 고르셨을 때만 쓴다.
 *   node tools/고르심장부.js 집계 [--누가 <눈>] [--단계 <단계>] [--장르 <장르>] [--json]
 *   node tools/고르심장부.js 목록                 고르심을 기다리는 묶음
 *   node tools/고르심장부.js 닫기 --묶음 <id> --까닭 "<…>" [--근거 <경로 · 커밋>]
 *        고르심 없이 지나간 묶음(편이 제출 · 게시 · 폐기됐거나 뒤 판 묶음이 이었다)을 목록에서 뺀다. 집계에는 넣지 않는다.
 *        유호님이 실제로 고르신 근거가 있으면 닫지 말고 「고르심」에 그 말씀을 적는다.
 *
 * 규칙:
 *   · 예측은 보이기 전에 적는다. 그 묶음에 고르심이 이미 있으면 예측을 받지 않는다 — --뒤늦게를 붙이면 적되 집계에서 뺀다.
 *   · 「없음」은 「이 가운데 고를 것이 없다 — 다시」다. 유호님이 모두 물리셨으면 고르심도 「없음」으로 적는다.
 *   · 맞힘 = 그 눈의 첫째 고름이 유호님 고르심 안에 있다(둘 다 「없음」이면 맞힘). 한 묶음에 같은 눈의 예측이 여럿이면 고르심 전 마지막 것.
 *     유호님이 뒤에 고르심을 바꾸시면 마지막 고르심으로 견주되, 예측은 첫 고르심보다 먼저 적힌 것만 센다.
 *   · 후보 설명은 판정이 드러나지 않게 쓴다(「새 판」 「고친」 「옛」 금지). 그림 · 영상 파일은 장부에 넣지 않는다(이름 · 경로만).
 * 장부: docs/_ops/고르심기록.jsonl — 한 줄에 사건 하나, 덧붙이기만 한다. 공용 작업본에서는 쓴 뒤 그 파일만 바로 올린다(tools/lib/장부올리기.js).
 * 끝 코드: 0 됨 · 1 받지 않음(빠진 칸 · 없는 후보 이름 · 고르심 뒤의 예측).
 * 시험: node --test tests/고르심장부.test.js
 */
const fs = require('node:fs');
const path = require('node:path');

const 뿌리 = path.resolve(__dirname, '..');
const 기본장부 = path.join(뿌리, 'docs', '_ops', '고르심기록.jsonl');
const 단계들 = ['기획', '콘티', '이미지', '영상', '글자', '소리', '모델', '화면', '기타'];
const 없음말 = new Set(['없음', '모두기각', '다시']);

class 받지않음 extends Error {}

// ── 장부 잠금(12-05 교차 검수 GA1 · telegram-preview-impl-r2 GA6) ──────────────
// PC 「고르심」과 텔레그램 「고르심멱등」이 같은 장부를 읽고-판정하고-덧붙이는 사이에 끼어들지 못하게 장부 옆 <장부>.lock.sqlite에
// node:sqlite BEGIN IMMEDIATE(OS 파일 잠금)를 잡는다. 프로세스가 끝나거나 죽으면 커널이 바로 거두므로 낡은 잠금 회수가 없다.
const { OS잠금 } = require('./lib/OS잠금.js');
const 장부잠금기다림ms = 5_000;
const 잡은장부 = new Set();   // 같은 프로세스 안의 겹쳐 부르기(고르심멱등 → 고르심)는 다시 잡지 않는다(자기 교착 방지)
/** 있는 가장 가까운 상위까지 realpath를 적용한다(없는 꼬리는 그대로 잇는다) — 장부를 가리키는 심볼릭 링크 · 정션 별칭도 같은 실제 경로가 된다 */
function 실경로(p) {
  let 머리 = path.resolve(p); const 꼬리 = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(머리), ...꼬리); } catch { /* 없으면 위로 */ }
    const 위 = path.dirname(머리);
    if (위 === 머리) return path.resolve(p);
    꼬리.unshift(path.basename(머리)); 머리 = 위;
  }
}
// 잠금 DB는 장부의 실제 경로 옆에 둔다 — 별칭으로 접근해도 같은 잠금을 쓰게(GB4)
const 장부잠금경로 = (장부) => `${실경로(장부)}.lock.sqlite`;

/** 남은ms(없으면 5초, 많아도 5초)만큼 기다려 장부 잠금을 잡는다 — 못 잡으면 받지않음 */
function 장부잠그기(장부, { 남은ms } = {}) {
  const 기다림ms = Math.max(0, Math.min(Number(남은ms ?? 장부잠금기다림ms) || 0, 장부잠금기다림ms));
  const 잠금 = OS잠금(장부잠금경로(장부), { 기다림ms });
  if (잠금.busy) throw new 받지않음(`장부 잠금(${path.basename(장부잠금경로(장부))})을 ${(기다림ms / 1000).toFixed(1)}초 안에 잡지 못했다 — 다른 기록이 끝난 뒤 다시`);
  return 잠금;
}

/** 장부 읽기 → 판정 → 덧붙이기를 장부 잠금 안에서 한 번에 한다 */
function 잠근채(장부, 일, 잠금옵션 = {}) {
  const 열쇠 = 실경로(장부).toLowerCase();
  if (잡은장부.has(열쇠)) return 일();
  const 잠금 = 장부잠그기(장부, 잠금옵션);
  잡은장부.add(열쇠);
  try { return 일(); } finally { 잡은장부.delete(열쇠); 잠금.풀기(); }
}

function 인자(argv) {
  const o = { 명령: argv[0] || '', 후보: [], 그림: [], 뒤늦게: false, json: false };
  const 값있는 = ['묶음', '편', '단계', '장르', '누가', '고름', '순위', '까닭', '근거', '맹검', '말씀', '장부', '때', '갈래'];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--뒤늦게') { o.뒤늦게 = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    const 이름 = a.startsWith('--') ? a.slice(2) : null;
    if (!['후보', '그림'].includes(이름) && !값있는.includes(이름)) throw new 받지않음(`모르는 선택: ${a}`);
    const v = argv[++i];
    if (v === undefined || (v.startsWith('--') && v !== '--')) throw new 받지않음(`${a} 뒤에 값이 없다`);
    if (Array.isArray(o[이름])) o[이름].push(v); else o[이름] = v;
  }
  return o;
}

function 읽기(장부) {
  if (!fs.existsSync(장부)) return [];
  return fs.readFileSync(장부, 'utf8').split(/\r?\n/).map((줄, i) => {
    if (!줄.trim()) return null;
    try { return JSON.parse(줄); } catch (e) { throw new Error(`${path.basename(장부)} ${i + 1}번째 줄이 JSON이 아니다: ${e.message}`); }
  }).filter(Boolean);
}

function 덧붙이기(장부, 사건) {
  fs.mkdirSync(path.dirname(장부), { recursive: true });
  const 앞 = fs.existsSync(장부) ? fs.readFileSync(장부, 'utf8') : '';
  fs.appendFileSync(장부, `${앞 && !앞.endsWith('\n') ? '\n' : ''}${JSON.stringify(사건)}\n`, 'utf8');
}

const 쉼표 = (글) => String(글 || '').split(',').map((x) => x.trim()).filter(Boolean);

/** 사건들 → Map(묶음 id → {편, 단계, 장르, 후보: [{이름, 설명}], 예측: […], 고르심: […]}) — 적힌 차례 그대로 */
function 묶음들(사건들) {
  const 모음 = new Map();
  for (const e of 사건들) {
    if (!e || typeof e.묶음 !== 'string') continue;
    const m = 모음.get(e.묶음) || { 묶음: e.묶음, 편: '', 단계: '', 장르: '', 후보: [], 예측: [], 고르심: [] };
    for (const k of ['편', '단계', '장르']) if (!m[k] && e[k]) m[k] = e[k];
    if (!m.후보.length && Array.isArray(e.후보)) m.후보 = e.후보;
    if (e.종류 === '예측') m.예측.push(e); else if (e.종류 === '고르심') m.고르심.push(e); else if (e.종류 === '닫음') m.닫음 = e;
    모음.set(e.묶음, m);
  }
  return 모음;
}

function 고름풀기(글, 이름들, 무엇) {
  if (글 === undefined) throw new 받지않음(`--${무엇}이 없다(고를 것이 없으면 「없음」)`);
  // 배열은 라이브러리 호출(tools/시안승인.js)용 — 후보 이름에 쉼표가 섞여도 쪼개지 않고 이름 그대로 대조한다.
  // 빈 배열은 후보 이름에 「없음」이 있어도 언제나 선택 없음(반려)이다(final2 GC5)
  if (Array.isArray(글) && 글.length === 0) return [];
  if (!Array.isArray(글) && 없음말.has(String(글).trim())) return [];
  if (Array.isArray(글) && 글.length === 1 && 없음말.has(String(글[0]).trim()) && !이름들.includes(String(글[0]).trim())) return [];
  const 고름 = Array.isArray(글) ? 글.map((x) => String(x).trim()).filter(Boolean) : 쉼표(글);
  if (!고름.length) throw new 받지않음(`--${무엇}이 비었다(고를 것이 없으면 「없음」)`);
  const 모름 = 고름.filter((x) => !이름들.includes(x));
  if (모름.length) throw new 받지않음(`후보에 없는 이름: ${모름.join(', ')} — 후보는 ${이름들.join(', ')}`);
  return [...new Set(고름)];
}

/** 견줌.json(시안 차례 = 후보 차례)이나 광고 맹검의 결과.json(화면 번호 순 = 후보 차례) → {누가, 고름, 순위, 까닭} */
function 맹검읽기(파일, 이름들) {
  const 결과 = JSON.parse(fs.readFileSync(파일, 'utf8'));
  if (Array.isArray(결과.시안)) {
    if (결과.시안.length !== 이름들.length) throw new 받지않음(`견줌 결과의 시안 ${결과.시안.length}장과 후보 ${이름들.length}개의 수가 다르다`);
    const 줄 = 결과.시안.map((s, i) => ({ ...s, 이름: 이름들[i] })).sort((a, b) => b.이긴수 - a.이긴수);
    const 고름 = 줄[0].자리 === '아래' ? [] : [줄[0].이름];
    return { 누가: 결과.눈, 고름, 순위: 줄.map((s) => s.이름), 까닭: 고름.length ? `견줌에서 가장 많이 이겼다(${줄[0].자리})` : '견줌에서 모두 돌려보내신 판보다 아래에 섰다' };
  }
  const 번호들 = (결과.화면 || []).map((h) => String(h.번호)).sort();
  if (번호들.length !== 이름들.length) throw new 받지않음(`맹검 결과의 화면 ${번호들.length}장과 후보 ${이름들.length}개의 수가 다르다 — 후보 순서를 맹검에 넘긴 그림 순서와 맞춘다`);
  const 이름of = new Map(번호들.map((n, i) => [n, 이름들[i]]));
  const 낱장 = (결과.낱장 || []).filter((x) => 이름of.has(String(x.번호)));
  if (낱장.length !== 이름들.length) throw new 받지않음(`맹검 결과에 판정이 없는 화면이 있다(${낱장.length}/${이름들.length}) — 답을 못 받은 맹검으로는 예측을 적지 않는다`);
  const 순위 = [...낱장].sort((a, b) => (Number(b.점수) || 0) - (Number(a.점수) || 0)).map((x) => 이름of.get(String(x.번호)));
  const 살아남은 = 낱장.filter((x) => x.판정 !== '기각').sort((a, b) => (Number(b.점수) || 0) - (Number(a.점수) || 0));
  let 고름 = 살아남은.length ? [이름of.get(String(살아남은[0].번호))] : [];
  let 까닭 = 살아남은.length ? `맹검 점수 ${살아남은[0].점수}(${살아남은[0].판정})` : '맹검이 모두 기각';
  const 쌍 = 이름들.length === 2 ? (결과.쌍 || []).find((p) => String(p.쌍).split('-').map((n) => n.trim()).sort().join('-') === 번호들.join('-')) : null;
  if (쌍 && 이름of.has(String(쌍.고름)) && 살아남은.length) { 고름 = [이름of.get(String(쌍.고름))]; 까닭 = `맹검 쌍 고름 — ${쌍.까닭 || ''}`.trim(); }
  return { 누가: String(결과.눈 || '아르곤'), 고름, 순위, 까닭 };
}

function 예측(o, 장부, 잠금옵션) {
  if (!o.묶음) throw new 받지않음('--묶음이 없다');
  return 잠근채(장부, () => 예측안(o, 장부), 잠금옵션);
}

// 새 묶음에서 의미가 하나로 정해진 한글 후보 또는 A/B/C와 정확한 설명만 연결한다.
// 설명에 다른 말이 섞인 때, 빠진 선택지나 중복이 있는 때는 원자료 그대로 둔다.
const 선택지표 = new Map([
  ['소리', new Map([['대화','dialogue'],['내레이션','narration'],['무음','silent']])],
  ['이미지', new Map([['일러스트','illustration'],['사진','photo']])],
  ['글자', new Map([['자막','caption'],['제목','headline']])],
]);
function 후보읽기(x) {
  const i = x.indexOf('=');
  return i < 0 ? { 이름: x.trim(), 설명: '' } : { 이름: x.slice(0, i).trim(), 설명: x.slice(i + 1).trim() };
}

// 표준 메뉴 이외의 후보나 설명은 판단모델로 보내지 않는다. 추천은 표준 토큰으로 돌려준다.
async function 고유추천({ 단계, 후보, env = process.env, nowMs } = {}) {
  try {
    const 표 = 선택지표.get(단계);
    if (!표 || !Array.isArray(후보) || 후보.length !== 표.size) return null;
    const choices = [...표.values()];
    if (!choices.every(c => 후보.includes(c)) &&
        !표준선택지(단계, 후보.map(c => typeof c === 'string' ? 후보읽기(c) : c))) return null;
    const slug = require('./lib/고유학습포집.js').signatureSlug(단계);
    const 답 = await require('./lib/판단모델연결.js').tryDecideChoice({
      provider: 'synk-sovereign', dataClass: 'public_non_pii', sovereignState: { task: 'taste.goreusim.' + slug },
      choices, question: '고르심 기본 추천', env, nowMs,
    });
    return 답?.ok && choices.includes(답.choice) ? 답.choice : null;
  } catch { return null; }
}

function 표준선택지(단계, 후보) {
  const 표 = 선택지표.get(단계);
  if (!표 || 후보.length !== 표.size) return null;
  const 기호 = 후보.every(c => (표.size === 2 ? /^[AB]$/ : /^[ABC]$/).test(c.이름));
  const 짝 = 후보.map(c => [c.이름, 표.get(기호 ? c.설명 : c.이름)]);
  if (!기호 && 후보.some(c => c.설명 && c.설명 !== c.이름)) return null;
  if (짝.some(([,v]) => !v) || new Set(짝.map(([,v]) => v)).size !== 표.size) return null;
  const 변환 = new Map(짝);
  return 변환.size === 표.size ? 변환 : null;
}

function 예측안(o, 장부) {
  const 사건들 = 읽기(장부); const 지금 = 묶음들(사건들).get(o.묶음);
  let 후보 = o.후보.map(후보읽기);
  if (후보.some((c) => !c.이름) || new Set(후보.map((c) => c.이름)).size !== 후보.length) throw new 받지않음('--후보의 이름이 비었거나 겹친다');
  if (지금 && 지금.후보.length) {
    if (후보.length && JSON.stringify(후보.map((c) => c.이름)) !== JSON.stringify(지금.후보.map((c) => c.이름))) throw new 받지않음(`이 묶음의 후보는 이미 ${지금.후보.map((c) => c.이름).join(', ')}로 적혀 있다 — 후보가 바뀌었으면 새 묶음 id로 적는다`);
    후보 = 지금.후보;
  }
  if (후보.length < 1) throw new 받지않음('--후보가 없다(묶음의 첫 예측에는 후보를 모두 적는다)');
  const 편 = o.편 || (지금 && 지금.편); const 단계 = o.단계 || (지금 && 지금.단계); const 장르 = o.장르 || (지금 && 지금.장르) || '';
  if (!편) throw new 받지않음('--편이 없다');
  if (!단계들.includes(단계)) throw new 받지않음(`--단계는 ${단계들.join(' · ')} 가운데 하나다`);
  if (지금 && 지금.고르심.length && !o.뒤늦게) throw new 받지않음(`묶음 ${o.묶음}에는 고르심이 이미 적혀 있다 — 예측은 보이기 전에 적는다(그래도 남기려면 --뒤늦게, 집계에서는 빠진다)`);
  const 이름들 = 후보.map((c) => c.이름);
  const 맹검 = o.맹검 ? 맹검읽기(o.맹검, 이름들) : null;
  const 누가 = o.누가 || (맹검 && 맹검.누가);
  if (!누가) throw new 받지않음('--누가가 없다(카본 · gpt · opus · fable · claude …)');
  const 고름 = o.고름 !== undefined ? 고름풀기(o.고름, 이름들, '고름') : 맹검 ? 맹검.고름 : 고름풀기(undefined, 이름들, '고름');
  const 순위 = o.순위 ? 고름풀기(o.순위, 이름들, '순위') : 맹검 ? 맹검.순위 : [];
  // 기존 묶음은 재시도하더라도 최초 식별자를 그대로 유지한다.
  if (!지금?.후보.length && 표준선택지(단계, 후보)) 후보 = 후보.map(c => ({ ...c, 표준판: 1 }));
  const 사건 = { 때: o.때 || new Date().toISOString(), 묶음: o.묶음, 종류: '예측', 편, 단계, ...(장르 ? { 장르 } : {}), 후보, 누가, 고름, ...(순위.length ? { 순위 } : {}),
    ...(o.까닭 || (맹검 && 맹검.까닭) ? { 까닭: o.까닭 || 맹검.까닭 } : {}), ...(o.근거 || o.맹검 ? { 근거: o.근거 || o.맹검 } : {}), ...(o.뒤늦게 ? { 뒤늦게: true } : {}) };
  덧붙이기(장부, 사건);
  return `예측 적음 — ${o.묶음} · ${누가} → ${고름.length ? 고름.join(', ') : '없음'}${o.뒤늦게 ? '(뒤늦게 — 집계에서 뺀다)' : ''}`;
}

function 고르심(o, 장부, 참고사건, 잠금옵션) {
  if (!o.묶음) throw new 받지않음('--묶음이 없다');
  return 잠근채(장부, () => 고르심안(o, 장부, 참고사건), 잠금옵션);
}

/** 참고사건(origin 판 장부 사건)을 주면 작업본에 예측이 아직 없어도 그 판의 후보로 대조한다(이미 origin에 있는 예측을 되살려 겹치지 않게) */
function 고르심안(o, 장부, 참고사건) {
  let 지금 = 묶음들(읽기(장부)).get(o.묶음);
  if ((!지금 || !지금.후보.length) && Array.isArray(참고사건)) 지금 = 묶음들(참고사건).get(o.묶음) || 지금;
  if (!지금 || !지금.후보.length) throw new 받지않음(`묶음 ${o.묶음}이 장부에 없다 — 보이기 전에 예측부터 적는다(예측 없이 보여 드렸으면 그 묶음은 적지 않는다)`);
  if (!o.말씀 || !o.말씀.trim()) throw new 받지않음('--말씀이 없다(유호님 말씀을 그대로 적는다)');
  const 고름 = 고름풀기(o.고름, 지금.후보.map((c) => c.이름), '고름');
  const 사건 = { 때: o.때 || new Date().toISOString(), 묶음: o.묶음, 종류: '고르심', 고름, 말씀: o.말씀.trim(), ...(o.출처id ? { 출처id: String(o.출처id) } : {}) };
  덧붙이기(장부, 사건);
  취향포집(o, 지금, 사건);
  const 줄 = 맞힘표(묶음들([...(Array.isArray(참고사건) ? 참고사건 : []), ...읽기(장부)]).get(o.묶음)).map((x) => `${x.누가} ${x.맞힘 ? '맞힘' : '빗나감'}(${x.예측.length ? x.예측.join(', ') : '없음'})`);
  return `고르심 적음 — ${o.묶음} → ${고름.length ? 고름.join(', ') : '없음'} · ${줄.join(' · ') || '센 예측 없음'}`;
}

const 단계갈래 = { 화면: '화면', 영상: '편', 이미지: '컷', 콘티: '컷', 모델: '컷', 글자: '컷' };

/** 고르신 판과 돌려보내신 판의 그림을 다음 견줌의 본보기로 담는다. 고르심은 이미 적혔으므로 담지 못해도 한 줄로 알리기만 한다 */
function 본보기담기(o, 장부) {
  try {
    const m = 묶음들(읽기(장부)).get(o.묶음), 고름 = m.고르심.at(-1).고름;
    if (!고름.length) return '본보기로 담지 않았다. 고르신 판이 없는 묶음이다.';
    const 그림들 = Object.fromEntries(o.그림.map(후보읽기).map((c) => [고름풀기([c.이름], m.후보.map((x) => x.이름), '그림')[0], c.설명]));
    const 갈래 = o.갈래 || 단계갈래[m.단계];
    if (!갈래) return `본보기로 담지 못했다. 단계 「${m.단계}」는 --갈래를 함께 준다.`;
    return `본보기로 담았다. ${갈래} 갈래에 ${require('./lib/견줌.js').담기({ 갈래, 묶음: o.묶음, 고름, 그림들 }).length}장`;
  } catch (e) { return `본보기로 담지 못했다. ${e.message}`; }
}

/** 고유 엔진 학습 스풀(2026-12-12 트랙 4) — 직전 AI 예측과 유호님 고르심의 차이를 남긴다. 실패해도 고르심 기록에는 영향이 없다(Fail-Open) */
function 취향포집(o, 지금, 사건) {
  try {
    const 예측 = 지금.예측.at(-1);
    const 표 = 지금.후보.every(c => c.표준판 === 1) && 표준선택지(지금.단계, 지금.후보);
    const 값들 = [...사건.고름, ...(예측?.고름 || []), ...(예측?.순위 || [])];
    const 적용 = 표 && 값들.every(x => 표.has(x));
    const 변환 = 목록 => 적용 ? 목록.map(x => 표.get(x)) : 목록;
    const 후보 = 변환(지금.후보.map(c => c.이름));
    const 선택 = 변환(사건.고름);
    require('./lib/고유학습포집.js').captureTasteDiff({
      source: 'goreusim', businessUnit: 'CONTENTS', taskSignature: `taste.goreusim.${지금.단계 || '기타'}`,
      stateSnapshot: { 묶음: o.묶음, 편: 지금.편 || '', 단계: 지금.단계 || '', 장르: 지금.장르 || '', 후보: 후보 },
      aiDraftPayload: 예측 ? { 누가: 예측.누가, 고름: 변환(예측.고름 || []), 순위: 변환(예측.순위 || []), 까닭: 예측.까닭 ?? null } : { 누가: null, 고름: [], 순위: [], 까닭: null },
      humanFinalPayload: { 고름: 선택, 말씀: 사건.말씀 },
      rejectedAlternatives: 후보.filter((이름) => !선택.includes(이름)),
      // 결정 당시 실제 후보 이름 — 고른 안과 탈락안을 합친 순수 식별자(응답 객체는 섞지 않는다)
      candidateActions: [...new Set([...선택, ...후보])],
      tags: [지금.단계, 지금.장르].filter(Boolean),
      seed: `goreusim:${o.묶음}:${사건.때}`,
    });
  } catch { /* Fail-Open */ }
}

/** 예측 사건 원본 배열을 대상 장부에 건별로 되살린다 — (때, 누가, Boolean(뒤늦게), 고름, 까닭)이 같은 예측이 장부에 없을 때만 필드 그대로 덧붙인다.
 *  참고사건(origin 판 장부 사건)에 이미 있는 예측도 되살리지 않는다(같은 줄이 두 경로로 origin에 들어가지 않게 — 교차 검수 CA3). → 덧붙인 수 */
function 예측사건복원(사건들, 장부, 참고사건, 잠금옵션) {
  return 잠근채(장부, () => 예측사건복원안(사건들, 장부, 참고사건), 잠금옵션);
}

function 예측사건복원안(사건들, 장부, 참고사건) {
  // 고름 · 까닭까지 본다 — 같은 --때로 남긴 별개 정정 예측이 같은 사건으로 씹히지 않게(GB3)
  // 순위도 본다 — 고름 · 까닭이 같고 순위만 다른 정정 예측도 별개로 되살리게(final2 GC11)
  const 열쇠 = (e) => JSON.stringify([e.묶음, String(e.때), String(e.누가), Boolean(e.뒤늦게), e.고름 || [], e.까닭 ?? null, e.순위 || []]);
  const 있음 = new Set([...읽기(장부), ...(Array.isArray(참고사건) ? 참고사건 : [])].filter((e) => e && e.종류 === '예측').map(열쇠));
  const 처음있음 = new Set(있음);
  // 같은 (묶음, 누가, 뒤늦게)의 예측은 원천 배열 차례가 곧 정정 차례다. 원천에서 e보다 뒤에 적힌 같은 눈의 예측(때 ≥ e.때)이
  // 이미 대상 · 참고에 있으면 e는 그보다 앞선 옛 예측이다 — 뒤에 덧붙이면 맞힘표가 같은 때의 마지막 줄로 옛 예측을 고르므로 되살리지 않는다(GA4)
  const 눈열쇠 = (e) => JSON.stringify([e.묶음, String(e.누가), Boolean(e.뒤늦게)]);
  const 원천 = (사건들 || []).filter((e) => e && e.종류 === '예측' && typeof e.묶음 === 'string');
  let 덧붙임 = 0;
  for (let i = 0; i < 원천.length; i++) {
    const e = 원천[i];
    const k = 열쇠(e);
    if (있음.has(k)) continue;
    const 뒤정정있음 = 원천.slice(i + 1).some((후) => 눈열쇠(후) === 눈열쇠(e) && String(후.때) >= String(e.때) && 열쇠(후) !== k && 처음있음.has(열쇠(후)));
    if (뒤정정있음) continue;
    덧붙이기(장부, e);
    있음.add(k);
    덧붙임++;
  }
  return 덧붙임;
}

/** 같은 (묶음, 출처id)가 이미 있으면 「중복」, 묶음에 고르심 · 닫음이 이미 있으면 「이미결정」(덮어쓰지 않는다), 아니면 1회 적고 「기록」.
 *  o.복원예측(예측 사건 배열)을 주면 아직 미결정일 때만 같은 잠금 안에서 먼저 되살린다 — 그 사이 PC가 끝낸 묶음에 옛 예측이 붙지 않게(final2 GC6) */
function 고르심멱등(o, 장부, 참고사건, 잠금옵션) {
  if (!o || !o.묶음) throw new 받지않음('--묶음이 없다');
  if (!o.출처id) throw new 받지않음('출처id가 없다(멱등 기록에는 출처id가 꼭 있어야 한다)');
  // 읽기 · 판정 · 덧붙이기를 한 잠금 안에서 — PC 고르심이 그 사이에 끼면 이 판정은 「이미결정」이 된다(GA1)
  return 잠근채(장부, () => {
    const 지금 = 묶음들(읽기(장부)).get(o.묶음);
    if (지금 && 지금.고르심.some((e) => e.출처id === o.출처id)) return { 상태: '중복' };
    if (지금 && (지금.고르심.length || 지금.닫음)) return { 상태: '이미결정' };
    if (Array.isArray(o.복원예측) && o.복원예측.length) 예측사건복원안(o.복원예측, 장부, 참고사건);
    return { 상태: '기록', 글: 고르심안(o, 장부, 참고사건) };
  }, 잠금옵션);
}

/** 고르심 없이 지나간 묶음(편이 제출 · 게시 · 폐기됐거나 뒤 판 묶음이 같은 자리를 이었다)을 목록에서 닫는다. 집계에는 넣지 않는다. */
function 닫기(o, 장부, 잠금옵션) {
  if (!o.묶음) throw new 받지않음('--묶음이 없다');
  return 잠근채(장부, () => 닫기안(o, 장부), 잠금옵션);
}

function 닫기안(o, 장부) {
  const 지금 = 묶음들(읽기(장부)).get(o.묶음);
  if (!지금) throw new 받지않음(`묶음 ${o.묶음}이 장부에 없다`);
  if (지금.고르심.length) throw new 받지않음(`묶음 ${o.묶음}에는 고르심이 이미 적혀 있다 — 닫을 것이 없다`);
  if (!o.까닭 || !o.까닭.trim()) throw new 받지않음('--까닭이 없다(왜 다시 여쭐 일이 없는지 적는다)');
  덧붙이기(장부, { 때: o.때 || new Date().toISOString(), 묶음: o.묶음, 종류: '닫음', 까닭: o.까닭.trim(), ...(o.근거 ? { 근거: o.근거 } : {}) });
  return `닫음 — ${o.묶음}(집계에서 빠진다)`;
}

/** 한 묶음 → 눈마다 {누가, 예측: [고름], 맞힘, 둘안} — 첫 고르심보다 먼저 적힌 마지막 예측만.
 *  답은 PC 결정(출처id가 tg-로 시작하지 않는 고르심)이 하나라도 있으면 그 마지막 행이다 — fetch~push 틈에 텔레그램 행이
 *  합치기로 뒤에 붙어도 PC 결정이 이긴다(교차 검수 telegram-preview-impl-r2 GA9). PC 결정이 없으면 마지막 고르심. */
function 맞힘표(m) {
  if (!m || !m.고르심.length) return [];
  // 첫 고르심은 적힌 차례가 아니라 가장 이른 때다 — 합치기로 줄 차례가 바뀌어도 같은 기준을 쓴다(GA4)
  const 첫 = m.고르심.map((e) => String(e.때 ?? '')).reduce((a, b) => (b < a ? b : a));
  const pc = m.고르심.filter((e) => !String(e.출처id || '').startsWith('tg-'));
  const 답 = (pc.length ? pc : m.고르심).at(-1).고름 || [];
  const 눈들 = new Map();
  // 복원된 옛 예측이 장부 뒤에 붙어도 같은 눈의 더 늦은(최신) 예측을 밀어내지 않는다(GB1)
  for (const e of m.예측) {
    if (e.뒤늦게 || String(e.때) > String(첫)) continue;
    const 이전 = 눈들.get(e.누가);
    if (!이전 || String(e.때) >= String(이전.때)) 눈들.set(e.누가, e);
  }
  return [...눈들.values()].map((e) => {
    const 고름 = e.고름 || []; const 앞둘 = (e.순위 && e.순위.length ? e.순위 : 고름).slice(0, 2);
    const 맞힘 = 고름.length ? 답.includes(고름[0]) : !답.length;
    return { 누가: e.누가, 예측: 고름, 맞힘, 둘안: 맞힘 || (답.length > 0 && 고름.length > 0 && 앞둘.some((x) => 답.includes(x))) };
  });
}

function 집계(사건들, { 누가, 단계, 장르 } = {}) {
  const 줄 = new Map();
  const 넣기 = (열쇠, x) => { const v = 줄.get(열쇠) || { 묶음: 0, 맞힘: 0, 둘안: 0 }; v.묶음++; if (x.맞힘) v.맞힘++; if (x.둘안) v.둘안++; 줄.set(열쇠, v); };
  let 닫힌 = 0; let 지나감 = 0; const 기다림 = [];
  for (const m of 묶음들(사건들).values()) {
    if (단계 && m.단계 !== 단계) continue;
    if (장르 && m.장르 !== 장르) continue;
    if (!m.고르심.length) { if (m.닫음) 지나감++; else 기다림.push(m.묶음); continue; }
    닫힌++;
    for (const x of 맞힘표(m)) {
      if (누가 && x.누가 !== 누가) continue;
      넣기(`${x.누가}\t전체\t`, x); 넣기(`${x.누가}\t단계\t${m.단계}`, x);
      if (m.장르) 넣기(`${x.누가}\t장르\t${m.장르}`, x);
    }
  }
  const 표 = [...줄.entries()].map(([k, v]) => { const [눈, 갈래, 값] = k.split('\t'); return { 눈, 갈래, 값, ...v, 비율: Math.round((v.맞힘 / v.묶음) * 100) }; })
    .sort((a, b) => a.눈.localeCompare(b.눈) || ['전체', '단계', '장르'].indexOf(a.갈래) - ['전체', '단계', '장르'].indexOf(b.갈래) || b.묶음 - a.묶음);
  return { 닫힌, 지나감, 기다림, 표 };
}

function 집계글({ 닫힌, 지나감 = 0, 기다림, 표 }) {
  const 줄 = [`고르심이 적힌 묶음 ${닫힌} · 고르심을 기다리는 묶음 ${기다림.length}${지나감 ? ` · 고르심 없이 닫은 묶음 ${지나감}` : ''}`];
  if (!표.length) 줄.push('아직 견줄 예측이 없다 — 후보를 보이기 전에 「예측」부터 적는다.');
  for (const x of 표) 줄.push(`  ${x.눈} · ${x.갈래 === '전체' ? '전체' : `${x.갈래} ${x.값}`}: ${x.맞힘}/${x.묶음} 맞힘(${x.비율}%) · 앞 둘 안 ${x.둘안}/${x.묶음}`);
  if (표.some((x) => x.갈래 === '전체' && x.묶음 < 10)) 줄.push('묶음이 열 개 아래인 눈은 비율을 근거로 쓰지 않는다(표본이 작다).');
  return 줄.join('\n');
}

async function main(argv) {
  let o;
  try {
    o = 인자(argv);
    const 장부 = o.장부 ? path.resolve(o.장부) : 기본장부;
    if (o.명령 === '집계') { const r = 집계(읽기(장부), o); console.log(o.json ? JSON.stringify(r, null, 1) : 집계글(r)); return 0; }
    if (o.명령 === '목록') {
      const 열린 = [...묶음들(읽기(장부)).values()].filter((m) => !m.고르심.length && !m.닫음);
      console.log(열린.length ? 열린.map((m) => `${m.묶음} · ${m.편} · ${m.단계} · 후보 ${m.후보.map((c) => c.이름).join(', ')} · 예측 ${[...new Set(m.예측.map((e) => e.누가))].join(', ')}`).join('\n') : '고르심을 기다리는 묶음 없음');
      return 0;
    }
    if (!['예측', '고르심', '닫기'].includes(o.명령)) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].split('\n').slice(2).join('\n')); return o.명령 ? 1 : 0; }
    console.log(o.명령 === '예측' ? 예측(o, 장부) : o.명령 === '고르심' ? 고르심(o, 장부) : 닫기(o, 장부));
    if (o.명령 === '고르심' && o.그림.length) console.log(본보기담기(o, 장부));
    if (!o.장부) {   // 정본 장부에 썼을 때만 — 공용 작업본이면 그 파일만 바로 올린다(워크트리는 그 세션의 커밋에 같이 올린다)
      const { 장부올리기, 장부올리기글 } = require('./lib/장부올리기.js');
      const 글 = 장부올리기글(await 장부올리기(['docs/_ops/고르심기록.jsonl'], `chore(장부): 고르심 기록 — ${o.묶음} ${o.명령}`), '고르심 장부');
      if (글) console.log(글);
    }
    return 0;
  } catch (e) {
    if (e instanceof 받지않음) { console.error(`받지 않음: ${e.message}`); return 1; }
    throw e;
  }
}

module.exports = { 고유추천, 읽기, 묶음들, 맞힘표, 집계, 맹검읽기, 본보기담기, 단계들, 예측, 고르심, 닫기, 기본장부, 예측사건복원, 고르심멱등, 장부잠그기, 장부잠금경로, 받지않음 };
if (require.main === module) main(process.argv.slice(2)).then((코드) => { process.exitCode = 코드; }, (e) => { console.error(e); process.exitCode = 1; });
