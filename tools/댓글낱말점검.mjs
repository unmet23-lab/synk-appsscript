#!/usr/bin/env node
// 계정 낱말 댓글 셈(2026-12-19, 유호님 「응, 이어서 해」 — 12-18 「자동화로 해야해」의 후속).
//   계정 낱말 줄(docs/마케팅/댓글DM_계정낱말.json, 예: @synk.mn 「ТЕСТ」)이 걸려 있는 동안 아침 점검(tools/아침점검.js)이 매일 부른다.
//   서버 댓글 원장(/srv/synk-auto/state/sns-comment-auto/state.json)을 읽기만 하고 수만 받는다. 댓글 글, 사람, id는 가져오지 않는다.
//   알리는 때(장 261214-MARKETING-mn-comment-dm-doors 「재는 값」):
//     - 건 날에서 사흘마다 다섯 번(12-18에 걸었으면 12-21 · 12-24 · 12-27 · 12-30 · 1-2): 지난 사흘과 처음부터의 낱말 댓글 수,
//       자동 공개 답글 어림. 다섯째(14일)에 10건이 안 되면 끝줄 글을 한 번 바꿔 볼 차례라고 덧붙인다.
//     - 끝줄 끝나는 날 이틀 전: 이어 붙일지 정해 달라는 한 줄.
//     - 매일: 하루 넘은 낱말 댓글이 있는데 자동 공개 답글이 하나도 없으면 자동화가 꺼졌을 수 있다고 알린다.
//   건 날은 수신 시험을 하는 날이라 세지 않고 다음 날 0시(한국)부터 센다. 방문과 시험 끝낸 수(14일 값)는 오리진 반응 판정이 잰다.
//   메타 자동 공개 답글은 원장에서 낱말 댓글과 id로 이어지지 않는다(12-18 수신 시험: 답글이 가리키는 부모 id가 낱말 댓글 id와 달랐다).
//   그래서 같은 페르소나와 플랫폼에서 우리 계정이 단 답글 가운데, 부모가 원장에 없거나 낱말 댓글인 것만 센다.
//   서버가 단 답글의 메아리(부모가 보낸 항목)와 사람이 분류된 댓글에 손으로 단 답글은 빠진다.
//   node tools/댓글낱말점검.mjs [--날 YYYY-MM-DD] [--json]   오늘(또는 그날 아침) 알릴 것과 지금 셈을 보인다
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const 시간ms = 3_600_000, 하루ms = 24 * 시간ms;
const 원장 = '/srv/synk-auto/state/sns-comment-auto/state.json';

export const 한국날 = (ms) => new Date(ms + 9 * 시간ms).toISOString().slice(0, 10);
const 한국0시 = (날) => Date.parse(`${날}T00:00:00+09:00`);
const 날더하기 = (날, n) => 한국날(한국0시(날) + n * 하루ms);
const 날말 = (날) => `${Number(날.slice(5, 7))}월 ${Number(날.slice(8, 10))}일`;
const 플랫폼말 = { instagram: '인스타그램', facebook: '페이스북' };

/** 건 날에서 사흘마다 다섯 번 — 끝줄을 켠 뒤 14일 동안 읽는다. */
export const 읽는날들 = (줄) => (줄?.automationOn ? [1, 2, 3, 4, 5].map((k) => 날더하기(줄.automationOn, 3 * k)) : []);
/** 세기 시작(건 다음 날 한국 0시). */
export const 세기시작 = (줄) => 한국0시(날더하기(줄.automationOn, 1));

/** 줄의 계정열쇠가 닿는 페르소나와 플랫폼. 원장 항목은 계정열쇠가 아니라 이 둘을 담는다. */
export function 대상(줄, { 페르소나 = require('../docs/마케팅/댓글소통_페르소나.json'), 계정 = require('../docs/마케팅/sns-계정.json') } = {}) {
  const 열쇠 = 줄?.accountKeys || [];
  const 페르소나들 = (페르소나.personas || []).filter((p) => 열쇠.some((k) => p.match?.accountIds?.includes(k))).map((p) => p.id);
  const 플랫폼들 = [...new Set(열쇠.map((k) => 계정.accounts?.[k]?.platform).filter(Boolean))];
  const 핸들 = 열쇠.map((k) => 계정.accounts?.[k]).find((a) => a?.platform === 'instagram')?.handle || 열쇠[0] || 줄?.id;
  return { 페르소나들, 플랫폼들, 핸들 };
}

/** 서버에서 도는 읽기. 조건 밖 항목과 글은 내보내지 않고 {페르소나, 플랫폼, 종류, 때}만 낸다. */
export const 서버읽기글 = (조건) => `
const fs = require('fs');
const 조건 = ${JSON.stringify(조건)};
const s = JSON.parse(fs.readFileSync(${JSON.stringify(원장)}, 'utf8'));
const 항목들 = Object.entries(s.items || {});
const 상태 = new Map();
for (const [, x] of 항목들) if (x && x.externalId) 상태.set(x.externalId, x.status);
const 줄 = [];
for (const [k, x] of 항목들) {
  const 때 = Date.parse(x && x.decidedAt);
  if (!(때 >= 조건.since) || !조건.personas.includes(x.personaId)) continue;
  const 플랫폼 = x.platform || String(k).split(':')[0];
  if (!조건.platforms.includes(플랫폼)) continue;
  if (x.status === 'dm_owned' && !x.parentExternalId) 줄.push({ 페르소나: x.personaId, 플랫폼, 종류: '낱말', 때 });
  else if (x.reason === 'self_comment' && x.parentExternalId && (!상태.has(x.parentExternalId) || 상태.get(x.parentExternalId) === 'dm_owned'))
    줄.push({ 페르소나: x.personaId, 플랫폼, 종류: '답글', 때 });
}
console.log(JSON.stringify({ ok: true, 줄 }));
`;

async function 서버읽기(조건) {
  const { currentAddress, sshArgs } = await import(pathToFileURL(path.join(여기, '자동화서버', '노드.mjs')).href);
  const r = spawnSync('ssh', [...sshArgs(await currentAddress()), 'sudo -n /opt/synk-auto/bin/node -'], {
    input: 서버읽기글(조건), encoding: 'utf8', windowsHide: true, timeout: 120_000, maxBuffer: 4 * 1024 * 1024,
  });
  if (r.error || r.status !== 0) throw Object.assign(new Error('서버 원장을 읽지 못했다'), { code: r.error?.code || 'SSH_FAILED' });
  const 답 = JSON.parse(r.stdout);
  if (!답?.ok || !Array.isArray(답.줄)) throw Object.assign(new Error('원장 읽기 답의 꼴이 다르다'), { code: 'SHAPE_CHANGED' });
  return 답.줄;
}

/** 한 줄의 셈. 행들은 서버읽기가 낸 꼴이다. */
export function 셈(줄, 대상값, 행들, 지금) {
  const 내것 = 행들.filter((r) => 대상값.페르소나들.includes(r.페르소나) && 대상값.플랫폼들.includes(r.플랫폼) && r.때 >= 세기시작(줄) && r.때 <= 지금);
  const 낱말 = 내것.filter((r) => r.종류 === '낱말'), 답글 = 내것.filter((r) => r.종류 === '답글');
  const 사흘 = 지금 - 3 * 하루ms;
  const 사흘수 = (목록, p) => 목록.filter((r) => r.플랫폼 === p && r.때 > 사흘).length;
  const 플랫폼별 = Object.fromEntries(대상값.플랫폼들.map((p) => [p, { 낱말: 사흘수(낱말, p), 답글: 사흘수(답글, p) }]));
  // 멈춤 의심: 나흘 안에서 하루 넘은 낱말 댓글이 있는데 같은 나흘에 자동 공개 답글이 하나도 없다.
  const 나흘 = 지금 - 4 * 하루ms;
  const 묵은낱말 = 낱말.filter((r) => r.때 > 나흘 && r.때 <= 지금 - 하루ms).length;
  const 최근답글 = 답글.filter((r) => r.때 > 나흘).length;
  return { 모두: 낱말.length, 답글: 답글.length, 플랫폼별, 묵은낱말, 최근답글 };
}

/** 오늘 아침에 알릴 것. 셈값이 null이면 원장을 못 읽은 날이다. */
export function 알릴것(줄, 대상값, 셈값, 지금) {
  const 오늘 = 한국날(지금), 이벤트들 = [];
  const 알림 = (꼬리, title, detail) => 이벤트들.push({ id: `account-word-${줄.id}-${꼬리}-${오늘}`, kind: 'account_word', needs_attention: true, notify: true, title, detail });
  const 이름 = `${대상값.핸들} 「${줄.liveWord || 줄.word}」`;
  const 읽는날 = 읽는날들(줄), 몇째 = 읽는날.indexOf(오늘) + 1;
  if (몇째 > 0) {
    if (!셈값) 알림('count', `${이름} 댓글 셈을 못 읽었어요`, `서버 댓글 기록을 읽지 못했어요. node tools/댓글낱말점검.mjs로 다시 볼 수 있어요.`);
    else {
      const 나눔 = 대상값.플랫폼들.map((p) => `${플랫폼말[p] || p} ${셈값.플랫폼별[p].낱말}건과 ${셈값.플랫폼별[p].답글}건`).join(', ');
      let 글 = `지난 사흘 서버가 본 낱말 댓글과 자동 공개 답글은 ${나눔}이에요. ${날말(한국날(세기시작(줄)))}부터 모두 낱말 댓글 ${셈값.모두}건, 자동 공개 답글 ${셈값.답글}건이에요.`;
      // 서버는 메타가 먼저 답한 낱말 댓글을 원장에 남기지 않을 때가 있어(12-18 시험 댓글 여섯 가운데 둘만 남았고 답글 넷은 다 잡혔다) 큰 쪽으로 가른다.
      if (몇째 === 읽는날.length) 글 += Math.max(셈값.모두, 셈값.답글) < 10
        ? ' 14일에 10건이 안 돼서, 장에 적은 대로 끝줄 글을 한 번 바꿔 볼 차례예요.'
        : ' 14일에 10건을 넘었어요.';
      알림('count', `${이름} 댓글 ${몇째}번째 셈`, 글);
    }
  }
  if (줄.captionOn && 줄.captionUntil && 오늘 === 날더하기(줄.captionUntil, -2)) {
    const 셈글 = 셈값 ? ` 지금까지 낱말 댓글은 ${셈값.모두}건이에요.` : '';
    알림('until', `${이름} 끝줄이 ${날말(줄.captionUntil)}에 끝나요`,
      `새 몽골어 인스타그램 편 끝줄에 붙는 낱말 줄이 ${날말(줄.captionUntil)}까지예요. 이어 붙일지 정해 주세요. 정하지 않으면 그 뒤 편부터 원래 링크 줄로 돌아가요.${셈글}`);
  }
  if (셈값 && 셈값.묵은낱말 > 0 && 셈값.최근답글 === 0) {
    알림('stalled', `${이름} 자동 DM이 멈췄을 수 있어요`,
      `하루 넘은 낱말 댓글 ${셈값.묵은낱말}건에 자동 공개 답글이 하나도 안 보여요. Business Suite에서 자동화가 켜져 있는지 확인이 필요해요. 꺼져 있으면 끝줄도 함께 꺼야 해요.`);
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
  try { 행들 = await 읽기(조건); } catch (e) { 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60); }
  const 셈들 = 줄들.map((r, i) => ({ id: r.id, 셈: 행들 ? 셈(r, 대상들[i], 행들, 지금) : null }));
  const 이벤트들 = 줄들.flatMap((r, i) => 알릴것(r, 대상들[i], 셈들[i].셈, 지금));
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
    for (const s of 판.셈들) console.log(s.셈 ? `${s.id}: 처음부터 낱말 댓글 ${s.셈.모두}건, 자동 공개 답글 ${s.셈.답글}건, 지난 사흘 ${JSON.stringify(s.셈.플랫폼별)}` : `${s.id}: 셈 못 읽음(${판.까닭})`);
    if (!판.셈들.length) console.log('세는 중인 계정 낱말 줄이 없다');
    for (const e of 판.이벤트들) console.log(`알림 — ${e.title}: ${e.detail}`);
    if (판.셈들.length && !판.이벤트들.length) console.log(`${한국날(지금)} 아침에는 알릴 것이 없다`);
  }
}
