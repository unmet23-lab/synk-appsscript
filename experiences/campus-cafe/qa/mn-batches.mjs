// 카페의 몽골어를 몽골어 검문 묶음으로 나눈다. 내용의 뜻(core/content/cafe-mn.mjs의 MN_ROWS)은 c-NN.txt,
// 화면 글(ui/cafe-i18n.mjs의 UI 세 번째 칸)은 u-NN.txt다. 묶음 하나는 한국어 줄, ---, 몽골어 줄 꼴이고
// 12줄, 몽골어 650자(spellcheck.mn이 한 번에 받는 길이) 안쪽이다. 묶음마다 줄 번호를 manifest-c.json, manifest-u.json에 남긴다.
//
//   node experiences/campus-cafe/qa/mn-batches.mjs <내보낼 폴더>
//   node tools/몽골어대조.js --파일 <내보낼 폴더>/c-01.txt --구독      묶음마다 하나씩(검문 기록: qa/mn-check-20261205/README.md)
import fs from 'node:fs';
import path from 'node:path';
import { MN_ROWS } from '../core/content/cafe-mn.mjs';
import { CONTENT as C } from '../core/cafe-content.mjs';
import { UI } from '../ui/cafe-i18n.mjs';

const [outDir] = process.argv.slice(2);
if (!outDir) throw new Error('쓰임: node experiences/campus-cafe/qa/mn-batches.mjs <내보낼 폴더>');

const content = MN_ROWS.map(([ko, en, mn], i) => ({ id: String(i + 1).padStart(4, '0'), ko, en, mn }));

const screen = [];
const walk = (node, at) => {
  if (node == null || typeof node !== 'object') return;
  if (typeof node.ko === 'string' && typeof node.mn === 'string') {
    screen.push({ id: `u${String(screen.length + 1).padStart(3, '0')}`, at, ko: node.ko, en: node.en, mn: node.mn });
    return;
  }
  for (const [k, v] of Object.entries(node)) walk(v, `${at}.${k}`);
};
for (const [k, v] of Object.entries(UI)) if (typeof v !== 'function') walk(v, `UI.${k}`);
// 함수로 만드는 화면 글은 실제로 나오는 꼴 몇 개로 본다. 새 함수가 생기면 여기와 tests/campus-cafe.test.mjs의 세 언어 시험에 견본을 더한다.
const SAMPLES = {
  dayN: [[1], [2], [4], [7]],
  takeOut: [[C.menu.latte], [C.menu.yuja]],
  bonusCame: [[C.people.lin]],
  visits: [[1], [3]],
};
for (const [k, f] of Object.entries(UI)) {
  if (typeof f !== 'function') continue;
  if (!SAMPLES[k]) throw new Error(`UI.${k}의 견본 인자가 없다`);
  for (const args of SAMPLES[k]) walk(f(...args), `UI.${k}(${args.map((a) => (typeof a === 'object' ? a.ko : a)).join(',')})`);
}

function write(prefix, rows) {
  const batches = [];
  let cur = [];
  let chars = 0;
  for (const r of rows) {
    if (/\n/.test(r.ko) || /\n/.test(r.mn)) throw new Error(`줄바꿈이 든 글 ${r.id}`);
    if (cur.length && (cur.length >= 12 || chars + r.mn.length + 1 > 650)) {
      batches.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(r);
    chars += r.mn.length + 1;
  }
  if (cur.length) batches.push(cur);
  const manifest = batches.map((b, i) => {
    const name = `${prefix}-${String(i + 1).padStart(2, '0')}.txt`;
    fs.writeFileSync(path.join(outDir, name), `${b.map((r) => r.ko.replace(/\s+/g, ' ')).join('\n')}\n---\n${b.map((r) => r.mn).join('\n')}\n`);
    return { batch: name, ids: b.map((r) => r.id), chars: b.reduce((n, r) => n + r.mn.length + 1, 0) };
  });
  fs.writeFileSync(path.join(outDir, `manifest-${prefix}.json`), JSON.stringify(manifest, null, 1));
  return batches.length;
}

fs.mkdirSync(outDir, { recursive: true });
const c = write('c', content);
const u = write('u', screen);
fs.writeFileSync(path.join(outDir, 'rows.json'), JSON.stringify({ content, screen }, null, 1));
console.log(`내용 ${content.length}줄 ${c}묶음, 화면 글 ${screen.length}줄 ${u}묶음 → ${outDir}`);
