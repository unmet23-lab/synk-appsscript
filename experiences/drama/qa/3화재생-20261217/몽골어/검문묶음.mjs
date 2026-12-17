#!/usr/bin/env node
// 3화 재생의 몽골어(강의 짝 experiences/drama/pilot/content-ep03-mn.mjs와 재생기 글 story/words.mjs의 3화 줄)를 검문 도구가 읽는 원고로 나눈다.
// 2화의 검문묶음.mjs와 같은 약속이다: 한 묶음은 12줄, 몽골어 640자 안이고, 원고(묶음/<n>.txt)는 git에 올리지 않는다(.gitignore).
//   node experiences/drama/qa/3화재생-20261217/몽골어/검문묶음.mjs              모두 다시 나눈다
//   node experiences/drama/qa/3화재생-20261217/몽골어/검문묶음.mjs 고침 <열쇠…>   고친 줄만 다시1.txt, 다시2.txt …로
//   --줄 <수>를 붙이면 한 묶음을 그 줄 수(글자 상한도 같은 비율)로 줄인다. 구독 통로가 큰 묶음에 빈 답을 낼 때 쓴다(현장 노트 AI_CLI).
//   --앞 <글>을 붙이면 고친 줄의 파일 이름을 「다시」 대신 그 글로 시작한다(앞서 만든 다시N.txt를 아직 검문하는 중일 때).
//   node tools/몽골어대조.js --파일 experiences/drama/qa/3화재생-20261217/몽골어/묶음/<이름>.txt --구독
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EP03_MN } from '../../../pilot/content-ep03-mn.mjs';
import { wordsOf } from '../../../pilot/story/words.mjs';

const 폴더 = path.join(path.dirname(fileURLToPath(import.meta.url)), '묶음');
const 인자 = [...process.argv.slice(2)];
const 꺼내기 = (이름, 기본) => { const i = 인자.indexOf(이름); if (i < 0) return 기본; const 값 = 인자[i + 1]; 인자.splice(i, 2); return 값; };
const 줄상한 = Number(꺼내기('--줄', 12)), 글자상한 = Math.round(640 * 줄상한 / 12), 앞글 = 꺼내기('--앞', '다시');
if (!/^[가-힣A-Za-z]+$/.test(앞글)) throw new Error('--앞은 한글이나 영문 낱말 하나다');
if (!(줄상한 >= 1 && 줄상한 <= 12)) throw new Error('--줄은 1에서 12 사이다');
const { ko, mn } = wordsOf('s1e03');
const 짝 = {
  ...EP03_MN,
  ...Object.fromEntries(['start', 'goalLead', 'goalHint', 'fridge', 'onCall'].map((k) => [`words.${k}`, [ko[k], mn[k]]])),
  'words.stop.앞화안마침': [ko.stop.앞화안마침, mn.stop.앞화안마침],
};

const [모드, ...고른] = 인자;
if (모드 && 모드 !== '고침') throw new Error(`모르는 인자: ${모드}`);
const 열쇠들 = 모드 === '고침' ? 고른 : Object.keys(짝);
for (const k of 열쇠들) if (!Object.hasOwn(짝, k)) throw new Error(`없는 열쇠: ${k}`);

const 묶음들 = [[]];
for (const k of 열쇠들) {
  const 지금 = 묶음들.at(-1), 글자 = [...지금, k].reduce((n, x) => n + 짝[x][1].length + 4, 0);
  if (지금.length && (지금.length >= 줄상한 || 글자 > 글자상한)) 묶음들.push([k]); else 지금.push(k);
}
fs.mkdirSync(폴더, { recursive: true });
묶음들.forEach((ks, i) => {
  const 이름 = `${모드 === '고침' ? 앞글 : ''}${i + 1}`;
  const 쪽 = (n) => ks.map((k, j) => `${j + 1}. ${짝[k][n]}`).join('\n');
  fs.writeFileSync(path.join(폴더, `${이름}.txt`), `${쪽(0)}\n---\n${쪽(1)}\n`, 'utf8');
  console.log(`${이름}.txt ${ks.length}줄: ${ks.join(' ')}`);
});
