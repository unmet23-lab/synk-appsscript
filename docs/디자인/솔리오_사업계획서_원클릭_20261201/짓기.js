#!/usr/bin/env node
'use strict';
/**
 * 사업계획서 원클릭 시안을 짓는다(2026-12-01).
 *   node docs/디자인/솔리오_사업계획서_원클릭_20261201/짓기.js
 * 자료.json(예시 계획서 · 메모 · 심사 표시)에 본체의 평가 항목 · 채점표 · 심사위원 이름을 더해 원고.html의 __DATA__에 넣고 시안.html을 쓴다.
 * 짓기 전에 확인한다. 심사위원의 인용이 그때의 계획서에 그대로 있는지, 표시 수와 가장 약한 항목이 본체의 셈(office-bizplan-model.mjs scoreBoard)과 같은지.
 * SUIT는 tools/lib/브랜드폰트.js로 심는다. DM Mono와 Noto Serif KR은 Google Fonts에서 받는다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const 여기 = __dirname;
const 뿌리 = path.resolve(여기, '../../..');
const sc = require(path.join(뿌리, 'desktop/src/office-bizplan-score.cjs'));
const 폰트 = require(path.join(뿌리, 'tools/lib/브랜드폰트.js'));

(async () => {
  const 모델 = await import(pathToFileURL(path.join(뿌리, 'desktop/renderer/office-bizplan-model.mjs')).href);
  const 자료 = JSON.parse(fs.readFileSync(path.join(여기, '자료.json'), 'utf8'));
  const crit = sc.CRITERIA.slice();
  const rubric = Object.fromEntries(sc.rubricFor(crit).map(r => [r.crit, { o: r.o, t: r.t, x: r.x, v: r.v }]));
  const judges = ['opus', 'sonnet'].map(id => { const j = 모델.JUDGES.find(x => x.id === id); return { id, name: j.name, eye: j.eye }; });
  const 흠 = [];

  // 계획서: 첫 심사는 원문, 다시 심사는 추천대로 고친 판
  const 원문 = 자료.plan.map(s => s.sents.slice());
  const 고친판 = 자료.plan.map(s => s.sents.slice());
  for (const n of 자료.notes) if (n.fix && n.i != null) 고친판[n.s][n.i] = n.fix;
  const 장 = name => 자료.plan.findIndex(s => s.name === name);
  for (const [판이름, 판, 글] of [['first', 자료.scores.first, 원문], ['again', 자료.scores.again, 고친판]]) {
    판.crit = crit;
    for (const j of judges) {
      if (판.by[j.id].length !== crit.length) 흠.push(`${판이름} ${j.name} 표시 수가 항목 수와 다르다`);
      판.quote[j.id].forEach((q, k) => {
        if (!q) return;
        const s = 장(q[0]);
        if (s < 0 || !글[s].join(' ').includes(q[1])) 흠.push(`${판이름} ${j.name} 「${crit[k]}」 인용이 계획서에 없다: ${q[1]}`);
      });
    }
    // 본체의 셈과 견준다
    const scores = { criteria: crit, judges: judges.map(j => ({ id: j.id, status: 'ok', scores: crit.map((c, k) => ({ crit: c, score: { o: 3, t: 2, x: 1 }[판.by[j.id][k]], strong: false })) })) };
    const b = 모델.scoreBoard(scores, null, 3);
    판.check = { n: b.n, weak: b.weak };
    console.log(판이름, '표시', 모델.tallyText(b.n, 3), '가장 약함', b.weak, '✕ 항목', b.rows.filter(r => r.n.x > 0).length);
  }
  for (const n of 자료.notes) {
    if (n.i != null && !자료.plan[n.s].sents[n.i]) 흠.push(`${n.key} 문장 자리가 없다`);
  }
  if (흠.length) { console.error('짓지 않음\n' + 흠.join('\n')); process.exit(1); }

  const 판 = { ...자료, crit, rubric, judges };
  const 원고 = fs.readFileSync(path.join(여기, '원고.html'), 'utf8');
  const html = 원고.replace('__DATA__', JSON.stringify(판).replace(/</g, '\\u003c'));
  const 출력 = path.join(여기, '시안.html');
  fs.writeFileSync(출력, 폰트.심기(html).html);
  console.log('씀', 출력, fs.statSync(출력).size);
})().catch(e => { console.error(e); process.exit(1); });
