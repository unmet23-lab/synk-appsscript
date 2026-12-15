import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './경로.mjs';

// 인트로와 표지는 두 경로를 이름으로 찾는다. 원본의 좌표와 색은 건드리지 않는다.
export function studioLogoUrl(root = REPO_ROOT) {
  const file = path.join(root, 'docs/디자인/브랜드로고_정본_20261209/svg/synk-master-white.svg');
  const svg = fs.readFileSync(file, 'utf8');
  const ids = ['sl-syn','sl-k'];
  if ((svg.match(/<path\b/g) || []).length !== 2 || /<path\b[^>]*\b(?:id|transform)=/.test(svg)) {
    throw new Error('브리핑 로고의 두 경로가 변경됐습니다. 브리핑 인트로와 표지를 함께 확인하세요.');
  }
  const named = svg.replace(/<path\b/g, () => '<path id="' + ids.shift() + '"');
  return 'data:image/svg+xml;base64,' + Buffer.from(named).toString('base64');
}
