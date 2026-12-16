// 솔리오 질문문을 잠그는 도구의 시험. 도구가 저장소의 tools에 있어 회사 서버 판의 시험과 나눠 둔다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openPack } from '../docs/마케팅/온라인마케팅지도/engagement/company/solio-work-pack.mjs';

const cli = fileURLToPath(new URL('../tools/솔리오꾸러미.mjs', import.meta.url));
const SYSTEM = '새어 나가면 안 되는 지시문입니다.', USER = '재료는 {{store}}와 {{doc}}입니다.';
const job = { quota: 'run', models: ['haiku'], effort: { haiku: 'low' }, user: USER, input: { store: 100, doc: 100 }, out: 500,
  schema: { type: 'object', additionalProperties: false, required: ['x'], properties: { x: { type: 'string' } } }, check: { kind: 'text', plain: ['x'] } };

test('명령은 열쇠를 덮지 않고 폴더 안의 파일만 읽으며 질문문과 열쇠를 출력하지 않는다', async t => {
  const root = mkdtempSync(join(tmpdir(), 'solio-pack-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, 'in'), file = join(root, 'out.mjs'), keyFile = join(root, 'key');
  mkdirSync(folder);
  const run = (...args) => {
    const child = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
    return { status: child.status, log: child.stdout + child.stderr };
  };
  assert.deepEqual(run('열쇠', keyFile), { status: 0, log: '' });
  const secret = readFileSync(keyFile, 'utf8').trim();
  assert.equal(Buffer.from(secret, 'base64').length, 32);
  assert.equal(run('열쇠', keyFile).status, 1);
  assert.equal(readFileSync(keyFile, 'utf8').trim(), secret);

  const source = systemFile => writeFileSync(join(folder, '일.json'), JSON.stringify({ v: 1, jobs: { n1: { ...job, systemFile } } }));
  source('../key');
  assert.equal(run('싸기', folder, keyFile, file).status, 1);
  source('n1.md');
  writeFileSync(join(folder, 'n1.md'), SYSTEM);
  assert.deepEqual(run('싸기', folder, keyFile, file), { status: 0, log: '' });

  const text = readFileSync(file, 'utf8');
  for (const hidden of [SYSTEM, USER, secret]) assert.ok(!text.includes(hidden));
  const { default: sealed } = await import(pathToFileURL(file).href);
  assert.deepEqual(openPack(sealed, secret), { v: 1, jobs: { n1: { ...job, system: SYSTEM } } });

  // 나갈 파일이 열쇠나 원문과 같은 파일이면 어떤 경로로 적어도 거절하고 원래 파일을 그대로 둔다.
  const link = join(root, 'key-link');
  linkSync(keyFile, link);
  const before = [keyFile, join(folder, '일.json'), join(folder, 'n1.md')].map(f => readFileSync(f, 'utf8'));
  for (const out of [keyFile, link, join(folder, '..', 'key'), join(folder, '일.json'), join(folder, 'n1.md')]) {
    const same = run('싸기', folder, keyFile, out);
    assert.equal(same.status, 1, out);
    assert.match(same.log, /같은 파일/);
  }
  assert.deepEqual([keyFile, join(folder, '일.json'), join(folder, 'n1.md')].map(f => readFileSync(f, 'utf8')), before);

  const shown = run('보기', keyFile, file);
  assert.equal(shown.status, 0);
  assert.match(shown.log, /n1 run haiku \d+자/);
  for (const hidden of [SYSTEM, USER, secret]) assert.ok(!shown.log.includes(hidden));

  writeFileSync(join(folder, '일.json'), SYSTEM);
  const broken = run('싸기', folder, keyFile, file);
  assert.equal(broken.status, 1);
  assert.ok(!broken.log.includes(SYSTEM));
});
