// tools/lib/파일잠금.mjs — 유튜브 다국어 갱신이 쓰는 배타 잠금. 라디오 제작 시험(GB9)에서 옮겼다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { withFileLock } from '../tools/lib/파일잠금.mjs';

const 새폴더 = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-파일잠금-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const 쉼 = (ms) => new Promise((r) => setTimeout(r, ms));

test('쥔 동안은 뺏기지 않고, 낡은 잠금은 한 번에 하나만 이어받는다', async (t) => {
  const lock = path.join(새폴더(t), 'x.lock');
  let 쥔수 = 0, 최대 = 0;
  const 쥐기 = (ms) => async () => { 쥔수 += 1; 최대 = Math.max(최대, 쥔수); await 쉼(ms); 쥔수 -= 1; };
  // 유튜브 갱신이 쓰는 설정이다. 시각만 보는 짧은 staleMs는 바쁜 PC에서 프로그램이 멈춘 사이 산 잠금도 낡았다고 본다.
  const opts = { retryMs: 5, maxWaitMs: 2 * 60 * 1000, checkPid: true };
  await Promise.all([withFileLock(lock, 'a', 쥐기(1000), opts), withFileLock(lock, 'b', 쥐기(10), opts)]);
  for (let i = 0; i < 5; i += 1) {
    fs.writeFileSync(lock, 'x 2026 pid=999999999 dead');
    await Promise.all(Array.from({ length: 6 }, (_, n) => withFileLock(lock, `w${n}`, 쥐기(8), opts)));
  }
  assert.equal(최대, 1);
  assert.deepEqual(fs.readdirSync(path.dirname(lock)), [], '잠금과 임시 파일을 남기지 않는다');
});

test('서로 다른 프로세스 둘이 낡은 잠금을 두고 다퉈도 겹쳐 쥐지 않는다', async (t) => {
  const d = 새폴더(t), lock = path.join(d, 'x.lock'), log = path.join(d, 'log.txt');
  const code = `import fs from 'node:fs';import {withFileLock} from ${JSON.stringify(new URL('../tools/lib/파일잠금.mjs', import.meta.url).href)};for(let i=0;i<5;i++)await withFileLock(${JSON.stringify(lock)},'p',async()=>{fs.appendFileSync(${JSON.stringify(log)},'+');await new Promise(r=>setTimeout(r,15));fs.appendFileSync(${JSON.stringify(log)},'-');},{retryMs:3,staleMs:20000,maxWaitMs:20000});`;
  fs.writeFileSync(lock, 'dead 2026');
  fs.utimesSync(lock, new Date(0), new Date(0));
  const 끝 = await Promise.all([1, 2].map(() => new Promise((r) => spawn(process.execPath, ['--input-type=module', '-e', code], { windowsHide: true, stdio: 'inherit' }).on('close', r))));
  assert.deepEqual(끝, [0, 0]);
  assert.equal(fs.readFileSync(log, 'utf8'), '+-'.repeat(10));
});

test('checkPid면 주인이 죽은 잠금은 바로 치우고, 살아 있는 주인의 잠금은 기다리다 LOCK_BUSY로 멈춘다', async (t) => {
  const lock = path.join(새폴더(t), 'x.lock');
  const opts = { retryMs: 5, maxWaitMs: 100, checkPid: true };
  fs.writeFileSync(lock, 'x 2026 pid=999999999 dead');
  assert.equal(await withFileLock(lock, 'a', () => '됨', opts), '됨');
  fs.writeFileSync(lock, `x 2026 pid=${process.pid} live`);
  await assert.rejects(withFileLock(lock, 'a', () => '안 됨', opts), (e) => e.code === 'LOCK_BUSY');
  assert.ok(fs.existsSync(lock), '남의 잠금은 그대로 둔다');
});
