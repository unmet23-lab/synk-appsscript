#!/usr/bin/env node
// 계정 낱말 댓글 셈(2026-12-19, 유호님 「응, 이어서 해」 — 12-18 「자동화로 해야해」의 후속).
//   계정 낱말 줄(docs/마케팅/댓글DM_계정낱말.json, 예: @synk.mn 「ТЕСТ」)이 걸려 있는 동안 아침 점검(tools/아침점검.js)이 매일 부른다.
//   서버 댓글 원장은 서버 사본의 tools/댓글낱말원장.cjs가 읽기만 하고, PC는 조건 JSON만 넘겨 {페르소나, 플랫폼, 종류, 때}만 받는다.
//   서버(작업실)가 낱말 댓글에 단 답글은 PC가 작업실 받은편지함을 읽어 가린다. 낱말 댓글인지는 글을 봐야 알아서 글은 이 프로세스
//   안에서만 보고, 밖으로는 {플랫폼, 때, 서버답글}만 낸다. 댓글 글, 사람, id는 어디에도 남기지 않는다.
//   하는 일(장 261214-MARKETING-mn-comment-dm-doors 「재는 값」, 12-19 오리진 「문제가 없는 날의 셈 값은 알림 대신 장 기록에」):
//     - 건 날에서 사흘마다 다섯 번(12-18에 걸었으면 12-21 · 12-24 · 12-27 · 12-30 · 1-2): 지난 사흘과 처음부터의 낱말 댓글,
//       메타 자동 공개 답글, 서버 답글 수를 줄의 originCard 장 기록에 적는다(공용 작업본에서 tools/오리진판.js 적기로 쓰고 그 장만 올린다).
//       알림은 보내지 않는다. 다섯째에는 세기 시작부터 꼭 14일(12-19 0시부터 1-2 0시 전까지) 수도 적고, 큰 쪽이 10건이 안 되면
//       끝줄 글을 한 번 바꿔 볼 차례라 알림으로도 보낸다. 장이 없거나 적지 못한 날은 그 셈을 알림으로 보낸다(값을 잃지 않게).
//     - 끝줄 끝나는 날 이틀 전: 이어 붙일지 정해 달라는 알림.
//     - 매일: 서버 원장이나 받은편지함을 못 읽었으면 그날 알림.
//     - 매일: 플랫폼마다, 나흘 안에 하루 넘은 낱말 댓글 가운데 그 플랫폼의 마지막 메타 자동 공개 답글보다 10분 넘게 뒤에 달린 것이
//       있으면 멈춤 의심 알림(앞선 답글은 뒤 댓글의 답으로 치지 않는다).
//     - 매일: 지난 이틀 동안 달린 낱말 댓글에 서버(작업실)가 보낸 답글이 있으면 알림 — 낱말 댓글은 메타 몫이다. 그 댓글에 우리 답글이
//       둘 이상인 것은 따로 센다(메타 자동 답글과 겹쳤을 수 있다; 사람이 앱에서 단 답글일 수도 있어 겹쳤다고 단정하지 않는다).
//   건 날은 수신 시험을 하는 날이라 세지 않고 다음 날 0시(한국)부터 센다. 방문과 시험 끝낸 수(14일 값)는 오리진 반응 판정이 잰다.
//   서버 원장에는 메타가 먼저 답한 낱말 댓글이 남지 않을 때가 있고(12-18 시험 댓글 여섯 가운데 둘), 메타 답글은 원장에서 낱말 댓글과
//   id로 이어지지 않아 두 수를 따로 세고 14일 판정은 큰 쪽으로 한다. 원장의 답글 셈은 부모가 서버가 답한 항목인 메아리를 빼므로
//   거의 메타 자동 공개 답글이다(사람이 인스타그램 앱에서 직접 단 답글도 같은 꼴이라 섞일 수 있다). 서버 답글은 받은편지함의
//   outboundSent(서버나 작업실에서 사람이 보낸 답글)로 따로 센다.
//   node tools/댓글낱말점검.mjs [--날 YYYY-MM-DD] [--json]   오늘(또는 그날 아침) 알릴 것, 장에 적을 것, 지금 셈을 보인다(장에는 쓰지 않는다)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { 페이지계정들 } = require('./lib/메타페이지대응.js');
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
  // 자동화는 페이지의 모든 채널에 걸린다. 줄에서 빠진 계정도 서버와 같이 함께 본다.
  const 열쇠 = 페이지계정들(줄?.accountKeys || []);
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

/** 작업실 받은편지함 행에서 줄마다 낱말 댓글만 골라 {플랫폼, 때, 서버답글}로 낸다(글 · 사람 · id는 내지 않는다).
 *  채널은 서버 거르기(검증.js)와 같은 열쇠(핸들, 주소, 페이지 번호)로 잇고, 낱말 판정도 서버의 isAccountWordComment를 그대로 쓴다.
 *  계정열쇠 하나라도 채널로 잇지 못하면 그 줄은 0건이 아니라 못 읽음(NO_CHANNEL)이다. */
export function 받은편지함셈(조건들, { 채널들, 행들, 계정, 검증, 공식핸들 = [] }) {
  const 답 = {}, 아는페이지 = 검증.아는페이지들(계정);
  // 행마다 서버(실행.js 낱말계정)와 같은 채널 정보를 만든다. 페이지 번호는 채널이 아니라 댓글에 적혀 있다.
  const 채널정보 = (ch, r) => ({ platform: ch.platform, handle: ch.handle, url: ch.url || ch.accountUrl, pageId: r?.sourceAccountId });
  for (const c of 조건들) {
    const 열쇠들 = 페이지계정들(c.accountKeys).map((k) => 검증.계정채널열쇠들(k, Object.hasOwn(계정, k) ? 계정[k] : null, 계정));
    const 모든열쇠 = new Set(열쇠들.flat());
    const 채널 = new Map();
    const 맞는열쇠 = (ch, r) => 검증.작업실채널열쇠들(채널정보(ch, r), 아는페이지).filter((k) => 모든열쇠.has(k));
    const 채널행 = new Map(채널들.map((ch) => [ch.id, []]));
    for (const r of 행들) if (r) 채널행.get(r.channelId)?.push(r);
    const 내행 = [];
    for (const ch of 채널들) {
      const 맞음 = new Set(맞는열쇠(ch));
      for (const r of 채널행.get(ch.id)) {
        const ks = 맞는열쇠(ch, r);
        if (ks.length) 내행.push(r);
        for (const k of ks) 맞음.add(k);
      }
      if (맞음.size) 채널.set(ch.id, { ...ch, 열쇠들: [...맞음], 핸들들: [ch.handle, ch.name].filter(Boolean) });
    }
    const 이은 = new Set([...채널.values()].flatMap((x) => x.열쇠들));
    if (!열쇠들.length || 열쇠들.some((ks) => !ks.some((k) => 이은.has(k)))) { 답[c.id] = { 까닭: 'NO_CHANNEL' }; continue; }
    // 우리 계정 글은 서버 댓글 소통과 같은 판정(isSelfComment: 작성자 id가 없으면 채널 · 공식 핸들 대조)으로 가린다(12-19 아스트라 GA5).
    const 우리글 = (r, ch) => 검증.isSelfComment(r, { channelHandles: ch.핸들들, officialHandles: 공식핸들 });
    // 이은 채널에 행이 하나도 없으면 받은편지함 꼴이 바뀌었거나 비어 온 것이다 — 0건으로 읽지 않는다(12-19 아스트라 GA4).
    if (!내행.length) { 답[c.id] = { 까닭: 'NO_ROWS' }; continue; }
    // 낱말 댓글마다 우리 계정 답글 수: 메타 자동 답글과 서버 답글이 함께 달렸는지(둘 이상) 본다(12-19 아스트라 GA2).
    const 우리답글 = new Map();
    for (const r of 내행) {
      if (!r.parentExternalId || !우리글(r, 채널.get(r.channelId))) continue;
      const k = `${r.channelId}\u0000${r.parentExternalId}`;
      우리답글.set(k, (우리답글.get(k) || 0) + 1);
    }
    const 색인 = { pageKeys: 아는페이지, accountWords: new Map([...모든열쇠].map((k) => [k, new Set(c.낱말들)])) };
    const 행 = [];
    for (const r of 내행) {
      const ch = 채널.get(r.channelId);
      if (r.parentExternalId || 우리글(r, ch)) continue;
      const 때 = typeof r.createdAt === 'string' ? Date.parse(r.createdAt) : NaN;
      if (!(때 >= c.since)) continue;
      if (!검증.isAccountWordComment(r, 색인, 채널정보(ch, r))) continue;
      행.push({ 플랫폼: ch.platform, 때, 서버답글: r.outboundSent === true, 우리답글: 우리답글.get(`${r.channelId}\u0000${r.externalId}`) || 0 });
    }
    답[c.id] = { 행 };
  }
  return 답;
}

/** PC에서 작업실 받은편지함을 읽는다(윈도 자격 증명). 시험 안에서는 읽지 않는다. 받은편지함 칸이 배열이 아니면 0건이 아니라 실패다. */
async function 받은편지함읽기(조건들) {
  if (process.env.NODE_TEST_CONTEXT) throw Object.assign(new Error('시험 안에서는 받은편지함을 읽지 않는다'), { code: 'TEST' });
  const w = require('./sns댓글소통/lib/워크스페이스.js');
  const ws = await (await w.connect()).getWorkspace();
  if (!Array.isArray(ws?.inbox)) throw Object.assign(new Error('받은편지함 꼴이 다르다'), { code: 'SHAPE_CHANGED' });
  const 페르소나 = require('../docs/마케팅/댓글소통_페르소나.json');
  return 받은편지함셈(조건들, {
    채널들: w.buildChannels(ws), 행들: w.normalizeRows(ws),
    계정: require('../docs/마케팅/sns-계정.json').accounts || {}, 검증: require('./sns댓글소통/lib/검증.js'),
    공식핸들: Array.isArray(페르소나.officialHandles) ? 페르소나.officialHandles : [],
  });
}

/** 셈 줄을 장 기록에 적는다: 공용 작업본에서 tools/오리진판.js 적기로 그 장에 한 줄을 넣고, 그 장 파일만 올린다(tools/lib/장부올리기.js).
 *  운영 사본(아침 점검이 도는 곳)은 판 파일을 고치면 origin을 따라가지 못하므로 쓰지 않는다. 같은 표가 이미 있으면 다시 적지 않는다.
 *  적은 뒤 올리지 못해도 줄은 공용 작업본에 남고 다음에 올릴 때 같이 올라가므로 적은 것으로 본다. */
async function 장에적기({ 카드, 표, 글 }) {
  if (process.env.NODE_TEST_CONTEXT) return { ok: false, 까닭: 'TEST' };
  if (typeof 카드 !== 'string' || !/^\d{6}-[A-Z]+-[a-z0-9-]+$/.test(카드)) return { ok: false, 까닭: 'BAD_CARD' };
  const { 공용작업본 } = require('./lib/공용작업본.js');
  const { 장부올리기, 공용작업본인가 } = require('./lib/장부올리기.js');
  const 공용 = 공용작업본(path.join(여기, '..'));
  // 운영 사본은 공용 저장소의 워크트리라 공용 작업본을 가리킨다. 짜임이 바뀌어 다른 곳을 가리키면 쓰지 않는다(운영 사본의 판을 고치지 않게).
  if (!공용작업본인가(공용)) return { ok: false, 까닭: 'NOT_SHARED' };
  const 상대 = `docs/오리진/판/${카드}.md`;
  let 원래;
  try { 원래 = fs.readFileSync(path.join(공용, 상대), 'utf8'); } catch { return { ok: false, 까닭: 'NO_CARD' }; }
  if (원래.includes(표)) return { ok: true, 이미: true };
  const 환경 = { ...process.env };
  for (const k of ['SYNK_ORIGIN_BOARD_DIR', 'SYNK_ORIGIN_LEASE_DB']) delete 환경[k];
  const r = spawnSync(process.execPath, [path.join(공용, 'tools', '오리진판.js'), '적기', 카드, '--글', 글, '--누가', '아침 점검(자동)', '--선점안함'],
    { cwd: 공용, env: 환경, encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  if (r.error || r.status !== 0) return { ok: false, 까닭: 'BOARD_WRITE_FAILED' };
  const 올림 = await 장부올리기([상대], `오리진 판: ${카드} 계정 낱말 셈 한 줄(아침 점검)`, { 저장소: 공용 });
  return { ok: true, 올림: 올림?.결과 || null };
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

/** 받은편지함에서 본 서버 답글 셈. 행은 받은편지함셈이 그 줄에 낸 꼴이다. 최근은 지난 이틀 동안 달린 낱말 댓글만 본다
 *  (서버는 몇 분 안에 답하므로 이틀이면 아침 9시 바로 앞에 달린 댓글도 다음 아침에 잡힌다). 서버 답글 하나만으로는 메타도 답했는지
 *  모르므로, 그 댓글에 우리 계정 답글이 둘 이상 달린 것만 겹침 가능으로 따로 센다(12-19 아스트라 GA2). 사람이 앱에서 단 답글도
 *  우리 답글이라 둘 이상이어도 메타 답글과 겹쳤다고 단정하지 않는다(12-19 아스트라 r2 GA2). */
export function 서버셈(줄, 대상값, 받은행, 지금) {
  const 시작 = 세기시작(줄), 사흘 = 지금 - 3 * 하루ms, 이틀 = 지금 - 2 * 하루ms, 끝 = 열나흘끝(줄);
  const 답 = 받은행.filter((r) => r.서버답글 && r.때 >= 시작 && r.때 <= 지금 && 대상값.플랫폼들.includes(r.플랫폼));
  return {
    플랫폼별: Object.fromEntries(대상값.플랫폼들.map((p) => [p, 답.filter((r) => r.플랫폼 === p && r.때 > 사흘).length])),
    모두: 답.length,
    열나흘: 답.filter((r) => r.때 < 끝).length,
    최근: 대상값.플랫폼들.map((p) => {
      const 그 = 답.filter((r) => r.플랫폼 === p && r.때 > 이틀);
      return { 플랫폼: p, 건: 그.length, 겹침: 그.filter((r) => Number(r.우리답글) >= 2).length };
    }).filter((x) => x.건 > 0),
  };
}

/** 셈 줄 글. 장 기록과, 장에 못 적은 날의 알림이 같은 글을 쓴다. */
function 셈글(줄, 대상값, 셈값, 서버값, 몇째, 마지막) {
  const 서버 = (n) => (서버값 ? `, 서버 답글 ${n}건` : '');
  const 나눔 = 대상값.플랫폼들.map((p) => `${플랫폼이름(p)} 낱말 댓글 ${셈값.플랫폼별[p].낱말}건, 메타 자동 공개 답글 ${셈값.플랫폼별[p].답글}건${서버(서버값?.플랫폼별[p])}`).join('; ');
  let 글 = `지난 사흘 ${나눔}. ${날말(한국날(세기시작(줄)))}부터 모두 낱말 댓글 ${셈값.모두}건, 메타 자동 공개 답글 ${셈값.답글}건${서버(서버값?.모두)}.`;
  if (!서버값) 글 += ' 서버 답글은 받은편지함을 못 읽어 세지 못했어요.';
  let 모자람 = false;
  if (몇째 === 마지막) {
    const 큰쪽 = Math.max(셈값.열나흘.낱말, 셈값.열나흘.답글);
    모자람 = 큰쪽 < 10;
    글 += ` ${날말(한국날(열나흘끝(줄) - 1))}까지 14일 동안은 낱말 댓글 ${셈값.열나흘.낱말}건, 메타 자동 공개 답글 ${셈값.열나흘.답글}건이에요.`;
    글 += 모자람 ? ' 10건이 안 돼서, 장에 적은 대로 끝줄 글을 한 번 바꿔 볼 차례예요.' : ' 10건을 채웠어요.';
  }
  return { 글, 모자람 };
}

/** 오늘 아침에 알릴 것. 셈값이 null이면 원장을 못 읽은 날, 서버값이 null이면 받은편지함을 못 읽은 날이다.
 *  읽는 날의 셈 알림에는 장에 적을 기록(카드 · 표 · 글)이 붙는다. 점검이 장에 적으면 그 알림은 빠진다(남김이면 그대로 간다). */
export function 알릴것(줄, 대상값, 셈값, 지금, 못셈까닭 = null, 서버값 = null, 받은까닭 = null) {
  const 오늘 = 한국날(지금), 이벤트들 = [];
  const 알림 = (꼬리, title, detail, 덧 = {}) => 이벤트들.push({ id: `account-word-${줄.id}-${꼬리}-${오늘}`, kind: 'account_word', needs_attention: true, notify: true, title, detail, ...덧 });
  const 이름 = `${대상값.핸들} 「${줄.liveWord || 줄.word}」`;
  const 읽는날 = 읽는날들(줄), 몇째 = 읽는날.indexOf(오늘) + 1;
  // 못 읽은 날은 셈 싣는 날이 아니어도 그날 알린다 — 다섯째 셈 뒤에도 멈춤 의심이 조용히 꺼지지 않게(12-19 카본 A1).
  if (!셈값) 알림('unread', `${이름} 댓글 셈을 못 읽었어요`, 못셈까닭 === 'NO_TARGET'
      ? '계정 낱말 줄의 계정이 댓글 소통 페르소나나 SNS 계정 목록에 없어 셀 수 없어요. 계정열쇠를 확인해 주세요.'
      : `서버 댓글 기록을 읽지 못해 오늘은 셈과 멈춤 확인을 못 했어요(${못셈까닭 || '까닭 모름'}). node tools/댓글낱말점검.mjs로 다시 볼 수 있어요.`);
  // 받은편지함을 못 읽은 날도 그날 알린다 — 서버 겹침 답글이 조용히 안 보이게 되지 않게. 계정이 목록에 없는 줄은 위 한 줄로 충분하다.
  if (!서버값 && 못셈까닭 !== 'NO_TARGET') 알림('inbox-unread', `${이름} 서버 답글 겹침을 못 봤어요`,
    `작업실 받은편지함을 읽지 못해 오늘은 서버가 낱말 댓글에 답글을 겹쳐 달았는지 확인을 못 했어요(${받은까닭 || '까닭 모름'}). node tools/댓글낱말점검.mjs로 다시 볼 수 있어요.`);
  if (몇째 > 0 && 셈값) {
    const { 글, 모자람 } = 셈글(줄, 대상값, 셈값, 서버값, 몇째, 읽는날.length);
    const 표 = `계정 낱말 ${줄.id} ${몇째}번째 셈(${오늘})`;
    // 문제 없는 셈은 장 기록으로만 간다(12-19 오리진). 다섯째에 10건이 안 되면 할 일이 생기므로 알림으로도 보낸다.
    알림('count', 모자람 ? `${이름} 14일 셈이 10건이 안 돼요` : `${이름} 댓글 ${몇째}번째 셈`, 글,
      { 기록: { 카드: 줄.originCard || null, 표, 글: `${표}: ${글}` }, 남김: 모자람 });
  }
  if (줄.captionOn && 줄.captionUntil && 오늘 === 날더하기(줄.captionUntil, -2)) {
    const 지금까지 = 셈값 ? ` 지금까지 낱말 댓글은 ${셈값.모두}건, 메타 자동 공개 답글은 ${셈값.답글}건이에요.` : '';
    알림('until', `${이름} 끝줄이 ${날말(줄.captionUntil)}에 끝나요`,
      `새 몽골어 인스타그램 편 끝줄에 붙는 낱말 줄이 ${날말(줄.captionUntil)}까지예요. 이어 붙일지 정해 주세요. 정하지 않으면 그 뒤 편부터 원래 링크 줄로 돌아가요.${지금까지}`);
  }
  if (셈값?.멈춤?.length) {
    const 어디 = 셈값.멈춤.map((x) => `${플랫폼이름(x.플랫폼)}에서 하루 넘은 낱말 댓글 ${x.묵은낱말}건`).join(', ');
    알림('stalled', `${이름} 자동 DM이 멈췄을 수 있어요`,
      `${어디}에 메타 자동 공개 답글이 하나도 안 보여요. Business Suite에서 자동화가 켜져 있는지 확인이 필요해요. 꺼져 있으면 끝줄도 함께 꺼야 해요.`);
  }
  if (서버값?.최근?.length) {
    const 어디 = 서버값.최근.map((x) => `${플랫폼이름(x.플랫폼)} ${x.건}건${x.겹침 ? `(그 가운데 우리 답글이 둘 이상 달린 것 ${x.겹침}건, 메타 자동 답글과 겹쳤을 수 있어요)` : ''}`).join(', ');
    알림('overlap', `${이름} 낱말 댓글에 서버 답글이 달렸어요`,
      `지난 이틀 동안 달린 낱말 댓글 가운데 ${어디}에 서버(작업실)가 보낸 답글이 있어요. 낱말 댓글은 메타 자동화가 DM과 공개 답글로 맡는 몫이라, 서버 댓글 소통이 이 낱말 댓글을 DM 몫으로 거르는지 확인이 필요해요.`);
  }
  return 이벤트들;
}

/** 아침 점검이 부르는 입구. 읽기 · 받은편지함 · 적기를 넘기면 서버 · 작업실 · 판을 부르지 않는다(시험용). 적기가 null이면 장에 쓰지 않고 보이기만 한다. */
export async function 점검({ 지금 = Date.now(), 읽기 = 서버읽기, 받은편지함 = 받은편지함읽기, 적기 = 장에적기, 낱말 = require('./lib/댓글DM계정낱말.js'), 줄파일 } = {}) {
  const 읽음 = 낱말.읽기(줄파일);
  if (!읽음.ok) throw Object.assign(new Error(`계정 낱말 파일: ${읽음.까닭}`), { code: 'ROWS_INVALID' });
  const 줄들 = 읽음.rows.filter((r) => 낱말.자동화켜짐(r) && 지금 >= 세기시작(r));
  if (!줄들.length) return { 이벤트들: [], 셈들: [], 기록들: [] };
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
  // 받은편지함은 대상이 있는 줄만 한 번에 읽는다. 원장을 못 읽은 날에도 겹침은 따로 본다.
  const 받을줄 = 줄들.filter((r, i) => 대상들[i].짝들.length);
  let 받은 = {}, 받은까닭 = null;
  if (받을줄.length) {
    try {
      받은 = await 받은편지함(받을줄.map((r) => ({ id: r.id, accountKeys: r.accountKeys, 낱말들: [r.liveWord || r.word], since: 세기시작(r) })));
      if (!받은 || typeof 받은 !== 'object') throw Object.assign(new Error('받은편지함 답의 꼴이 다르다'), { code: 'SHAPE_CHANGED' });
    } catch (e) { 받은 = {}; 받은까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60); }
  }
  // 대상이 빈 줄은 다른 줄이 읽혀도 0건으로 세지 않고 그 줄만 못 셈이다(12-19 아스트라 GA2).
  const 셈들 = 줄들.map((r, i) => {
    const 빔 = !대상들[i].짝들.length;
    const 편지 = 빔 ? null : Object.hasOwn(받은, r.id) ? 받은[r.id] : null;
    const 서버 = Array.isArray(편지?.행) ? 서버셈(r, 대상들[i], 편지.행, 지금) : null;
    return {
      id: r.id, 셈: 행들 && !빔 ? 셈(r, 대상들[i], 행들, 지금) : null, 서버,
      ...(빔 ? { 까닭: 'NO_TARGET' } : !행들 && { 까닭 }),
      ...(!빔 && !서버 && { 받은까닭: 편지?.까닭 || 받은까닭 || 'SHAPE_CHANGED' }),
    };
  });
  const 이벤트들 = [], 기록들 = [];
  for (const [i, r] of 줄들.entries()) {
    for (const e of 알릴것(r, 대상들[i], 셈들[i].셈, 지금, 셈들[i].까닭, 셈들[i].서버, 셈들[i].받은까닭)) {
      const { 기록, 남김, ...알림 } = e;
      if (!기록) { 이벤트들.push(알림); continue; }
      let 결과;
      if (적기 === null) 결과 = { ok: false, 까닭: 'PREVIEW' };
      else if (!기록.카드) 결과 = { ok: false, 까닭: 'NO_CARD' };
      else {
        try { 결과 = await 적기(기록); } catch (err) { 결과 = { ok: false, 까닭: String(err?.code || err?.name || 'UNKNOWN').slice(0, 60) }; }
        // 적은 것은 ok가 꼭 true일 때만 본다 — { ok: 'false' } 같은 답이 셈 알림을 지우지 않게(12-19 아스트라 GA6)
        if (결과?.ok !== true) 결과 = { ok: false, 까닭: typeof 결과?.까닭 === 'string' && 결과.까닭 ? 결과.까닭.slice(0, 60) : 'UNKNOWN' };
      }
      기록들.push({ id: r.id, ...기록, 결과 });
      // 장에 적었으면 문제 없는 셈은 알림으로 보내지 않는다. 못 적은 날은 값을 잃지 않게 알림으로 보낸다(보이기만 하는 실행은 빼고).
      // 남기는 알림(다섯째 10건 미만)도 못 적었으면 그 까닭을 붙인다(12-19 아스트라 GA7).
      const 못적음 = !결과.ok && 결과.까닭 !== 'PREVIEW';
      if (못적음) 이벤트들.push({ ...알림, detail: `${알림.detail} 장 기록에 적지 못해 알림으로 보내요(${결과.까닭}).` });
      else if (남김) 이벤트들.push(알림);
    }
  }
  return { 이벤트들, 셈들, 기록들, ...(까닭 && { 까닭 }) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const 인자 = process.argv.slice(2);
  const 날 = 인자.includes('--날') ? 인자[인자.indexOf('--날') + 1] : null;
  if (날 && !/^\d{4}-\d\d-\d\d$/.test(날)) { console.error('쓰임: node tools/댓글낱말점검.mjs [--날 YYYY-MM-DD] [--json]'); process.exit(2); }
  const 지금 = 날 ? 한국0시(날) + 9 * 시간ms : Date.now();
  // 손으로 보는 실행은 장에 쓰지 않는다 — 장 기록은 아침 점검만 적는다.
  const 판 = await 점검({ 지금, 적기: null });
  if (인자.includes('--json')) console.log(JSON.stringify(판, null, 1));
  else {
    for (const s of 판.셈들) {
      console.log(s.셈 ? `${s.id}: 처음부터 낱말 댓글 ${s.셈.모두}건, 메타 자동 공개 답글 ${s.셈.답글}건, 지난 사흘 ${JSON.stringify(s.셈.플랫폼별)}` : `${s.id}: 셈 못 읽음(${s.까닭 || 판.까닭})`);
      console.log(s.서버 ? `${s.id}: 서버 답글 처음부터 ${s.서버.모두}건, 지난 사흘 ${JSON.stringify(s.서버.플랫폼별)}, 지난 이틀 서버 답글 ${s.서버.최근.length ? JSON.stringify(s.서버.최근) : '없음'}` : (s.까닭 === 'NO_TARGET' ? `${s.id}: 받은편지함 묻지 않음(NO_TARGET)` : `${s.id}: 받은편지함 못 읽음(${s.받은까닭})`));
    }
    if (!판.셈들.length) console.log('세는 중인 계정 낱말 줄이 없다');
    for (const k of 판.기록들) console.log(`장 기록 ${k.카드 || '(장 없음)'}에 적을 것 — ${k.글}`);
    for (const e of 판.이벤트들) console.log(`알림 — ${e.title}: ${e.detail}`);
    if (판.셈들.length && !판.이벤트들.length) console.log(`${한국날(지금)} 아침에는 알릴 것이 없다`);
  }
}
