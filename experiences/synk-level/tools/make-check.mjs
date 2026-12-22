#!/usr/bin/env node
// 10분 확인의 문항표(content/check.json)를 문항 은행에서 뽑는다: node experiences/synk-level/tools/make-check.mjs [--보기]
// 문항은 우리가 지은 것이고 사람이 고른 스물네 개다. 듣기 대본과 해설은 빼고 화면이 쓰는 칸만 옮긴다.
// 은행이 바뀌면 다시 뽑는다. 시험이 지금 파일과 다시 뽑은 것이 같은지 본다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLISHED } from '../../topik-items/bank.mjs';

const HERE = import.meta.dirname;
export const OUT = path.join(HERE, '../content/check.json');
export const AUDIO = path.join(HERE, '../../topik-items/audio');
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex').slice(0, 12);

/** 급마다 [듣기, 읽기, 듣기, 읽기]와 예비 읽기 둘 */
export const PICKS = Object.freeze({
  1: { main: ['ti-l-a-014', 'ti-r-a-005', 'ti-l-b-001', 'ti-r-a-014'], spare: ['ti-r-a-016', 'ti-r-a-008'] },
  2: { main: ['ti-l-d-012', 'ti-r-d-007', 'ti-l-d-039', 'ti-r-c-002'], spare: ['ti-r-d-002', 'ti-r-c-019'] },
  3: { main: ['tii-l-a-007', 'tii-r-a-009', 'tii-l-a-013', 'tii-g4-a-018'], spare: ['tii-r-a-011', 'tii-g4-a-024'] },
  4: { main: ['tii-l-b-002', 'tii-r-a-018', 'tii-l-a-016', 'tii-r-a-042'], spare: ['tii-r-a-010', 'tii-r-a-043'] },
});
export const PICKED = Object.freeze(Object.values(PICKS).flatMap(({ main, spare }) => [...main, ...spare]));

export function makeCheck() {
  const bank = new Map(PUBLISHED.map((x) => [x.id, x]));
  const items = PICKED.map((id) => {
    const x = bank.get(id);
    if (!x) throw new Error(`은행에 없거나 검수를 통과하지 못한 문항: ${id}`);
    const item = { id, question: x.question, passage: x.passage ?? null, choices: [...x.choices], answer: x.answer };
    if (x.audio) item.audio = `audio/${id}.mp3?v=${sha(fs.readFileSync(path.join(AUDIO, `${id}.mp3`)))}`;
    return item;
  });
  const body = { levels: PICKS, items };
  return { rev: sha(JSON.stringify(body)), ...body };
}
export const textOf = (made) => `${JSON.stringify(made, null, 1)}\n`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const made = makeCheck();
  if (process.argv.includes('--보기')) for (const x of made.items) console.log(`\n[${x.id}] ${x.audio ? '소리' : '읽기'}\n${x.passage ?? ''}\n? ${x.question}\n${x.choices.map((c, i) => `${i === x.answer ? '*' : ' '}${i + 1} ${c}`).join('\n')}`);
  else { fs.writeFileSync(OUT, textOf(made)); console.log(`뽑았다: 문항 ${made.items.length}, 지문 ${made.rev}`); }
}
