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
});

test('연속 요청이 없거나 잘못된 인자가 있으면 통과하지 않는다',()=>{
  for (const [input,args] of [['',[]],['run\n',[]],['check\n',['--번들경로','']]]) {
    const r = spawnSync(process.execPath,[cli,'--연속',...args],{input,encoding:'utf8',windowsHide:true});
    assert.equal(r.status,2,r.stderr);
    assert.equal(JSON.parse(r.stdout).violations[0].rule,'bad_argument');
  }
});
