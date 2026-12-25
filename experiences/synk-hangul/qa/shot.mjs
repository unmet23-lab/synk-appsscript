#!/usr/bin/env node
// 화면 찍기: node qa/shot.mjs <나갈 앞이름> <너비x높이@곱기,…> <할 일,…> [주소 뒤]   할 일: 숫자=밀리초 기다림, 글자=톡, >ㅂ=끌어 놓기, ~=돌리기, #이름=찍기
import { open } from './hand.mjs';

const [out, sizes, todo = '1500,#a', url = ''] = process.argv.slice(2);
await Promise.all(sizes.split(',').slice(0, 3).map(async (s) => {
  const [, w, h, d] = s.match(/(\d+)x(\d+)@?([\d.]+)?/), hand = await open({ w: Number(w), h: Number(h), dpr: Number(d ?? 1), url });
  try {
    for (const q of todo.split(',')) {
      if (/^\d+$/.test(q)) await hand.wait(Number(q)); else if (q[0] === '#') { await hand.shot(`${out}_${w}_${q.slice(1)}.png`); console.log(w, q, JSON.stringify(await hand.state().catch((e) => String(e).slice(0, 200)))); }
      else if (q === '~') await hand.spin(); else if (q[0] === '>') await hand.drag(q[1], 0, isFlat(q[1])); else if (!(await hand.tap(q))) console.log(w, '없는 글자', q);
    }
  } finally { if (hand.bad.length) console.log(w, '흠', [...new Set(hand.bad)].slice(0, 6).join('\n')); await hand.close(); }
}));
function isFlat(ch) { return 'ㅏㅗㅜㅣ'.includes(ch) ? 0 : -0.22; }
