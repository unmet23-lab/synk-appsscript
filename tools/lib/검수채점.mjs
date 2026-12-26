// 검수자를 옛 흠으로 잰다. 문제 하나는 { 바탕, 흠이 든 판, 고쳐서 닫힌 판 }이고, 검수자는 앞의 둘만 본다.
// 검수자가 쓴 시험이 흠이 든 판에서 빨갛고 고친 판에서 초록이면 실제로 고쳐야 했던 흠을 찾은 것이다. 사람이나 모델이 채점하지 않는다.
//   node tools/검수.mjs 채점 [문제 이름…] --누가 gpt|fable|opus [--관점 하루|상태표]
// 문제집은 기록 폴더의 문제집/에 문제마다 파일 하나로 있고(판은 refs/synk/problem에 있다), 닫힌 검수가 저마다 제 것을 더한다. 모델이나 지시문을 바꾸기 전과 뒤에 같은 문제로 견준다.
import fs from 'node:fs';
import path from 'node:path';

import { 갈래정하기, 진짜인가 } from './검수판정.mjs';
import { 시험들 } from './검수돌리기.mjs';
import { 눈 } from './검수눈.mjs';
import { git, 바뀐파일, 사본닫기, 사본맞추기, 사본열기 } from './검수사본.mjs';

/** 한 문제: 눈을 부르고 → 가리고 → 고친 판에서 다시 돌려 센다. */
export async function 한문제({ 뿌리, 문제, 누가, 관점, 띄우기, 도구 }) {
  const 파일들 = 바뀐파일(뿌리, 문제.바탕, 문제.흠판), 갈 = 갈래정하기(파일들), 이름 = `exam-${문제.이름.slice(0, 40)}-${누가}${관점 === '상태표' ? '-s' : ''}`;
  관점 = 갈.갈래 === '대외글' ? '글' : 갈.갈래 === '설계글' || 갈.글만 ? '설계' : 관점;
  const 자리 = 사본열기({ 뿌리, 이름, 커밋: 문제.흠판, 파일들: 파일들.map((f) => f.경로) });
  try {
    const { r, 끝남, 지적, 약속 } = await 도구.눈하나({ 뿌리, 자리, 누가, 관점, 배경: 문제.배경, 변경: { 바탕: 문제.바탕, 끝: 문제.흠판, 파일들 }, 화면: 갈.화면, 기록: path.join(도구.기록뿌리(뿌리), '채점', 이름), 띄우기 });
    const 진짜 = 지적.filter((f) => 진짜인가(f) && f.시험);
    사본맞추기(자리, 문제.고친판);
    const 뒤 = await 시험들(자리, [...new Set(진짜.map((f) => f.시험))]);
    const 셈 = (꼴) => 지적.filter((f) => f.판정 === 꼴).length;
    const 맞았나 = (f) => (f.시험 ? 진짜인가(f) && 뒤.get(f.시험)?.상태 === '초록' : f.판정 === '읽어서찾음' && !도구.인용있나(자리, f.인용)); // 글로 찾은 것은 고친 판에서 그 글이 사라졌으면 맞힌 것이다
    const 맞힌것 = 지적.filter(맞았나);
    return { 문제: 문제.이름, 누가, 관점, 분: r.분, 약속, 지적: 지적.length,
      맞힘: 맞힌것.length, 겪을것: 맞힌것.filter((f) => f.얼마나 !== '드묾' || f.되돌릴수없음).length, 다른흠: 지적.filter((f) => 진짜인가(f) && !맞았나(f)).length,
      헛지적: 셈('헛지적'), 확인안됨: 셈('확인안됨'),
      제목: 지적.map((f) => `${맞았나(f) ? '맞힘' : f.판정}(${f.얼마나}): ${f.제목}`), ...(끝남 ? {} : { 막힘: r.까닭 || '결과를 남기지 않았다' }) };
  } finally { try { 사본닫기(자리); } catch { /* 낡은것치우기가 다음에 치운다 */ } }
}

/** 쌓인 문제들. 문제집.json은 2026-12-26까지 한 파일에 쌓던 것이다. */
export function 문제들(자리) {
  return fs.globSync(['문제집.json', '문제집/*.json'], { cwd: 자리 }).flatMap((p) => JSON.parse(fs.readFileSync(path.join(자리, p), 'utf8')));
}

export async function 채점(뿌리, o, { 띄우기, 도구 }) {
  const 자리 = 도구.기록뿌리(뿌리), 문제집 = 문제들(자리);
  const 볼것 = o.남은.length ? 문제집.filter((x) => o.남은.includes(x.이름)) : 문제집, 누가 = o.누가 || 'gpt', 관점 = o.관점 || '하루';
  let 막힘 = 0;
  for (const 문제 of 볼것) {
    if (!git(뿌리, ['cat-file', '-t', 문제.고친판], { 봐줌: true })) { console.log(`${문제.이름}: 판이 사라졌다`); continue; }
    const 줄 = { 때: new Date().toISOString(), ...await 한문제({ 뿌리, 문제, 누가, 관점, 띄우기, 도구 }) };
    if (줄.막힘 && !줄.지적) { 막힘++; console.log(`${문제.이름}: 막혔다(${줄.막힘})`); continue; }
    fs.appendFileSync(path.join(자리, '채점.jsonl'), `${JSON.stringify(줄)}\n`);
    console.log(`${문제.이름}: 맞힘 ${줄.맞힘}(겪을 것 ${줄.겪을것}), 다른 흠 ${줄.다른흠}, 헛지적 ${줄.헛지적}, ${줄.분}분`);
  }
  채점표(자리);
  return 막힘 && 막힘 === 볼것.length ? 3 : 0;
}

/** 눈과 관점마다: 문제 몇 개 가운데 몇 개에서 실제 흠을 찾았나, 문제당 몇 개, 헛지적, 걸린 분. 같은 문제를 다시 재면 마지막 것만 센다. */
export function 채점표(자리) {
  const 마지막 = new Map();
  let 글 = ''; try { 글 = fs.readFileSync(path.join(자리, '채점.jsonl'), 'utf8').trim(); } catch { /* 아직 잰 것이 없다 */ }
  for (const l of 글 ? 글.split('\n') : []) { const x = JSON.parse(l); 마지막.set(`${x.누가} ${x.관점} ${x.문제}`, x); }
  const 묶음 = Map.groupBy([...마지막.values()].filter((x) => !x.막힘 || x.지적), (x) => `${눈[x.누가].이름}, ${x.관점}`);
  for (const [이름, 줄] of 묶음) {
    const 합 = (k) => 줄.reduce((a, x) => a + (x[k] || 0), 0);
    console.log(`${이름}: 문제 ${줄.length}개 가운데 ${줄.filter((x) => x.맞힘).length}개에서 고쳤던 흠을 찾음, 맞힘 ${합('맞힘')}(겪을 것 ${합('겪을것')}), 다른 흠 ${합('다른흠')}, 헛지적 ${합('헛지적')}, 확인 안 됨 ${합('확인안됨')}, 문제당 ${Math.round(합('분') / 줄.length)}분`);
  }
}

