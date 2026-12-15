#!/usr/bin/env node
// 2화 재생의 몽골어 짝(experiences/drama/pilot/content-ep02-mn.mjs)을 검문 도구가 읽는 원고로 나눈다.
// 맞춤법 서비스가 한 번에 받는 글자 수에 상한이 있어 한 묶음은 12줄, 몽골어 640자 안이다. 원고(묶음/<n>.txt)는 git에 올리지 않는다(.gitignore).
// 자리 키는 실제로 들어가는 글을 넣어 보낸다. 빈 자리가 남으면 문법 검사가 자리 키를 흠으로 본다.
//   node experiences/drama/qa/2화재생-20261215/몽골어/검문묶음.mjs              모두 다시 나눈다
//   node experiences/drama/qa/2화재생-20261215/몽골어/검문묶음.mjs 고침 <열쇠…>   고친 줄만 다시1.txt, 다시2.txt …로
//   node tools/몽골어대조.js --파일 experiences/drama/qa/2화재생-20261215/몽골어/묶음/<이름>.txt --구독
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EP02_MN } from '../../../pilot/content-ep02-mn.mjs';

const 폴더 = path.join(path.dirname(fileURLToPath(import.meta.url)), '묶음');
const 줄상한 = 12, 글자상한 = 640;
const 채움 = { '{팀}': '리벳', '{다른팀}': '녹틴', '{team}': 'RIVET', '{otherTeam}': 'NOCTIN', '{이름}': '바트', '{name}': 'Бат' };
const 채우기 = (글) => Object.entries(채움).reduce((s, [키, 값]) => s.split(키).join(값), 글);

const [모드, ...고른] = process.argv.slice(2);
if (모드 && 모드 !== '고침') throw new Error(`모르는 인자: ${모드}`);
const 열쇠들 = 모드 === '고침' ? 고른 : Object.keys(EP02_MN);
for (const k of 열쇠들) if (!Object.hasOwn(EP02_MN, k)) throw new Error(`없는 열쇠: ${k}`);

const 묶음들 = [[]];
for (const k of 열쇠들) {
  const 지금 = 묶음들.at(-1), 글자 = [...지금, k].reduce((n, x) => n + 채우기(EP02_MN[x][1]).length + 4, 0);
  if (지금.length && (지금.length >= 줄상한 || 글자 > 글자상한)) 묶음들.push([k]); else 지금.push(k);
}
fs.mkdirSync(폴더, { recursive: true });
묶음들.forEach((ks, i) => {
  const 이름 = `${모드 === '고침' ? '다시' : ''}${i + 1}`;
  const 쪽 = (n) => ks.map((k, j) => `${j + 1}. ${채우기(EP02_MN[k][n])}`).join('\n');
  fs.writeFileSync(path.join(폴더, `${이름}.txt`), `${쪽(0)}\n---\n${쪽(1)}\n`, 'utf8');
  console.log(`${이름}.txt ${ks.length}줄: ${ks.join(' ')}`);
});
