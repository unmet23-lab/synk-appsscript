#!/usr/bin/env node
/* 검수: 다른 모델이 버려도 되는 사본에서 이 변경을 깨 보고, 흠을 「깨지는 시험」으로 가져온다.
 *
 *   node tools/검수.mjs [경로…]               이 변경에 무엇이 필요한지, 열린 검수가 어디까지 왔는지
 *   node tools/검수.mjs 깨보기 [이름] [경로…] --배경 "<부탁하신 말씀 그대로, 누가 쓰나, 무엇을 약속하나, 일부러 그런 것>"
 *                                             다음 걸음을 알아서 한다. 고친 뒤에도 같은 명령을 다시 친다
 *   node tools/검수.mjs 넘김 <이름> <번호,…> --까닭 "<왜 안 고치나>"
 *   node tools/검수.mjs 확인 [이름 | 경로…]   고치지 않은 흠이 남았으면 2, 아니면 0. 검수한 적이 없어도 0이다(배포를 막는 관문이 아니다)
 *   node tools/검수.mjs 치우기 <이름> · 숫자 · 채점
 * 닫힌 이름을 다시 쓰면 이름--2로 새로 열고, 닫은 뒤 바뀐 파일만 본다. 앞에서 고친 흠의 시험은 이어 와서 다시 돌린다.
 *
 * 깨보기의 차례
 *   처음: 60줄까지의 작은 고침이고 함께 낸 시험이 앞 판에서 빨갛고 지금 초록이면 그대로 닫는다. 아니면 검수자를 부른다(보통 20분, 배경으로 돌린다).
 *   가림: 도구가 시험을 새 판과 바탕 판에서 스스로 돌려 진짜 흠만 남긴다.
 *   고친 뒤: 쌓인 시험만 다시 돌리고 고치면서 답이 달라진 입력을 보여 준다(모델 없음). 모두 풀리면 닫는다. 고친 양이 크거나 되돌릴 수 없는 일이면 고친 곳만 한 번 더 본다.
 * 고를 것: --바탕 <커밋>(기본은 origin/master에서 갈라진 곳) · --범위 <A..B>(커밋된 옛 변경) · --둘(두 눈) · --누가 gpt|fable|opus|하위(이 세션의 하위 에이전트) · --쓴이 claude|gpt|gemini
 * 까닭: docs/설계_검수구조_20261224.md. 규칙: docs/AI_운영원칙.md#review-rules */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { 갈래정하기, 결과읽기, 나눌줄, 남은막음, 다른관문, 다시매길까, 두눈줄, 막는가, 모든지적, 보고글, 빈관점, 빨강, 작은줄, 적어둔것, 제품줄, 진짜인가, 짚은파일, 판정하기, 한번더 } from './lib/검수판정.mjs';
import { 달라진답, 시험들, 표본답 } from './lib/검수돌리기.mjs';
import { git, 공용뿌리, 꺼낸폴더, 나무, 더꺼내기, 되풀이, 바뀐파일, 베끼기, 비우기, 사본닫기, 사본맞추기, 사본뿌리, 사본열기, 슬래시, 안에든, 우리사본인가, 임시커밋, 저장소뿌리, 커밋찾기 } from './lib/검수사본.mjs';
import { 눈, 눈띄우기, 얼마나겪나 } from './lib/검수눈.mjs';
import { 기록뿌리, 기록쓰기, 기록자리, 넘김얹기, 넘김적기, 다음이름, 모든기록, 쉬게하기, 쉬는까닭, 이름꼴, 이어진기록, 지금기록, 차례로 } from './lib/검수기록.mjs';

const 도구 = path.dirname(fileURLToPath(import.meta.url));
const 시험꼴 = /\.test\.[cm]?js$/, 표본이름 = '표본.mjs';
const 하루 = 864e5;
export class 멈춤 extends Error { constructor(글, 종료 = 2) { super(글); this.종료 = 종료; } }

function 인자읽기(argv) {
  const o = { 남은: [] }, 값있음 = ['배경', '바탕', '범위', '누가', '쓴이', '까닭', '관점'];
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].startsWith('--') && argv[i].slice(2);
    if (!k) o.남은.push(argv[i]);
    else if (k === '둘') o.둘 = true;
    else if (값있음.includes(k) && argv[i + 1] != null) o[k] = argv[++i];
    else throw new 멈춤(`모르는 인자이거나 값이 없다: ${argv[i]}`);
  }
  if (o.누가 && !눈[o.누가]) throw new 멈춤(`--누가는 ${Object.keys(눈).join(', ')} 가운데 하나다`);
  if (o.쓴이 && !['claude', 'gpt', 'gemini'].includes(o.쓴이)) throw new 멈춤('--쓴이는 claude, gpt, gemini 가운데 하나다');
  return o;
}

// ── 기록 ─────────────────────────────────────────────
const 지금 = () => new Date().toISOString();
/** 그 이름의 지금 기록. 이름이 될 수 없는 글이면 멈춘다. */
function 기록읽기(뿌리, 이름) {
  if (!이름꼴.test(이름 || '')) throw new 멈춤('검수 이름은 영문 소문자, 숫자, 붙임표로 적는다(예: solio-order-1224)');
  return 지금기록(뿌리, 이름);
}
const 장부파일 = (뿌리) => path.join(기록뿌리(뿌리), '장부.jsonl');
/** 회차와 닫힘마다 숫자 한 줄. 기록을 치워도 남아 얼마나 찾고 얼마나 걸렸는지 잴 수 있다. */
const 장부적기 = (뿌리, 줄) => { try { fs.appendFileSync(장부파일(뿌리), `${JSON.stringify({ 때: 지금(), ...줄 })}\n`); } catch { /* 숫자를 못 적어도 검수는 간다 */ } };
/** 지금 도는 검수인가. 프로세스 번호는 다시 쓰이므로 네 시간이 지난 표시는 믿지 않는다. */
const 돌고있나 = (x) => {
  if (!x?.pid || !(Date.now() - Date.parse(x.때) < 4 * 36e5)) return false;
  try { process.kill(x.pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

// ── 무엇을 볼까 ───────────────────────────────────────
function 변경읽기(뿌리, { 바탕, 범위, 경로들 }) {
  if (범위) {
    const [a, b] = 범위.split('..').map((x) => 커밋찾기(뿌리, x));
    if (!a || !b) throw new 멈춤(`--범위의 커밋을 찾지 못했다: ${범위}`);
    return { 바탕: a, 끝: b, 파일들: 바뀐파일(뿌리, a, b, 경로들) };
  }
  if (!경로들.length && path.resolve(뿌리) === path.resolve(공용뿌리(뿌리))) throw new 멈춤('여러 세션이 함께 쓰는 작업본이다. 남의 변경이 섞이지 않게 내 경로를 적는다');
  const a = 바탕 ? 커밋찾기(뿌리, 바탕) : (git(뿌리, ['merge-base', 'HEAD', 'origin/master'], { 봐줌: true }) || git(뿌리, ['rev-parse', 'HEAD'])).trim();
  if (!a) throw new 멈춤(`--바탕 커밋을 찾지 못했다: ${바탕}`);
  const b = 임시커밋(뿌리, 경로들);
  return { 바탕: a, 끝: b, 파일들: 바뀐파일(뿌리, a, b, 경로들) };
}
const 경로로 = (뿌리, x) => 슬래시(path.relative(뿌리, path.resolve(process.cwd(), x)));
/** 이름을 안 주면 가지 이름이다. 여럿이 함께 쓰는 가지나 가지가 없는 사본에서는 null이다. */
function 가지이름(뿌리) {
  const 이름 = git(뿌리, ['rev-parse', '--abbrev-ref', 'HEAD']).trim().split('/').pop().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return 이름꼴.test(이름) && !['head', 'master', 'main'].includes(이름) ? 이름 : null;
}
/** 이름과 경로를 가른다. 있는 파일이나 폴더면 경로다. */
function 이름과경로(뿌리, 남은) {
  const 이름있음 = 남은.length && 이름꼴.test(남은[0]) && !fs.existsSync(path.resolve(process.cwd(), 남은[0])), 이름 = 이름있음 ? 남은[0] : 가지이름(뿌리);
  if (!이름) throw new 멈춤('가지 이름으로 부를 수 없는 곳이다. 검수 이름을 먼저 적는다(예: 깨보기 solio-order-1224 <경로…>)');
  return { 이름, 경로들: (이름있음 ? 남은.slice(1) : 남은).map((x) => 경로로(뿌리, x)).filter(Boolean) };
}
/** 닫은 판과 글자 그대로 같은 파일은 다시 보지 않는다. 닫은 뒤 그때의 바탕으로 되돌린 파일은 바뀐 것이고, 남이 고쳐 합쳐진 파일은 내 변경이 아니다. */
function 닫은뒤바뀐것(뿌리, 이름, { 끝, 파일들 }, 경로들) {
  const 본 = new Set(), 바뀜 = new Set(), 되돌림 = [];
  for (const x of 이어진기록(뿌리, 이름).filter((r) => r.닫음 && r.이름 !== 이름).reverse()) {
    const 몫 = x.파일들.filter((p) => !본.has(p) && 안에든(경로들)(p)), 다름 = 몫.length ? 바뀐파일(뿌리, x.닫음.나무, 끝, 몫) : [];
    몫.forEach((p) => 본.add(p)); 다름.forEach((f) => 바뀜.add(f.경로));
    const 바탕과다름 = 다름.length && x.닫음.바탕 ? 바뀐파일(뿌리, x.닫음.바탕, 끝, 몫).map((f) => f.경로) : 몫;
    되돌림.push(...다름.filter((f) => !바탕과다름.includes(f.경로) && !파일들.some((y) => y.경로 === f.경로)));
  }
  return [...파일들.filter((f) => !본.has(f.경로) || 바뀜.has(f.경로)), ...되돌림];
}

function 보기(뿌리, o) {
  const 경로들 = o.남은.map((x) => 경로로(뿌리, x)).filter(Boolean);
  const 열림 = 모든기록(뿌리).filter((g) => !g.닫음 && path.resolve(g.뿌리) === path.resolve(뿌리)), 권할이름 = 가지이름(뿌리) || '<이름>';
  const { 파일들 } = 변경읽기(뿌리, { ...o, 경로들 });
  if (!파일들.length) console.log('바뀐 것이 없다');
  else {
    const g = 갈래정하기(파일들), 줄 = 제품줄(파일들), 눈들 = 눈고르기({ ...g, 제품줄: 줄 });
    const 할일 = { 안쪽: '이어진 시험이면 된다. 검수자를 부르지 않는다', 설계글: '코드를 쓰기 전에 회사가 다른 두 눈이 지금 코드와 대 보며 어긋난 곳을 찾는다', 대외글: '받는 사람이 되어 읽으며 첫 장의 이득, 빠진 강점, 사실이 아닌 문장을 찾는다' }[g.갈래] || (눈들.length > 1 ? '회사가 다른 두 눈이 함께 깨 본다' : '다른 회사의 한 눈이 깨 본다');
    console.log(`바뀐 것: 파일 ${파일들.length}개, 제품 코드 ${줄}줄 (${g.까닭})\n확인: ${할일}${g.화면 ? '. 화면은 띄워서 누른다' : ''}`);
    if (줄 > 나눌줄) console.log(`크기: ${나눌줄}줄이 넘는다. 따로 설 수 있는 조각이 있으면 경로를 나눠 조각마다 깨 보는 편이 더 많이 찾는다`);
    for (const x of 다른관문(파일들)) console.log(x);
    if (g.갈래 === '안쪽') console.log(`명령: node tools/관련시험.js ${경로들.join(' ') || '<경로…>'} --돌리기${g.글만 ? `\n이 글대로 코드를 쓸 설계라면: node tools/검수.mjs 깨보기 ${권할이름} ${파일들.filter((f) => /\.md$/.test(f.경로)).slice(0, 3).map((f) => f.경로).join(' ')} --배경 "…"` : ''}`);
    else if (!열림.length) console.log(`명령: node tools/검수.mjs 깨보기 ${권할이름}${경로들.length ? ` ${경로들.join(' ')}` : ''} --배경 "<부탁하신 말씀 그대로, 누가 쓰나, 무엇을 약속하나>"  (보통 20분, 배경으로)${줄 <= 작은줄 && g.갈래 === '쓰는것' ? '\n작은 고침이라 앞 판에서 깨지고 지금 통과하는 시험을 함께 내면 바로 닫힌다. 글자, 링크, 그림, 색만 바꿨으면 바뀐 쪽을 한 번 띄워 보는 것으로 끝낸다' : ''}`);
  }
  for (const g of 열림) console.log(`열린 검수: ${g.이름}, ${남은막음(g).length ? `고칠 것 ${남은막음(g).length}개` : 빈관점(g) ? `「${빈관점(g)}」 관점을 볼 차례` : '고친 뒤 확인할 차례'}`);
  return 0;
}

// ── 깨보기 ───────────────────────────────────────────
const 지시글 = (이름) => fs.readFileSync(path.join(도구, '검수지시문', `${이름}.md`), 'utf8');
export function 지시문짓기({ 관점, 화면, 다시, 비었던관점, 바탕, 파일들, 꺼냄 = [] }) {
  const 목록 = 파일들.slice(0, 40).map((f) => `- ${f.경로} (+${f.더함} -${f.뺌})`).join('\n') + (파일들.length > 40 ? `\n- 그 밖 ${파일들.length - 40}개` : '');
  return `${지시글(관점)}${화면 ? 지시글('화면') : ''}${다시 ? 지시글('다시') : ''}${비었던관점 ? '앞 회차에서는 이 관점을 맡은 눈이 막혀 아직 아무도 보지 못했다. 고친 곳에 머물지 말고 변경 전체를 본다.\n' : ''}${지시글('공통')}
## 이번 일
- 배경: \`검수자료/배경.md\`, 변경: \`검수자료/변경.diff\`(사본에는 이미 들어 있다), 바탕 커밋: ${바탕}
- 꺼내 둔 폴더(끝이 /*면 바로 아래 파일만): ${꺼냄.join(', ')}. 다른 폴더의 글은 \`git show HEAD:<경로>\`로 읽고, 그 코드를 불러 돌릴 때만 \`node 검수자료/돌리기.mjs --꺼내기 <폴더>\`로 꺼낸다
- 바뀐 파일
${목록}
`;
}

/** 누가 어떤 관점으로 볼까. 쓴 모델과 다른 회사가 먼저 보고, 막히면 차례의 다음 눈이 잇는다. 쓴이를 안 적었으면 대외 글은 GPT가, 나머지는 Claude가 쓴 것으로 본다. */
export function 눈고르기({ 갈래, 제품줄: 줄 = 0, 쓴이, 둘, 누가, 다시, 비었던관점 }) {
  const 지피티먼저 = 누가 ? [누가] : ['gpt', 'opus', 'fable'], 클로드먼저 = 누가 ? [누가] : ['opus', 'fable', 'gpt']; // 문제집에서 Opus가 Fable의 두 배쯤 찾았다(12-25)
  const 글로 = { 설계글: '설계', 대외글: '글' }[갈래], 첫 = 글로 || 비었던관점 || (다시 ? '상태표' : '하루');
  if (누가 && 누가 !== '하위') return [{ 차례: [누가], 관점: 첫 }];
  const [앞, 뒤] = (쓴이 || (갈래 === '대외글' ? 'gpt' : 'claude')) === 'gpt' ? [클로드먼저, 지피티먼저] : [지피티먼저, 클로드먼저];
  const 두눈 = !다시 && (둘 || 갈래 === '되돌릴수없음' || 갈래 === '설계글' || (갈래 === '쓰는것' && 줄 > 두눈줄));
  return 두눈 ? [{ 차례: 앞, 관점: 첫 }, { 차례: 뒤, 관점: 글로 || '상태표' }] : [{ 차례: 앞, 관점: 첫 }];
}

/** 시험이 찾다가 못 찾은 파일. 그런 말이 아니면 null이다. */
const 못찾은것 = (글) => (/ENOENT|no such file|Cannot find (?:module|package)|ERR_MODULE_NOT_FOUND/i.test(글) ? 글.match(/['"]([^'"]+)/)?.[1] || 글 : null);
/** 옮긴 글이 모두 지금 판에 그대로 있나. 꺼내지 않은 폴더의 글은 커밋에서 읽고, 배경처럼 우리가 차려 준 자료는 묻지 않는다. 파일을 절대 경로나 줄 번호를 붙여 적어도 찾는다. */
const 인용있나 = (자리, 인용) => 인용.every((q) => {
  if (/(?:^|\/)검수자료\//.test(q.곳)) return true;
  const 담겼나 = (p) => {
    let 글; try { 글 = fs.readFileSync(path.join(자리, p), 'utf8'); } catch { 글 = git(자리, ['show', `HEAD:${p}`], { 봐줌: true }); }
    return 글.normalize('NFC').replace(/\s+/g, ' ').includes(q.글);
  };
  if (담겼나(q.곳.replace(/:\d+.*$/, ''))) return true;
  const 후보 = 짚은파일(q.곳, git(자리, ['ls-tree', '-r', '--name-only', '-z', 'HEAD']).split('\0').filter(Boolean));
  return 후보.length <= 20 && 후보.some(담겼나);
});

/** 사본에서 재현 시험을 새 판 두 번, 바탕 판 한 번 돌려 지적마다 판정을 적는다. 결과가 갈리면 여섯 번씩 더 돌려 본다. */
export async function 가리기({ 자리, 지적, 바탕, 끝, 도우미 = [] }) {
  const 파일들 = [...new Set(지적.map((f) => f.시험).filter(Boolean))], 표본 = fs.existsSync(path.join(자리, '재현', 표본이름)) && `재현/${표본이름}`;
  const 여러번 = async (몫, 번) => { const 판들 = []; for (let i = 0; i < 번 && 몫.length; i++) 판들.push(await 시험들(자리, 몫)); return 판들; };
  사본맞추기(자리, 끝);
  더꺼내기(자리, [...파일들, ...(표본 ? [표본] : [])]);
  const 인용 = new Map(지적.filter((f) => !f.시험).map((f) => [f, f.인용.length > 1 && 인용있나(자리, f.인용)]));
  const 새 = await 여러번(파일들, 2), 새답 = 표본 && 표본답(자리, 표본);
  const 갈림 = 파일들.filter((p) => 새.filter((r) => 빨강(r.get(p).상태)).length === 1);
  새.push(...await 여러번(갈림, 6));
  const 볼것 = 파일들.filter((p) => 새.some((r) => r.has(p) && r.get(p).상태 !== '초록'));
  사본맞추기(자리, 바탕);
  if (도우미.length) git(자리, ['checkout', '--force', '--quiet', 끝, '--', ...도우미.map((p) => `:(literal)${p}`)], { 봐줌: true }); // 새로 생긴 시험 도우미가 바탕에 없으면 시험이 아예 못 돈다
  const 옛 = [...await 여러번(볼것, 1), ...await 여러번(갈림, 7)], 옛답 = 표본 && 표본답(자리, 표본);
  사본맞추기(자리, 끝);
  return {
    답: 새답 || null, 달라짐: 달라진답(옛답, 새답),
    지적: 지적.map((f) => {
      const 모음 = (판들) => 판들.map((r) => r.get(f.시험)).filter(Boolean), 새것 = 모음(새), 옛것 = 모음(옛);
      const 본글 = 새것.find((s) => 빨강(s.상태))?.글 || 새것[0]?.글 || '';
      const 자리탓 = Boolean(못찾은것(본글)) && 옛것.some((s) => 못찾은것(s.글) === 못찾은것(본글)); // 두 판이 같은 파일을 찾다가 깨졌으면 사본에 없는 것이다
      const 판정 = f.시험 ? 판정하기({ 새: 새것.map((s) => s.상태), 바탕: 옛것.map((s) => s.상태), 전부터: f.전부터, 자리탓 }) : 인용.get(f) ? '읽어서찾음' : '확인안됨';
      return { ...f, 본글, 가끔: 갈림.includes(f.시험), 상태들: { 새: 새것.map((s) => s.상태), 바탕: 옛것.map((s) => s.상태) }, 판정, 상태: '열림' };
    }),
  };
}

const 답줄 = (달라짐) => 달라짐.slice(0, 12).map((x) => `   ${x.이름}\n      전 ${x.전.slice(0, 140)}\n      뒤 ${x.뒤.slice(0, 140)}`).join('\n') + (달라짐.length > 12 ? `\n   그 밖 ${달라짐.length - 12}개` : '');

/** 사본에 자료를 차리고 눈 하나를 부른 뒤, 가져온 것을 가린다. 시험은 기록에 옮겨 둔다. 사본이 사라져도 다시 돌릴 수 있고, 고치는 사람이 시험을 고쳐 초록을 만들 수도 없다. */
export async function 눈하나({ 뿌리, 자리, 누가, 관점, 배경, 변경, 화면 = false, 앞 = null, 기록, 띄우기 }) {
  const 재현 = path.join(자리, '재현'), 자료 = path.join(자리, '검수자료');
  const 차이 = (a) => { // 파일이 많으면 한 줄 명령에 안 들어가므로 나눠 부른다
    let 글 = '';
    for (let i = 0; i < Math.min(변경.파일들.length, 400); i += 80) 글 += git(뿌리, ['diff', '--no-renames', '--no-ext-diff', a, 변경.끝, '--', ...변경.파일들.slice(i, i + 80).map((f) => `:(literal)${f.경로}`)]);
    return 글;
  };
  for (const d of ['재현', '검수자료']) 비우기(자리, d);
  fs.mkdirSync(기록, { recursive: true });
  fs.writeFileSync(path.join(자료, '변경.diff'), 차이(변경.바탕));
  fs.writeFileSync(path.join(자료, '배경.md'), 배경);
  fs.copyFileSync(path.join(도구, 'lib', '검수돌리기.mjs'), path.join(자료, '돌리기.mjs'));
  if (앞) { fs.writeFileSync(path.join(자료, '고친곳.diff'), 차이(앞.끝)); fs.writeFileSync(path.join(자료, '앞지적.md'), 앞.보고); }
  const 지시문파일 = path.join(기록, '지시문.md');
  fs.writeFileSync(지시문파일, 지시문짓기({ 관점, 화면, 다시: Boolean(앞), 비었던관점: 앞?.비었던관점, 바탕: 변경.바탕, 파일들: 변경.파일들, 꺼냄: 꺼낸폴더(자리) }));
  const r = await 띄우기(누가, { 자리, 지시문파일, 기록파일: path.join(기록, '검수자.log') });
  const 시험파일들 = fs.readdirSync(재현).filter((x) => 시험꼴.test(x)).map((x) => `재현/${x}`), 결과 = path.join(재현, '결과.json'), 결과있음 = fs.existsSync(결과);
  if (!시험파일들.length && !결과있음) return { r, 끝남: false, 지적: [], 작은것: [], 달라짐: [] };
  const 못옮김 = 베끼기(재현, path.join(기록, '재현')), 글 = 결과있음 ? 되풀이(() => fs.readFileSync(결과, 'utf8')) : ''; // 판정보다 먼저 옮긴다. 뒤에서 무엇이 멈춰도 찾은 것은 남는다
  if (못옮김.length) console.log(`검수자의 계정이 잠갔거나 아직 쥐고 있어 기록에 옮기지 못한 것 ${못옮김.length}개: ${못옮김.slice(0, 5).map((p) => path.relative(자리, p)).join(', ')}`);
  const 읽음 = 결과읽기(글, 시험파일들, `${눈[누가].글자}-`), 도우미 = 변경.파일들.filter((f) => f.더함 && /(?:^|\/)tests?\//.test(f.경로)).map((f) => f.경로);
  const 가림 = await 가리기({ 자리, 지적: 읽음.지적, 바탕: 변경.바탕, 끝: 변경.끝, 도우미 }).catch((e) => { // 검수자가 띄워 둔 프로그램이 사본을 쥐고 있기도 하다. 찾은 것은 고칠 것으로 두고, 다음에 치면 쌓인 시험과 함께 돌려 가린다
    console.error(e.stack);
    const 본글 = `아직 가리지 못했다. 같은 명령을 다시 치면 돌려 본다: ${e.message}`;
    return { 달라짐: [], 지적: 읽음.지적.map((f) => ({ ...f, 본글, 상태들: { 새: [], 바탕: [] }, 안가림: Boolean(f.시험), 판정: f.시험 ? '약속못지킴' : f.인용.length > 1 ? '읽어서찾음' : '확인안됨', 상태: '열림' })) };
  });
  if (가림.답) { try { fs.writeFileSync(path.join(기록, '재현', '답.json'), JSON.stringify(가림.답, null, 1)); } catch (e) { console.log(`표본의 답을 적지 못했다. 고친 뒤 답이 달라진 입력은 보여 주지 못한다: ${e.message}`); } }
  return { r, 끝남: 읽음.끝남, 약속: 읽음.약속, 작은것: 읽음.작은것, 지적: 가림.지적, 달라짐: 가림.달라짐 };
}

/** 여러 세션이 한 PC에서 함께 검수한다. 고친 뒤 시험만 다시 돌리는 짧은 확인과 오래 보는 눈은 따로 줄을 선다. */
const 줄서서 = (뿌리, 줄, 수, 할일) => process.env.SYNK_REVIEW_HOME ? 할일() : 차례로(path.join(기록뿌리(뿌리), '자리', 줄), 수, 할일);

/** 맡은 관점 하나. 눈이 막히면 차례의 다음 눈이 같은 관점으로 잇되, 앞 눈이 써 둔 시험은 버리지 않는다. */
async function 한관점보기({ 뿌리, g, 앞, 맡음, 순번, 변경, 띄우기 }) {
  const 막힘 = [], 모음 = { 작은것: [], 지적: [], 달라짐: [] };
  for (const 누가 of 맡음.차례) {
    const 쉼 = 쉬는까닭(뿌리, 누가);
    if (쉼) { 막힘.push(`${눈[누가].이름}: ${쉼}`); continue; }
    const 묶 = `${g.번째}-${순번}${눈[누가].글자}`;
    let x;
    try {
      const 자리 = 사본열기({ 뿌리, 이름: `${g.이름}-${순번}`, 커밋: 변경.끝, 파일들: 변경.파일들.map((f) => f.경로), 꺼냄: g.꺼냄 });
      console.log(`${눈[누가].이름}, ${맡음.관점} 관점으로 깨 보는 중. 기록: ${슬래시(기록자리(뿌리, g.이름, 묶, '검수자.log'))}`);
      x = await 눈하나({ 뿌리, 자리, 누가, 관점: 맡음.관점, 배경: g.배경, 변경, 화면: g.화면, 앞: 앞 && { 끝: 앞.끝, 보고: 보고글(g), 비었던관점: 빈관점(g) }, 기록: 기록자리(뿌리, g.이름, 묶), 띄우기 });
      g.꺼냄 = [...new Set([...(g.꺼냄 || []), ...꺼낸폴더(자리)])];
    } catch (e) { // 함께 보는 다른 눈이 찾은 것까지 잃지 않게, 이 관점만 비운 채로 둔다
      console.error(e.stack);
      막힘.push(`${눈[누가].이름}: 검수 도구가 멈췄다. ${e.message}`);
      break;
    }
    모음.작은것.push(...x.작은것); 모음.달라짐.push(...x.달라짐); 모음.지적.push(...x.지적.map((f) => ({ ...f, 묶 })));
    if (x.끝남) return { 눈: { 누가, 관점: 맡음.관점, 분: x.r.분, ...(막힘.length ? { 막힘: 막힘.join(' / ') } : {}) }, ...모음 };
    막힘.push(`${눈[누가].이름}: ${x.r.까닭 || '결과를 남기지 않았다'}`);
    if (/계정이 없다/.test(x.r.까닭)) 쉬게하기(뿌리, 누가, x.r.까닭);
  }
  return { 눈: { 누가: null, 관점: 맡음.관점, 막힘: 막힘.join(' / ') }, ...모음 };
}

/** 쌓인 시험을 지금 판에서 다시 돌려 풀린 것을 표시하고, 고치면서 답이 달라진 입력을 돌려준다. 모델을 부르지 않는다. */
async function 다시돌리기({ 뿌리, g, 변경, 답적기 = true }) {
  const 볼것 = 모든지적(g).filter((f) => 진짜인가(f) && f.상태 !== '넘김'), 묶음들 = fs.readdirSync(기록자리(뿌리, g.이름)).filter((d) => fs.existsSync(기록자리(뿌리, g.이름, d, '재현')) || 볼것.some((f) => f.묶 === d));
  if (!묶음들.length) return [];
  const 자리 = 사본열기({ 뿌리, 이름: `${g.이름}-1`, 커밋: 변경.끝, 파일들: 변경.파일들.map((f) => f.경로), 꺼냄: g.꺼냄 }), 재현 = path.join(자리, '재현'), 달라짐 = [];
  for (const 묶 of 묶음들) {
    const 원본 = 기록자리(뿌리, g.이름, 묶, '재현'), 몫 = 볼것.filter((f) => f.묶 === 묶);
    비우기(자리, '재현');
    if (fs.existsSync(원본)) fs.cpSync(원본, 재현, { recursive: true }); // 우리가 적어 둔 것이라 하나도 빠지면 안 된다. 빠진 채로 돌리면 깨지던 시험이 초록이 되어 고친 것으로 닫힌다
    for (const f of 몫.filter((x) => !x.시험)) f.상태 = 인용있나(자리, f.인용) ? '열림' : '고침';
    const 돌릴것 = [...new Set(몫.filter((f) => f.시험).map((f) => f.시험))], 판들 = [];
    if (돌릴것.length) { 더꺼내기(자리, 돌릴것); 판들.push(await 시험들(자리, 돌릴것)); }
    const 가끔 = [...new Set(몫.filter((f) => f.가끔).map((f) => f.시험))];
    for (let i = 0; i < 7 && 가끔.length; i++) 판들.push(await 시험들(자리, 가끔));
    for (const f of 몫.filter((x) => x.시험)) {
      const 나온 = 판들.map((r) => r.get(f.시험)).filter(Boolean), 안풀림 = 나온.find((s) => s.상태 !== '초록');
      f.상태 = 안풀림 ? '열림' : '고침'; f.본글 = 안풀림?.글 || ''; f.지금 = (안풀림 || 나온[0]).상태;
      if (f.안가림 && 안풀림) f.판정 = 판정하기({ 새: 나온.map((s) => s.상태) }); // 앞에서 가리다가 멈춘 것이다. 부를 수도 없는 시험이 고칠 것으로 남지 않게 지금 가린다
      delete f.안가림;
    }
    const 답파일 = path.join(원본, '답.json');
    if (fs.existsSync(답파일)) {
      const 전 = JSON.parse(fs.readFileSync(답파일, 'utf8')), 뒤 = 표본답(자리, `재현/${표본이름}`);
      달라짐.push(...달라진답(전, 뒤));
      if (뒤 && 답적기) fs.writeFileSync(답파일, JSON.stringify(뒤, null, 1));
    }
  }
  g.시험한판 = 변경.끝;
  return 달라짐;
}

/** 작은 고침의 지름길: 함께 낸 시험이 앞 판에서는 빨갛고 지금은 모두 초록이면 검수자 없이 닫는다. */
async function 낸시험으로닫기({ 뿌리, g, 변경 }) {
  const 낸시험 = 변경.파일들.filter((f) => 시험꼴.test(f.경로) && f.더함).map((f) => f.경로);
  if (!낸시험.length || 낸시험.length > 8 || g.갈래 === '되돌릴수없음' || g.둘 || g.누가 || 제품줄(변경.파일들) > 작은줄) return false;
  const 자리 = 사본열기({ 뿌리, 이름: `${g.이름}-1`, 커밋: 변경.끝, 파일들: 변경.파일들.map((f) => f.경로) });
  const 말 = (들) => 들.map(([p, s]) => `${p} ${s.상태}${s.글 ? `(${s.글.slice(0, 160)})` : ''}`).join(', ');
  const 못통과 = [...await 시험들(자리, 낸시험)].filter(([, s]) => s.상태 !== '초록');
  if (못통과.length) { console.log(`함께 낸 시험이 검수 사본에서 통과하지 못해 검수자를 부른다: ${말(못통과)}`); return false; }
  사본맞추기(자리, 변경.바탕);
  const 얹기 = () => git(자리, ['checkout', '--force', '--quiet', 변경.끝, '--', ...낸시험.map((p) => `:(literal)${p}`)]);
  얹기();
  더꺼내기(자리, 낸시험); // 앞 판은 다른 폴더를 읽을 수 있다. 사본에 없어 깨진 것을 이번에 고친 흠으로 세지 않는다
  얹기(); // 더 꺼내면 얹은 시험이 앞 판으로 되돌아간다
  const 앞판 = [...await 시험들(자리, 낸시험)], 옛 = 앞판.filter(([, s]) => 빨강(s.상태));
  console.log(옛.length ? `함께 낸 시험이 앞 판에서는 깨지고 지금은 통과한다: ${옛.map(([p, s]) => `${p} (${s.글.slice(0, 80)})`).join(', ')}` : `함께 낸 시험이 앞 판에서 깨지지 않아 이번 고침을 붙드는 시험인지 알 수 없다. 검수자를 부른다: ${말(앞판)}`);
  return 옛.length > 0;
}

/** 앞에서 닫은 검수의 시험을 새 검수로 이어 온다. 고쳤던 흠이 돌아오면 모델을 부르지 않고 알아챈다. */
function 이어오기(뿌리, 앞, 이름) {
  const 몫 = 모든지적(앞).filter((f) => f.상태 === '고침' && f.시험 && f.묶 && fs.existsSync(기록자리(뿌리, 앞.이름, f.묶, '재현')));
  for (const 묶 of new Set(몫.map((f) => f.묶))) fs.cpSync(기록자리(뿌리, 앞.이름, 묶, '재현'), 기록자리(뿌리, 이름, `앞-${묶}`, '재현'), { recursive: true });
  return 몫.map((f) => ({ ...f, 번호: `앞-${f.번호}`, 묶: `앞-${f.묶}` }));
}
/** 같은 눈이 두 관점을 잇거나 여러 번 보아도 번호가 겹치지 않게 기록 안에서 이어 매긴다. */
function 지적더하기(g, 새것들) {
  for (const f of 새것들) {
    const 글자 = f.번호[0], 끝번호 = Math.max(0, ...g.지적.filter((x) => x.번호[0] === 글자).map((x) => Number(x.번호.split('-').at(-1)) || 0));
    g.지적.push(Object.assign(f, { 번호: `${글자}-${끝번호 + 1}` }));
  }
}

export async function 깨보기(뿌리, o, { 띄우기 = 눈띄우기, 매기기 = 띄우기 === 눈띄우기 ? 얼마나겪나 : null } = {}) {
  const { 이름: 준이름, 경로들 } = 이름과경로(뿌리, o.남은), 앞 = 기록읽기(뿌리, 준이름.replace(/--\d+$/, '')), 새로 = !앞 || Boolean(앞.닫음);
  if (!새로 && 돌고있나(앞.도는중)) throw new 멈춤(`같은 검수가 이미 돌고 있다(프로세스 ${앞.도는중.pid}). 끝나면 다시 친다`);
  if (!새로 && path.resolve(앞.뿌리) !== path.resolve(뿌리) && fs.existsSync(앞.뿌리)) throw new 멈춤(`${앞.이름}은 다른 작업 사본에서 보고 있다(${앞.뿌리}). 이 변경에는 다른 이름을 쓴다`);
  const g = 새로 ? { 이름: 앞 ? 다음이름(앞.이름) : 준이름, 만든때: 지금(), 경로들: 앞 && !경로들.length ? 앞.경로들 : 경로들, 배경: 앞?.배경, 바탕: 앞?.바탕, 쓴이: 앞?.쓴이, 꺼냄: 앞?.꺼냄, 파일들: [], 회차: [], 지적: [], 작은것: [] } : 앞, { 이름 } = g;
  g.뿌리 = 뿌리;
  if (!새로 && g.경로들.length) g.경로들 = [...new Set([...g.경로들, ...경로들])];
  for (const k of ['범위', '누가', '둘', '쓴이']) if (o[k]) g[k] = o[k];
  if (o.바탕 && !(g.바탕 = 커밋찾기(뿌리, o.바탕))) throw new 멈춤(`--바탕 커밋을 찾지 못했다: ${o.바탕}`); // HEAD~1 같은 이름은 다음에 칠 때 다른 커밋이 된다
  if (o.배경) g.배경 = fs.existsSync(o.배경) ? fs.readFileSync(o.배경, 'utf8') : o.배경;
  const 변경 = 변경읽기(뿌리, g);
  변경.파일들 = 닫은뒤바뀐것(뿌리, 이름, 변경, g.경로들);
  const 안보임 = g.파일들.filter((p) => !변경.파일들.some((f) => f.경로 === p));
  if (g.첫바탕 && !g.범위 && 안보임.length && 바뀐파일(뿌리, g.첫바탕, 변경.끝, 안보임).length) { // 보는 사이에 본판으로 올라가 지금 바탕과는 같아졌다. 되돌린 것이 아니다
    변경.바탕 = g.첫바탕;
    변경.파일들 = 바뀐파일(뿌리, g.첫바탕, 변경.끝, [...안보임, ...변경.파일들.map((f) => f.경로)]);
  }
  g.첫바탕 ||= 변경.바탕;
  const 사라짐 = !변경.파일들.length, 파일이름들 = 변경.파일들.map((f) => f.경로);
  if (사라짐 && 새로) {
    if (!앞) throw new 멈춤('바뀐 것이 없다');
    console.log(`${앞.이름}을 닫은 뒤로 바뀐 것이 없다`);
    return 0;
  }
  if (사라짐 && !g.회차.length && !모든지적(g).length) throw new 멈춤('바뀐 것이 없고 아직 아무도 보지 않았다. 이미 본판에 올린 것이면 --범위 <앞 커밋>..<올린 커밋>으로 깨 본다');
  if (사라짐) 변경.파일들 = g.파일들.map((경로) => ({ 경로, 더함: 0, 뺌: 0 })); // 바꾼 것을 모두 되돌렸다. 쌓인 시험으로 풀렸는지만 본다
  if (!g.배경 || (새로 && !o.배경)) {
    const 커밋글 = git(뿌리, ['log', '--format=%B', `${변경.바탕}..${g.범위 ? 변경.끝 : 'HEAD'}`, '--', ...파일이름들.slice(0, 80).map((p) => `:(literal)${p}`)], { 봐줌: true }).trim();
    if (g.배경) console.log('배경을 적지 않아 앞 검수의 배경에 커밋 글을 이어 쓴다. 다른 일이면 --배경을 준다');
    g.배경 = [g.배경, 커밋글].filter(Boolean).join('\n\n');
    if (!g.배경) throw new 멈춤('검수자가 약속을 알아야 어긋남을 찾는다. --배경 "<부탁하신 말씀 그대로, 누가 쓰나, 무엇을 약속하나, 일부러 그런 것>"을 적는다');
  }
  if (!사라짐) { const 갈 = 갈래정하기(변경.파일들); Object.assign(g, { 갈래: 갈.글만 ? '설계글' : 갈.갈래, 까닭: 갈.까닭, 화면: 갈.화면 }); } // 글만 바뀐 변경을 깨 보라고 했으면 그 글대로 코드를 쓸 설계다
  g.파일들 = [...new Set([...g.파일들, ...파일이름들])];
  g.도는중 = { pid: process.pid, 때: 지금() };
  if (새로 && 앞) { g.이어온 = 이어오기(뿌리, 앞, 이름); console.log(`${앞.이름}은 닫혔다. 그 뒤 바뀐 파일 ${파일이름들.length}개를 ${이름}으로 본다`); }
  기록쓰기(뿌리, g);
  const 판남기기 = () => { g.시험한판 = 변경.끝; git(뿌리, ['update-ref', `refs/synk/review/${이름}`, 변경.끝], { 봐줌: true }); }; // 고친 곳만 다시 보거나 나가는 파일과 견줄 때 이 판이 남아 있게
  const 닫기 = (까닭 = '') => {
    판남기기();
    g.닫음 = { 때: 지금(), 나무: 나무(뿌리, 변경.끝), 바탕: 변경.바탕 };
    const 옮길것 = g.지적.filter((f) => f.상태 === '고침' && f.시험 && 막는가(f));
    console.log(`\n닫힘: ${이름}${까닭}${옮길것.length ? `\n고친 흠 ${옮길것.length}개의 사례를 그 기능의 기존 시험 파일에 옮겨 같은 커밋에 넣는다. 2초 안에 끝나고 시계나 포트에 기대지 않는 것만 옮긴다: ${슬래시(기록자리(뿌리, 이름))}` : ''}`);
    장부적기(뿌리, { 이름, 닫힘: true, 갈래: g.갈래, 회차: g.회차.length, 고침: g.지적.filter((f) => f.상태 === '고침').length, 넘김: g.지적.filter((f) => f.상태 === '넘김').length, 분: Math.round((Date.now() - Date.parse(g.만든때)) / 60_000) });
    사본모두닫기(이름);
    문제집에넣기(뿌리, g, 변경);
    return 0;
  };
  try {
    const 달라짐 = await 줄서서(뿌리, '확인', 4, () => 다시돌리기({ 뿌리, g, 변경 }));
    넘김얹기(뿌리, g);
    if (달라짐.length) console.log(`고치면서 답이 달라진 입력 ${달라짐.length}개. 뜻한 것인지 본다\n${답줄(달라짐)}\n`);
    const 남음 = 남은막음(g);
    if (남음.length) { 판남기기(); console.log(`${보고글(g)}\n\n아직 풀리지 않은 것 ${남음.length}개. 고친 뒤 같은 명령을 다시 친다.`); return 1; }
    if (사라짐) return 닫기(' (바꾼 것을 모두 되돌렸다)');
    if (!g.회차.length && !g.지적.length && await 줄서서(뿌리, '확인', 4, () => 낸시험으로닫기({ 뿌리, g, 변경 }))) return 닫기(' (작은 고침이라 함께 낸 시험으로 확인했다)');
    const 앞회차 = g.회차.at(-1), 고친줄 = 앞회차 ? 제품줄(바뀐파일(뿌리, 앞회차.끝, 변경.끝, g.파일들)) : 0;
    if (!빈관점(g) && !한번더({ 회차수: g.회차.length, 갈래: g.갈래, 고친줄, 앞회차막음: 앞회차?.막음 })) return 닫기();
    const 회차 = g.회차.length + 1, 눈들 = 눈고르기({ ...g, 제품줄: 제품줄(변경.파일들), 다시: 회차 > 1, 비었던관점: 빈관점(g) });
    g.번째 = (g.번째 || g.회차.length) + 1; // 모두 막힌 부름은 회차로 세지 않지만, 그때 쌓은 시험은 제 폴더에 남는다
    const 본것 = await Promise.all(눈들.map((맡음, i) => 줄서서(뿌리, '눈', 10, () => 한관점보기({ 뿌리, g, 앞: 앞회차, 맡음, 순번: i + 1, 변경, 띄우기 }))));
    넘김얹기(뿌리, g);
    const 새지적 = 본것.flatMap((r) => r.지적), 달라진것 = 본것.flatMap((r) => r.달라짐);
    지적더하기(g, 새지적);
    const 매길것 = 매기기 ? 새지적.filter(다시매길까) : [];
    if (매길것.length) {
      console.log(`찾은 흠 ${매길것.length}개를 사람이 얼마나 겪을지 다른 눈에게 묻는 중`);
      (await 매기기(매길것, { 폴더: 기록자리(뿌리, 이름, `${g.번째}-얼마나`), 배경: g.배경 })).forEach((답, i) => { if (답 === '드묾') Object.assign(매길것[i], { 찾은눈은: 매길것[i].얼마나, 얼마나: 답 }); });
    }
    g.작은것.push(...본것.flatMap((r) => r.작은것));
    판남기기();
    if (본것.some((r) => r.눈.누가)) {
      g.회차.push({ 때: 지금(), 끝: 변경.끝, 고친줄, 막음: 새지적.filter(막는가).length, 눈들: 본것.map((r) => r.눈) });
      장부적기(뿌리, { 이름, 회차, 갈래: g.갈래, 화면: g.화면, 파일: 변경.파일들.length, 줄: 제품줄(변경.파일들), 고친줄, 눈들: g.회차.at(-1).눈들, 지적: 새지적.map((f) => ({ 번호: f.번호, 판정: f.판정, 막음: 막는가(f), 얼마나: f.얼마나, 찾은눈은: f.찾은눈은 })) });
    } else if (!남은막음(g).length) throw new 멈춤(`검수자가 모두 막혔다(${본것.map((r) => r.눈.막힘).join(' / ')}). 같은 명령에 --누가 하위를 붙여 배경으로 띄우면 이 세션의 하위 에이전트가 이어서 볼 수 있다. 그것도 안 되면 멈추지 말고 이어진 시험으로 확인한 뒤 나아가고, 보고에 「깨 보지 못하고 나감」이라고 적는다`, 3);
    console.log(`\n${보고글(g) || '깨 보았지만 흠을 찾지 못했다.'}`);
    if (달라진것.length) console.log(`\n이 변경으로 답이 달라진 입력 ${달라진것.length}개. 뜻한 것인지 본다\n${답줄(달라진것)}`);
    for (const r of 본것) if (r.눈.막힘) console.log(`\n막힌 눈: ${r.눈.막힘}`);
    console.log(`\n전체 기록(작은 것 ${g.작은것.length}개): ${슬래시(기록자리(뿌리, 이름, '보고.md'))}`);
    const 빔 = 빈관점(g), 고칠수 = 남은막음(g).length;
    if (빔) console.log(`\n「${빔}」 관점은 맡은 눈이 막혀 아직 아무도 보지 못했다. ${고칠수 ? '고친 뒤 ' : '그래서 닫지 않았다. '}같은 명령을 다시 치면 그 관점으로 변경 전체를 본다. 구독이 여전히 바쁘면 --누가 하위를 붙인다.`);
    if (!고칠수) return 빔 ? 1 : 닫기();
    if (회차 > 1 && 새지적.some((f) => 막는가(f) && f.판정 === '이번에깨짐')) console.log('\n고칠 때마다 새 흠이 나온다. 고침을 더 얹지 말고 짜임을 바꾸거나 조각으로 나눈다.');
    console.log(`\n시험: ${슬래시(기록자리(뿌리, 이름))}\n고친 뒤 같은 명령을 다시 친다. 고치지 않을 것은 넘김 ${이름} <번호> --까닭 "…"`);
    return 1;
  } finally {
    넘김얹기(뿌리, g);
    delete g.도는중;
    기록쓰기(뿌리, g);
    fs.writeFileSync(기록자리(뿌리, 이름, '보고.md'), `# ${이름}\n\n${보고글(g)}\n\n## 작은 것\n${g.작은것.map((x) => `- ${x}`).join('\n')}\n`);
  }
}

/** 고쳐서 닫힌 검수는 그대로 문제가 된다: 흠이 든 판과 고친 판이 짝으로 남아, 다음에 눈이나 지시문을 바꿀 때 견줄 수 있다. 여러 세션이 함께 닫으므로 검수마다 제 파일에 적는다. */
function 문제집에넣기(뿌리, g, 변경) {
  const 고친것 = g.지적.filter((f) => f.상태 === '고침' && 막는가(f)), 흠판 = g.회차[0]?.끝;
  if (!고친것.length || !흠판) return;
  try {
    git(뿌리, ['update-ref', `refs/synk/problem/${g.이름}/b`, 흠판]);
    git(뿌리, ['update-ref', `refs/synk/problem/${g.이름}/c`, 변경.끝]);
    const 곳 = path.join(기록뿌리(뿌리), '문제집'), 새 = { 이름: g.이름, 종류: g.화면 ? '화면' : g.갈래, 바탕: 변경.바탕, 흠판, 고친판: 변경.끝, 줄: 제품줄(변경.파일들), 배경: g.배경,
      정답: 고친것.map((f) => `${f.얼마나} ${f.곳} ${f.제목}`), 넘긴것: g.지적.filter((f) => f.상태 === '넘김').map((f) => `${f.제목}: ${f.까닭}`) };
    fs.mkdirSync(곳, { recursive: true });
    fs.writeFileSync(path.join(곳, `${g.이름}.json`), JSON.stringify(새, null, 1));
  } catch (e) { console.log(`문제집에 넣지 못했다. 검수는 닫혔다: ${e.message}`); }
}

function 사본모두닫기(이름) {
  for (const n of [1, 2]) { try { 사본닫기(path.join(사본뿌리(), `${이름}-${n}`)); } catch (e) { console.log(`사본을 못 치웠다. 다음에 치운다: ${e.message}`); } }
}
const 기록지우기 = (뿌리, 이름) => { git(뿌리, ['update-ref', '-d', `refs/synk/review/${이름}`], { 봐줌: true }); fs.rmSync(기록자리(뿌리, 이름), { recursive: true, force: true }); };
/** 닷새 넘게 버려진 사본과 한 달 넘게 손대지 않은 기록을 치운다. 이 도구가 만든 것만 건드린다. 덜 지워진 사본은 사흘까지만 다시 지워 본다. 그 뒤에 남은 것은 우리가 못 지우는 빈 껍데기다. */
function 낡은것치우기(뿌리) {
  let 이름들 = []; try { 이름들 = fs.readdirSync(사본뿌리()); } catch { /* 아직 없다 */ }
  for (const x of 이름들) {
    const p = path.join(사본뿌리(), x), 버린때 = x.includes('.버림-') && Number(x.split('-').at(-1)), 때 = 버린때 || (우리사본인가(p) && fs.statSync(p, { throwIfNoEntry: false })?.mtimeMs), 나이 = Date.now() - 때;
    if (때 && (버린때 ? 나이 < 3 * 하루 : 나이 > 5 * 하루)) { try { 사본닫기(p); } catch { /* 다음에 */ } }
  }
  for (const g of 모든기록(뿌리)) if (Date.now() - Date.parse(g.닫음?.때 || g.회차.at(-1)?.때 || g.만든때) > 30 * 하루) 기록지우기(뿌리, g.이름);
}

function 넘김(뿌리, o) {
  const [이름, 번호글] = o.남은, g = 기록읽기(뿌리, 이름);
  if (!g) throw new 멈춤(`그런 검수가 없다: ${이름}`);
  if (!번호글 || String(o.까닭 || '').trim().length < 6) throw new 멈춤('넘길 번호와 --까닭 "<왜 안 고치나>"를 적는다');
  const 번호들 = 번호글.split(',').map((n) => n.trim()), 없는것 = 번호들.find((n) => !모든지적(g).some((f) => f.번호 === n));
  if (없는것 !== undefined) throw new 멈춤(`그런 지적이 없다: ${없는것}`);
  넘김적기(뿌리, g, 번호들, o.까닭);
  console.log(`넘김: ${번호글}. 남은 고칠 것 ${남은막음(g).length}개`);
  return 0;
}

/** 이름이나 경로로 검수를 찾아, 고치지 않은 흠이 남았는지 본다. 닫은 뒤 그 파일이 바뀌었으면 쌓인 시험만 다시 돌린다. */
async function 확인(뿌리, o) {
  const 이름으로 = o.남은.length === 1 && 이름꼴.test(o.남은[0]) && 기록읽기(뿌리, o.남은[0]);
  const 경로들 = o.남은.map((x) => 경로로(뿌리, x)).filter(Boolean), 겹침 = (g) => (g.파일들 || []).some((p) => 안에든(경로들)(p) || 경로들.some((r) => r.startsWith(`${p}/`)));
  const 볼것 = 이름으로 ? [이름으로] : 모든기록(뿌리).filter((g) => (경로들.length ? 겹침(g) : path.resolve(g.뿌리) === path.resolve(뿌리)) && Date.now() - Date.parse(g.닫음?.때 || g.만든때) < 14 * 하루 && 이어진기록(뿌리, g.이름).at(-1)?.이름 === g.이름);
  if (!볼것.length) { console.log('깨 보지 않고 나감'); return 0; }
  let 남음수 = 0;
  for (const g of 볼것) {
    if (g.닫음) {
      const { 바탕, 끝 } = 변경읽기(뿌리, { 범위: g.범위, 바탕: g.바탕, 경로들: g.파일들 });
      if (바뀐파일(뿌리, g.닫음.나무, 끝, g.파일들).length) {
        const 달라짐 = await 다시돌리기({ 뿌리, g, 변경: { 바탕, 끝, 파일들: g.파일들.map((경로) => ({ 경로 })) }, 답적기: false });
        if (달라짐.length) console.log(`${g.이름}: 닫은 뒤 답이 달라진 입력 ${달라짐.length}개\n${답줄(달라짐)}`);
        사본모두닫기(g.이름);
      }
    }
    const 남음 = 남은막음(g);
    남음수 += 남음.length;
    console.log(`${g.이름}: ${남음.length ? `고치지 않은 흠 ${남음.length}개\n${남음.map((f) => `   ${f.번호}. ${f.제목}`).join('\n')}` : g.닫음 ? 적어둔것(g).length ? `닫혔다. 드물어서 적어만 둔 흠 ${적어둔것(g).length}개는 그대로 있다` : '닫혔고 쌓인 시험이 모두 초록이다' : '고친 뒤 확인할 차례다'}`);
  }
  return 남음수 ? 2 : 0;
}

function 치우기(뿌리, o) {
  const 이름 = o.남은[0], g = 기록읽기(뿌리, 이름);
  if (!g) throw new 멈춤(`그런 검수가 없다: ${이름}`);
  for (const x of /--\d+$/.test(이름) ? [g] : 이어진기록(뿌리, 이름)) {
    if (돌고있나(x.도는중)) throw new 멈춤(`아직 돌고 있다: ${x.이름}`);
    사본모두닫기(x.이름);
    기록지우기(뿌리, x.이름);
    console.log(`치웠다: ${x.이름}`);
  }
  return 0;
}

/** 지난 30일의 숫자. 구조가 정말 나아지는지는 이 표로만 말한다. */
function 숫자(뿌리) {
  let 줄들 = []; try { 줄들 = fs.readFileSync(장부파일(뿌리), 'utf8').split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }).filter((x) => Date.now() - Date.parse(x.때) < 30 * 하루); } catch { /* 아직 없다 */ }
  const 회차들 = 줄들.filter((x) => x.회차 && !x.닫힘), 닫힘들 = 줄들.filter((x) => x.닫힘), 지적 = 회차들.flatMap((x) => x.지적), 가운데 = (a) => a.sort((x, y) => x - y)[a.length >> 1] ?? 0;
  const 셈 = (판정) => 지적.filter((f) => 판정.includes(f.판정)).length, 눈들 = 회차들.flatMap((x) => x.눈들).filter((e) => e.분);
  console.log(`지난 30일: 닫힌 검수 ${닫힘들.length}개, 모델 회차 ${회차들.length}번, 회차 가운데값 ${가운데(닫힘들.map((x) => x.회차))}번, 여는 때부터 닫힐 때까지 ${가운데(닫힘들.map((x) => x.분))}분
지적 ${지적.length}개: 깨지는 시험으로 확인 ${셈(['이번에깨짐', '새기능의흠', '약속못지킴', '전부터있던흠'])}, 읽어서 찾음 ${셈(['읽어서찾음'])}, 헛지적 ${셈(['헛지적'])}, 확인 안 됨 ${셈(['확인안됨'])}
막은 것 ${지적.filter((f) => f.막음).length}개, 다른 눈이 드물다고 내려놓은 것 ${지적.filter((f) => f.찾은눈은).length}개, 넘긴 것 ${닫힘들.reduce((a, x) => a + x.넘김, 0)}개
눈마다: ${Object.keys(눈).map((k) => { const 몫 = 눈들.filter((e) => e.누가 === k); return `${눈[k].이름} ${몫.length}번 ${가운데(몫.map((e) => e.분))}분, 막은 것 ${지적.filter((f) => f.막음 && f.번호.startsWith(눈[k].글자)).length}개`; }).join(' / ')}`);
  return 0;
}

export async function 실행(argv, 덧 = {}) {
  const 명령들 = { 보기, 넘김, 확인, 치우기, 숫자, 깨보기: (r, o) => { 낡은것치우기(r); return 깨보기(r, o, 덧); }, 채점: async (r, o) => (await import('./lib/검수채점.mjs')).채점(r, o, { 띄우기: 눈띄우기, ...덧, 도구: { 눈하나, 기록뿌리, 인용있나 } }) };
  const 있음 = Object.hasOwn(명령들, argv[0] || ''), 뿌리 = 저장소뿌리(process.cwd());
  return 명령들[있음 ? argv[0] : '보기'](뿌리, 인자읽기(argv.slice(있음 ? 1 : 0)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  실행(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e instanceof 멈춤 ? e.message : e.stack); process.exitCode = e.종료 || 1; });
}
