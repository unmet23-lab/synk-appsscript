#!/usr/bin/env node
'use strict';
/**
 * 하루 세 문제 관용구(experiences/idiom-daily)의 문제 파일을 LAB 퀴즈 은행에서 뽑는다.
 *
 *   node tools/build-idiom-daily.js            data.json을 새로 쓴다
 *   node tools/build-idiom-daily.js --check    data.json이 지금 은행에서 뽑은 것과 같은지만 본다(다르면 종료 코드 1)
 *   node tools/build-idiom-daily.js --fonts    퀴즈에 쓰는 SUIT와 Inter Tight 웹 글꼴을 assets/에 다시 만든다
 *   node tools/build-idiom-daily.js --say      「따라 말해 봐요」 문장의 굽기 계획 둘(보통 · 천천히)을 qa/say/에 쓰고,
 *                                              구운 줄 wav가 다 있으면 assets/say/<열쇠>.mp3 · <열쇠>-slow.mp3(64k 모노, 꼬리표 없음)로 싼다
 *
 * 소리 열쇠는 example.say 글에서 정해지는 짧은 고정 값이다. 글이 바뀌면 열쇠가 바뀌어 --check가 옛 소리를 잡는다.
 * 보통은 승인된 목소리 「하나」의 설정 그대로(tempo 0.9 · seed 1003), 천천히는 tempo 0.8로 따로 굽는다(ffmpeg로 늦추지 않는다).
 *
 * 은행 파일은 읽기만 한다. 「상태」가 「쓸 수 있음」 또는 「씀」이고, 쓰는 칸(관용구 · 글자그대로 · 보기 · 사전 · 예문)이
 * 모두 있는 문제만 넣는다. 칸이 빠진 문제는 이름과 빠진 칸을 알리고 건너뛴다.
 */
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BANK = path.join(ROOT, 'docs', '마케팅', 'LAB_퀴즈은행', '은행.json');
const OUT_DIR = path.join(ROOT, 'experiences', 'idiom-daily');
const OUT = path.join(OUT_DIR, 'data.json');
const SUIT_SRC = path.join(ROOT, 'docs', '브랜드_폰트', 'SUIT', 'SUIT-Variable.woff2');
const INTER_SRC = path.join(ROOT, 'experiences', 'learning-hub', 'assets', 'InterTight-700.woff2');

const USE = new Set(['쓸 수 있음', '씀']);

// 따라 말할 문장의 소리(원어민 목소리 「하나」, experiences/hangul-stage/assets/voice/voices.json의 승인 설정)
const SAY_DIR = path.join(OUT_DIR, 'assets', 'say');
const PLAN_DIR = path.join(OUT_DIR, 'qa', 'say');
const LINE_DIR = path.join(ROOT, '.tmp', 'idiom-say');
const VOICE = { id: 'tc_61659cc118732016a95fe7c6', name: '하나' };
const SAY = {
  normal: { suffix: '', tempo: 0.9 },
  slow: { suffix: '-slow', tempo: 0.8 },
};
// 받아쓰기에서 다른 말로 들린 줄만 seed를 바꿔 다시 굽는다(열쇠: 판 → 소리 열쇠 → seed). 판정은 qa/say-check.md
const SAY_SEED = { normal: {}, slow: {} };
const sayKey = (text) => crypto.createHash('sha256').update(String(text).normalize('NFC').trim(), 'utf8').digest('hex').slice(0, 10);
const sayAudio = (text) => {
  const key = sayKey(text);
  return { normal: `assets/say/${key}${SAY.normal.suffix}.mp3`, slow: `assets/say/${key}${SAY.slow.suffix}.mp3` };
};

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
      example: { ko: q['예문']['ko'], say: q['예문']['따라말'], audio: sayAudio(q['예문']['따라말']) },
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

// 소리 칸이 가리키는 파일이 다 있는지, 가리키지 않는 파일이 남았는지 본다(글이 바뀌면 열쇠가 바뀌어 옛 소리가 남는 것으로 잡힌다)
function sayProblems(items) {
  const want = new Set();
  const problems = [];
  for (const it of items) {
    for (const rel of Object.values(it.example.audio || {})) {
      want.add(path.basename(rel));
      const file = path.join(OUT_DIR, rel);
      if (!fs.existsSync(file) || fs.statSync(file).size === 0) problems.push(`소리 없음: ${rel} (${it.idiom} 「${it.example.say}」)`);
    }
  }
  const have = fs.existsSync(SAY_DIR) ? fs.readdirSync(SAY_DIR) : [];
  for (const name of have) if (!want.has(name)) problems.push(`옛 소리 또는 남는 파일: assets/say/${name}`);
  return problems;
}

function sayPlans(items) {
  fs.mkdirSync(PLAN_DIR, { recursive: true });
  const plans = {};
  for (const [name, v] of Object.entries(SAY)) {
    const out = path.join(LINE_DIR, name);
    const seen = new Set();
    const lines = [];
    for (const it of items) {
      const id = sayKey(it.example.say);
      if (seen.has(id)) continue;
      seen.add(id);
      const seed = SAY_SEED[name][id];
      lines.push({ id, text: it.example.say, ...(seed ? { seed } : {}) });
    }
    const plan = {
      voice: VOICE,
      defaults: { model: 'ssfm-v30', lang: 'ko', emotion: 'normal', intensity: 1, tempo: v.tempo, seed: 1003, lufs: -17 },
      out: path.relative(PLAN_DIR, out).split(path.sep).join('/'),
      trim: 'both',
      lines,
      // 받아쓰기 대조용으로 문장 사이를 넉넉히 띄운 이어 붙인 판
      take: { lead: 0.5, gap: 1.2, tail: 0.8, wav: path.relative(PLAN_DIR, path.join(LINE_DIR, `take-${name}.wav`)).split(path.sep).join('/') },
    };
    const file = path.join(PLAN_DIR, `plan-${name}.json`);
    const body = JSON.stringify(plan, null, 1) + '\n';
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== body) fs.writeFileSync(file, body, 'utf8');
    plans[name] = { file, out, lines };
  }
  return plans;
}

function packSay(items) {
  const plans = sayPlans(items);
  const missing = [];
  for (const [name, p] of Object.entries(plans)) {
    for (const l of p.lines) if (!fs.existsSync(path.join(p.out, `${l.id}.wav`))) missing.push(`${name}/${l.id}`);
  }
  for (const p of Object.values(plans)) console.log(`굽기 계획: ${path.relative(ROOT, p.file)} (${p.lines.length}줄)`);
  if (missing.length) {
    console.log(`아직 굽지 않은 줄 ${missing.length}개. 미리보기: node tools/나레이션굽기.mjs <계획>  굽기: --굽기 를 붙인다. 다 구운 뒤 --say 를 다시 실행하면 mp3로 싼다.`);
    return;
  }
  fs.mkdirSync(SAY_DIR, { recursive: true });
  const want = new Set();
  for (const it of items) {
    const key = sayKey(it.example.say);
    for (const [name, v] of Object.entries(SAY)) {
      const rel = it.example.audio[name];
      const out = path.join(OUT_DIR, rel);
      want.add(path.basename(rel));
      const wav = path.join(plans[name].out, `${key}.wav`);
      const temp = path.join(SAY_DIR, `.${key}${v.suffix}.tmp.mp3`);
      const packed = path.join(SAY_DIR, `.${key}${v.suffix}.pack.mp3`);
      try {
        execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin', '-i', wav, '-ac', '1', '-ar', '44100',
          '-c:a', 'libmp3lame', '-b:a', '64k', temp], { stdio: 'inherit' });
        // 꼬리표에 만든 도구 이름이 남지 않게 다시 싼다(현장 카드 DEP-WEB-05)
        execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin', '-i', temp, '-map', '0', '-c', 'copy', '-map_metadata', '-1',
          '-fflags', '+bitexact', '-write_xing', '0', '-id3v2_version', '0', packed], { stdio: 'inherit' });
        const bytes = fs.readFileSync(packed);
        if (!fs.existsSync(out) || !bytes.equals(fs.readFileSync(out))) fs.renameSync(packed, out);
      } finally {
        fs.rmSync(temp, { force: true });
        fs.rmSync(packed, { force: true });
      }
    }
  }
  for (const name of fs.readdirSync(SAY_DIR)) if (!want.has(name)) fs.rmSync(path.join(SAY_DIR, name), { force: true });
  console.log(`소리: ${want.size}개를 assets/say/에 쌌어요.`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--fonts')) return fonts();
  if (args.includes('--say')) return packSay(build().data.items);
  const result = build();
  const next = serializeData(result.data);
  const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  report(result);
  if (now === next) {
    console.log('data.json이 은행과 같아요.');
    if (args.includes('--check')) {
      const problems = sayProblems(result.data.items);
      if (problems.length) {
        console.error(`소리 파일이 data.json과 맞지 않아요(${problems.length}건). node tools/build-idiom-daily.js --say 로 굽기 계획을 만들고 구운 뒤 다시 싸세요.`);
        for (const p of problems.slice(0, 20)) console.error(`  - ${p}`);
        process.exitCode = 1;
        return;
      }
      console.log('소리 파일도 data.json과 맞아요.');
    }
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
