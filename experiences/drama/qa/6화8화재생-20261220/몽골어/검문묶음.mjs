#!/usr/bin/env node
// 6화부터 8화 강의의 몽골어(experiences/drama/pilot/content-ep0N-mn.mjs)를 검문 도구가 읽는 원고로 나눈다.
// 4화와 5화의 검문묶음(../../4화5화재생-20261219/몽골어/검문묶음-5화.mjs)과 같은 약속이다: 한 묶음은 12줄, 몽골어 640자 안이고,
// 원고(묶음-N화/<n>.txt)는 git에 올리지 않는다(.gitignore의 qa 아래 .txt). 줄바꿈이 든 글은 줄바꿈 자리를 「 / 」로 적는다.
//   node experiences/drama/qa/6화8화재생-20261220/몽골어/검문묶음.mjs 6                 모두 나눈다
//   node experiences/drama/qa/6화8화재생-20261220/몽골어/검문묶음.mjs 6 고침 <열쇠…>    고친 줄만 다시1.txt, 다시2.txt …로
//   --줄 <수>는 한 묶음의 줄 수(글자 상한도 같은 비율), --앞 <글>은 고친 줄 파일의 앞글이다.
//   앞 화에서 이미 검문을 지난 똑같은 짝(한국어와 몽골어가 모두 같은 줄)은 빼고 나눈다.
//   node tools/몽골어대조.js --파일 experiences/drama/qa/6화8화재생-20261220/몽골어/묶음-6화/<이름>.txt --구독
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url)), 인자 = [...process.argv.slice(2)];
const 꺼내기 = (이름, 기본) => { const i = 인자.indexOf(이름); if (i < 0) return 기본; const 값 = 인자[i + 1]; 인자.splice(i, 2); return 값; };
const 줄상한 = Number(꺼내기('--줄', 12)), 글자상한 = Math.round(640 * 줄상한 / 12), 앞글 = 꺼내기('--앞', '다시');
if (!/^[가-힣A-Za-z]+$/.test(앞글)) throw new Error('--앞은 한글이나 영문 낱말 하나다');
if (!(줄상한 >= 1 && 줄상한 <= 12)) throw new Error('--줄은 1에서 12 사이다');
const [화, 모드, ...고른] = 인자;
if (!['6', '7', '8'].includes(화)) throw new Error('화는 6, 7, 8 가운데 하나다');
if (모드 && 모드 !== '고침') throw new Error(`모르는 인자: ${모드}`);
const 짝읽기 = async (n) => Object.values(await import(pathToFileURL(path.join(여기, `../../../pilot/content-ep0${n}-mn.mjs`))))[0];
const 짝 = await 짝읽기(화), 지난것 = new Set();
for (let n = 2; n < Number(화); n++) for (const v of Object.values(await 짝읽기(n))) if (Array.isArray(v)) 지난것.add(v.join('\n'));
const 한줄 = (글) => 글.replace(/\n/g, ' / ');
const 열쇠들 = 모드 === '고침' ? 고른 : Object.keys(짝).filter((k) => !지난것.has(짝[k].join('\n')));
for (const k of 열쇠들) if (!Object.hasOwn(짝, k)) throw new Error(`없는 열쇠: ${k}`);

const 묶음들 = [[]];
for (const k of 열쇠들) {
  const 지금 = 묶음들.at(-1), 글자 = [...지금, k].reduce((n, x) => n + 짝[x][1].length + 4, 0);
  if (지금.length && (지금.length >= 줄상한 || 글자 > 글자상한)) 묶음들.push([k]); else 지금.push(k);
}
const 폴더 = path.join(여기, `묶음-${화}화`);
fs.mkdirSync(폴더, { recursive: true });
묶음들.forEach((ks, i) => {
  const 이름 = `${모드 === '고침' ? 앞글 : ''}${i + 1}`;
  const 쪽 = (n) => ks.map((k, j) => `${j + 1}. ${한줄(짝[k][n])}`).join('\n');
  fs.writeFileSync(path.join(폴더, `${이름}.txt`), `${쪽(0)}\n---\n${쪽(1)}\n`, 'utf8');
  console.log(`${이름}.txt ${ks.length}줄: ${ks.join(' ')}`);
});
