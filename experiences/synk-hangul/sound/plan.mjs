#!/usr/bin/env node
// 녹음 계획을 적는다: node experiences/synk-hangul/sound/plan.mjs <나갈 폴더>. 말 표(lines.mjs, cast.mjs)를 고친 뒤 다시 적고 굽는다.
// 굽기는 node tools/나레이션굽기.mjs <폴더>/<이름>.json --굽기, 묶기는 pack-talk.py.
import fs from 'node:fs';
import path from 'node:path';
import { texts } from '../app/lines.mjs';
import { SAID, TAILS, swaps } from '../app/cast.mjs';

const out = process.argv[2]; if (!out) { console.log('쓰는 법: node plan.mjs <나갈 폴더>'); process.exit(2); }
/** 문장마다 늘 같은 이름(파일 이름과 자리표의 열쇠) */
export const idOf = (t) => { let h = 0x811c9dc5; for (const c of t) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return `x${h.toString(36)}`; };
const end = (t) => (/[.!?…]$/.test(t) ? t : `${t}.`), plan = (name, voice, lines, tempo = 1) => { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ voice, defaults: { model: 'ssfm-v30', lang: 'ko', emotion: 'normal', intensity: 1, tempo, seed: 1003, lufs: -17 }, out: name, trim: 'both', lines }, null, 1)); console.log(name, lines.length, '줄', lines.reduce((s, l) => s + l.text.length, 0), '자'); };
plan('talk', 'mongle', [...new Set([...texts(), ...swaps(), ...Object.values(TAILS).map((t) => t.text)].map(end))].map((t) => ({ id: idOf(t), text: t })));
for (const who of new Set(Object.values(SAID).map((s) => s[0]))) plan(`said-${who}`, who, Object.entries(SAID).filter(([, s]) => s[0] === who).map(([id, s]) => ({ id, text: s[1] })));
