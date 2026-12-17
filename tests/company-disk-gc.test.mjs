// 회사 주 노드 옛 배포본 폴더 정리(docs/마케팅/온라인마케팅지도/engagement/company/deploy/disk-gc)의 파이썬 시험을 node 시험으로 돌린다.
// 어떤 시험을 건너뛰는지는 그 파일 머리말에 있다. Windows와 root 아닌 리눅스(CI)는 일부만 돌므로, 설치 전에는 서버에서 root와 일반 사용자로 따로 돌린다(README 「시험」).
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs/마케팅/온라인마케팅지도/engagement/company/deploy/disk-gc');
const python = [process.env.PYTHON, 'python3', 'python'].filter(Boolean)
  .find(name => spawnSync(name, ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)']).status === 0);

test('옛 배포본 정리 대본의 파이썬 시험이 모두 통과한다', {timeout: 300000}, () => {
  assert.ok(python, 'Python 3.9+ is required');
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', join(dir, 'disk-gc.test.py')],
    {cwd: dir, encoding: 'utf8', timeout: 280000, maxBuffer: 16 << 20});
  const out = (r.stdout || '') + (r.stderr || '');
  assert.equal(r.status, 0, out.slice(-4000));
  assert.match(out, /^Ran \d+ tests? in /m);
  assert.match(out, /^OK\b/m);
});
