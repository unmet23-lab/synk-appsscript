#!/usr/bin/env node
/* 가게 한 장의 사본을 원본과 맞춘다. 뜻과 쓰는 법은 docs/가게한장.md.
 *   node tools/가게한장.mjs           사본마다 원본과 같은지 본다(다르면 종료 1)
 *   node tools/가게한장.mjs 맞추기    다른 사본을 원본으로 덮는다
 * 사본 목록은 따로 적지 않는다. 원본과 이름이 같은 파일을 git에서 찾는다. 새 자리에는 한 번 복사해 git add 하면 그때부터 함께 맞춘다. */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const 뿌리 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const 원본 = 'packages/shop-sheet/shop-sheet.mjs';
const 글 = p => readFileSync(path.join(뿌리, p), 'utf8').replace(/\r\n/g, '\n');

export const 사본들 = () => execFileSync('git', ['ls-files', '-z', '--', ':(glob)**/shop-sheet.mjs'], { cwd: 뿌리, encoding: 'utf8' })
  .split('\0').filter(p => p && p !== 원본);
export const 다른사본 = () => { const 본 = 글(원본); return 사본들().filter(p => 글(p) !== 본); };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const 다름 = 다른사본();
  if (process.argv[2] === '맞추기') {
    for (const p of 다름) writeFileSync(path.join(뿌리, p), 글(원본));
    console.log(다름.length ? `원본과 맞췄다: ${다름.join(', ')}` : '모든 사본이 원본과 같다');
  } else {
    console.log(다름.length ? `원본과 다르다: ${다름.join(', ')}\n고치기: node tools/가게한장.mjs 맞추기` : `사본 ${사본들().length}곳이 원본과 같다`);
    process.exitCode = 다름.length ? 1 : 0;
  }
}
