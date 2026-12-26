#!/usr/bin/env node
/* 결과 감시: 「예약됨」이나 「성공」이라는 글 대신, 실제로 나온 결과와 마지막으로 나온 때를 하루 한 번 센다(2026-12-24).
 *
 *   node tools/결과감시.mjs           늦었거나 빈 것만 한 줄씩
 *   node tools/결과감시.mjs --모두     잰 것 전부와 마지막으로 나온 때
 *
 * 세는 것은 셋이다: 어제 걸어 둔 편이 실제로 나갔나, 예약마다 언제 마지막으로 성공했나, 받아 오거나 공개한 자료가 언제 것인가.
 * 읽기만 하고, 셋째에서 볼 것은 결과감시.json에 적는다. 아침 점검은 아침줄({ 지금 })을 부른다.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const require = createRequire(import.meta.url);
const { 실패인가, 연속실패, 이력파일, 이력읽기 } = require('./예약결과.js');

const 뿌리 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 시간 = 3_600_000;
const 하루 = 24 * 시간;
const 한국 = (ms) => new Date(ms + 9 * 시간).toISOString();
const 한국날 = (ms) => 한국(ms).slice(0, 10);
const 날말 = (ms) => `${Number(한국(ms).slice(5, 7))}월 ${Number(한국(ms).slice(8, 10))}일`;
const 지난말 = (ms) => (ms >= 2 * 하루 ? `${Math.floor(ms / 하루)}일` : `${Math.floor(ms / 시간)}시간`);
/** 돌리던 명령이 깨지면 끝 코드 숫자가 아니라 그 명령이 남긴 오류 글을 까닭으로 쓴다. */
function 까닭말(e) {
  if (e?.killed) return '3분 안에 끝나지 않음';
  const 글 = typeof e?.code === 'string' ? e.code : String(e?.stderr || e?.message || e).trim();
  return (/^\w*Error\b.*/m.exec(글)?.[0] ?? 글.split('\n')[0]).slice(0, 80);
}
const 돌리기 = (파일, 인자들) => promisify(execFile)(파일 === 'node' ? process.execPath : 파일, 인자들,
  { cwd: 뿌리, windowsHide: true, timeout: 180_000, maxBuffer: 64 * 1024 * 1024 }).then((r) => r.stdout);

/* ── 어제 나갔어야 할 편 ── */

const 안나감 = '예약했지만 안 나감';

/** 작업실 서버의 실제 게시 기록과 맞춘 판들. 서버가 실패로 본 판은 장부에 「예약됨」이어도 「실패」로 나온다(tools/예약큐.js). */
async function 걸어둔판(지금, 덧인자 = []) {
  const 판 = JSON.parse(await 돌리기('node', ['tools/예약큐.js', '--json', '--오늘', 한국날(지금 - 2 * 하루), '--일수', '3', '--지금', new Date(지금).toISOString(), ...덧인자]));
  const 받은때 = Date.parse(판.server?.checkedAt ?? '');
  const 모음 = new Map();
  for (const 줄 of Object.values(판.brands)) for (const 칸 of [줄.byDay, 줄.plateDays]) for (const 편 of Object.values(칸).flat()) {
    for (const p of 편.plates) {
      // 작업실 서버가 직접 올리는 판인데 시각이 두 시간 지나도 「예약됨」이면 서버가 멈춘 것이다. 예약큐는 이것을 알리지 않는다
      const 멈춤 = p.method === '작업실' && p.state === '예약됨';
      // 서버 기록은 이 PC가 받아 둔 것이다. 나갈 시각에서 두 시간이 지난 뒤에 받은 것이 아니면, 받은 다음에 승인하거나 걸어서 나갔을 수 있다.
      // 그래서 그때의 「승인 대기」와 「서버에 없음」은 믿지 않고 「예약됨」(나갔는지 알 수 없음)으로 둔다. 실패와 게시됨은 언제 받았든 바뀌지 않는다
      const 뒤에받음 = 받은때 > Date.parse(p.time) + 2 * 시간;
      const 상태 = 뒤에받음 ? (p.unseen || 멈춤 ? 안나감 : p.state) : /^(승인 대기|서버에 없음)$/.test(p.state) ? '예약됨' : p.state;
      모음.set([p.account, p.time, 편.folder].join('|'), { 계정: p.account, 때: p.time, 상태, 편: 편.folder });
    }
  }
  if (!모음.size) throw new Error('docs/마케팅에서 사흘 동안의 편을 하나도 찾지 못함');
  return [...모음.values()];
}

/** 서버가 글을 모으지 않는 블로그는, 장부가 「예약됨」이면 공개 글 목록(RSS)에 그 시각의 글이 있는지 본다. 목록을 못 읽으면 그대로 둔다. */
export async function 블로그확인(판들, 글목록, 읽기 = 주소글) {
  for (const p of 판들) {
    if (p.상태 !== '예약됨' || !글목록[p.계정]) continue;
    const 글때들 = [...(await 읽기(글목록[p.계정]).catch(() => '')).matchAll(/<pubDate>([^<]+)/g)].map((m) => Date.parse(m[1]));
    if (글때들.length) p.상태 = 글때들.some((t) => Math.abs(t - Date.parse(p.때)) <= 6 * 시간) ? '게시됨' : 안나감;
  }
  return 판들;
}

/** 순수: 그날 나갔어야 할 판. 일부러 거둔 판(보류)은 세지 않는다. */
export const 그날판 = (판들, 날) => 판들.filter((p) => p.상태 !== '보류' && Number.isFinite(Date.parse(p.때)) && 한국날(Date.parse(p.때)) === 날);

/**
 * 순수: 그날 몇 개가 나갔나. 예약을 아예 걸지 않은 판은 예약큐가 두 시간 뒤에 텔레그램으로 알리므로, 걸었다고 믿은 판이 안 나갔거나
 * 하나도 안 나간 날만 아침에 말한다. 아직 「예약됨」인 판은 로그인해야 볼 수 있는 채널이라 나갔는지 모른다고만 센다.
 * 「확인 필요」는 올리다 끊겨 작업실 서버도 결과를 모르는 판이다. 이미 나갔을 수 있으니 안 나갔다고 하지 않고, 다시 올리기 전에 채널부터 보라고 한다.
 */
export function 게시셈(판들, 날) {
  const 어제 = `어제(${날말(Date.parse(날))})`;
  const 안알려짐 = 판들.filter((p) => p.상태 === '확인 필요');
  const 모름 = 판들.filter((p) => p.상태 === '예약됨').length + 안알려짐.length;
  const 빠짐 = 판들.filter((p) => !['게시됨', '예약됨', '확인 필요'].includes(p.상태)).sort((a, b) => !a.상태 - !b.상태);
  const 부르기 = (들, 덧 = () => '') => 들.slice(0, 4).map((p) => `${p.계정} 「${p.편.replace(/_\d{8}$/, '').replaceAll('_', ' ')}」${덧(p)}`).join(', ') + (들.length > 4 ? ` 외 ${들.length - 4}개` : '');
  return {
    이름: `어제 나간 편 ${판들.length - 모름 - 빠짐.length}/${판들.length}${모름 ? `(확인할 길 없음 ${모름})` : ''}`,
    문제: !판들.length ? `${어제}는 나가기로 한 편이 하나도 없었어요`
      : [빠짐.length && `${어제} 나갔어야 할 ${판들.length}개 가운데 ${빠짐.length}개가 안 나갔어요: ${부르기(빠짐, (p) => `(${p.상태 || '예약도 안 걸림'})`)}`,
        안알려짐.length && `${어제} 올리다 끊겨 나갔는지 모르는 편이 ${안알려짐.length}개 있어요. 다시 올리기 전에 채널에서 확인해 주세요: ${부르기(안알려짐)}`].filter(Boolean).join(' ') || null,
    이미알림: !안알려짐.length && 빠짐.length && 빠짐.length < 판들.length && 빠짐.every((p) => !p.상태) ? '예약큐 텔레그램' : null,
  };
}

/* ── 예약마다 마지막으로 성공한 때 ── */

/** 순수: 보통 도는 간격의 두 배에 하루를 더한 동안 성공이 없으면 늦은 것이다. 껐거나 지운 예약, 아직 끝난 적이 없는 예약은 세지 않는다. */
export function 예약셈(이력, 지금, 뺄것 = {}) {
  const 알리는중 = new Set(연속실패(이력, { 지금: new Date(지금) }).map((x) => x.키));
  const 나옴 = [];
  for (const [키, t] of Object.entries(이력.작업)) {
    if (t.상태 === 'Disabled' || 키 in 뺄것 || Date.parse(이력.갱신) - Date.parse(t.본때) > 하루) continue;
    const 끝난 = t.실행.map((r) => ({ 때: Date.parse(r.때), 성공: (r.결과 >>> 0) === 0, 실패: 실패인가(r.결과) })).filter((r) => r.성공 || r.실패).sort((a, b) => a.때 - b.때);
    if (!끝난.length) continue;
    const 사이 = 끝난.slice(1).map((r, i) => r.때 - 끝난[i].때).sort((a, b) => a - b);
    const 한도 = 2 * (사이[Math.floor(사이.length / 2)] ?? 7 * 하루) + 하루;
    const 성공 = 끝난.findLast((r) => r.성공)?.때 ?? null;
    const 늦음 = 지금 - (성공 ?? 끝난[0].때) > 한도;
    나옴.push({ 이름: `예약 「${키}」`, 때: 성공, 한도, 이미알림: 알리는중.has(키) ? '손볼 SYNK 예약' : null,
      문제: 늦음 ? `예약 「${키}」: ${성공 ? `${지난말(지금 - 성공)}째 성공이 없어요(마지막 성공 ${날말(성공)})` : '남은 기록에 성공이 한 번도 없어요'}` : null });
  }
  return 나옴;
}

/* ── 받아 오거나 공개한 자료의 때 ── */

const 펴기 = (p) => path.resolve(뿌리, p.replace(/^~/, os.homedir()).replace(/%(\w+)%/g, (_, k) => process.env[k] || ''));

/** 폴더면 이름 차례로 끝 다섯 파일의 이름과 내용을 이어 준다(날짜가 이름에 있는 것과 내용에 있는 것을 같은 식으로 찾는다). */
function 파일글(p) {
  const 자리 = 펴기(p);
  if (!fs.statSync(자리).isDirectory()) return fs.readFileSync(자리, 'utf8');
  return fs.readdirSync(자리).sort().slice(-5).map((f) => `${f}\n${fs.readFileSync(path.join(자리, f), 'utf8')}`).join('\n');
}

async function 주소글(주소) {
  for (let 번 = 1; ; 번 += 1) {
    try {
      const r = await fetch(주소, { signal: AbortSignal.timeout(20_000), headers: { 'cache-control': 'no-cache' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) { if (번 === 3) throw e; await new Promise((r) => setTimeout(r, 5_000)); }
  }
}

const 글읽기 = (것) => (것.파일 ? 파일글(것.파일) : 것.주소 ? 주소글(것.주소) : 돌리기(것.명령[0], 것.명령.slice(1)));

/** 글에서 찾은 날짜(열 자리 숫자면 1970년부터 센 초) 가운데 가장 새것. 잘못 적힌 먼 앞날은 버린다(그 하나 때문에 감시가 조용해지지 않게). */
export function 새때(글, 찾기, 지금) {
  const 때들 = [...글.matchAll(new RegExp(찾기, 'gm'))].map((m) => (/^\d{10}$/.test(m[1]) ? m[1] * 1000 : Date.parse(m[1]))).filter((t) => t <= 지금 + 하루);
  if (!때들.length) throw new Error('날짜를 찾지 못함');
  return Math.max(...때들);
}

export async function 자료셈(것, 지금, 읽기 = 글읽기) {
  const 줄 = { 이름: 것.이름, 때: null, 한도: 것.한도시간 ? 것.한도시간 * 시간 : null, 이미알림: 것.이미알림 || null, 먼저: Boolean(것.먼저), 문제: null };
  let 글, 때 = null;
  try { 글 = await 읽기(것); if (것.찾기) 때 = 새때(글, 것.찾기, 지금); } catch (e) {
    // 때를 재지 않는 명령은 끝 코드가 곧 답이다
    return { ...줄, 문제: 것.찾기 ? `${것.이름}: 확인하지 못했어요(${까닭말(e)})` : 것.늦으면 };
  }
  // 명령이 since로 답하면 그날부터 찾아봤는데 하나도 없었다는 뜻이다. 찾아본 첫날을 마지막으로 나온 날처럼 말하지 않는다
  const 없었음 = 것.명령 && /"since":/.test(글);
  if (!없었음) 줄.때 = 때;
  if (때 !== null && 지금 - 때 > 줄.한도) 줄.문제 = `${것.늦으면}(${없었음 ? `지난 ${Math.round((지금 - 때) / 하루)}일 내내` : `마지막 ${날말(때)}, ${지난말(지금 - 때)} 전`})`;
  return 줄;
}

/* ── 모아 보기 ── */

export async function 결과보기({ 지금 = Date.now(), 목록 = JSON.parse(fs.readFileSync(path.join(뿌리, 'tools', '결과감시.json'), 'utf8')), 예약큐인자 = [] } = {}) {
  const ms = Number(지금); // 아침 점검은 Date를 넘긴다
  const 어제 = 한국날(ms - 하루);
  const 게시 = 걸어둔판(ms, 예약큐인자).then(async (판들) => 게시셈(await 블로그확인(그날판(판들, 어제), 목록.블로그글목록), 어제))
    .catch((e) => ({ 이름: '어제 나간 편', 문제: `어제 나간 편을 세지 못했어요(${까닭말(e)})` }));
  let 예약;
  try { 예약 = 예약셈(이력읽기(이력파일()), ms, 목록.예약에서뺌); } catch (e) { 예약 = [{ 이름: '예약 이력', 문제: `예약이 언제 성공했는지 읽지 못했어요(${까닭말(e)})` }]; }
  return [await 게시, ...예약, ...await Promise.all(목록.볼것.map((것) => 자료셈(것, ms)))];
}

/** 아침 점검이 부른다. 다른 점검이 이미 알리는 것은 두 번 말하지 않는다. 알림은 앞의 몇 건만 싣고 자르니, 돈이 걸린 것(먼저)을 맨 앞에 세운다. */
export async function 아침줄(옵션) {
  const { 앞 = [], 뒤 = [] } = Object.groupBy((await 결과보기(옵션)).filter((x) => x.문제 && !x.이미알림), (x) => (x.먼저 ? '앞' : '뒤'));
  return [...앞, ...뒤].map((x) => x.문제);
}

async function 손으로보기(모두) {
  const 결과 = await 결과보기();
  if (모두) {
    for (const x of 결과) console.log(`${x.문제 ? '늦음' : '제때'}  ${x.이름}${x.때 ? `  마지막 ${한국(x.때).slice(0, 16).replace('T', ' ')}` : ''}${x.이미알림 ? `  (${x.이미알림}에서 알림)` : ''}`);
    console.log('');
  }
  const 문제 = 결과.filter((x) => x.문제);
  for (const x of 문제) console.log(`- ${x.문제}${x.이미알림 ? ` (이미 ${x.이미알림}에서 알려요)` : ''}`);
  if (!문제.length) console.log(`${결과.length}가지 모두 제때 나왔어요`);
}

// 아침 점검(CJS)이 require로 부르니 최상위 await를 쓰지 않는다.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) 손으로보기(process.argv.includes('--모두'));
