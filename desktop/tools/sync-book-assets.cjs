#!/usr/bin/env node
'use strict';
// 솔리오 「SYNK 서재」의 내장 도서 자산을 웹북 원본에서 옮겨 오고(--build), 바이트가 같은지 본다(--check).
// - 원본: experiences/synk-ai-manual/src/kit/하네스_스타터킷(작업 폴더 11종), experiences/synk-ai-manual/src/data/patchnotes.json(주간 업데이트)
// - 사본: desktop/assets/books/starter-kit, desktop/assets/books/patchnotes.json, docs/마케팅/온라인마케팅지도/engagement/company/book-patchnotes.json
// - 파일 목록은 본체 solio-books.cjs의 KIT_FILES 하나만 따른다. 원본에 목록 밖 파일이 생기거나 빠지면 둘 다 멈춘다.
// - CLAUDE.md · AGENTS.md · GEMINI.md는 저장소 안에서 .tmpl을 붙인 채 둔다(이 저장소의 에이전트가 규칙 파일로 읽지 않게).
//   .gitignore도 .gitignore.tmpl로 둔다. 저장소 안에서 무시 규칙으로 작동하지 않고, 앱 꾸러미(electron-builder)가 .gitignore를 빼지 않게 한다.
//   사용자 폴더에 설치할 때만 끝의 .tmpl을 뗀다(solio-books.cjs installKit).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { KIT_FILES } = require('../src/solio-books.cjs');

const REPO = path.resolve(__dirname, '..', '..');
const SRC_KIT = path.join(REPO, 'experiences', 'synk-ai-manual', 'src', 'kit', '하네스_스타터킷');
const SRC_NOTES = path.join(REPO, 'experiences', 'synk-ai-manual', 'src', 'data', 'patchnotes.json');
const OUT = path.join(REPO, 'desktop', 'assets', 'books');
const OUT_KIT = path.join(OUT, 'starter-kit');
const OUT_NOTES = path.join(OUT, 'patchnotes.json');
const COMPANY_NOTES = path.join(REPO, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'book-patchnotes.json');
const SKIP = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini', '__MACOSX']);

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
/* 원본 목록이 KIT_FILES와 꼭 같은지 본다. source는 원본 이름(.tmpl 포함), asset은 사본 이름 */
function planFiles() {
  const want = KIT_FILES.map(f => f.source).sort();
  const have = walk(SRC_KIT).sort();
  const extra = have.filter(n => !want.includes(n)), missing = want.filter(n => !have.includes(n));
  if (extra.length || missing.length) throw new Error(`원본 작업 폴더가 정한 11종과 다릅니다. 더 있음: ${extra.join(', ') || '없음'} / 빠짐: ${missing.join(', ') || '없음'}`);
  return KIT_FILES.map(f => ({ ...f, from: onDisk(SRC_KIT, f.source), to: path.join(OUT_KIT, ...f.asset.split('/')) }));
}
function readNotes() {
  const data = JSON.parse(fs.readFileSync(SRC_NOTES, 'utf8'));
  if (!data || data.version !== 1 || !Array.isArray(data.weeks) || !data.weeks.length) throw new Error('patchnotes.json 꼴이 다릅니다(version 1, weeks 필요)');
  return data;
}

function build() {
  const plan = planFiles();
  readNotes();
  fs.rmSync(OUT_KIT, { recursive: true, force: true });
  for (const f of plan) { fs.mkdirSync(path.dirname(f.to), { recursive: true }); fs.copyFileSync(f.from, f.to); }
  fs.mkdirSync(OUT, { recursive: true });
  fs.copyFileSync(SRC_NOTES, OUT_NOTES);
  fs.mkdirSync(path.dirname(COMPANY_NOTES), { recursive: true });
  fs.copyFileSync(SRC_NOTES, COMPANY_NOTES);
  console.log(`작업 폴더 ${plan.length}종과 patchnotes.json을 desktop/assets/books 및 회사 서버 book-patchnotes.json에 옮겼습니다.`);
  return check();
}
function check() {
  const plan = planFiles(), bad = [];
  readNotes();
  for (const f of plan) {
    const got = onDisk(OUT_KIT, f.asset);
    if (!got) bad.push(`없음: starter-kit/${f.asset}`);
    else if (sha(got) !== sha(f.from)) bad.push(`다름: starter-kit/${f.asset}`);
  }
  const extra = walk(OUT_KIT).filter(n => !KIT_FILES.some(f => f.asset === n));
  for (const n of extra) bad.push(`목록 밖: starter-kit/${n}`);
  for (const f of KIT_FILES) if (/^(CLAUDE|AGENTS|GEMINI)\.md$|^\.gitignore$/.test(f.asset)) bad.push(`.tmpl 없이 둔 이름: ${f.asset}`);
  if (!fs.existsSync(OUT_NOTES)) bad.push('없음: patchnotes.json');
  else if (sha(OUT_NOTES) !== sha(SRC_NOTES)) bad.push('다름: patchnotes.json');
  if (!fs.existsSync(COMPANY_NOTES)) bad.push('없음: company/book-patchnotes.json');
  else if (sha(COMPANY_NOTES) !== sha(SRC_NOTES)) bad.push('다름: company/book-patchnotes.json');
  if (bad.length) { console.error('도서 자산 사본이 원본과 다릅니다. node desktop/tools/sync-book-assets.cjs --build로 다시 옮기세요.\n- ' + bad.join('\n- ')); return 1; }
  console.log(`확인: 작업 폴더 ${plan.length}종과 patchnotes.json(앱 · 회사 서버)이 원본과 바이트까지 같습니다.`);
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
module.exports = { build, check, SRC_KIT, SRC_NOTES, OUT, OUT_KIT, OUT_NOTES, COMPANY_NOTES };
