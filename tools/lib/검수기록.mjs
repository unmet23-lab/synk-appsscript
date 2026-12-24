// 검수 기록(.tmp/깨보기/<이름>/기록.json)을 읽고 쓴다. 검수 도구, 공개 도구, Apps Script 배포, 오리진 판이 함께 쓴다.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { 남은막음 } from './검수판정.mjs';
import { 공용뿌리, git, 슬래시 } from './검수사본.mjs';

export const 이름꼴 = /^[a-z0-9][a-z0-9-]{1,80}$/;
const 두주 = 14 * 864e5;

export const 기록뿌리 = (뿌리) => process.env.SYNK_REVIEW_HOME || path.join(공용뿌리(뿌리), '.tmp', '깨보기');
export const 기록자리 = (뿌리, 이름, ...더) => path.join(기록뿌리(뿌리), 이름, ...더);
/** 기록 하나. 없으면 null이다. */
export function 기록읽기(뿌리, 이름) {
  try { return JSON.parse(fs.readFileSync(기록자리(뿌리, 이름, '기록.json'), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
export function 기록쓰기(뿌리, g) {
  const 파일 = 기록자리(뿌리, g.이름, '기록.json');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(`${파일}.새`, JSON.stringify(g, null, 1));
  fs.renameSync(`${파일}.새`, 파일);
}
export function 모든기록(뿌리) {
  let 이름들 = []; try { 이름들 = fs.readdirSync(기록뿌리(뿌리)); } catch { /* 아직 없다 */ }
  return 이름들.filter((n) => 이름꼴.test(n)).map((n) => { try { return 기록읽기(뿌리, n); } catch { return null; } }).filter(Boolean);
}

/** 한 제품으로 묶는 앞머리. 나가는 것은 dist이고 검수한 것은 원천이라 파일 이름으로는 만나지 않는다. */
export const 제품 = (p) => p.match(/^(?:experiences|packages)\/[^/]+|^docs\/마케팅\/온라인마케팅지도\/engagement\/company|^desktop(?=\/)/)?.[0] || p;

/** 나가는 파일 → { 뿌리, 경로 }. 저장소 밖에 꺼낸 깨끗한 사본에서 빌드해도 폴더 이름으로 알아본다. */
function 저장소경로(파일, 아는) {
  const 폴더 = path.dirname(파일);
  if (!아는.has(폴더)) {
    let d = 폴더; while (!fs.existsSync(path.join(d, '.git')) && path.dirname(d) !== d) d = path.dirname(d);
    아는.set(폴더, fs.existsSync(path.join(d, '.git')) ? d : '');
  }
  const 글 = 슬래시(파일), m = 아는.get(폴더) ? null : 글.match(/^(.*?)\/((?:experiences|packages|desktop|docs)\/.+)$/);
  return 아는.get(폴더) ? { 뿌리: 아는.get(폴더), 경로: 슬래시(path.relative(아는.get(폴더), 파일)) } : m && { 뿌리: m[1], 경로: m[2] };
}

/** 그 흠이 짚은 파일이 검수했을 때 그대로인가. 그대로면 고치지 않은 채 나가는 것이다. */
function 그대로인가(집, 뿌리, g, f) {
  const 끝 = g.회차.at(-1)?.끝, 짚은 = g.파일들.filter((p) => String(f.곳).includes(p)), 볼것 = 짚은.length ? 짚은 : g.파일들;
  if (!끝 || !볼것.length) return false;
  return 볼것.every((p) => {
    const 앞 = git(집, ['rev-parse', '--verify', '--quiet', `${끝}:${p}`], { 봐줌: true }).trim(), 파일 = path.join(뿌리, p);
    if (!앞 || !fs.existsSync(파일)) return false;
    return spawnSync('git', ['hash-object', `--path=${p}`, 파일], { cwd: 집, encoding: 'utf8', windowsHide: true }).stdout.trim() === 앞;
  });
}

/**
 * 배포 도구가 내보내기 직전에 부른다. 시험을 돌리지 않고 기록만 읽는다.
 * 돌려주는 것: { 열림: [{ 이름, 번호, 제목 }], 줄 }. 열림은 깨지는 시험으로 확인했는데 고치지도 넘기지도 않은 채 그 파일이 그대로 나가는 흠이다.
 * 줄은 커밋 글에 남길 한 줄이다. 검수한 적이 없어도 막지 않고, 기록을 못 읽어도 막지 않는다.
 */
export function 나가기전(집, 파일들) {
  try {
    const 아는 = new Map(), 곳들 = 파일들.map((p) => 저장소경로(path.resolve(p), 아는)).filter(Boolean);
    const 뿌리들 = new Map(곳들.map((x) => [제품(x.경로), x.뿌리]));
    const 닿는것 = 모든기록(집).map((g) => ({ g, 제품: (g.파일들 || []).map(제품).find((k) => 뿌리들.has(k)) }))
      .filter((x) => x.제품 && Date.now() - Date.parse(x.g.닫음?.때 || x.g.회차.at(-1)?.때 || x.g.만든때) < 두주);
    const 열림 = 닿는것.filter((x) => !x.g.닫음).flatMap(({ g, 제품: k }) => 남은막음(g).filter((f) => 그대로인가(집, 뿌리들.get(k), g, f)).map((f) => ({ 이름: g.이름, 번호: f.번호, 제목: f.제목 })));
    const 닫힌 = 닿는것.filter((x) => x.g.닫음).map((x) => x.g).sort((a, b) => Date.parse(b.닫음.때) - Date.parse(a.닫음.때));
    return { 열림, 줄: 닫힌.length ? `깨보기 ${[...new Set(닫힌.map((g) => g.이름))].slice(0, 3).join(', ')} 닫힘` : '깨 보지 않고 나감' };
  } catch (e) { return { 열림: [], 줄: `깨 본 기록을 읽지 못함(${String(e.message).split('\n')[0].slice(0, 80)})` }; }
}

/** 닫힌 검수가 본 판과 이 커밋에 글자 그대로 같은 파일이 있는가. 오리진이 어떤 반영이 검수를 거쳤는지 셀 때 쓴다. 기록을 못 읽으면 아니라고 한다. */
export function 본판과같은가(뿌리, 이름, 커밋, 파일들) {
  try {
    const g = 이름꼴.test(이름.toLowerCase()) ? 기록읽기(뿌리, 이름.toLowerCase()) : null;
    const 함께 = g?.닫음 ? g.파일들.filter((p) => 파일들.includes(p)) : [], 곳 = 함께.map((p) => `:(literal)${p}`);
    if (!함께.length) return false;
    const 다른 = git(뿌리, ['diff', '--name-only', '-z', '--no-renames', g.닫음.나무, 커밋, '--', ...곳]).split('\0');
    const 있는 = git(뿌리, ['ls-tree', '-r', '--name-only', '-z', 커밋, '--', ...함께]).split('\0');
    return 함께.some((p) => 있는.includes(p) && !다른.includes(p));
  } catch { return false; }
}

/** 열린 흠이 있을 때 배포 도구가 보일 글. */
export const 열린흠글 = (열림) => `깨지는 시험으로 확인한 흠 ${열림.length}개를 고치지 않은 채 나가려 한다\n${열림.slice(0, 8).map((f) => `   ${f.이름} ${f.번호}. ${f.제목}`).join('\n')}\n고쳤으면 node tools/검수.mjs 깨보기 ${열림[0].이름}을 다시 쳐서 닫는다. 일부러 두는 것이면 node tools/검수.mjs 넘김 ${열림[0].이름} ${열림.filter((f) => f.이름 === 열림[0].이름).map((f) => f.번호).join(',')} --까닭 "<왜 안 고치나>"`;
