// 지금 판 엔진(690f2f40d — 미리 서울 기록 약속 안 A, 계정 잇기 묶음 바로 앞의 엔진) 사본. 새 엔진이 쓴 저장소를 옛 엔진 탭이 함께 여는
// 시험(계정 잇기 설계 5절 「옛 엔진 탭」 · F1 · 6-GA9 · 5-A6)에 쓴다. git 역사에서 그 커밋의 packages/atlas/src를 꺼내 부른다. 엔진이 ts-fsrs를
// 부르므로 꺼낸 사본은 이 꾸러미의 node_modules 아래 임시 칸(.cache — git이 무시한다)에 두고 시험 파일이 끝나면 지운다. 역사에 그 커밋이
// 없는 사본(얕은 clone)에서만 null이다 — 부르는 시험은 건너뛴다. git을 못 부르거나 저장소를 못 읽는 그 밖의 실패는 던져 시험을 실패시킨다(환경
// 오류를 건너뛰기로 가리지 않는다, GPT 화면 GE2).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after } from 'node:test';
import { pathToFileURL } from 'node:url';
import { PACKAGE_ROOT } from './subject.mjs';

export const OLD_ENGINE = '690f2f40d';

const made = [];
after(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const git = args =>
  execFileSync('git', args, {
    cwd: PACKAGE_ROOT,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });

// { root, load(상대 경로) } — load는 그 사본의 src 아래 모듈을 부른다. 한 시험 파일 안에서는 한 번만 꺼낸다.
let cached;
export function oldEngine(commit = OLD_ENGINE) {
  if (cached !== undefined) return cached;
  cached = extract(commit);
  return cached;
}

// 역사에 그 커밋이 있는가 — rev-parse --verify --quiet는 그 이름이 커밋이 아니면(없으면) 1로 끝난다. 다른 끝(저장소가 아님 · git 없음)은 던진다.
function hasCommit(commit) {
  try {
    git(['rev-parse', '--verify', '--quiet', `${commit}^{commit}`]);
    return true;
  } catch (error) {
    if (error?.status === 1) return false;
    throw error;
  }
}

function extract(commit) {
  if (!hasCommit(commit)) return null;
  const files = git(['ls-tree', '-r', '--name-only', '--full-tree', commit, 'packages/atlas/src'])
    .toString('utf8')
    .split('\n')
    .filter(Boolean);
  if (!files.length) throw new Error(`옛 엔진 커밋 ${commit}에 packages/atlas/src가 없다`);
  const cache = path.join(PACKAGE_ROOT, 'node_modules', '.cache');
  fs.mkdirSync(cache, { recursive: true });
  const root = fs.mkdtempSync(path.join(cache, `atlas-old-${commit}-`));
  made.push(root);
  for (const file of files) {
    const target = path.join(root, path.relative('packages/atlas', file));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, git(['show', `${commit}:${file}`]));
  }
  return {
    root,
    load: relative => import(pathToFileURL(path.join(root, 'src', relative)).href),
  };
}
