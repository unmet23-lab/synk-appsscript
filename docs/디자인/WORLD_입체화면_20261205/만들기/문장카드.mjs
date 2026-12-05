// 녹음된 24줄(SAY)을 입체 글자 굽기 카드로 짓는다(2026-12-05, 학교 「오늘의 하루」로 옮기며).
//   node 문장카드.mjs [나갈 폴더=.tmp/world-3d-1205/today3d/cards] [--문장 "<원문>" …]
// 카드 = {id, text, syl, words, groups, rows}. syl은 띄어쓰기와 문장부호를 뺀 음절, groups는 소리가 바뀌는 묶음이다
// (world-pronunciation.mjs의 soundSpots가 고른 말에서 쓴 글자와 소리 글자가 다른 음절만 칸으로 둔다. 칸 번호는 syl 뒤에 잇는다).
// 줄(rows)은 줄짓기.py가 글자굽기.py의 쌓기를 흉내 내어 고른다. 굽기는 문장굽기.sh가 이 카드를 읽는다.
import { writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAY } from '../../../../experiences/world-front/says.mjs';
import { soundSpots } from '../../../../experiences/synk-world-app/world-pronunciation.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '../../../..');
const args = process.argv.slice(2), pick = [];
for (let i = 0; i < args.length; i++) if (args[i] === '--문장') pick.push(args.splice(i--, 2)[1]);
const OUT = resolve(ROOT, args[0] || '.tmp/world-3d-1205/today3d/cards');
const hangul = w => (w.match(/[가-힣]/g) || []).join('');

export function card(text) {
  const raw = text.normalize('NFC').trim().split(/\s+/), words = raw.map(hangul).filter(Boolean);
  const syl = [...words.join('')], whole = syl.join(''); let cursor = 0;
  // soundSpots는 글 차례로 돌려주지만 자리는 주지 않는다. 앞 묶음이 끝난 자리부터 같은 말을 찾아 음절 번호를 얻는다
  const groups = soundSpots(text).map(s => {
    const from = [...whole.slice(0, whole.indexOf(s.written, whole.slice(0, cursor).length))].length, a = [...s.written], b = [...s.sound];
    if (from < 0 || whole.indexOf(s.written, whole.slice(0, cursor).length) < 0) throw new Error(`${text}: ${s.written}을 문장에서 못 찾았다`);
    cursor = from + a.length;
    if (a.length !== b.length) throw new Error(`${text}: ${s.written} → ${s.sound} 음절 수가 다르다`);
    const cells = a.map((ch, j) => ({ i: from + j, from: ch, to: b[j] })).filter(c => c.from !== c.to);
    for (const c of cells) if (syl[c.i] !== c.from) throw new Error(`${text}: ${c.i}번 음절이 ${syl[c.i]}인데 ${c.from}을 바꾸려 한다`);
    return { rule: s.rule, written: s.written, sound: s.sound, cells: cells.map(({ i, to }) => ({ i, to })) };
  }).filter(g => g.cells.length);
  let cell = syl.length; for (const g of groups) for (const c of g.cells) c.cell = cell++;
  return { id: SAY[text], text, syl, words: raw.map(w => w.replace(/[^가-힣]/g, '')).filter(Boolean), groups };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const texts = pick.length ? pick : Object.keys(SAY);
  const bare = texts.map(t => { if (!SAY[t]) throw new Error(`녹음 표에 없는 문장: ${t}`); return card(t); });
  const py = spawnSync('python', ['-X', 'utf8', join(HERE, '줄짓기.py')], { input: JSON.stringify(bare), encoding: 'utf8', maxBuffer: 1 << 24 });
  if (py.status !== 0) { console.error(py.stderr); process.exit(1); }
  mkdirSync(OUT, { recursive: true });
  for (const c of JSON.parse(py.stdout)) {
    writeFileSync(join(OUT, `${c.id}.json`), JSON.stringify(c, null, 1) + '\n');
    const cells = c.groups.flatMap(g => g.cells.map(x => `${x.i}:${c.syl[x.i]}→${x.to}`)).join(' ');
    console.log(`${c.id.padEnd(22)} ${String(c.syl.length).padStart(2)}음절  휴대폰 ${c.rows.phone.map(r => r.text).join(' / ')}  |  PC ${c.rows.pc.map(r => r.text).join(' / ')}${cells ? '  소리 ' + cells : ''}`);
  }
}
