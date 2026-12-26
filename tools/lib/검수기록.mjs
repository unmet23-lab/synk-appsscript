// 검수 기록(.tmp/깨보기/<이름>/기록.json)을 읽고 쓴다. 검수 도구, 공개 도구, Apps Script 배포, 오리진 판이 함께 쓴다.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { 남은막음, 모든지적, 짚은파일 } from './검수판정.mjs';
import { 공용뿌리, git, 되풀이, 맞춤, 슬래시, 이름바꾸기 } from './검수사본.mjs';

export const 이름꼴 = /^[a-z0-9][a-z0-9-]{1,80}$/;
const 두주 = 14 * 864e5;

export const 기록뿌리 = (뿌리) => process.env.SYNK_REVIEW_HOME || path.join(공용뿌리(뿌리), '.tmp', '깨보기');
export const 기록자리 = (뿌리, 이름, ...더) => path.join(기록뿌리(뿌리), 이름, ...더);
const 있으면읽기 = (파일) => { try { return 되풀이(() => fs.readFileSync(파일, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
/** 기록 하나. 없으면 null이다. 기록.json은 도는 검수만 쓰고, 그사이나 뒤에 넘긴 것은 따로 적힌 줄에서 얹는다. */
export function 기록읽기(뿌리, 이름) {
  const 글 = 있으면읽기(기록자리(뿌리, 이름, '기록.json'));
  return 글 === null ? null : 넘김얹기(뿌리, JSON.parse(글));
}
const 넘김파일 = (뿌리, g) => 기록자리(뿌리, g.이름, '넘김.jsonl');
/** 넘긴 지적을 얹는다. 넘김은 기록을 고쳐 쓰지 않고 한 줄씩 덧붙이므로, 도는 검수나 다른 창과 서로 덮어쓰지 않는다. */
export function 넘김얹기(뿌리, g) {
  for (const 줄 of (있으면읽기(넘김파일(뿌리, g)) || '').split('\n').filter(Boolean)) {
    const { 번호, 까닭 } = JSON.parse(줄), f = 모든지적(g).find((x) => x.번호 === 번호);
    if (f) Object.assign(f, { 상태: '넘김', 까닭 });
  }
  return g;
}
export function 넘김적기(뿌리, g, 번호들, 까닭) {
  fs.appendFileSync(넘김파일(뿌리, g), 번호들.map((번호) => `${JSON.stringify({ 번호, 까닭 })}\n`).join(''));
  return 넘김얹기(뿌리, g);
}
export function 기록쓰기(뿌리, g) {
  const 파일 = 기록자리(뿌리, g.이름, '기록.json');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 보존 = path.join(기록뿌리(뿌리), '_보존.txt'); // .tmp 자동 정리가 문제집과 장부를 옮기지 않게 한다. 낡은 기록은 검수 도구가 스스로 치운다
  if (!fs.existsSync(보존)) fs.writeFileSync(보존, '검수 기록과 문제집이다. tools/검수.mjs가 스스로 정리한다.\n');
  fs.writeFileSync(`${파일}.새`, JSON.stringify(g, null, 1));
  이름바꾸기(`${파일}.새`, 파일, 130); // 바쁜 PC에서는 읽는 쪽이 몇 초씩 쥐기도 한다. 20분 걸린 결과라 30초까지 기다린다
}
const 이름들 = (뿌리) => { try { return fs.readdirSync(기록뿌리(뿌리)).filter((n) => 이름꼴.test(n)); } catch { return []; } };
export const 모든기록 = (뿌리) => 이름들(뿌리).map((n) => { try { return 기록읽기(뿌리, n); } catch { return null; } }).filter(Boolean);

/** 이 PC에서 한꺼번에 도는 수를 묶는다. 차례를 기다리는 동안에도 함께 도는 다른 눈은 멈추지 않는다. 40분을 기다려도 비지 않으면 그냥 간다. */
export async function 차례로(폴더, 수, 할일, 간격ms = 3000) {
  const { 자리잡기 } = createRequire(import.meta.url)('../관련시험.js'), 시작 = Date.now();
  let 쥔 = 자리잡기(폴더, { 수, 기다림ms: 0 });
  if (쥔.번호 === null) console.log(`앞선 검수가 많아 차례를 기다린다(한꺼번에 ${수}개까지).`);
  while (쥔.번호 === null && Date.now() - 시작 < 40 * 60_000) {
    await new Promise((r) => setTimeout(r, 간격ms));
    쥔 = 자리잡기(폴더, { 수, 기다림ms: 0 });
  }
  try { return await 할일(); } finally { 쥔.놓기(); }
}

/**
 * 계정이 하나도 없다는 답은 반 시간 동안 함께 쓴다. 검수마다 사본을 차린 뒤에야 알아채면 눈 하나에 몇 분씩 버린다.
 * 쓴 양을 읽은 계정이 하나도 없는 답은 믿지 않는다. 계정이 한꺼번에 다 풀린 것이 아니라 PC가 붐벼 못 읽은 것이다. 옛 도구를 쓰는 작업본이 그런 답을 남겨, 새 도구의 검수 둘이 멀쩡한 GPT를 못 불렀다(12-26)
 */
const 쉬는눈파일 = (뿌리, 누가) => path.join(기록뿌리(뿌리), `쉬는눈_${누가}.txt`);
export function 쉬는까닭(뿌리, 누가) {
  try {
    const 파일 = 쉬는눈파일(뿌리, 누가), 까닭 = Date.now() - fs.statSync(파일).mtimeMs < 30 * 60_000 ? fs.readFileSync(파일, 'utf8') : '';
    return 까닭.includes('로그인 필요·조회 실패') && !까닭.includes('(주간 ') ? '' : 까닭;
  } catch { return ''; }
}
export const 쉬게하기 = (뿌리, 누가, 까닭) => { try { fs.writeFileSync(쉬는눈파일(뿌리, 누가), 까닭); } catch { /* 다음 검수가 한 번 더 불러 볼 뿐이다 */ } };

const 밑이름 = (이름) => 이름.replace(/--\d+$/, ''), 몇째 = (이름) => Number(이름.match(/--(\d+)$/)?.[1] || 1);
export const 다음이름 = (이름) => `${밑이름(이름)}--${몇째(이름) + 1}`;
/** 한 이름으로 이어 온 기록들. 닫힌 이름을 다시 쓰면 새 일이라 이름--2, 이름--3으로 잇는다. 마지막이 지금 것이다. */
export const 이어진기록 = (뿌리, 이름) => 이름들(뿌리).filter((n) => 밑이름(n) === 밑이름(이름)).sort((a, b) => 몇째(a) - 몇째(b)).map((n) => 기록읽기(뿌리, n)).filter(Boolean);
/** 그 이름의 지금 기록. 닫힌 뒤 다시 연 것이 있으면 마지막 것이고, 이름--2처럼 번호까지 적으면 바로 그것이다. 없거나 이름이 될 수 없는 글이면 null이다. */
export const 지금기록 = (뿌리, 이름) => (!이름꼴.test(이름 || '') ? null : /--\d+$/.test(이름) ? 기록읽기(뿌리, 이름) : 이어진기록(뿌리, 이름).at(-1) || null);

/** 한 제품으로 묶는 앞머리. 나가는 것은 dist이고 검수한 것은 원천이라 파일 이름으로는 만나지 않는다. */
export const 제품 = (p) => p.match(/^(?:experiences|packages)\/[^/]+|^docs\/마케팅\/온라인마케팅지도\/engagement\/company|^desktop(?=\/)/)?.[0] || p;

const 읽기 = (파일) => { try { return fs.readFileSync(파일); } catch { return null; } };
const 블롭 = (글) => createHash('sha1').update(`blob ${글.length}\0`).update(글).digest('hex');
/** 이 글이 그 판에 담긴 것과 같은가. 윈도 작업본은 줄끝이 CRLF일 수 있다. 두 쪽 모두 없으면 같다. */
const 같은글 = (글, 번호) => (글 ? 블롭(글) === 번호 || 블롭(Buffer.from(글.toString('latin1').replaceAll('\r\n', '\n'), 'latin1')) === 번호 : !번호);
/** 그 판에 담긴 파일들의 블롭 번호. 없는 파일은 빈 글이다. */
function 판블롭(집, 판, 파일들) {
  const 번호 = 파일들.length && 파일들.length <= 50 ? git(집, ['rev-parse', ...파일들.map((p) => `${판}:${p}`)], { 봐줌: true }).trim().split('\n') : [];
  if (번호.length === 파일들.length) return 번호;
  const 답 = git(집, ['cat-file', '--batch-check=%(objectname)'], { input: 파일들.map((p) => `${판}:${p}\n`).join(''), 봐줌: true }).split('\n');
  return 파일들.map((_, i) => (/^[0-9a-f]{40,64}$/.test(답[i] || '') ? 답[i] : ''));
}

/** 디스크에 적힌 그대로의 자리. 윈도는 대소문자가 달라도 같은 파일을 연다. 없는 파일은 적은 그대로 본다. */
const 진짜자리 = (파일) => { try { return fs.realpathSync.native(파일); } catch { return path.resolve(파일); } };

/**
 * 나가는 파일들 → { 직접: 경로 → 나가는 글들, 지은: 제품 → 그 원천이 있을 자리들 }.
 * 저장소 안 .tmp나 저장소 밖의 깨끗한 사본에서 지은 것도 제품 폴더 이름으로 알아본다.
 */
function 나가는표(나갈것) {
  const 직접 = new Map(), 지은 = new Map(), 아는 = new Map();
  for (const x of 나갈것) {
    const 파일 = 진짜자리(x.파일 ?? x), 폴더 = path.dirname(파일);
    if (!아는.has(폴더)) {
      let d = 폴더; while (!fs.existsSync(path.join(d, '.git')) && path.dirname(d) !== d) d = path.dirname(d);
      아는.set(폴더, fs.existsSync(path.join(d, '.git')) ? d : '');
    }
    const 저장소 = 아는.get(폴더), 글 = 슬래시(저장소 ? path.relative(저장소, 파일) : 파일);
    const 담기 = (경로, 자리들) => {
      직접.set(경로, [...(직접.get(경로) || []), () => x.내용 ?? 읽기(파일)]);
      지은.set(제품(경로), (지은.get(제품(경로)) || new Map()).set(자리들.join('|'), 자리들));
    };
    const [, 앞, 안] = 글.match(/^(?:(.*?)\/)??((?:experiences|packages|desktop|docs)\/.+)$/) || [];
    if (저장소) 담기(글, [저장소]);
    if (앞) 담기(안, [path.join(저장소, 앞), 저장소].filter(Boolean));
  }
  return { 직접, 지은 };
}

/**
 * 나가는 파일을 본 검수 기록만 읽는다. 시험은 돌리지 않는다. 나갈것은 파일 경로이거나, 내보낼 글을 이미 정했으면 { 파일, 내용 }이다.
 * 돌려주는 것: { 열림: [{ 이름, 번호, 제목 }], 줄 }. 열림은 깨지는 시험으로 확인했는데 고치지도 넘기지도 않은 채 그 파일이 그대로 나가는 흠이다.
 * 줄은 커밋 글에 남길 한 줄이다. 검수한 적이 없어도 막지 않고, 못 읽는 기록은 그것만 건너뛴다.
 */
export function 나가기전(집, 나갈것, 짚은이름 = '') {
  try {
    const { 직접, 지은 } = 나가는표(나갈것), 열림 = [], 거친 = [];
    const 나가나 = (p) => 직접.has(맞춤(p)) || 지은.has(제품(맞춤(p)));
    const 지금글 = (p) => 직접.get(맞춤(p))?.map((글) => 글()) || [...지은.get(제품(맞춤(p))).values()].map((자리들) => 자리들.map((d) => 읽기(path.join(d, p))).find(Boolean) || null);
    for (const g of 모든기록(집)) {
      try {
        const 때 = Date.parse(g.닫음?.때 || g.회차.at(-1)?.때 || g.만든때), 판 = g.닫음?.나무 || g.시험한판 || g.회차.at(-1)?.끝, 나감 = g.파일들.filter(나가나);
        if (!나감.length || !판 || !(Date.now() - 때 < 두주 || (짚은이름 && 밑이름(g.이름) === 밑이름(짚은이름)))) continue;
        const 번호 = 판블롭(집, 판, 나감), 그대로 = (목록) => 목록.every((p) => 지금글(p).some((글) => 같은글(글, 번호[나감.indexOf(p)])));
        거친.push({ 때, 글: `${g.이름} ${!g.닫음 ? '닫지 않고 나감' : 그대로(나감) ? '닫힘' : '닫힌 뒤 또 바뀜'}` });
        for (const f of g.닫음 ? [] : 남은막음(g).filter((x) => x.판정 !== '읽어서찾음')) {
          const 자리 = 짚은파일(f.곳, g.파일들), 볼것 = (자리.length ? 자리 : g.파일들).filter(나가나);
          if (볼것.length && 그대로(볼것)) 열림.push({ 이름: g.이름, 번호: f.번호, 제목: f.제목 });
        }
      } catch { /* 이 기록만 건너뛴다 */ }
    }
    return { 열림, 줄: 거친.length ? `깨보기 ${거친.sort((a, b) => b.때 - a.때).slice(0, 3).map((x) => x.글).join(', ')}` : '깨 보지 않고 나감' };
  } catch (e) { return { 열림: [], 줄: `깨 본 기록을 읽지 못함(${String(e.message).split('\n')[0].slice(0, 80)})` }; }
}

/**
 * 배포 도구가 내보내기 직전에 부른다. 이름은 --검수 <이름>, 까닭은 --검수없이 "<까닭>"으로 받은 글이다. 둘 다 있으면 까닭만 본다.
 * 돌려주는 것: { 막힘 }이면 그 글을 보이고 멈추고, { 줄 }이면 커밋 글이나 배포 결과에 남기고 나간다.
 */
export function 배포전확인(집, 나갈것, { 이름 = '', 까닭 = '' } = {}) {
  const 적은까닭 = String(까닭 || '').trim(), 볼이름 = 적은까닭 ? '' : String(이름 || '').trim(), { 열림, 줄 } = 나가기전(집, 나갈것, 볼이름);
  if (볼이름 && !지금기록(집, 볼이름)) {
    const 본것 = 줄.startsWith('깨보기 ') ? `(이번에 나가는 파일을 본 것: ${줄.slice(4)})` : '';
    return { 막힘: `「${볼이름}」이라는 검수 기록이 없다. 이름은 node tools/검수.mjs 보기로 본다${본것}. 깨 보지 않고 나가면 --검수 대신 --검수없이 "<까닭>"을 쓴다` };
  }
  if (열림.length) return { 막힘: 열린흠글(열림) };
  return { 줄: 적은까닭 && 적은까닭 !== 줄 ? `${줄}. ${적은까닭}` : 볼이름 && !줄.includes(볼이름) ? `${줄}(--검수 ${볼이름})` : 줄 };
}

/** 닫힌 검수가 본 판과 이 커밋에 글자 그대로 같은 파일이 있는가. 오리진이 어떤 반영이 검수를 거쳤는지 셀 때 쓴다. 기록을 못 읽으면 아니라고 한다. */
export function 본판과같은가(뿌리, 이름, 커밋, 파일들) {
  try {
    return 이어진기록(뿌리, 이름.toLowerCase()).filter((g) => g.닫음).some((g) => {
      const 함께 = g.파일들.filter((p) => 파일들.includes(p)), 본것 = 판블롭(뿌리, g.닫음.나무, 함께), 간것 = 판블롭(뿌리, 커밋, 함께);
      return 본것.some((x, i) => x && x === 간것[i]);
    });
  } catch { return false; }
}

/** 열린 흠이 있을 때 배포 도구가 보일 글. */
export const 열린흠글 = (열림) => `깨지는 시험으로 확인한 흠 ${열림.length}개를 고치지 않은 채 나가려 한다\n${열림.slice(0, 8).map((f) => `   ${f.이름} ${f.번호}. ${f.제목}`).join('\n')}\n고쳤으면 node tools/검수.mjs 깨보기 ${열림[0].이름}을 다시 쳐서 닫는다. 일부러 두는 것이면 node tools/검수.mjs 넘김 ${열림[0].이름} ${열림.filter((f) => f.이름 === 열림[0].이름).map((f) => f.번호).join(',')} --까닭 "<왜 안 고치나>"`;
