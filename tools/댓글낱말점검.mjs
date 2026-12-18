#!/usr/bin/env node
// 계정 낱말 댓글 셈(2026-12-19, 유호님 「응, 이어서 해」 — 12-18 「자동화로 해야해」의 후속).
//   계정 낱말 줄(docs/마케팅/댓글DM_계정낱말.json, 예: @synk.mn 「ТЕСТ」)이 걸려 있는 동안 아침 점검(tools/아침점검.js)이 매일 부른다.
//   서버 댓글 원장은 서버 사본의 tools/댓글낱말원장.cjs가 읽기만 하고, PC는 조건 JSON만 넘겨 {페르소나, 플랫폼, 종류, 때}만 받는다.
//   댓글 글, 사람, id는 가져오지 않는다.
//   알리는 때(장 261214-MARKETING-mn-comment-dm-doors 「재는 값」):
//     - 건 날에서 사흘마다 다섯 번(12-18에 걸었으면 12-21 · 12-24 · 12-27 · 12-30 · 1-2): 지난 사흘과 처음부터의 낱말 댓글과
//       자동 공개 답글 수. 다섯째에는 세기 시작부터 꼭 14일(12-19 0시부터 1-2 0시 전까지) 수를 보이고, 큰 쪽이 10건이 안 되면
//       끝줄 글을 한 번 바꿔 볼 차례라고 덧붙인다.
//     - 끝줄 끝나는 날 이틀 전: 이어 붙일지 정해 달라는 한 줄.
//     - 매일: 서버 원장을 못 읽었으면 그날 한 줄(셈과 멈춤 확인을 못 했다).
//     - 매일: 플랫폼마다, 나흘 안에 하루 넘은 낱말 댓글 가운데 그 플랫폼의 마지막 자동 공개 답글보다 10분 넘게 뒤에 달린 것이
//       있으면 멈춤 의심(앞선 답글은 뒤 댓글의 답으로 치지 않는다).
//   건 날은 수신 시험을 하는 날이라 세지 않고 다음 날 0시(한국)부터 센다. 방문과 시험 끝낸 수(14일 값)는 오리진 반응 판정이 잰다.
//   서버 원장에는 메타가 먼저 답한 낱말 댓글이 남지 않을 때가 있고(12-18 시험 댓글 여섯 가운데 둘), 메타 답글은 낱말 댓글과
//   id로 이어지지 않아 두 수를 따로 세고 14일 판정은 큰 쪽으로 한다.
//   node tools/댓글낱말점검.mjs [--날 YYYY-MM-DD] [--json]   오늘(또는 그날 아침) 알릴 것과 지금 셈을 보인다
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const 시간ms = 3_600_000, 하루ms = 24 * 시간ms;
const 서버명령 = 'sudo -n /opt/synk-auto/bin/node /srv/synk-auto/repo/tools/댓글낱말원장.cjs';

export const 한국날 = (ms) => new Date(ms + 9 * 시간ms).toISOString().slice(0, 10);
const 한국0시 = (날) => Date.parse(`${날}T00:00:00+09:00`);
const 날더하기 = (날, n) => 한국날(한국0시(날) + n * 하루ms);
const 날말 = (날) => `${Number(날.slice(5, 7))}월 ${Number(날.slice(8, 10))}일`;
const 플랫폼말 = { instagram: '인스타그램', facebook: '페이스북' };
const 플랫폼이름 = (p) => 플랫폼말[p] || p;

/** 건 날에서 사흘마다 다섯 번 — 끝줄을 켠 뒤 14일 동안 읽는다. */
export const 읽는날들 = (줄) => (줄?.automationOn ? [1, 2, 3, 4, 5].map((k) => 날더하기(줄.automationOn, 3 * k)) : []);
/** 세기 시작(건 다음 날 한국 0시)과 14일 창의 끝(그 14일 뒤 0시, 들지 않음). */
export const 세기시작 = (줄) => 한국0시(날더하기(줄.automationOn, 1));
export const 열나흘끝 = (줄) => 세기시작(줄) + 14 * 하루ms;

/** 줄의 계정열쇠가 닿는 페르소나와 플랫폼. 원장 항목은 계정열쇠가 아니라 이 둘을 담는다. */
export function 대상(줄, { 페르소나 = require('../docs/마케팅/댓글소통_페르소나.json'), 계정 = require('../docs/마케팅/sns-계정.json') } = {}) {
  const 열쇠 = 줄?.accountKeys || [];
  // 계정열쇠마다 (페르소나, 플랫폼) 짝을 만든다 — 합집합으로 풀면 고르지 않은 계정의 다른 플랫폼 기록이 섞인다(12-19 아스트라 GA4).
  const 짝들 = [];
  for (const k of 열쇠) {
    const 플랫폼 = 계정.accounts?.[k]?.platform;
    if (!플랫폼) continue;
    for (const p of 페르소나.personas || []) if (p.match?.accountIds?.includes(k)) 짝들.push(`${p.id}|${플랫폼}`);
  }
  const 페르소나들 = [...new Set(짝들.map((s) => s.split('|')[0]))];
  const 플랫폼들 = [...new Set(짝들.map((s) => s.split('|')[1]))];
  const 핸들 = 열쇠.map((k) => 계정.accounts?.[k]).find((a) => a?.platform === 'instagram')?.handle || 열쇠[0] || 줄?.id;
  return { 짝들: [...new Set(짝들)], 페르소나들, 플랫폼들, 핸들 };
}

/** 서버 사본의 tools/댓글낱말원장.cjs를 부른다. PC가 넘기는 것은 조건 JSON뿐이다. */
async function 서버읽기(조건) {
  const { currentAddress, sshArgs } = await import(pathToFileURL(path.join(여기, '자동화서버', '노드.mjs')).href);
  const r = spawnSync('ssh', [...sshArgs(await currentAddress()), 서버명령], {
    input: JSON.stringify(조건), encoding: 'utf8', windowsHide: true, timeout: 120_000, maxBuffer: 4 * 1024 * 1024,
  });
  if (r.error || r.status !== 0) throw Object.assign(new Error('서버 원장을 읽지 못했다'), { code: r.error?.code || 'SSH_FAILED' });
  let 답;
  try { 답 = JSON.parse(r.stdout); } catch { 답 = null; }
  if (!답?.ok || !Array.isArray(답.줄)) throw Object.assign(new Error('원장 읽기 답의 꼴이 다르다'), { code: 답?.까닭 || 'SHAPE_CHANGED' });
  return 답.줄;
}

/** 한 줄의 셈. 행들은 서버 읽기가 낸 꼴이다. */
export function 셈(줄, 대상값, 행들, 지금) {
  const 시작 = 세기시작(줄);
  const 내것 = 행들.filter((r) => 대상값.짝들.includes(`${r.페르소나}|${r.플랫폼}`) && r.때 >= 시작 && r.때 <= 지금);
  const 낱말 = 내것.filter((r) => r.종류 === '낱말'), 답글 = 내것.filter((r) => r.종류 === '답글');
  const 사이 = (목록, 처음, 끝, p) => 목록.filter((r) => r.때 > 처음 && r.때 <= 끝 && (!p || r.플랫폼 === p)).length;
  const 사흘 = 지금 - 3 * 하루ms, 나흘 = 지금 - 4 * 하루ms, 끝 = 열나흘끝(줄);
  const 플랫폼별 = Object.fromEntries(대상값.플랫폼들.map((p) => [p, { 낱말: 사이(낱말, 사흘, 지금, p), 답글: 사이(답글, 사흘, 지금, p) }]));
  // 멈춤 의심은 플랫폼마다 본다 — 한쪽 답글이 다른 쪽 끊김을 가리지 않게(12-19 GPT GA2).
  // 그 플랫폼의 마지막 답글보다 10분 넘게 뒤에 달린 낱말 댓글만 답 없는 것으로 친다. 메타 답글은 같은 회차에 댓글보다
  // 조금 먼저 적히기도 해서(12-18 수신 시험, 0.2초) 10분을 둔다. 앞선 답글이 뒤 댓글의 끊김을 가리지 않는다(12-19 아스트라 GA1).
  const 멈춤 = 대상값.플랫폼들.map((p) => {
    // 펼치지 않고 한 번 돈다 — 답글이 많아도 인자 수 한도에 걸리지 않게(12-19 아스트라 r2 GA2).
    const 마지막답글 = 답글.reduce((큰, r) => (r.플랫폼 === p && r.때 > 큰 ? r.때 : 큰), -Infinity);
    const 답없는 = 낱말.filter((r) => r.플랫폼 === p && r.때 > 나흘 && r.때 <= 지금 - 하루ms && r.때 > 마지막답글 + 10 * 60_000).length;
    return { 플랫폼: p, 묵은낱말: 답없는 };
  }).filter((x) => x.묵은낱말 > 0);
  const 열나흘 = { 낱말: 낱말.filter((r) => r.때 < 끝).length, 답글: 답글.filter((r) => r.때 < 끝).length };
  return { 모두: 낱말.length, 답글: 답글.length, 플랫폼별, 열나흘, 멈춤 };
}

/** 오늘 아침에 알릴 것. 셈값이 null이면 원장을 못 읽은 날이다. */
export function 알릴것(줄, 대상값, 셈값, 지금, 못셈까닭 = null) {
  const 오늘 = 한국날(지금), 이벤트들 = [];
  const 알림 = (꼬리, title, detail) => 이벤트들.push({ id: `account-word-${줄.id}-${꼬리}-${오늘}`, kind: 'account_word', needs_attention: true, notify: true, title, detail });
  const 이름 = `${대상값.핸들} 「${줄.liveWord || 줄.word}」`;
  const 읽는날 = 읽는날들(줄), 몇째 = 읽는날.indexOf(오늘) + 1;
  // 못 읽은 날은 셈 싣는 날이 아니어도 그날 알린다 — 다섯째 셈 뒤에도 멈춤 의심이 조용히 꺼지지 않게(12-19 카본 A1).
  if (!셈값) 알림('unread', `${이름} 댓글 셈을 못 읽었어요`, 못셈까닭 === 'NO_TARGET'
      ? '계정 낱말 줄의 계정이 댓글 소통 페르소나나 SNS 계정 목록에 없어 셀 수 없어요. 계정열쇠를 확인해 주세요.'
      : `서버 댓글 기록을 읽지 못해 오늘은 셈과 멈춤 확인을 못 했어요(${못셈까닭 || '까닭 모름'}). node tools/댓글낱말점검.mjs로 다시 볼 수 있어요.`);
  if (몇째 > 0 && 셈값) {
    const 나눔 = 대상값.플랫폼들.map((p) => `${플랫폼이름(p)} ${셈값.플랫폼별[p].낱말}건과 ${셈값.플랫폼별[p].답글}건`).join(', ');
    let 글 = `지난 사흘 서버가 본 낱말 댓글과 자동 공개 답글은 ${나눔}이에요. ${날말(한국날(세기시작(줄)))}부터 모두 낱말 댓글 ${셈값.모두}건, 자동 공개 답글 ${셈값.답글}건이에요.`;
    if (몇째 === 읽는날.length) {
      const 마지막날 = 한국날(열나흘끝(줄) - 1);
      const 큰쪽 = Math.max(셈값.열나흘.낱말, 셈값.열나흘.답글);
      글 += ` ${날말(마지막날)}까지 14일 동안은 낱말 댓글 ${셈값.열나흘.낱말}건, 자동 공개 답글 ${셈값.열나흘.답글}건이에요.`;
      글 += 큰쪽 < 10 ? ' 10건이 안 돼서, 장에 적은 대로 끝줄 글을 한 번 바꿔 볼 차례예요.' : ' 10건을 채웠어요.';
    }
    알림('count', `${이름} 댓글 ${몇째}번째 셈`, 글);
  }
  if (줄.captionOn && 줄.captionUntil && 오늘 === 날더하기(줄.captionUntil, -2)) {
    const 셈글 = 셈값 ? ` 지금까지 낱말 댓글은 ${셈값.모두}건, 자동 공개 답글은 ${셈값.답글}건이에요.` : '';
    알림('until', `${이름} 끝줄이 ${날말(줄.captionUntil)}에 끝나요`,
      `새 몽골어 인스타그램 편 끝줄에 붙는 낱말 줄이 ${날말(줄.captionUntil)}까지예요. 이어 붙일지 정해 주세요. 정하지 않으면 그 뒤 편부터 원래 링크 줄로 돌아가요.${셈글}`);
  }
  if (셈값?.멈춤?.length) {
    const 어디 = 셈값.멈춤.map((x) => `${플랫폼이름(x.플랫폼)}에서 하루 넘은 낱말 댓글 ${x.묵은낱말}건`).join(', ');
    알림('stalled', `${이름} 자동 DM이 멈췄을 수 있어요`,
      `${어디}에 자동 공개 답글이 하나도 안 보여요. Business Suite에서 자동화가 켜져 있는지 확인이 필요해요. 꺼져 있으면 끝줄도 함께 꺼야 해요.`);
  }
  return 이벤트들;
}

/** 아침 점검이 부르는 입구. 읽기를 넘기면 서버를 부르지 않는다(시험용). */
export async function 점검({ 지금 = Date.now(), 읽기 = 서버읽기, 낱말 = require('./lib/댓글DM계정낱말.js'), 줄파일 } = {}) {
  const 읽음 = 낱말.읽기(줄파일);
  if (!읽음.ok) throw Object.assign(new Error(`계정 낱말 파일: ${읽음.까닭}`), { code: 'ROWS_INVALID' });
  const 줄들 = 읽음.rows.filter((r) => 낱말.자동화켜짐(r) && 지금 >= 세기시작(r));
  if (!줄들.length) return { 이벤트들: [], 셈들: [] };
  const 대상들 = 줄들.map((r) => 대상(r));
  const 조건 = {
    since: Math.min(...줄들.map(세기시작)),
    personas: [...new Set(대상들.flatMap((d) => d.페르소나들))],
    platforms: [...new Set(대상들.flatMap((d) => d.플랫폼들))],
  };
  let 행들 = null, 까닭 = null;
  if (!조건.personas.length || !조건.platforms.length) 까닭 = 'NO_TARGET';
  else {
    try { 행들 = await 읽기(조건); } catch (e) { 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60); }
  }
  // 대상이 빈 줄은 다른 줄이 읽혀도 0건으로 세지 않고 그 줄만 못 셈이다(12-19 아스트라 GA2).
  const 셈들 = 줄들.map((r, i) => {
    const 빔 = !대상들[i].짝들.length;
    return { id: r.id, 셈: 행들 && !빔 ? 셈(r, 대상들[i], 행들, 지금) : null, ...(빔 ? { 까닭: 'NO_TARGET' } : !행들 && { 까닭 }) };
  });
  const 이벤트들 = 줄들.flatMap((r, i) => 알릴것(r, 대상들[i], 셈들[i].셈, 지금, 셈들[i].까닭));
  return { 이벤트들, 셈들, ...(까닭 && { 까닭 }) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const 인자 = process.argv.slice(2);
  const 날 = 인자.includes('--날') ? 인자[인자.indexOf('--날') + 1] : null;
  if (날 && !/^\d{4}-\d\d-\d\d$/.test(날)) { console.error('쓰임: node tools/댓글낱말점검.mjs [--날 YYYY-MM-DD] [--json]'); process.exit(2); }
  const 지금 = 날 ? 한국0시(날) + 9 * 시간ms : Date.now();
  const 판 = await 점검({ 지금 });
  if (인자.includes('--json')) console.log(JSON.stringify(판, null, 1));
  else {
    for (const s of 판.셈들) console.log(s.셈 ? `${s.id}: 처음부터 낱말 댓글 ${s.셈.모두}건, 자동 공개 답글 ${s.셈.답글}건, 지난 사흘 ${JSON.stringify(s.셈.플랫폼별)}` : `${s.id}: 셈 못 읽음(${s.까닭 || 판.까닭})`);
    if (!판.셈들.length) console.log('세는 중인 계정 낱말 줄이 없다');
    for (const e of 판.이벤트들) console.log(`알림 — ${e.title}: ${e.detail}`);
    if (판.셈들.length && !판.이벤트들.length) console.log(`${한국날(지금)} 아침에는 알릴 것이 없다`);
  }
}
