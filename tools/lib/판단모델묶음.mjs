// 두 서버 설치기가 공유하는 경로다. 판단에 쓰는 두 정본만 packages에서 읽는다.
import fs from 'node:fs';
import path from 'node:path';

export const 판단추가경로 = Object.freeze([
  'tools/판단예산발급.mjs',
  'packages/motif/src/gate.mjs',
  'packages/motif/src/constants.mjs',
]);
const 연결 = 'tools/lib/판단모델연결.js';
const 필수 = [연결, 'tools/lib/판단모델.js', 'tools/lib/cortex-common.cjs', 'tools/lib/cortex-common.mjs', ...판단추가경로];

export function 판단묶음확인(repo, files) {
  const root = fs.realpathSync(repo);
  for (const rel of 필수) {
    if (!files.includes(rel)) throw Error('판단모델 필수 파일이 빠졌다: ' + rel);
    const f = path.join(root, rel);
    if (!fs.lstatSync(f).isFile() || fs.realpathSync(f) !== f) throw Error('판단모델 필수 파일의 실제 위치가 다르다: ' + rel);
  }
  return files;
}
