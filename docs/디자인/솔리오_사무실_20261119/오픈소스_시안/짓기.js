#!/usr/bin/env node
'use strict';
/**
 * 오픈소스 작업 화면 시안을 짓는다(조사관_오픈소스_설계.md 14.2의 4, 12-01).
 *   node docs/디자인/솔리오_사무실_20261119/오픈소스_시안/짓기.js [결과.json]
 * 자료.json(12-01 개발판 2단계 조사의 실제 결과와 「우리 일」)에 README 발췌를 더해 원고.html의 __DATA__에 넣고 시안.html을 쓴다.
 * README는 솔리오 본체와 같은 함수(oss-collect.cjs)로 받고 줄인다. 인용한 문단을 찾아 청금석 줄 자리를 표시한다.
 * SUIT는 tools/lib/브랜드폰트.js로 심는다. DM Mono와 Noto Serif KR은 Google Fonts에서 받는다.
 */
const fs = require('node:fs');
const path = require('node:path');
const 여기 = __dirname;
const 뿌리 = path.resolve(여기, '../../../..');
const C = require(path.join(뿌리, 'desktop/src/oss-collect.cjs'));
const 폰트 = require(path.join(뿌리, 'tools/lib/브랜드폰트.js'));

const 평글 = s => String(s).replace(/^#+\s*/, '').replace(/^[-*>]\s+/, '').replace(/[`*_~]/g, '').replace(/\s+/g, ' ').trim();

function 덩이(text, quote) {
  // 코드 덩이, 표 줄(막대 둘 이상), 표 가름 줄은 종이에 옮기지 않는다
  const 줄인 = C.shrinkReadme(text, 20000).replace(/```[\s\S]*?```/g, '')
    .split('\n').filter(l => (l.match(/\|/g) || []).length < 2 && !/^\s*[-:| ]+$/.test(l)).join('\n');
  const 묶음 = 줄인.split(/\n{2,}/).map(b => b.trim()).filter(Boolean)
    .map(b => (/^#{1,6}\s/.test(b) && !b.includes('\n') ? { h: 평글(b) } : { t: b.split('\n').map(평글).join(' ') }))
    .filter(b => (b.h || b.t).length > 1);
  const qe = C.evenChars(quote);
  let qi = 묶음.findIndex(b => b.t && C.evenChars(b.t).includes(qe));
  if (qi < 0) qi = 묶음.findIndex(b => b.t && C.evenChars(b.t).includes(qe.slice(0, 40)));
  if (qi >= 0) {
    const b = 묶음[qi], at = b.t.toLowerCase().indexOf(평글(quote).toLowerCase().slice(0, 30));
    const 끝 = at >= 0 ? Math.min(b.t.length, at + 평글(quote).length) : -1;
    묶음[qi] = at >= 0 ? { q: true, t: [b.t.slice(0, at), b.t.slice(at, 끝), b.t.slice(끝)] } : { q: true, t: ['', b.t, ''] };
  }
  const 시작 = Math.max(0, (qi < 0 ? 0 : qi) - 3);
  return 묶음.slice(시작, 시작 + 8).map(b => (b.t && !b.q ? { t: b.t.slice(0, 420) } : b));
}

(async () => {
  const 자료 = JSON.parse(fs.readFileSync(path.join(여기, '자료.json'), 'utf8'));
  const readmes = {};
  const fetcher = C.createFetcher({ now: Date.now });
  for (const c of 자료.read.fit) {
    if (!c.quote) continue;
    const r = await C.readmeOf(c, fetcher);
    if (!r) { console.log('README 못 받음', c.id); continue; }
    readmes[c.id] = { blocks: 덩이(r.text, c.quote) };
    console.log(c.id, '문단', readmes[c.id].blocks.length, '인용 자리', readmes[c.id].blocks.some(b => b.q));
  }
  const 원고 = fs.readFileSync(path.join(여기, '원고.html'), 'utf8');
  const 판 = 원고.replace('__DATA__', JSON.stringify({ ...자료, readmes }).replace(/</g, '\\u003c'));
  const 출력 = path.join(여기, '시안.html');
  fs.writeFileSync(출력, 폰트.심기(판).html);
  console.log('씀', 출력, fs.statSync(출력).size);
})();
