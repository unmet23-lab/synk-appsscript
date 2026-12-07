import { spawnSync } from 'node:child_process';
import { REPO_ROOT } from './공용.mjs';

// 원격을 못 읽어도 마지막으로 받아 둔 origin/master와는 비교한다.
export function checkToolVersion({ cwd = REPO_ROOT, log = console.warn, run = spawnSync, timeoutMs = 4000 } = {}) {
  const git = (args) => run('git', args, {
    cwd, timeout: timeoutMs, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' },
  });
  try {
    const refresh = git(['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head',
      'origin', '+refs/heads/master:refs/remotes/origin/master']);
    const fresh = !refresh.error && refresh.status === 0;
    if (!fresh) log('⚠ 최신 판을 받아오지 못해 저장된 origin/master와 비교합니다.');
    const result = git(['rev-list', '--count', 'HEAD..refs/remotes/origin/master']);
    const count = String(result.stdout ?? '').trim();
    if (result.error || result.status !== 0 || !/^\d+$/.test(count)) throw new Error();
    const behind = Number(count);
    if (behind) log(`⚠ 실행 중인 라디오 도구에 origin/master의 커밋 ${behind}개가 반영되지 않았습니다.`);
    return { fresh, behind };
  } catch {
    log('⚠ 도구 판을 확인할 수 없어 현재 코드로 계속합니다.');
    return { fresh: false, behind: null };
  }
}
