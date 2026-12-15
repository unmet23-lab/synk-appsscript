import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../tools/check-solio-isolation.mjs', import.meta.url));
test('연속 격리 검사는 수정과 복구를 모두 다시 읽고 앞선 위반을 종료 코드에 남긴다', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-live-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  execFileSync('git',['init','-q',root]);
  const dir = path.join(root,'experiences','probe');
  fs.mkdirSync(dir,{recursive:true});
  const file = path.join(dir,'index.js');
  fs.writeFileSync(file,'export const a = 1;');
  execFileSync('git',['-C',root,'add','experiences']);
  const bundle = path.join(root,'dist');
  fs.mkdirSync(bundle);
  fs.writeFileSync(path.join(bundle,'index.html'),'<!doctype html>');
  const child = spawn(process.execPath,[cli,'--연속','--저장소',root,'--번들경로',bundle],{windowsHide:true});
  t.after(()=>{ if (child.exitCode === null) child.kill(); });
  const exit = once(child,'close');
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]();
  async function check() {
    child.stdin.write('check\r\n');
    return JSON.parse((await lines.next()).value);
  }
  const ok = await check();
  assert.equal(ok.ok,true,JSON.stringify(ok));
  assert.ok(ok.scannedSourceFiles > 0);
  fs.writeFileSync(file, "import '../../../packages/origin-kernel/index.js';");
  const bad = await check();
  assert.equal(bad.ok,false);
  assert.ok(bad.violations.some(x=>x.rule !== 'internal_error'));
  fs.writeFileSync(file,'export const a = 2;');
  assert.equal((await check()).ok,true);
  const tracked = fs.readFileSync(file);
  const mtime = new Date(1_700_000_000_000);
  const sameLength = "import '../../../packages/origin-kernel/index.js';";
  fs.writeFileSync(file, ' '.repeat(sameLength.length));
  fs.utimesSync(file, mtime, mtime);
  assert.equal((await check()).ok, true);
  fs.writeFileSync(file, sameLength);
  fs.utimesSync(file, mtime, mtime);
  assert.equal((await check()).ok, false, '같은 크기와 수정 시각이어도 원문을 읽는다');
  fs.writeFileSync(file, tracked);
  const extra = path.join(dir, 'fresh.js');
  const ignore = path.join(root, '.gitignore');
  fs.writeFileSync(ignore, 'fresh.js\n');
  fs.writeFileSync(extra, sameLength);
  assert.equal((await check()).ok, true);
  fs.writeFileSync(ignore, '');
  assert.equal((await check()).ok, false, '새 요청에서는 무시 규칙도 다시 읽는다');
  fs.unlinkSync(extra);
  assert.equal((await check()).ok, true);
  const blocked = path.join(bundle,'.env');
  fs.writeFileSync(blocked,'EXAMPLE=');
  const leak = await check();
  assert.equal(leak.ok,false);
  assert.ok(leak.violations.some(v=>v.rule === 'bundle_forbidden_entry'));
  fs.unlinkSync(blocked);
  assert.equal((await check()).ok,true);
  child.stdin.end();
  assert.equal((await exit)[0],2);
  const r = spawnSync(process.execPath,[cli,'--연속','--저장소',root],{input:'check\ncheck\n',encoding:'utf8',windowsHide:true});
  assert.equal(r.status,0,r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n').map(x=>JSON.parse(x).ok),[true,true]);
  if (process.platform === 'win32') {
    const bridgeURL = new URL('../tools/lib/cortex-native-bridge.cjs', import.meta.url);
    const { default: native } = await import(bridgeURL);
    if (native.parseNativeMode() !== 'off' && native.verifyForCommand(undefined, undefined, 'solio-isolation-stream').available) {
      const stream = native.openIsolationStream();
      assert.ok(stream);
      const payload = { repoRoot: root, bundlePaths: [bundle], skipSource: false };
      try {
        assert.equal((await stream.scan(payload)).meta.engine, 'rust');
        fs.writeFileSync(file, sameLength);
        assert.equal((await stream.scan(payload)).result.ok, false);
        fs.writeFileSync(file, tracked);
        assert.equal((await stream.scan(payload)).result.ok, true);
      } finally { await stream.close(); }
    }

    // A broken worker cannot change the first result or poison later checks.
    const preload = "import bridge from " + JSON.stringify(bridgeURL.href) + "; " +
      "bridge.openIsolationStream = () => ({ scan() { throw Error('broken worker') }, async close() {} });";
    for (const mode of ['require', 'auto']) {
      if (mode === 'require' && !native.verifyPinnedBinary({}).available) continue;
      const probe = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(preload),
        cli, '--연속', '--저장소', root], { input: 'check\ncheck\n', encoding: 'utf8', windowsHide: true,
        env: { ...process.env, SYNK_CORTEX_NATIVE: mode } });
      assert.equal(probe.status, mode === 'require' ? 2 : 0, probe.stderr);
      const [first, second] = probe.stdout.trim().split('\n').map(s => JSON.parse(s));
      if (mode === 'require') assert.equal(first.violations[0].error, 'broken worker');
      else {
        assert.equal(first.ok, true);
        assert.equal(first.meta.engine, 'js');
        assert.equal(first.meta.reason, 'native_runtime_fallback');
      }
      assert.equal(second.ok, true);
    }
  }
});

test('연속 요청이 없거나 잘못된 인자가 있으면 통과하지 않는다',()=>{
  for (const [input,args] of [['',[]],['run\n',[]],['check\n',['--번들경로','']]]) {
    const r = spawnSync(process.execPath,[cli,'--연속',...args],{input,encoding:'utf8',windowsHide:true});
    assert.equal(r.status,2,r.stderr);
    assert.equal(JSON.parse(r.stdout).violations[0].rule,'bad_argument');
  }
});
