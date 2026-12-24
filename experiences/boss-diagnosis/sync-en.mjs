/* 60초 진단의 엔진은 한국어 폴더가 정본이다. 영문 폴더에는 같은 파일을 그대로 옮겨 둔다.
   두 화면은 /diagnosis/와 /en/diagnosis/에서 따로 실리고 공개 사본도 폴더마다 자립해야 해서, 실행 중에 서로 불러오지 않는다.
     node experiences/boss-diagnosis/sync-en.mjs          정본을 영문 폴더로 옮긴다
     node experiences/boss-diagnosis/sync-en.mjs --check  다른 파일이 있으면 이름을 적고 1로 끝난다 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHARED_FILES = ['app.js', 'core.mjs', 'handoff-client.mjs', 'share-card.mjs', 'style.css'];
const KO_DIR = import.meta.dirname;
const EN_DIR = path.join(KO_DIR, '..', 'boss-diagnosis-en');
/** 줄끝(CRLF, LF)은 git이 바꿀 수 있어 빼고 견준다 */
function read(file) {
  try { return fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n'); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/** 한쪽이라도 빠졌거나 내용이 다른 파일 이름 */
export const driftedFiles = () => SHARED_FILES.filter((f) => {
  const ko = read(path.join(KO_DIR, f)), en = read(path.join(EN_DIR, f));
  return ko === null || en === null || ko !== en;
});

function realPath(file) {
  try { return fs.realpathSync(file); }
  catch { return path.resolve(file); }
}

if (process.argv[1] && realPath(process.argv[1]) === realPath(fileURLToPath(import.meta.url))) {
  const drifted = driftedFiles();
  if (process.argv.includes('--check')) {
    if (drifted.length) { console.error(`누락되거나 정본과 다른 파일: ${drifted.join(', ')}`); process.exitCode = 1; } else console.log('영문 폴더가 정본과 같습니다.');
  } else {
    const missing = drifted.filter(f => !fs.existsSync(path.join(KO_DIR, f)));
    if (missing.length) throw Error(`정본 파일 누락: ${missing.join(', ')}`);
    for (const f of drifted) fs.copyFileSync(path.join(KO_DIR, f), path.join(EN_DIR, f));
    console.log(drifted.length ? `옮김: ${drifted.join(', ')}` : '옮길 것이 없습니다.');
  }
}
