#!/usr/bin/env node
'use strict';
/**
 * 하루 세 문제 관용구(experiences/idiom-daily)의 문제 파일을 LAB 퀴즈 은행에서 뽑는다.
 *
 *   node tools/build-idiom-daily.js            data.json을 새로 쓴다
 *   node tools/build-idiom-daily.js --check    data.json이 지금 은행에서 뽑은 것과 같은지만 본다(다르면 종료 코드 1)
 *   node tools/build-idiom-daily.js --fonts    data.json · index.html · app.js에 나오는 글자만 남긴 SUIT 글꼴을 assets/에 다시 만든다
 *
 * 은행 파일은 읽기만 한다. 「상태」가 「쓸 수 있음」 또는 「씀」이고, 쓰는 칸(관용구 · 글자그대로 · 보기 · 사전 · 예문)이
 * 모두 있는 문제만 넣는다. 칸이 빠진 문제는 이름과 빠진 칸을 알리고 건너뛴다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BANK = path.join(ROOT, 'docs', '마케팅', 'LAB_퀴즈은행', '은행.json');
const OUT_DIR = path.join(ROOT, 'experiences', 'idiom-daily');
const OUT = path.join(OUT_DIR, 'data.json');
const SUIT_SRC = path.join(ROOT, 'docs', '브랜드_폰트', 'SUIT', 'SUIT-Variable.woff2');
const SUIT_OUT = path.join(OUT_DIR, 'assets', 'suit-idiom.woff2');

const USE = new Set(['쓸 수 있음', '씀']);

// 다의어에서 보기 「정답」과 맞는 사전 뜻의 차례(0부터). 적지 않은 관용구는 첫 뜻을 쓴다.
const SENSE = { '도토리 키 재기': 1 };

// 빈칸 문제에서 서로 오답으로 세우지 않을 짝(둘 다 그 예문에 그럴듯하게 들어맞는다).
const AVOID = [
  ['비행기를 태우다', '바람을 넣다'],
  ['오지랖이 넓다', '바람을 넣다'],
  ['사공이 많으면 배가 산으로 간다', '고래 싸움에 새우 등 터진다'],
  ['깨가 쏟아지다', '비행기를 태우다'],
  ['사공이 많으면 배가 산으로 간다', '수박 겉 핥기'],
];

function missing(q) {
  const m = [];
  if (!q['관용구']) m.push('관용구');
  if (!q['글자그대로']) m.push('글자그대로');
  if (!q['보기']?.['정답']) m.push('보기.정답');
  if ((q['보기']?.['오답'] || []).length !== 2) m.push('보기.오답(둘)');
  if (!(q['사전']?.['뜻'] || []).length) m.push('사전.뜻');
  if (!q['사전']?.['출처']) m.push('사전.출처');
  if (!q['사전']?.['주소']) m.push('사전.주소');
  if (!/\[[^\]]+\]/.test(q['예문']?.['ko'] || '')) m.push('예문.ko([ ] 자리)');
  if (!q['예문']?.['따라말']) m.push('예문.따라말');
  return m;
}

const sense = (q) => {
  const all = q['사전']['뜻'];
  const s = all[SENSE[q['관용구']] ?? 0] ?? all[0];
  return s.replace(/\s*≒.*$/, '').trim();
};

const avoided = (a, b) => AVOID.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

function blankWrong(list, i) {
  const n = list.length, me = list[i].idiom, out = [];
  for (const step of [4, 8, 11, 6, 9, 3, 5, 7, 10, 2, 12, 1]) {
    if (out.length === 2) break;
    const c = list[(i + step) % n];
    if (!c || c.idiom === me || out.includes(c.idiom) || avoided(me, c.idiom)) continue;
    out.push(c.idiom);
  }
  return out;
}

function build() {
  const bank = JSON.parse(fs.readFileSync(BANK, 'utf8'));
  const picked = bank['문제'].filter((q) => USE.has(q['상태']));
  const skipped = [];
  const items = [];
  for (const q of picked) {
    const m = missing(q);
    if (m.length) { skipped.push({ idiom: q['관용구'] || q.id, state: q['상태'], missing: m }); continue; }
    items.push({
      id: q.id,
      idiom: q['관용구'],
      literal: q['글자그대로'],
      answer: q['보기']['정답'],
      wrong: [...q['보기']['오답']],
      dict: {
        headword: q['사전']['표제'] || q['관용구'],
        sense: sense(q),
        source: q['사전']['출처'],
        url: q['사전']['주소'],
      },
      example: { ko: q['예문']['ko'], say: q['예문']['따라말'] },
    });
  }
  items.forEach((it, i) => { it.blankWrong = blankWrong(items, i); });
  for (const it of items) {
    if (it.blankWrong.length !== 2) throw new Error(`${it.idiom}: 빈칸 문제 오답을 둘 고르지 못했다(문제가 너무 적다)`);
  }
  return { data: { version: 1, items }, picked: picked.length, skipped };
}

const text = (data) => JSON.stringify(data, null, 1) + '\n';

function report({ data, picked, skipped }) {
  console.log(`은행에서 「쓸 수 있음」과 「씀」 ${picked}개를 읽었고, 쓰는 칸이 다 있는 ${data.items.length}개를 넣었어요.`);
  if (skipped.length) {
    console.log(`칸이 비어 뺀 문제 ${skipped.length}개:`);
    for (const s of skipped) console.log(`  - ${s.idiom} (${s.state}): ${s.missing.join(', ')}`);
  }
}

function fonts() {
  const chars = new Set();
  for (const f of ['data.json', 'index.html', 'app.js']) {
    for (const ch of fs.readFileSync(path.join(OUT_DIR, f), 'utf8')) chars.add(ch);
  }
  for (let c = 0x20; c < 0x7f; c++) chars.add(String.fromCharCode(c));
  for (const ch of '「」…·✓✗→↗←') chars.add(ch);
  const textFile = path.join(require('node:os').tmpdir(), `idiom-daily-glyphs-${process.pid}.txt`);
  fs.writeFileSync(textFile, [...chars].filter((ch) => ch >= ' ').join(''), 'utf8');
  fs.mkdirSync(path.dirname(SUIT_OUT), { recursive: true });
  try {
    execFileSync('python', ['-m', 'fontTools.subset', SUIT_SRC, `--text-file=${textFile}`, `--output-file=${SUIT_OUT}`,
      '--flavor=woff2', '--layout-features=*', '--no-hinting'], { stdio: 'inherit' });
  } finally { fs.rmSync(textFile, { force: true }); }
  console.log(`글꼴: ${path.relative(ROOT, SUIT_OUT)} ${fs.statSync(SUIT_OUT).size.toLocaleString()} 바이트 (글자 ${chars.size}개)`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--fonts')) return fonts();
  const result = build();
  const next = text(result.data);
  if (args.includes('--check')) {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    report(result);
    if (now === next) { console.log('data.json이 은행과 같아요.'); return; }
    const cur = now ? JSON.parse(now).items || [] : [];
    const curIds = new Set(cur.map((x) => x.id)), nextIds = new Set(result.data.items.map((x) => x.id));
    const add = [...nextIds].filter((x) => !curIds.has(x)), del = [...curIds].filter((x) => !nextIds.has(x));
    console.error(`data.json이 은행과 달라요. 더할 문제 ${add.length}개${add.length ? `(${add.join(', ')})` : ''}, 뺄 문제 ${del.length}개${del.length ? `(${del.join(', ')})` : ''}, 그 밖에 칸 내용이 바뀐 문제가 있을 수 있어요. node tools/build-idiom-daily.js 로 다시 만드세요.`);
    process.exitCode = 1;
    return;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT, next, 'utf8');
  report(result);
  console.log(`썼어요: ${path.relative(ROOT, OUT)}`);
}

main();
