#!/usr/bin/env node
'use strict';
// 계정 낱말 댓글 셈의 서버 쪽 읽기(2026-12-19). tools/댓글낱말점검.mjs가 PC에서 ssh로 부른다.
//   sudo -n /opt/synk-auto/bin/node /srv/synk-auto/repo/tools/댓글낱말원장.cjs   (표준 입력: {"since":ms,"personas":[…],"platforms":[…]})
//   서버 사본(master를 따라가는 /srv/synk-auto/repo)의 이 파일만 돌고, PC는 조건 JSON만 넘긴다. 원장 자리는 고정이고 읽기만 한다.
//   댓글 글, 사람, id는 내보내지 않고 {페르소나, 플랫폼, 종류(낱말|답글), 때}만 낸다.
//     낱말 = dm_owned인 최상위 댓글(서버 댓글 소통이 계정 낱말 댓글을 DM 몫으로 비운 것).
//     답글 = 우리 계정이 단 답글(self_comment) 가운데 부모가 원장에 없거나 부모가 dm_owned인 것 — 거의 메타 자동 공개 답글이다
//            (사람이 인스타그램 앱에서 직접 단 답글도 같은 꼴이라 섞일 수 있다, 12-19 아스트라 GA3).
//            메타가 먼저 답한 낱말 댓글은 서버가 already_answered로 건너뛰며 원장에 적지 않아 그 답글의 부모가 원장 밖에 있고(12-18 수신 시험),
//            서버가 보낸 답글의 메아리는 부모가 보낸(sent) 항목이라 빠진다. 서버가 낱말 댓글에 단 답글은 낱말 댓글인지 글을 봐야 알아서
//            여기서 세지 않고 PC가 작업실 받은편지함의 outboundSent로 센다(tools/댓글낱말점검.mjs 받은편지함셈, 12-19 오리진).
const fs = require('node:fs');

const 원장자리 = '/srv/synk-auto/state/sns-comment-auto/state.json';
const 글목록 = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 64);

function 조건검사(조건) {
  if (!조건 || typeof 조건 !== 'object') return '조건이 객체가 아니다';
  if (!Number.isFinite(조건.since)) return 'since가 숫자가 아니다';
  if (!글목록(조건.personas) || !글목록(조건.platforms)) return 'personas나 platforms가 글 목록이 아니다';
  return null;
}

/** 원장 객체에서 조건에 맞는 줄만 낸다. 꼴이 다르면 ok:false다(빈 원장을 0건으로 읽지 않는다). */
function 원장셈(조건, 원장) {
  const 틀림 = 조건검사(조건);
  if (틀림) return { ok: false, 까닭: 'BAD_INPUT' };
  if (!원장 || typeof 원장 !== 'object' || !원장.items || typeof 원장.items !== 'object' || Array.isArray(원장.items)) return { ok: false, 까닭: 'NO_ITEMS' };
  const 항목들 = Object.entries(원장.items);
  // 부모 상태는 같은 플랫폼 안에서만 찾는다 — 다른 플랫폼의 같은 id가 덮지 않게(12-19 아스트라 GA3).
  const 플랫폼of = (k, x) => x.platform || String(k).split(':')[0];
  const 상태 = new Map();
  for (const [k, x] of 항목들) if (x && x.externalId) 상태.set(`${플랫폼of(k, x)}\u0000${x.externalId}`, x.status);
  const 줄 = [];
  for (const [k, x] of 항목들) {
    if (!x || typeof x !== 'object') continue;
    const 때 = typeof x.decidedAt === 'string' ? Date.parse(x.decidedAt) : NaN;
    if (!(때 >= 조건.since) || !조건.personas.includes(x.personaId)) continue;
    const 플랫폼 = 플랫폼of(k, x);
    if (!조건.platforms.includes(플랫폼)) continue;
    const 부모 = `${플랫폼}\u0000${x.parentExternalId}`;
    if (x.status === 'dm_owned' && !x.parentExternalId) 줄.push({ 페르소나: x.personaId, 플랫폼, 종류: '낱말', 때 });
    else if (x.reason === 'self_comment' && x.parentExternalId && (!상태.has(부모) || 상태.get(부모) === 'dm_owned'))
      줄.push({ 페르소나: x.personaId, 플랫폼, 종류: '답글', 때 });
  }
  return { ok: true, 줄 };
}

/** 조건 글을 먼저 보고, 맞을 때만 원장을 읽는다(12-19 아스트라 GA5). 읽기는 시험에서 바꿔 넣는다. */
function 읽고셈(조건글, 읽기 = () => fs.readFileSync(원장자리, 'utf8')) {
  let 조건;
  try { 조건 = JSON.parse(조건글); } catch { return { ok: false, 까닭: 'BAD_INPUT' }; }
  if (조건검사(조건)) return { ok: false, 까닭: 'BAD_INPUT' };
  let 원장;
  try { 원장 = JSON.parse(읽기()); } catch (e) { return { ok: false, 까닭: e && e.code === 'ENOENT' ? 'NO_LEDGER' : 'READ_FAILED' }; }
  // 셈 도중 예외도 꼴 있는 실패 한 줄로 낸다(12-19 아스트라 r2 GA1).
  try { return 원장셈(조건, 원장); } catch { return { ok: false, 까닭: 'READ_FAILED' }; }
}

module.exports = { 원장셈, 읽고셈, 원장자리 };

if (require.main === module) {
  let 조건글 = '';
  try { 조건글 = fs.readFileSync(0, 'utf8'); } catch { /* 빈 입력은 BAD_INPUT */ }
  process.stdout.write(JSON.stringify(읽고셈(조건글)) + '\n');
}
