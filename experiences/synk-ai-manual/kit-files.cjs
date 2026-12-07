// 스타터 킷 원본 폴더의 파일 목록: build.mjs와 app.test.js가 함께 쓴다.
// name: ZIP 항목과 견줄 이름(상대 경로, / 구분, NFC, 끝의 .tmpl을 뗌 — kit.py make와 같은 규칙)
// fsPath: 디스크의 실제 경로. 맥처럼 파일 이름이 NFD로 저장된 곳에서 NFC 이름으로 다시 열면 ENOENT가 나므로 읽을 때는 이것을 쓴다.
// kit.py make가 빼는 이름(.DS_Store · Thumbs.db · desktop.ini · __MACOSX)은 뺀다.
const fs = require('node:fs');
const path = require('node:path');

const KIT_SKIP = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini', '__MACOSX']);
const zipName = rel => rel.normalize('NFC').replace(/\.tmpl$/, '');

function kitFiles(dir, base = '') {
  const out = [];
  for (const n of fs.readdirSync(dir)) {
    if (KIT_SKIP.has(n)) continue;
    const full = path.join(dir, n), rel = base ? `${base}/${n}` : n;
    if (fs.statSync(full).isDirectory()) out.push(...kitFiles(full, rel));
    else out.push({ name: zipName(rel), fsPath: full });
  }
  return out;
}

module.exports = { kitFiles, zipName, KIT_SKIP };
