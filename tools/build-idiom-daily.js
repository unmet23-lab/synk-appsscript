#!/usr/bin/env node
'use strict';
/**
 * 하루 세 문제 관용구(experiences/idiom-daily)의 문제 파일을 LAB 퀴즈 은행에서 뽑는다.
 *
 *   node tools/build-idiom-daily.js            data.json을 새로 쓴다
 *   node tools/build-idiom-daily.js --check    data.json이 지금 은행에서 뽑은 것과 같은지만 본다(다르면 종료 코드 1)
 *   node tools/build-idiom-daily.js --fonts    퀴즈에 쓰는 SUIT와 Inter Tight 웹 글꼴을 assets/에 다시 만든다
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
const INTER_SRC = path.join(ROOT, 'experiences', 'learning-hub', 'assets', 'InterTight-700.woff2');

const USE = new Set(['쓸 수 있음', '씀']);

// 다의어에서 보기 「정답」과 맞는 사전 뜻의 차례(0부터). 적지 않은 관용구는 첫 뜻을 쓴다.
const SENSE = { '도토리 키 재기': 1, '하늘이 노랗다': 1 };

// 빈칸 문제에서 서로 오답으로 세우지 않을 짝(둘 다 그 예문에 그럴듯하게 들어맞는다).
const AVOID = [
  ['비행기를 태우다', '바람을 넣다'],
  ['오지랖이 넓다', '바람을 넣다'],
  ['사공이 많으면 배가 산으로 간다', '고래 싸움에 새우 등 터진다'],
  ['깨가 쏟아지다', '비행기를 태우다'],
  ['사공이 많으면 배가 산으로 간다', '수박 겉 핥기'],
  ['비행기를 태우다', '오지랖이 넓다'],
  ['고래 싸움에 새우 등 터진다', '손에 땀을 쥐다'],
  ['손에 땀을 쥐다', '눈에 불을 켜다'],
  ['발 벗고 나서다', '눈에 불을 켜다'],
  ['눈코 뜰 사이 없다', '발등에 불이 떨어지다'],
  ['코가 납작해지다', '혀를 내두르다'],
  ['발등에 불이 떨어지다', '머리털이 곤두서다'],
  ['머리털이 곤두서다', '꼬리를 내리다'],
  ['하늘이 무너져도 솟아날 구멍이 있다', '백지장도 맞들면 낫다'],
  ['가재는 게 편', '얼굴이 두껍다'],
  ['미역국을 먹다', '간 떨어지다'],
  ['하늘의 별 따기', '물 건너가다'],
  ['바람을 넣다', '찬물을 끼얹다'],
  ['발 벗고 나서다', '발등에 불이 떨어지다'],
  ['눈코 뜰 사이 없다', '혀를 내두르다'],
  ['귀가 따갑다', '가슴에 손을 얹다'],
  ['어깨가 무겁다', '가슴에 손을 얹다'],
  ['국물도 없다', '하늘이 무너져도 솟아날 구멍이 있다'],
  ['개천에서 용 난다', '우물을 파도 한 우물을 파라'],
  ['눈이 높다', '간이 크다'],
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
  return s.replace(/\s*[≒=].*$/, '').trim();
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

function serializeData({ version, items }) {
  const rows = items.map((item) => '  ' + JSON.stringify(item));
  return `{\n "version": ${version},\n "items": [\n${rows.join(',\n')}\n ]\n}\n`;
}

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
  const assets = path.join(OUT_DIR, 'assets');
  fs.mkdirSync(assets, { recursive: true });
  const temp = fs.mkdtempSync(path.join(assets, '.idiom-fonts-'));
  try {
    const textFile = path.join(temp, 'chars.txt');
    fs.writeFileSync(textFile, [...chars].filter((ch) => ch >= ' ').join(''), 'utf8');
    const fonts = [
      { source: SUIT_SRC, file: 'suit-idiom.woff2', options: [`--text-file=${textFile}`, '--layout-features=*', '--no-hinting'] },
      // 영문은 원본 문자와 힌팅을 모두 유지하고, 화면이 쓰는 기본 OpenType 기능을 남긴다.
      { source: INTER_SRC, file: 'InterTight-700.woff2', options: ['--unicodes=*'] },
    ];
    for (const { source, file, options } of fonts) {
      execFileSync('python', ['-m', 'fontTools.subset', source, ...options, '--flavor=woff2',
        `--output-file=${path.join(temp, file)}`], { stdio: 'inherit' });
    }
    for (const { file } of fonts) {
      const built = path.join(temp, file);
      const out = path.join(assets, file);
      const bytes = fs.readFileSync(built);
      if (!fs.existsSync(out) || !bytes.equals(fs.readFileSync(out))) fs.renameSync(built, out);
      console.log(`글꼴: ${file} ${bytes.length.toLocaleString()} 바이트`);
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--fonts')) return fonts();
  const result = build();
  const next = serializeData(result.data);
  const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  report(result);
  if (now === next) {
    console.log('data.json이 은행과 같아요.');
    return;
  }
  if (args.includes('--check')) {
    const cur = now ? JSON.parse(now).items || [] : [];
    const curIds = new Set(cur.map((x) => x.id)), nextIds = new Set(result.data.items.map((x) => x.id));
    const add = [...nextIds].filter((x) => !curIds.has(x)), del = [...curIds].filter((x) => !nextIds.has(x));
    console.error(`data.json이 은행과 달라요. 더할 문제 ${add.length}개${add.length ? `(${add.join(', ')})` : ''}, 뺄 문제 ${del.length}개${del.length ? `(${del.join(', ')})` : ''}, 그 밖에 칸 내용이 바뀐 문제가 있을 수 있어요. node tools/build-idiom-daily.js 로 다시 만드세요.`);
    process.exitCode = 1;
    return;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT, next, 'utf8');
  console.log(`썼어요: ${path.relative(ROOT, OUT)}`);
}

main();
