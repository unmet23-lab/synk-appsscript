'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
test('운영자용 문의함의 실제 발송 기록 시각 변환',async()=>{
 const now=Date.parse('2026-12-16T00:00:00+09:00');
 const {발송기록}=await import('../tools/문의답장/실행.mjs');
 const sent=await 발송기록({get:async()=>({byId:{i1:{replySentAt:new Date(now).toISOString(),replySubject:'안내'}}})});assert.equal(sent.get('i1').at,now);
});
test('1기 대조 예약은 운영 사본의 실행기만 호출하고 승인 인수를 넘기지 않는다',()=>{
 const dir=path.join(root,'tools','academy-cohort');
 const script=fs.readFileSync(path.join(dir,'notice-schedule.ps1'),'utf8');
 const runner=fs.readFileSync(path.join(dir,'notice-run.cjs'),'utf8');
 assert.ok(script.includes('synk/ops/SYNK-appsscript/tools/academy-cohort/notice-run.cjs'));
 assert.ok(!script.includes('--한건발송승인'));
 assert.ok(runner.includes("args.length!==2||args[0]!=='--한건발송승인'||!process.stdin.isTTY"));
 for (const name of ['notice-schedule.ps1','notice-run.cjs']) {
   assert.ok(!fs.existsSync(path.join(root,'experiences','academy-cohort',name)));
 }
 assert.doesNotMatch(script,/experiences[\\/]academy-cohort/);
 const action=script.split(/\r?\n/).filter(l=>l.includes('New-ScheduledTaskAction'));
 assert.deepEqual(action,[`$action = New-ScheduledTaskAction -Execute $node -Argument ('"'+$run+'"') -WorkingDirectory (Split-Path -Parent $run)`]);
 const imports=[...runner.matchAll(/(?:import|require)\s*\(\s*['"]([.][^'"]+)['"]\s*\)/g)].map(m=>m[1]);
 assert.deepEqual(imports.sort(),['../../experiences/academy-cohort/core.js','../../experiences/academy-cohort/notices.cjs',
   '../문의답장/실행.mjs','../작업실예약.js'].sort());
 for (const rel of imports) assert.ok(fs.statSync(path.resolve(dir,rel)).isFile());
});
