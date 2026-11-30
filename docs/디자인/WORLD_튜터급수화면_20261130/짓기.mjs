// 튜터 급 화면 시안 짓기: 원고.html에 문항 은행의 실제 문항 넷과 SUIT를 넣고, 장면 사진을 옆에 놓는다.
//   node docs/디자인/WORLD_튜터급수화면_20261130/짓기.mjs   → .tmp/tutor-level-1130/{index.html,img/}
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const OUT = path.join(ROOT, '.tmp/tutor-level-1130');
const require = createRequire(import.meta.url);
const 폰트 = require(path.join(ROOT, 'tools/lib/브랜드폰트.js'));
const {PUBLISHED} = await import(pathToFileURL(path.join(ROOT, 'experiences/topik-items/bank.mjs')).href);

// 판 위 짧은 이름과 문항 꼴(공식 유형 번호)
const PICK = {
  'ti-r-a-004': '학교 버스 안내문',
  'ti-r-a-010': '점심시간이 바뀐 식당',
  'tii-g4-a-009': '오디션 결과가 언제 (   )',
  'tii-g4-a-001': '새 연습실은 학교에서 (   )',
};
const kindOf = t => { const m = /^(TI|TII)-([RL])-(\d+)$/.exec(t); return m ? `${m[1] === 'TII' ? 'II ' : ''}${m[2] === 'R' ? '읽기' : '듣기'} ${+m[3]}번 꼴` : t; };
const BANK = {};
for (const [id, title] of Object.entries(PICK)) {
  const it = PUBLISHED.find(x => x.id === id);
  if (!it) throw new Error(`은행에 없는 문항: ${id}`);
  // PUBLISHED는 검수를 통과해 공개 묶음에 든 문항이다(reviewStatus ai-reviewed)
  if (it.reviewStatus !== 'ai-reviewed') throw new Error(`공개 검수 상태가 아닌 문항: ${id} ${it.reviewStatus}`);
  BANK[id] = {title, kind: kindOf(it.officialType), q: it.question, passage: it.passage, choices: it.choices, answer: it.answer, why: it.explanation.ko};
}

let html = fs.readFileSync(path.join(HERE, '원고.html'), 'utf8');
if (!html.includes('/*BANK*/null')) throw new Error('원고에 BANK 자리가 없다');
html = html.replace('/*BANK*/null', JSON.stringify(BANK)).replace('<!--FONT-->', 폰트.블록());
if (!폰트.심겼나(html)) throw new Error('SUIT를 심지 못했다');

fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(path.join(OUT, 'img'), {recursive: true});
fs.writeFileSync(path.join(OUT, 'index.html'), html);
const IMG = {
  taeo: 'experiences/world-front/assets/club/taeo.webp',
  g1: 'experiences/world-front/assets/ph/r-union.webp',
  g2: 'experiences/world-front/assets/ph/ph8-cafe.webp',
  g3: 'experiences/world-front/assets/ph/ph6-life.webp',
  g4: 'experiences/world-front/assets/ph/ph6-work.webp',
};
for (const [k, src] of Object.entries(IMG)) fs.copyFileSync(path.join(ROOT, src), path.join(OUT, 'img', k + '.webp'));
console.log(`지음 ${path.relative(ROOT, OUT)} · index.html ${(fs.statSync(path.join(OUT, 'index.html')).size / 1024).toFixed(0)}KB · 그림 ${Object.keys(IMG).length}`);
console.log('문항', Object.entries(BANK).map(([id, b]) => `${id}(${b.kind})`).join(' · '));
