#!/usr/bin/env node
// 판매처 공개 화면 대조(2026-12-18, 유호님 「마케팅관련 더 이어서 할거 없어? 자동화로 해야해」).
//   숨고와 크몽에 올린 대표 작업과 값이 로그인 없이 누구나 보는 화면에 기대대로 있는지 아침 점검(tools/아침점검.js)이 매일 본다.
//   심사를 기다리는 편은 공개된 것을 알림이 실제로 나간 뒤에 한 번만 기록하고, 기한이 지나도 안 보이면 알린다.
//   빠진 편, 기대에 없는 편, 옛 이름, 다른 값은 보이는 날마다 알린다. 못 읽음은 둘째 날부터, 404와 410은 그날 바로 알린다.
//   접수 창구(PULSE 의뢰서, 크몽 영상 상품)는 「여는날」 전에 열려 있거나 그날부터 닫혀 있으면 날마다 알리고, 그날 제대로 열린 것은 한 번만 싣는다(12-24).
//   여는 날 이레 앞부터는 휴가나 접수 쉬기가 그날에 끝나게 되어 있는지도 본다. 그날이 되기 전에 고칠 틈을 남긴다.
//   크몽 전자책 코드 전달과 새 문의 확인은 이 PC의 Codex 앱이 매시간 돌리는 예약이다. 꺼져 있거나 「늦음시간」 넘게 끝까지 돌지 못했으면 알리고,
//   그 예약이 앱 안에만 남긴 알림 말, 돈을 냈는데 코드가 나갔는지 확인되지 않은 주문, 보낼 자료가 바뀐 것도 알린다(12-25).
//   읽기만 하고 로그인, 브라우저, AI를 쓰지 않는다. 기대값은 docs/마케팅/판매처_공개점검.json에 있다.
//   node tools/판매처점검.mjs [--json]   지금 상태를 보인다(알림 기록은 쓰지 않는다)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
export const 기본설정파일 = path.join(여기, '..', 'docs', '마케팅', '판매처_공개점검.json');
const 하루ms = 86_400_000;
const 날꼴 = /^\d{4}-\d\d-\d\d$/;
const 접수꼴 = new Set(['의뢰서접수', '크몽접수']);
const 예약꼴 = '예약실행';
const 꼴들 = new Set(['숨고목록', '크몽목록', '크몽상품', 예약꼴, ...접수꼴]);
const 시간ms = 3_600_000;
const 맞출수있는날 = 7; // 크몽 휴가는 하루나 주 단위로만 걸려, 끝을 여는 날에 꼭 맞출 수 있는 것은 이레 앞부터다
const 열림알림날 = 7; // 여는 날부터 이만큼만 「열림」을 싣는다(기록이 지워져도 묵은 소식을 다시 싣지 않는다)
const 없어짐 = new Set(['HTTP_404', 'HTTP_410']);
const 머리 = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'accept-language': 'ko' };

export const 기본상태파일 = (env = process.env) =>
  path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', '판매처점검.json');
export const 한국날 = (ms) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const 날차 = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 하루ms);
const 날말 = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const 때말 = (ms) => { const d = new Date(ms + 9 * 시간ms); return `${날말(d.toISOString().slice(0, 10))} ${d.getUTCHours()}시 ${d.getUTCMinutes()}분`; };
const 원 = (n) => `${Number(n).toLocaleString('ko-KR')}원`;
const 만원 = (n) => (Number(n) % 10_000 === 0 ? `${Number(n) / 10_000}만원` : 원(n));
const 꺾쇠 = (이름) => `「${이름}」`;
const 자르기 = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
const 꼴오류 = (말) => Object.assign(new Error(말), { code: 'SHAPE_CHANGED' });
export const 통과알림id = (자리id) => `storefront-passed-${자리id}`;

export function 설정읽기(파일 = 기본설정파일) {
  const s = JSON.parse(fs.readFileSync(파일, 'utf8'));
  if (!Array.isArray(s?.자리) || !s.자리.length) throw 꼴오류('자리가 없다');
  const 본id = new Set();
  for (const z of s.자리) {
    const 볼곳 = z?.꼴 === 예약꼴 ? z.예약 && z.늦음시간 > 0 && z.멈추면 : /^https:\/\//.test(z?.주소 || '');
    if (!z?.id || !z.이름 || !꼴들.has(z.꼴) || !볼곳 || 본id.has(z.id)) throw 꼴오류(`자리 꼴: ${z?.id}`);
    본id.add(z.id);
    for (const p of z.편 || []) {
      if (!p?.id || !p.이름) throw 꼴오류(`편 꼴: ${z.id}`);
      if (p.심사 && !(날꼴.test(p.심사.낸날 || '') && 날꼴.test(p.심사.기한 || ''))) throw 꼴오류(`심사 날짜 꼴: ${z.id}/${p.id}`);
    }
    if (접수꼴.has(z.꼴) && !날꼴.test(z.여는날 || '')) throw 꼴오류(`여는날 꼴: ${z.id}`);
    for (const x of [...(z.있어야 || []), ...(z.없어야 || [])]) {
      if (!x?.글 || !x.뜻 || [x.부터, x.까지].some((d) => d !== undefined && !날꼴.test(d))) throw 꼴오류(`기대 글 꼴: ${z.id}`);
    }
  }
  return s;
}

// 금액은 숫자로 오는 것이 지금 꼴이고, 글자로 와도 숫자만 뽑아 맞춘다. 읽을 수 없으면 null(기대 금액이 있으면 알린다).
const 금액읽기 = (v) => {
  if (Number.isFinite(v)) return v;
  if (typeof v === 'string') { const d = v.replace(/[^0-9]/g, ''); return d ? Number(d) : null; }
  return null;
};
// 목록 꼴마다 편을 { id, 제목, 금액, 글 } 하나로 맞춘다. 글은 번호 칸이 없을 때의 번호 찾기와 옛말 찾기에만 쓴다.
export function 숨고편들(j) {
  const items = j?.response?.items;
  if (!Array.isArray(items)) throw 꼴오류('숨고 목록 꼴이 바뀌었다');
  return items.map((x) => ({ id: String(x?.id ?? ''), 제목: String(x?.title ?? ''), 금액: 금액읽기(x?.serviceAmount),
    글: `${x?.title ?? ''}\n${x?.contentText ?? ''}` }));
}
export function 크몽편들(j) {
  const items = j?.portfolios;
  if (!Array.isArray(items)) throw 꼴오류('크몽 목록 꼴이 바뀌었다');
  // 승인된 편의 꼴은 아직 본 적이 없어서(12-18에 0편) 번호 칸 이름을 여럿 본다. 번호 칸이 아예 없을 때만 편 글에서 번호를 찾는다(맞음).
  return items.map((x) => ({ id: String(x?.id ?? x?.portfolioId ?? x?.portfolio_id ?? x?.PID ?? ''),
    제목: String(x?.title ?? x?.name ?? ''), 금액: null, 글: JSON.stringify(x ?? {}) }));
}
// 손님이 지금 맡길 수 있는가. 크몽은 판매자 설정이 아니라 손님에게 가는 상품 자료를 본다: 12-23에 상품 글을 고쳐 낸 직후 휴가를 다시 걸었더니
// 설정과 프로필은 휴가인데 상품은 하루 동안 구매가 열려 있었다. 의뢰서의 queue와 full은 자리가 찬 것이라 접수는 열린 것으로 본다.
export function 열려있나(꼴, j) {
  if (꼴 === '크몽접수') {
    if (typeof j?.COMMON?.on_vacation !== 'boolean') throw 꼴오류('크몽 상품 자료 꼴이 바뀌었다');
    return !j.COMMON.on_vacation;
  }
  if (!['open', 'queue', 'full', 'paused'].includes(j?.state)) throw 꼴오류('의뢰서 접수 상태 꼴이 바뀌었다');
  return j.state !== 'paused';
}
// 닫혀 있는 창구가 저절로 열리는 날. 크몽은 휴가의 끝(「27.01.07 12:00」), 의뢰서는 다시 여는 날이고, 정해 두지 않았거나 못 읽으면 빈칸이다.
export function 저절로여는날(꼴, j) {
  if (꼴 !== '크몽접수') return 날꼴.test(j?.until || '') ? j.until : '';
  const m = /^(?:20)?(\d\d)\.(\d\d)\.(\d\d)(?!\d)/.exec(j?.COMMON?.vacation?.expired_at || '');
  return m ? `20${m[1]}-${m[2]}-${m[3]}` : '';
}
// 대화 기록에서 예약이 답을 남기고 끝난 마지막 때와, 하루 안에 남긴 알림 말을 읽는다. 앱이 적는 last_run_at은 시작한 때라 사용량 한도나
// 오류로 아무것도 못 하고 끝난 회차에도 새로 찍힌다. 알림 말은 앱 안에만 보여 12월 24일 13시에 브라우저가 멈춘 것을 아무도 몰랐다.
function 대화읽기(파일, id, 지금) {
  const fd = fs.openSync(파일, 'r');
  try {
    const 크기 = fs.fstatSync(fd).size;
    const 꼬리 = Buffer.alloc(Math.min(크기, 8 * 1024 * 1024));
    fs.readSync(fd, 꼬리, 0, 꼬리.length, 크기 - 꼬리.length);
    const r = { 지난: 0, 남긴말: [] };
    for (const 줄 of 꼬리.toString('utf8').split('\n').reverse()) {
      if (!줄.includes('"task_complete"')) continue;
      let j;
      try { j = JSON.parse(줄); } catch { continue; } // 읽기 시작한 자리에서 잘린 줄
      const 때 = Date.parse(j.timestamp), 답 = j.payload?.type === 'task_complete' && j.payload.last_agent_message?.trim();
      if (!답 || !때) continue;
      const 누구 = /<automation_id>\s*([^<\s]+)/.exec(답)?.[1];
      if (누구 && 누구 !== id) continue; // 크몽 접수 재개처럼 다른 예약이 같은 대화를 함께 쓴다
      r.지난 ||= 때;
      if (지금 - 때 > 하루ms) break;
      const 말 = /<decision>\s*NOTIFY\s*<\/decision>\s*<message>([\s\S]*?)<\/message>/.exec(답)?.[1];
      if (말) r.남긴말.push({ 때, 말: 말.replace(/\s+/g, ' ').trim() });
    }
    return { ...r, 남긴말: r.남긴말.slice(0, 3) };
  } finally { fs.closeSync(fd); }
}
// 앱은 대화를 보관하면 기록 파일을 sessions에서 archived_sessions로 옮긴다. 두 곳을 한 번에 훑어 대화 번호로 파일을 찾게 한다.
function 대화찾기(집) {
  const 파일들 = ['sessions', 'archived_sessions'].map((방) => path.join(집, 방)).filter((방) => fs.existsSync(방))
    .flatMap((방) => fs.readdirSync(방, { recursive: true }).map((f) => path.join(방, f)));
  return (대화) => 파일들.find((f) => f.endsWith(`${대화}.jsonl`));
}
// 한 대화에 이어 도는 예약은 그 대화만 본다.
function 이어도는회차(집, { id, target_thread_id: 대화 }, 지금) {
  const 파일 = 대화찾기(집)(대화);
  if (!파일) throw 꼴오류('예약이 붙은 대화 기록이 없다');
  return 대화읽기(파일, id, 지금);
}
// 회차마다 새 대화를 여는 예약은 답을 남긴 가장 새 회차로 센다. 시작한 때만 보면 빈손인 회차도 「돎」으로 보인다(12월 25일부터 27번 이어 그랬다).
// 앱이 회차를 보관하며 답을 함께 적기도 하고 대화 기록에만 남기기도 해서 둘 다 본다. 답이 하나도 없으면 가장 오래된 회차부터 센다.
// 때는 회차가 시작한 때로 센다. updated_at은 지난 회차를 보관하거나 거기서 말을 이으면 새로 찍혀, 멈춘 예약이 방금 돈 것처럼 보인다.
function 새대화회차(집, { id, last_run_at: 시작한때 }, 회차들, 지금) {
  const 파일찾기 = 대화찾기(집);
  const 답있음 = ({ thread_id: 대화 }) => {
    const 파일 = 파일찾기(대화);
    return Boolean(파일 && 대화읽기(파일, id, 지금).지난);
  };
  const 회차 = 회차들.find((r) => r.말?.trim() || 답있음(r)) ?? 회차들.at(-1);
  return { 지난: Number(회차?.created_at ?? 시작한때) || 0, 남긴말: [] };
}
// Codex 앱이 돌리는 예약의 상태와 마지막으로 끝까지 돈 때. 같은 이름이 둘이면 켜진 것을 본다.
async function 코덱스예약(이름, env, 지금) {
  const 집 = env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(집, 'sqlite', 'codex.db'), { readOnly: true, timeout: 2000 });
  let 줄, 회차들 = [];
  try {
    줄 = db.prepare("SELECT id, status, last_run_at, target_thread_id FROM automations WHERE name = ? ORDER BY status = 'ACTIVE' DESC, last_run_at DESC LIMIT 1").get(이름);
    if (줄 && !줄.target_thread_id) {
      회차들 = db.prepare(`SELECT thread_id, created_at, archived_assistant_message AS 말 FROM automation_runs
        WHERE automation_id = ? ORDER BY created_at DESC`).all(줄.id);
    }
  } finally { db.close(); }
  if (!줄) return { 상태: '', 지난: 0, 남긴말: [] };
  return { 상태: 줄.status || '', ...줄.target_thread_id ? 이어도는회차(집, 줄, 지금) : 새대화회차(집, 줄, 회차들, 지금) };
}
// 전달 기록(tools/책자동화/크몽전달.mjs)은 주문을 맡을 때 「<주문>.claim」을, 보낸 것을 확인한 뒤 「<주문>/sent」를 남긴다.
// 맡은 지 한 시간이 넘도록 보낸 표시가 없으면 돈을 낸 손님이 기다리고 있을 수 있다. 손으로 챙긴 뒤에도 기록은 그대로 남으니
// 사흘까지만 알린다. 파일 이름과 시각만 센다.
function 못보낸주문(폴더, 지금) {
  if (!fs.existsSync(폴더)) return 0; // 기록이 통째로 없으면 자료 확인이 먼저 알린다
  return fs.readdirSync(폴더).filter((f) => {
    if (!f.endsWith('.claim') || fs.existsSync(path.join(폴더, f.slice(0, -'.claim'.length), 'sent'))) return false;
    const 나이 = 지금 - fs.statSync(path.join(폴더, f)).mtimeMs;
    return 나이 > 시간ms && 나이 < 3 * 하루ms;
  }).length;
}
// 전달 예약도 같은 운영 사본의 이 모듈로 보낸다. 모듈이 열리지 않으면 코드도 나가지 못하니 준비가 안 된 것으로 본다.
const 전달준비 = async () => (await import('./책자동화/크몽전달.mjs')).preflight().status === 'ready';
export async function 예약읽기(z, { 지금 = Date.now(), env = process.env, 켜진시간 = os.uptime() / 3600, 자료확인 = 전달준비 } = {}) {
  const r = { ok: true, ...await 코덱스예약(z.예약, env, 지금), 켜진시간 };
  if (!z.전달기록) return r;
  const 폴더 = path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', z.전달기록);
  return { ...r, 준비: await 자료확인().catch(() => false), 못보냄: 못보낸주문(폴더, 지금) };
}
const 경계 = (글, 번호) => new RegExp(`(^|[^0-9A-Za-z])${String(번호).replace(/[^0-9A-Za-z]/g, '')}([^0-9A-Za-z]|$)`).test(글);
const 맞음 = (편, 기대) => (편.id ? 편.id === 기대.id : 경계(편.글, 기대.id));

export function 상품자료(html) {
  const 상품들 = [];
  for (const m of String(html).matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1]);
      for (const x of Array.isArray(j) ? j : (j?.['@graph'] || [j])) if (x?.['@type'] === 'Product') 상품들.push(x);
    } catch { /* 깨진 조각은 건너뛴다 */ }
  }
  return 상품들;
}

function 상품판정(z, html, 옛말, 알림, 줄들, 끝, 오늘) {
  const 문제 = [];
  const 오늘볼것 = (목록) => (목록 || []).filter((x) => (!x.부터 || 오늘 >= x.부터) && (!x.까지 || 오늘 <= x.까지));
  const 번호 = (z.주소.match(/gig\/(\d+)/) || [])[1];
  // 같은 쪽에 다른 판매자의 추천 상품도 Product로 섞여 있어, 우리 상품 번호와 맞는 것만 본다(다른 상품으로 대신하지 않는다).
  const 상품 = 상품자료(html).find((x) => String(x?.sku || '') === `gig-${번호}`);
  const 기대 = z.상품 || {};
  if (!상품) 문제.push('우리 상품 구조화 자료 안 보임');
  else {
    const o = 상품.offers || {};
    const 싼 = Number(o.lowPrice ?? o.price), 비싼 = Number(o.highPrice ?? o.price);
    // 구성을 바꾼 뒤에도 이 자료의 값은 늦게 따라온다. 그동안은 가장비싼값을 [옛 값, 새 값]으로 적고, 손님이 보는 새 값은 「있어야」로 확인한다.
    const 비싼기대 = [기대.가장비싼값].flat();
    if (Number.isFinite(기대.가장싼값) && 비싼기대.length && 비싼기대.every(Number.isFinite)) {
      if (!Number.isFinite(싼) || !Number.isFinite(비싼)) 문제.push('값을 못 읽음');
      else if (싼 !== 기대.가장싼값 || !비싼기대.includes(비싼)) {
        문제.push(`값 ${만원(싼)}부터 ${만원(비싼)}(기대 ${만원(기대.가장싼값)}부터 ${비싼기대.map(만원).join(' 또는 ')})`);
      }
    }
    // 그림을 바꾼 뒤 크몽 검색용 자료는 며칠 늦게 따라온다. 그동안은 옛 그림과 새 그림을 배열로 함께 적는다.
    if (기대.대표그림 && ![기대.대표그림].flat().some((그림) => JSON.stringify(상품.image ?? '').includes(그림))) 문제.push('대표 그림이 바뀜');
    const 상품글 = `${상품.name ?? ''}\n${상품.description ?? ''}`;
    for (const w of 옛말) if (상품글.includes(w)) 문제.push(`상품 소개에 옛 이름 ${꺾쇠(w)}`);
  }
  // 아래 글은 우리 소개 문장과 사진 파일 이름처럼 다른 판매자 글과 겹치지 않는 것만 둔다(쪽 전체에서 찾는다).
  for (const x of 오늘볼것(z.있어야)) if (!html.includes(x.글)) 문제.push(`${x.뜻} 안 보임`);
  for (const x of 오늘볼것(z.없어야)) if (html.includes(x.글)) 문제.push(`${x.뜻} ${x.말 || '다시 보임'}`);
  줄들.push(`${z.이름}: ${문제.length ? 문제.join(', ') : '기대대로'}`);
  if (문제.length) 알림(`storefront-page-${z.id}`, `${z.이름} 공개 화면이 기대와 다름`, `${문제.join(', ')}.${끝}`);
}

function 접수판정(z, 열림, 저절로, { 오늘, 통과들, 새통과, 줄들, 알림, 끝 }) {
  const 여는때 = 오늘 >= z.여는날;
  const 열쇠 = `${z.id}/열림`;
  const 어긋남 = !열림 && 저절로 !== undefined && 저절로 !== z.여는날;
  const 지금은 = !어긋남 ? '' : 저절로 ? `, 지금은 ${날말(저절로)}에 열리게 되어 있음` : ', 다시 여는 날이 비어 있음';
  줄들.push(`${z.이름}: 접수 ${열림 ? '열림' : '닫힘'}(여는 날 ${날말(z.여는날)}${지금은})`);
  if (열림 && !여는때) {
    알림(`storefront-early-${z.id}`, `${z.이름} 접수가 벌써 열려 있음`,
      `${날말(z.여는날)}부터 받기로 했는데 손님 화면에서는 지금 맡길 수 있어요. 휴가나 접수 쉬기가 풀렸는지 확인이 필요해요.${끝}`);
  } else if (!열림 && 여는때) {
    알림(`storefront-late-${z.id}`, `${z.이름} 접수가 닫혀 있음`,
      `${날말(z.여는날)}부터 받기로 했는데 손님 화면에서는 맡길 수 없어요. 휴가나 접수 쉬기가 남아 있는지 확인이 필요해요.${끝}`);
  } else if (어긋남 && 날차(z.여는날, 오늘) <= 맞출수있는날) {
    알림(`storefront-reopen-${z.id}`, 저절로 ? `${z.이름} 접수가 ${날말(저절로)}에 열리게 되어 있음` : `${z.이름} 접수를 다시 여는 날이 비어 있음`,
      `${날말(z.여는날)}부터 받기로 했으니 휴가나 접수 쉬기의 끝을 ${날말(z.여는날)}로 맞춰야 해요.${끝}`);
  } else if (열림 && 날차(오늘, z.여는날) < 열림알림날 && !(날꼴.test(통과들[열쇠] || '') && 통과들[열쇠] >= z.여는날)) {
    알림(통과알림id(z.id), `${z.이름} 접수 열림`, `${날말(z.여는날)}에 맞춰 손님이 맡길 수 있게 열렸어요.${끝}`);
    새통과.push({ 열쇠, 자리: z.id });
  }
}

function 예약판정(z, r, { 지금, 줄들, 알림, 끝 }) {
  // PC를 막 켰으면 앱이 밀린 회차를 돌릴 틈을 준다. 하루가 넘게 멈췄으면 그래도 알린다
  const 지난동안 = 지금 - r.지난;
  const 늦음 = 지난동안 > z.늦음시간 * 시간ms && (r.켜진시간 > z.늦음시간 || 지난동안 > 하루ms);
  const 멈춤 = !r.상태 ? '예약이 없어졌어요' : r.상태 !== 'ACTIVE' ? '예약이 꺼져 있어요'
    : !늦음 ? '' : r.지난 ? `${때말(r.지난)} 뒤로 끝까지 돌지 못했어요` : '아직 한 번도 끝까지 돌지 못했어요';
  const 본것 = [멈춤 || (r.지난 ? `${때말(r.지난)}에 돎` : '첫 회차를 기다림')];
  if (r.못보냄) {
    본것.push(`확인 안 된 주문 ${r.못보냄}건`);
    알림(`storefront-unsent-${z.id}`, `코드가 나갔는지 확인 안 된 주문 ${r.못보냄}건`,
      `돈을 낸 손님이 코드를 못 받고 기다리고 있을 수 있어요. 크몽 판매 관리에서 그 손님과의 대화를 열어 확인해 주세요.${끝}`);
  }
  if (r.남긴말?.length) {
    본것.push(`남긴 말 ${r.남긴말.length}개`);
    // 아침 한 통은 설명을 240자에서 자른다. 가장 새 말을 앞에 길게 두고 그 앞의 말은 첫머리만 적는다
    const [새말, ...앞말] = r.남긴말;
    const 앞서 = 앞말.length ? ` 앞서 ${앞말.map((x) => 꺾쇠(자르기(x.말, 35))).join(', ')}` : '';
    알림(`storefront-said-${z.id}`, `${z.이름}에서 온 소식`, `${때말(새말.때)} ${꺾쇠(자르기(새말.말, 90))}${앞서}${끝}`);
  }
  if (r.준비 === false) {
    본것.push('보낼 자료가 맞지 않음');
    알림(`storefront-supply-${z.id}`, `${z.이름}에 쓸 자료가 맞지 않음`,
      `보낼 파일이나 전달 기록이 바뀌어, 지금 책이 팔려도 코드가 나가지 않아요. 옮기거나 고친 파일을 되돌려야 해요.${끝}`);
  }
  if (멈춤) 알림(`storefront-stopped-${z.id}`, `${z.이름} 멈춤`, `${멈춤}. ${z.멈추면} Codex 앱이 켜져 있는지, 사용량이 남아 있는지 확인이 필요해요.${끝}`);
  줄들.push(`${z.이름}: ${본것.join(', ')}`);
}

// 읽은 결과와 지난 기록으로 오늘 알릴 것을 정한다. 네트워크와 파일을 만지지 않는다.
//   결과들[자리 id] = { ok: true, 편들 } | { ok: true, html } | { ok: true, 열림, 저절로 } | { ok: true, 상태, 지난, 남긴말, 켜진시간, 준비, 못보냄 } | { ok: false, 까닭 }
//   상태 = { 통과: { '자리/편' 또는 '자리/열림': 알림이 나간 날 }, 실패: { 자리: { 처음, 까닭 } } }
//   새상태에는 실패 기록만 바뀌어 있다. 심사 통과는 새통과로 돌려주고, 알림이 실제로 나간 뒤 통과기록이 적는다.
export function 판정({ 설정, 결과들 = {}, 상태 = {}, 지금 = Date.now() }) {
  const 오늘 = 한국날(지금);
  const 통과들 = { ...(상태?.통과 || {}) };
  const 새상태 = { 통과: 통과들, 실패: { ...(상태?.실패 || {}) } };
  const 이벤트들 = [];
  const 줄들 = [];
  const 새통과 = [];
  const 알림 = (id, title, detail) => 이벤트들.push({ id, kind: 'storefront', needs_attention: true, notify: true, title, detail });
  const 옛말 = (설정.옛말 || []).filter(Boolean);
  for (const z of 설정.자리) {
    const r = 결과들[z.id];
    const 끝 = z.보는곳 ? ` ${z.보는곳}` : '';
    if (!r?.ok) {
      const 전 = 새상태.실패[z.id];
      // 어제나 오늘까지 이어 실패한 기록만 잇는다. 점검이 하루 넘게 비었거나 날짜가 깨졌으면 오늘부터 다시 센다.
      const 마지막 = 날꼴.test(전?.마지막 || '') ? 전.마지막 : 전?.처음;
      const 이어짐 = 날꼴.test(전?.처음 || '') && 날꼴.test(마지막 || '') && 전.처음 <= 마지막 && 마지막 <= 오늘 && 날차(오늘, 마지막) <= 1;
      const 처음 = 이어짐 ? 전.처음 : 오늘;
      const 까닭 = 자르기(r?.까닭 || 'UNKNOWN', 60);
      새상태.실패[z.id] = { 처음, 마지막: 오늘, 까닭 };
      줄들.push(`${z.이름}: 읽지 못함(${까닭})`);
      if (없어짐.has(까닭)) {
        알림(`storefront-read-${z.id}`, `${z.이름} 공개 화면 없어짐`, `없는 쪽이라는 응답(${까닭.replace('_', ' ')})이 와요. 내려갔거나 주소가 바뀌었는지 확인이 필요해요.${끝}`);
      } else if (날차(오늘, 처음) >= 1) {
        const [무엇, 바뀐곳] = z.꼴 === 예약꼴 ? ['실행 기록', 'Codex 앱의 기록 자리나 꼴'] : ['공개 화면', '주소나 화면 꼴'];
        알림(`storefront-read-${z.id}`, `${z.이름} ${무엇} ${날차(오늘, 처음) + 1}일째 못 읽음`,
          `${날말(처음)}부터 읽지 못했어요(까닭 ${까닭}). ${바뀐곳}이 바뀌었는지 확인이 필요해요.${끝}`);
      }
      continue;
    }
    delete 새상태.실패[z.id];
    if (z.꼴 === '크몽상품') { 상품판정(z, String(r.html ?? ''), 옛말, 알림, 줄들, 끝, 오늘); continue; }
    if (z.꼴 === 예약꼴) { 예약판정(z, r, { 지금, 줄들, 알림, 끝 }); continue; }
    if (접수꼴.has(z.꼴)) { 접수판정(z, r.열림 === true, r.저절로, { 오늘, 통과들, 새통과, 줄들, 알림, 끝 }); continue; }
    const 편들 = Array.isArray(r.편들) ? r.편들 : [];
    const 통과 = [], 기한넘김 = [], 빠짐 = [], 값다름 = [];
    for (const 기대 of z.편 || []) {
      const 열쇠 = `${z.id}/${기대.id}`;
      // 다시 심사에 내며 낸날을 새로 적었으면 그 앞의 통과 기록은 없는 것으로 본다
      const 통과함 = Boolean(기대.심사 && 날꼴.test(통과들[열쇠] || '') && 통과들[열쇠] >= 기대.심사.낸날);
      const 찾음 = 편들.find((p) => 맞음(p, 기대));
      if (찾음) {
        if (기대.심사 && !통과함) { 통과.push({ 기대, 찾음 }); 새통과.push({ 열쇠, 자리: z.id }); }
        if (Number.isFinite(기대.금액) && 찾음.금액 == null) 값다름.push(`${꺾쇠(기대.이름)} 금액 안 보임(기대 ${원(기대.금액)})`);
        else if (Number.isFinite(기대.금액) && 찾음.금액 !== 기대.금액) 값다름.push(`${꺾쇠(기대.이름)} ${원(찾음.금액)}(기대 ${원(기대.금액)})`);
        줄들.push(`${z.이름} ${꺾쇠(기대.이름)}: 공개${찾음.금액 != null ? ` ${원(찾음.금액)}` : ''}`);
      } else if (기대.심사 && !통과함) {
        if (오늘 > 기대.심사.기한) 기한넘김.push(기대);
        줄들.push(`${z.이름} ${꺾쇠(기대.이름)}: 심사 중(${날말(기대.심사.낸날)}에 냄, 기한 ${날말(기대.심사.기한)})`);
      } else {
        빠짐.push(기대);
        줄들.push(`${z.이름} ${꺾쇠(기대.이름)}: 공개 목록에 없음`);
      }
    }
    const 이름들 = (목록) => 목록.map((x) => 꺾쇠(x.이름)).join(', ');
    if (통과.length) {
      const 값 = 통과.length === 1 && 통과[0].찾음.금액 != null ? `에 ${원(통과[0].찾음.금액)}으로` : '에';
      알림(통과알림id(z.id), `${z.이름} ${이름들(통과.map((x) => x.기대))} 심사 통과`, `로그인 없이 보는 공개 목록${값} 보여요.${끝}`);
    }
    if (기한넘김.length) {
      const 처음 = 기한넘김.map((x) => x.심사.낸날).sort()[0];
      알림(`storefront-overdue-${z.id}`, `${z.이름} ${이름들(기한넘김)} 심사 기한 지남`,
        `${날말(처음)}에 낸 뒤 ${날차(오늘, 처음)}일째 공개 목록에 없어요. 반려됐는지 판매자 화면의 내 포트폴리오에서 확인이 필요해요.${끝}`);
    }
    if (빠짐.length) {
      알림(`storefront-missing-${z.id}`, `${z.이름}에서 ${이름들(빠짐)} 안 보임`, `공개 목록에 있어야 할 편이 없어요. 숨겨졌거나 다시 심사 중인지 확인이 필요해요.${끝}`);
    }
    if (값다름.length) 알림(`storefront-amount-${z.id}`, `${z.이름} 금액이 기대와 다름`, `${값다름.join(', ')}.${끝}`);
    const 낯선 = 편들.filter((p) => !(z.편 || []).some((기대) => 맞음(p, 기대)));
    if (낯선.length) {
      알림(`storefront-unexpected-${z.id}`, `${z.이름}에 기대에 없는 편 ${낯선.length}개`,
        `${낯선.slice(0, 3).map((p) => 꺾쇠(자르기(p.제목 || p.id || '제목 없음', 30))).join(', ')}. 대표 작업 기준(수상작과 현역 아이돌 최근 영상)에 맞는지 봐야 해요.${끝}`);
    }
    const 걸림 = [];
    for (const p of 편들) for (const w of 옛말) if (p.글.includes(w)) 걸림.push(`${꺾쇠(자르기(p.제목 || p.id, 24))} 안에 ${꺾쇠(w)}`);
    if (걸림.length) 알림(`storefront-oldword-${z.id}`, `${z.이름}에 옛 이름`, `${걸림.slice(0, 3).join(', ')}. 지금 기준에서 뺀 옛 이름이에요.${끝}`);
  }
  return { 이벤트들, 줄들, 새상태, 새통과, 오늘 };
}

async function 받기(주소, fetchImpl, 꼴) {
  const r = await fetchImpl(주소, { headers: { ...머리, accept: 꼴 === 'json' ? 'application/json' : 'text/html' }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { code: `HTTP_${r.status}` });
  return 꼴 === 'json' ? r.json() : r.text();
}

// 기록 파일이 없으면 처음이다. 있는데 깨졌으면 쓰기 회차만 옆에 따로 두고 새로 시작한다(그날 한 줄로 알린다).
function 상태읽기(파일, { 쓰기 = false, 지금 = Date.now() } = {}) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch { return { 상태: {}, 깨짐: false }; }
  try {
    const j = JSON.parse(글);
    if (j && typeof j === 'object' && !Array.isArray(j)) return { 상태: j, 깨짐: false };
  } catch { /* 아래에서 깨짐으로 다룬다 */ }
  if (쓰기) { try { fs.renameSync(파일, `${파일}.broken-${지금}`); } catch { /* 옮기지 못해도 새 기록으로 덮는다 */ } }
  return { 상태: {}, 깨짐: true };
}
function 상태쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, `${JSON.stringify(값, null, 2)}\n`, 'utf8');
  fs.renameSync(임시, 파일);
}

// 쓰기를 주면 실패 기록만 남긴다(둘째 날 알림에 쓴다). 심사 통과는 통과기록이 알림이 나간 뒤에 남긴다.
export async function 점검({ 설정파일 = 기본설정파일, fetchImpl = globalThis.fetch, 상태파일 = 기본상태파일(), 지금 = Date.now(), 쓰기 = false, 예약보기 = 예약읽기 } = {}) {
  const 설정 = 설정읽기(설정파일);
  const 결과들 = Object.fromEntries(await Promise.all(설정.자리.map(async (z) => {
    try {
      if (z.꼴 === 예약꼴) return [z.id, await 예약보기(z, { 지금 })];
      if (z.꼴 === '크몽상품') return [z.id, { ok: true, html: await 받기(z.주소, fetchImpl, 'text') }];
      const j = await 받기(z.주소, fetchImpl, 'json');
      if (접수꼴.has(z.꼴)) return [z.id, { ok: true, 열림: 열려있나(z.꼴, j), 저절로: 저절로여는날(z.꼴, j) }];
      return [z.id, { ok: true, 편들: z.꼴 === '숨고목록' ? 숨고편들(j) : 크몽편들(j) }];
    } catch (e) {
      return [z.id, { ok: false, 까닭: String(e?.code || e?.cause?.code || e?.name || 'UNKNOWN') }];
    }
  })));
  const { 상태, 깨짐 } = 상태읽기(상태파일, { 쓰기, 지금 });
  const 판 = 판정({ 설정, 결과들, 상태, 지금 });
  if (깨짐) {
    판.이벤트들.unshift({ id: 'storefront-state-reset', kind: 'storefront', needs_attention: true, notify: true,
      title: '판매처 점검 기록 새로 시작', detail: '알림 기록 파일이 깨져 옆에 따로 두고 새로 시작했어요. 이미 알린 심사 통과가 한 번 더 실릴 수 있어요.' });
  }
  if (쓰기) 상태쓰기(상태파일, 판.새상태);
  return { ...판, 상태파일 };
}

// 아침 점검이 알림을 실제로 보낸 뒤 부른다. 본문에 실려 나간 통과 알림의 편만 적어, 못 나간 것은 다음 점검에 다시 싣는다.
export function 통과기록({ 판, 알린id, 상태파일 = 판?.상태파일 || 기본상태파일() }) {
  const 적을 = (판?.새통과 || []).filter((x) => 알린id?.has(통과알림id(x.자리)));
  if (!적을.length) return 0;
  const { 상태 } = 상태읽기(상태파일);
  const 다음 = { 통과: { ...(상태.통과 || {}) }, 실패: { ...(상태.실패 || {}) } };
  for (const x of 적을) 다음.통과[x.열쇠] = 판.오늘;
  상태쓰기(상태파일, 다음);
  return 적을.length;
}

const 직접실행 = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (직접실행) {
  const 판 = await 점검({ 쓰기: false });
  if (process.argv.includes('--json')) console.log(JSON.stringify({ 오늘: 판.오늘, 줄들: 판.줄들, 이벤트들: 판.이벤트들 }, null, 2));
  else {
    for (const 줄 of 판.줄들) console.log(줄);
    console.log(판.이벤트들.length ? `\n아침 점검에 실을 것 ${판.이벤트들.length}건` : '\n아침 점검에 실을 것 없음');
    for (const e of 판.이벤트들) console.log(`- ${e.title}: ${e.detail}`);
  }
}
