#!/usr/bin/env node
'use strict';
// 계정 낱말 댓글 셈의 서버 쪽 읽기(2026-12-19). tools/댓글낱말점검.mjs가 PC에서 ssh로 부른다.
//   sudo -n /opt/synk-auto/bin/node /srv/synk-auto/repo/tools/댓글낱말원장.cjs   (표준 입력: {"since":ms,"personas":[…],"platforms":[…]})
//   서버 사본(master를 따라가는 /srv/synk-auto/repo)의 이 파일만 돌고, PC는 조건 JSON만 넘긴다. 원장 자리는 고정이고 읽기만 한다.
//   댓글 글, 사람, id는 내보내지 않고 {페르소나, 플랫폼, 종류(낱말|답글), 때}만 낸다.
//     낱말 = dm_owned인 최상위 댓글(서버 댓글 소통이 계정 낱말 댓글을 DM 몫으로 비운 것).
//     답글 = 우리 계정이 단 답글(self_comment) 가운데 부모가 원장에 없거나 부모가 dm_owned인 것.
//            메타 자동 공개 답글은 부모 id가 원장 밖 값으로 오고(12-18 수신 시험), 서버가 보낸 답글의 메아리는 부모가 보낸 항목이라 빠진다.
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
  const 상태 = new Map();
  for (const [, x] of 항목들) if (x && x.externalId) 상태.set(x.externalId, x.status);
  const 줄 = [];
  for (const [k, x] of 항목들) {
    if (!x || typeof x !== 'object') continue;
    const 때 = Date.parse(x.decidedAt);
    if (!(때 >= 조건.since) || !조건.personas.includes(x.personaId)) continue;
    const 플랫폼 = x.platform || String(k).split(':')[0];
    if (!조건.platforms.includes(플랫폼)) continue;
    if (x.status === 'dm_owned' && !x.parentExternalId) 줄.push({ 페르소나: x.personaId, 플랫폼, 종류: '낱말', 때 });
    else if (x.reason === 'self_comment' && x.parentExternalId && (!상태.has(x.parentExternalId) || 상태.get(x.parentExternalId) === 'dm_owned'))
      줄.push({ 페르소나: x.personaId, 플랫폼, 종류: '답글', 때 });
  }
  return { ok: true, 줄 };
}

module.exports = { 원장셈, 원장자리 };

if (require.main === module) {
  let 답;
  try {
    const 조건 = JSON.parse(fs.readFileSync(0, 'utf8'));
    답 = 원장셈(조건, JSON.parse(fs.readFileSync(원장자리, 'utf8')));
  } catch (e) {
    답 = { ok: false, 까닭: e && e.code === 'ENOENT' ? 'NO_LEDGER' : 'READ_FAILED' };
  }
  process.stdout.write(JSON.stringify(답) + '\n');
}
