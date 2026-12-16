#!/usr/bin/env node
'use strict';
// 탈락 컷 보관 — 광고·포트폴리오 제작에서 나온 어색한 컷(시선 · 손 · 로고 · 비율 · 빛)과,
// 연출과 원본 합성으로 살려 낸 완성 컷을 한 쌍으로 「전후 비교 소재 은행」에 남긴다.
// 쇼츠 「전후 비교 연출 노트」(docs/마케팅/PULSE_전후비교연출노트_20261207/)가 이 은행에서 소재를 꺼낸다.
//
//   node tools/탈락컷보관.js 추가 --편 <이름> --이전 <상대경로> --이후 <상대경로> --결함 <시선|손|로고|비율|빛|기타>
//        --연출메모 "<한 줄>" (--자체작 | --공개동의 "<동의 근거>") [--목적 pulse|manual]
//   node tools/탈락컷보관.js 목록 [--결함 <종류>] [--미사용] [--json]
//   node tools/탈락컷보관.js 사용표시 --id <항목ID> --쇼츠 <편이름>
//
// 공통 선택: --은행 <json 경로>(기본: 소재은행.json) · --기준 <폴더>(경로를 풀 기준, 기본: 저장소 뿌리)
//            --경로확인생략(시험 전용. 실제 등록에는 쓰지 않는다)
//
// 안전장치: 고객 의뢰작(--자체작이 아닌 것)은 공개 동의 근거가 없으면 등록을 거부한다(종료 1).
// 고객의 실패 컷이 동의 없이 공개 쇼츠에 나가는 일을 등록 단계에서 막는다.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_BANK = path.join(ROOT, 'docs', '마케팅', 'PULSE_전후비교연출노트_20261207', '소재은행.json');
const FORMAT = 'synk-탈락컷-소재은행/v1';
const DEFECTS = Object.freeze(['시선', '손', '로고', '비율', '빛', '기타']);
const PURPOSES = Object.freeze(['pulse', 'manual']);

class 사용오류 extends Error {}

function parseArgs(argv) {
  const out = { _: [] };
  const flags = new Set(['자체작', '미사용', '경로확인생략', 'json', '도움']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { out.도움 = true; continue; }
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const key = a.slice(2);
    if (flags.has(key)) { out[key] = true; continue; }
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new 사용오류(`--${key} 뒤에 값이 없습니다`);
    out[key] = v;
    i++;
  }
  return out;
}

function emptyBank() {
  return { 형식: FORMAT, 설명: '전후 비교 연출 노트 쇼츠의 소재 은행. tools/탈락컷보관.js로만 고친다.', 항목: [] };
}

function readBank(file) {
  if (!fs.existsSync(file)) return emptyBank();
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const bank = JSON.parse(raw);
  if (bank.형식 !== FORMAT || !Array.isArray(bank.항목)) throw new 사용오류(`소재 은행 형식이 아닙니다: ${file}`);
  return bank;
}

function writeBank(file, bank) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(bank, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch {}
    throw e;
  }
}

function withBankLock(file, fn) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lockFile = `${file}.lock`;
  const deadline = Date.now() + 5000;
  let acquired = false;
  const waitBuf = new Int32Array(new SharedArrayBuffer(4));
  while (!acquired) {
    try {
      const fd = fs.openSync(lockFile, 'wx');
      try { fs.writeFileSync(fd, `${process.pid}\n${Date.now()}\n`, 'utf8'); } finally { fs.closeSync(fd); }
      acquired = true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try {
        const st = fs.statSync(lockFile);
        if (Date.now() - st.mtimeMs > 30000) { fs.unlinkSync(lockFile); continue; }
      } catch {}
      if (Date.now() >= deadline) throw new 사용오류(`소재 은행이 다른 작업에서 사용 중입니다: ${lockFile}`);
      Atomics.wait(waitBuf, 0, 0, 25);
    }
  }
  try { return fn(); } finally { try { fs.unlinkSync(lockFile); } catch {} }
}

// 경로는 기준 폴더 안의 상대 경로로만 받는다. 공개 저장소에 PC 경로가 남지 않게 하고 슬래시를 통일한다.
function normalizeRel(p, base, label) {
  if (!p || !String(p).trim()) throw new 사용오류(`--${label} 경로가 비어 있습니다`);
  const s = String(p).trim().replace(/\\/g, '/');
  if (path.isAbsolute(s) || /^[A-Za-z]:/.test(s)) throw new 사용오류(`--${label}은 저장소 기준 상대 경로로 적습니다: ${p}`);
  const rel = path.posix.normalize(s).replace(/^\.\//, '');
  const abs = path.resolve(base, rel);
  const back = path.relative(base, abs);
  if (back.startsWith('..') || path.isAbsolute(back)) throw new 사용오류(`--${label}이 기준 폴더 밖을 가리킵니다: ${p}`);
  return rel;
}

function makeId(편, 이전, 이후) {
  return 'C' + crypto.createHash('sha1').update(`${편}\n${이전}\n${이후}`).digest('hex').slice(0, 8);
}

function today() {
  const d = new Date(Date.now() + 9 * 3600 * 1000); // 한국 날짜
  return d.toISOString().slice(0, 10);
}

function add(bank, opts, { base = ROOT, checkFiles = true } = {}) {
  const 편 = String(opts.편 || '').trim();
  if (!편) throw new 사용오류('--편 이름이 필요합니다');
  const 결함 = String(opts.결함 || '').trim();
  if (!DEFECTS.includes(결함)) throw new 사용오류(`--결함은 ${DEFECTS.join('|')} 가운데 하나입니다: ${결함 || '(없음)'}`);
  const 연출메모 = String(opts.연출메모 || '').trim();
  if (!연출메모) throw new 사용오류('--연출메모 한 줄이 필요합니다');
  if (/\r|\n/.test(연출메모)) throw new 사용오류('--연출메모는 한 줄로 적습니다');
  const 목적 = String(opts.목적 || 'pulse').trim();
  if (!PURPOSES.includes(목적)) throw new 사용오류(`--목적은 ${PURPOSES.join('|')} 가운데 하나입니다: ${목적}`);

  const 자체작 = opts.자체작 === true;
  const 동의 = typeof opts.공개동의 === 'string' ? opts.공개동의.trim() : '';
  if (자체작 && 동의) throw new 사용오류('--자체작과 --공개동의는 함께 쓰지 않습니다');
  if (!자체작 && !동의) {
    throw new 사용오류('고객 의뢰작은 --공개동의 "<동의 근거>"가 있어야 등록합니다. 자체 포트폴리오면 --자체작을 붙입니다');
  }

  const 이전 = normalizeRel(opts.이전, base, '이전');
  const 이후 = normalizeRel(opts.이후, base, '이후');
  const samePath = process.platform === 'win32' ? 이전.toLowerCase() === 이후.toLowerCase() : 이전 === 이후;
  if (samePath) throw new 사용오류('--이전과 --이후가 같은 파일입니다');
  if (checkFiles) {
    const reals = [];
    for (const [label, rel] of [['이전', 이전], ['이후', 이후]]) {
      const abs = path.resolve(base, rel);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new 사용오류(`--${label} 파일이 없습니다: ${rel}`);
      reals.push(fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs));
    }
    const sameReal = process.platform === 'win32' ? reals[0].toLowerCase() === reals[1].toLowerCase() : reals[0] === reals[1];
    if (sameReal) throw new 사용오류('--이전과 --이후가 같은 파일입니다');
  }

  const id = makeId(편, 이전, 이후);
  const dup = bank.항목.find((x) => x.id === id || (x.편 === 편 && x.이전 === 이전 && x.이후 === 이후));
  if (dup) throw new 사용오류(`이미 등록된 쌍입니다: ${dup.id} (${편})`);

  const item = {
    id, 편, 이전, 이후, 결함, 연출메모,
    출처: 자체작 ? '자체작' : '의뢰작',
    공개동의: 자체작 ? null : 동의,
    목적,
    등록일: today(),
    쇼츠: null,
    사용일: null,
  };
  bank.항목.push(item);
  return item;
}

function list(bank, { 결함, 미사용 } = {}) {
  if (결함 !== undefined && !DEFECTS.includes(결함)) throw new 사용오류(`--결함은 ${DEFECTS.join('|')} 가운데 하나입니다: ${결함}`);
  return bank.항목.filter((x) => (결함 === undefined || x.결함 === 결함) && (!미사용 || !x.쇼츠));
}

function formatList(items) {
  if (!items.length) return '등록된 전후 비교 컷 쌍이 없습니다.';
  const lines = [];
  for (const x of items) {
    const 출처 = x.출처 === '자체작' ? '자체작' : `의뢰작(동의: ${x.공개동의})`;
    const 상태 = x.쇼츠 ? `사용함 → ${x.쇼츠} (${x.사용일})` : '미사용';
    lines.push(`${x.id}  [${x.결함}] ${x.편} · ${출처} · ${x.목적} · ${상태}`);
    lines.push(`    전: ${x.이전}`);
    lines.push(`    후: ${x.이후}`);
    lines.push(`    연출: ${x.연출메모}`);
  }
  lines.push(`모두 ${items.length}쌍`);
  return lines.join('\n');
}

function markUsed(bank, { id, 쇼츠 }) {
  const key = String(id || '').trim();
  const name = String(쇼츠 || '').trim();
  if (!key) throw new 사용오류('--id가 필요합니다');
  if (!name) throw new 사용오류('--쇼츠 편이름이 필요합니다');
  const item = bank.항목.find((x) => x.id === key);
  if (!item) throw new 사용오류(`없는 항목입니다: ${key}`);
  if (item.쇼츠 && item.쇼츠 !== name) throw new 사용오류(`${key}는 이미 ${item.쇼츠}에 썼습니다`);
  if (!item.쇼츠) { item.쇼츠 = name; item.사용일 = today(); }
  return item;
}

/** 고유 엔진 학습 스풀(2026-12-12 트랙 4) — 탈락 컷과 살린 컷의 쌍을 남긴다. 실패해도 은행 등록에는 영향이 없다(Fail-Open) */
function 취향포집(item, opts = {}) {
  try {
    return require('./lib/고유학습포집.js').captureTasteDiff({
      source: 'rejected_cut_bank', businessUnit: 'CONTENTS', taskSignature: `taste.rejected_cut.${item.결함}`,
      stateSnapshot: {
        id: /^C\d{8}$/.test(item.id) ? crypto.createHash('sha256').update(item.id).digest('hex') : item.id,
        편: item.편, 결함: item.결함, 목적: item.목적, 출처: item.출처,
        category: item.목적 === 'pulse' ? 'content' : 'quality', enforce: item.출처 === '자체작', defectCount: 1, passed: false,
      },
      aiDraftPayload: { choice: 'accept', beforePath: item.이전, defect: item.결함, piece: item.편 },
      humanFinalPayload: { choice: 'reject', afterPath: item.이후, directionNote: item.연출메모, purpose: item.목적 },
      rejectedAlternatives: ['accept'],
      candidateActions: ['accept', 'reject'],
      tags: [item.결함, item.목적, item.출처],
      seed: `rejected_cut:${item.id}`,
      ...(opts.spoolDir ? { spoolDir: opts.spoolDir } : {}),
    });
  } catch { return Promise.resolve({ ok: false, reason: 'CAPTURE_FAILED' }); }
}

const HELP = `탈락 컷 보관 — 전후 비교 소재 은행
  추가     --편 <이름> --이전 <상대경로> --이후 <상대경로> --결함 <${DEFECTS.join('|')}> --연출메모 "<한 줄>"
           (--자체작 | --공개동의 "<동의 근거>") [--목적 pulse|manual]
  목록     [--결함 <종류>] [--미사용] [--json]
  사용표시 --id <항목ID> --쇼츠 <편이름>
  공통     [--은행 <json>] [--기준 <폴더>]`;

function main(argv, io = { out: (s) => process.stdout.write(s + '\n'), err: (s) => process.stderr.write(s + '\n') }) {
  let args;
  try {
    args = parseArgs(argv);
    const cmd = args._[0];
    if (args.도움 || !cmd) { io.out(HELP); return cmd || args.도움 ? 0 : 1; }
    const bankFile = path.resolve(args.은행 || DEFAULT_BANK);
    const base = path.resolve(args.기준 || ROOT);
    if (cmd === '추가') {
      const item = withBankLock(bankFile, () => {
        const bank = readBank(bankFile);
        const added = add(bank, args, { base, checkFiles: !args.경로확인생략 });
        writeBank(bankFile, bank);
        return added;
      });
      취향포집(item);
      io.out(`등록: ${item.id} [${item.결함}] ${item.편} (${item.출처})`);
      return 0;
    }
    if (cmd === '목록') {
      const bank = readBank(bankFile);
      const items = list(bank, { 결함: args.결함, 미사용: args.미사용 === true });
      io.out(args.json ? JSON.stringify(items, null, 2) : formatList(items));
      return 0;
    }
    if (cmd === '사용표시') {
      const item = withBankLock(bankFile, () => {
        const bank = readBank(bankFile);
        const marked = markUsed(bank, { id: args.id, 쇼츠: args.쇼츠 });
        writeBank(bankFile, bank);
        return marked;
      });
      io.out(`사용표시: ${item.id} → ${item.쇼츠}`);
      return 0;
    }
    throw new 사용오류(`모르는 명령입니다: ${cmd}\n${HELP}`);
  } catch (e) {
    if (e instanceof 사용오류 || e instanceof SyntaxError) { io.err(`거부: ${e.message}`); return 1; }
    throw e;
  }
}

module.exports = { DEFECTS, PURPOSES, FORMAT, DEFAULT_BANK, emptyBank, readBank, add, list, markUsed, formatList, makeId, main, 사용오류 };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
