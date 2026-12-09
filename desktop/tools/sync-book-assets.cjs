#!/usr/bin/env node
'use strict';
// 솔리오 「SYNK 서재」의 내장 도서 자산을 웹북 원본에서 옮겨 오고(--build), 바이트가 같은지 본다(--check).
// - 원본: experiences/synk-ai-manual/src/kit/하네스_스타터킷(작업 폴더 11종), experiences/synk-ai-manual/src/data/patchnotes.json(주간 업데이트)
// - 사본: desktop/assets/books/starter-kit, desktop/assets/books/patchnotes.json, docs/마케팅/온라인마케팅지도/engagement/company/book-patchnotes.json
// - 파일 목록은 본체 solio-books.cjs의 KIT_FILES 하나만 따른다. 원본에 목록 밖 파일이 생기거나 빠지면 둘 다 멈춘다.
// - CLAUDE.md · AGENTS.md · GEMINI.md는 저장소 안에서 .tmpl을 붙인 채 둔다(이 저장소의 에이전트가 규칙 파일로 읽지 않게).
//   .gitignore도 .gitignore.tmpl로 둔다. 저장소 안에서 무시 규칙으로 작동하지 않고, 앱 꾸러미(electron-builder)가 .gitignore를 빼지 않게 한다.
//   사용자 폴더에 설치할 때만 끝의 .tmpl을 뗀다(solio-books.cjs installKit).
// - 영어판(12-09): experiences/synk-ai-manual/src/kit/AI_Workspace_Kit_EN → desktop/assets/books/starter-kit-en(KIT_FILES_EN),
//   patchnotes.en.json → desktop/assets/books/patchnotes.en.json, company/book-patchnotes.en.json도 같은 규칙으로 옮기고 본다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { KIT_FILES, KIT_FILES_EN } = require('../src/solio-books.cjs');

const REPO = path.resolve(__dirname, '..', '..');
const SRC_DATA = path.join(REPO, 'experiences', 'synk-ai-manual', 'src', 'data');
const SRC_KIT = path.join(REPO, 'experiences', 'synk-ai-manual', 'src', 'kit', '하네스_스타터킷');
const SRC_NOTES = path.join(SRC_DATA, 'patchnotes.json');
const SRC_KIT_EN = path.join(REPO, 'experiences', 'synk-ai-manual', 'src', 'kit', 'AI_Workspace_Kit_EN');
const SRC_NOTES_EN = path.join(SRC_DATA, 'patchnotes.en.json');
const OUT = path.join(REPO, 'desktop', 'assets', 'books');
const OUT_KIT = path.join(OUT, 'starter-kit');
const OUT_NOTES = path.join(OUT, 'patchnotes.json');
const OUT_KIT_EN = path.join(OUT, 'starter-kit-en');
const OUT_NOTES_EN = path.join(OUT, 'patchnotes.en.json');
const COMPANY_DIR = path.join(REPO, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company');
const COMPANY_NOTES = path.join(COMPANY_DIR, 'book-patchnotes.json');
const COMPANY_NOTES_EN = path.join(COMPANY_DIR, 'book-patchnotes.en.json');
const SKIP = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini', '__MACOSX']);

/* 판본마다 원본 · 사본 · 파일 목록. 한국어판이 먼저다 */
const KITS = [
  { label: 'starter-kit', src: SRC_KIT, out: OUT_KIT, files: KIT_FILES },
  { label: 'starter-kit-en', src: SRC_KIT_EN, out: OUT_KIT_EN, files: KIT_FILES_EN },
];
const NOTES = [
  { label: 'patchnotes.json', src: SRC_NOTES, out: OUT_NOTES, company: COMPANY_NOTES, companyLabel: 'company/book-patchnotes.json' },
  { label: 'patchnotes.en.json', src: SRC_NOTES_EN, out: OUT_NOTES_EN, company: COMPANY_NOTES_EN, companyLabel: 'company/book-patchnotes.en.json' },
];

const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const nfc = rel => rel.normalize('NFC');
/* 맥처럼 이름을 NFD로 둔 디스크에서도 읽게 실제 경로를 찾는다 */
function onDisk(root, rel) {
  for (const name of [rel, rel.normalize('NFC'), rel.normalize('NFD')]) { const p = path.join(root, ...name.split('/')); if (fs.existsSync(p)) return p; }
  return null;
}
function walk(dir, base = '') {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const n of fs.readdirSync(dir)) {
    if (SKIP.has(n)) continue;
    const full = path.join(dir, n), rel = base ? `${base}/${n}` : n, st = fs.lstatSync(full);
    if (st.isSymbolicLink()) throw new Error(`심볼릭 링크는 받지 않습니다: ${rel}`);
    if (st.isDirectory()) out.push(...walk(full, rel)); else out.push(nfc(rel));
  }
  return out;
}
/* 원본 목록이 정한 파일 목록과 꼭 같은지 본다. source는 원본 이름(.tmpl 포함), asset은 사본 이름 */
function planFiles(kit = KITS[0]) {
  const want = kit.files.map(f => f.source).sort();
  const have = walk(kit.src).sort();
  const extra = have.filter(n => !want.includes(n)), missing = want.filter(n => !have.includes(n));
  if (extra.length || missing.length) throw new Error(`원본 작업 폴더(${kit.label})가 정한 11종과 다릅니다. 더 있음: ${extra.join(', ') || '없음'} / 빠짐: ${missing.join(', ') || '없음'}`);
  return kit.files.map(f => ({ ...f, from: onDisk(kit.src, f.source), to: path.join(kit.out, ...f.asset.split('/')) }));
}
function readNotes(notes = NOTES[0]) {
  const data = JSON.parse(fs.readFileSync(notes.src, 'utf8'));
  if (!data || data.version !== 1 || !Array.isArray(data.weeks) || !data.weeks.length) throw new Error(`${notes.label} 꼴이 다릅니다(version 1, weeks 필요)`);
  return data;
}
/* 규칙 파일 셋과 .gitignore는 사본에서 .tmpl 없이 두지 않는다(한국어판 · 영어판 모두) */
function tmplProblems() {
  const bad = [];
  for (const kit of KITS) for (const f of kit.files) if (/^(CLAUDE|AGENTS|GEMINI)\.md$|^\.gitignore$/.test(f.asset)) bad.push(`.tmpl 없이 둔 이름: ${kit.label}/${f.asset}`);
  return bad;
}

function build() {
  const bad = tmplProblems();
  if (bad.length) throw new Error(bad.join('\n'));
  const plans = KITS.map(kit => ({ kit, plan: planFiles(kit) }));
  for (const n of NOTES) readNotes(n);
  for (const { kit, plan } of plans) {
    fs.rmSync(kit.out, { recursive: true, force: true });
    for (const f of plan) { fs.mkdirSync(path.dirname(f.to), { recursive: true }); fs.copyFileSync(f.from, f.to); }
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const n of NOTES) {
    fs.copyFileSync(n.src, n.out);
    fs.mkdirSync(path.dirname(n.company), { recursive: true });
    // 이미 바이트가 같으면 쓰지 않는다(회사 서버 사본의 수정 시각을 건드리지 않는다)
    if (!fs.existsSync(n.company) || sha(n.company) !== sha(n.src)) fs.copyFileSync(n.src, n.company);
  }
  console.log(`작업 폴더 ${plans.map(p => `${p.kit.label} ${p.plan.length}종`).join(' · ')}과 ${NOTES.map(n => n.label).join(' · ')}을 desktop/assets/books 및 회사 서버 사본에 옮겼습니다.`);
  return check();
}
function check() {
  const bad = [];
  let counts = [];
  for (const kit of KITS) {
    const plan = planFiles(kit);
    counts.push(`${kit.label} ${plan.length}종`);
    for (const f of plan) {
      const got = onDisk(kit.out, f.asset);
      if (!got) bad.push(`없음: ${kit.label}/${f.asset}`);
      else if (sha(got) !== sha(f.from)) bad.push(`다름: ${kit.label}/${f.asset}`);
    }
    const extra = walk(kit.out).filter(n => !kit.files.some(f => f.asset === n));
    for (const n of extra) bad.push(`목록 밖: ${kit.label}/${n}`);
  }
  bad.push(...tmplProblems());
  for (const n of NOTES) {
    readNotes(n);
    if (!fs.existsSync(n.out)) bad.push(`없음: ${n.label}`);
    else if (sha(n.out) !== sha(n.src)) bad.push(`다름: ${n.label}`);
    if (!fs.existsSync(n.company)) bad.push(`없음: ${n.companyLabel}`);
    else if (sha(n.company) !== sha(n.src)) bad.push(`다름: ${n.companyLabel}`);
  }
  if (bad.length) { console.error('도서 자산 사본이 원본과 다릅니다. node desktop/tools/sync-book-assets.cjs --build로 다시 옮기세요.\n- ' + bad.join('\n- ')); return 1; }
  console.log(`확인: 작업 폴더(${counts.join(' · ')})와 ${NOTES.map(n => n.label).join(' · ')}(앱 · 회사 서버)이 원본과 바이트까지 같습니다.`);
  return 0;
}

if (require.main === module) {
  const arg = process.argv[2];
  try {
    if (arg === '--build') process.exitCode = build();
    else if (arg === '--check') process.exitCode = check();
    else { console.error('쓰는 법: node desktop/tools/sync-book-assets.cjs --build | --check'); process.exitCode = 2; }
  } catch (error) { console.error(String(error?.message || error)); process.exitCode = 1; }
}
module.exports = { build, check, SRC_KIT, SRC_NOTES, OUT, OUT_KIT, OUT_NOTES, COMPANY_NOTES, SRC_KIT_EN, SRC_NOTES_EN, OUT_KIT_EN, OUT_NOTES_EN, COMPANY_NOTES_EN };
