// PATH 정본 자료(experiences/path-app/study-data.mjs · study-shape.mjs)를 이 화면의 generated/ 아래로 복사한다.
// 공개 사본 생성기는 화면 폴더 밖 import를 막기 때문에 정본을 바이트 그대로 옮겨 함께 싣는다.
// 복사한 뒤 원본과 사본의 SHA-256을 견주고 다르면 던진다. generated/는 저장소에 올리지 않는다(.gitignore).
//   node experiences/study-cost-check/sync-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const 화면 = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE_DIR = path.resolve(화면, '../path-app');
export const OUT_DIR = path.join(화면, 'generated');
export const FILES = Object.freeze(['study-data.mjs', 'study-shape.mjs']);

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** 정본을 복사하고 바이트 일치를 확인한다. 돌려주는 값은 파일별 지문이다. */
export function syncStudyData({ sourceDir = SOURCE_DIR, outDir = OUT_DIR } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const result = [];
  for (const name of FILES) {
    const from = path.join(sourceDir, name);
    const to = path.join(outDir, name);
    const bytes = fs.readFileSync(from);
    // 같은 폴더의 임시 파일에 쓴 뒤 바꿔 넣어, 읽는 쪽이 반쯤 쓴 파일을 보지 않게 한다.
    const tmp = to + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, to);
    result.push({ name, sha256: sha256(bytes) });
  }
  verifyStudyData({ sourceDir, outDir });
  return result;
}

/** 사본이 정본과 바이트 단위로 같은지 본다. 다르거나 없으면 던진다. */
export function verifyStudyData({ sourceDir = SOURCE_DIR, outDir = OUT_DIR } = {}) {
  for (const name of FILES) {
    const a = sha256(fs.readFileSync(path.join(sourceDir, name)));
    const target = path.join(outDir, name);
    if (!fs.existsSync(target)) throw new Error('사본이 없습니다: generated/' + name + ' (sync-data.mjs를 먼저 실행하세요)');
    const b = sha256(fs.readFileSync(target));
    if (a !== b) throw new Error('사본이 정본과 다릅니다: generated/' + name);
  }
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    for (const { name, sha256: h } of syncStudyData()) console.log('generated/' + name + '  sha256 ' + h);
    console.log('정본과 바이트가 같습니다.');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
